/**
 * npm run pipeline                      build today's edition
 * npm run pipeline -- --dry             same, but leave seen.json alone (safe to repeat)
 * npm run pipeline -- --since=72h       widen the time window (first run)
 * npm run pipeline -- --until=dedupe    stop before any model call and print counts
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pLimit from "p-limit";
import { affirm } from "./affirm";
import { writeHello } from "./hello";
import { dedupe, dropRepeatHeadlines } from "./dedupe";
import { enrich } from "./enrich";
import { fetchText } from "./fetch";
import { resolveImages } from "./images";
import { describeError, getUsage, MODEL } from "./llm";
import { parseFeed, type RawItem } from "./normalize";
import { prefilter } from "./prefilter";
import { findRepeatIds, findReturningIds } from "./repeats";
import { EDITION_SIZE, FLOOR, orderFeed, select } from "./select";
import { SOURCES } from "./sources";
import { findTopics } from "./topics";
import {
  DATA_DIR,
  loadFeedsHealth,
  loadHidden,
  loadRecentEditions,
  loadSeen,
  pacificDate,
  writeJson,
  type SeenFile,
} from "./store";
import { triage } from "./triage";
import { buildEdition, toStories, updateSeen, writeEdition, writeReport } from "./write";

try {
  process.loadEnvFile(".env.local");
} catch {
  // No local env file: keys come from the environment (GitHub Actions secrets).
}

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const UNTIL = args.find((a) => a.startsWith("--until="))?.split("=")[1];
const sinceArg = args.find((a) => a.startsWith("--since="))?.split("=")[1];
// 48 hours by default: seen.json already stops repeats, and the extra half day
// catches feeds that post late or stamp items with an earlier time.
const SINCE_HOURS = sinceArg ? Number(sinceArg.replace(/h$/i, "")) : 48;
if (!Number.isFinite(SINCE_HOURS) || SINCE_HOURS <= 0) {
  console.error(`Bad --since value: ${sinceArg}`);
  process.exit(2);
}

const warnings: string[] = [];
const log = (msg: string) => console.log(`[pipeline] ${msg}`);
const warn = (msg: string) => {
  warnings.push(msg);
  console.warn(`[pipeline] WARNING: ${msg}`);
};

async function main() {
  const now = new Date();
  const date = pacificDate(now);
  const report: Record<string, unknown> = {
    date,
    startedAt: now.toISOString(),
    dry: DRY,
    sinceHours: SINCE_HOURS,
    model: MODEL,
  };

  // Re-running a day rebuilds it from scratch, so today's own entries are ignored.
  const seenOnDisk = loadSeen();
  const seen: SeenFile = {
    items: Object.fromEntries(Object.entries(seenOnDisk.items).filter(([, e]) => e.date !== date)),
  };
  const hidden = loadHidden();

  // 1. Fetch + 2. Normalize
  // Skip feeds the health check has seen fail twice in a row. A feed that only
  // looked stale is still fetched: a stale copy can be a passing CDN hiccup.
  const disabledByHealth = new Set(
    (loadFeedsHealth()?.feeds ?? [])
      .filter((f) => f.disabled && f.consecutiveFailures >= 2)
      .map((f) => f.id),
  );
  const sources = SOURCES.filter((s) => s.enabled && !disabledByHealth.has(s.id));
  log(`fetching ${sources.length} feeds (window ${SINCE_HOURS}h)`);
  const limit = pLimit(8);
  const failed: { id: string; error: string }[] = [];
  const staleRecovered: string[] = [];
  const STALE_RETRY_MS = 5 * 86_400_000;
  const perFeed: Record<string, number> = {};
  const raw: RawItem[] = (
    await Promise.all(
      sources.map((source) =>
        limit(async () => {
          const res = await fetchText(source.url);
          if (!res.ok) {
            failed.push({ id: source.id, error: res.error ?? "unknown" });
            return [];
          }
          try {
            let items = await parseFeed(res.text, source);
            // Some sites (Good News Network on day 1) now and then hand out a
            // weeks-old cached copy of a busy feed. Ask once more with a dated
            // query string and keep whichever copy is newer.
            const newest = (list: RawItem[]) =>
              list.reduce((max, i) => Math.max(max, i.publishedAt ? Date.parse(i.publishedAt) : 0), 0);
            if (items.length >= 10 && now.getTime() - newest(items) > STALE_RETRY_MS) {
              const retryUrl = `${source.url}${source.url.includes("?") ? "&" : "?"}t=${date}`;
              const again = await fetchText(retryUrl);
              if (again.ok) {
                const fresh = await parseFeed(again.text, source).catch(() => [] as RawItem[]);
                if (newest(fresh) > newest(items)) {
                  items = fresh;
                  staleRecovered.push(source.id);
                }
              }
            }
            perFeed[source.id] = items.length;
            return items;
          } catch (err) {
            failed.push({ id: source.id, error: `parse: ${(err as Error).message.slice(0, 80)}` });
            return [];
          }
        }),
      ),
    )
  ).flat();
  for (const f of failed) warn(`feed ${f.id} failed: ${f.error}`);
  report.fetch = { feeds: sources.length, failed, staleRecovered, items: raw.length, perFeed };
  if (raw.length === 0) throw new Error("no feed returned any items");

  // 3. Time window + 4. Prefilter
  const pre = prefilter(raw, { sinceHours: SINCE_HOURS, now, seen, hidden });
  report.prefilter = pre.counts;

  // 5. Dedupe
  const dd = dedupe(pre.kept, seen);
  report.dedupe = dd.counts;
  log(`${raw.length} raw, ${pre.counts.kept} after prefilter, ${dd.counts.kept} after dedupe`);

  if (UNTIL === "dedupe") {
    writeJson(path.join(process.cwd(), ".cache", "candidates.json"), dd.kept);
    const bySource: Record<string, number> = {};
    for (const i of dd.kept) bySource[i.sourceId] = (bySource[i.sourceId] ?? 0) + 1;
    console.table(bySource);
    log("stopped before triage (--until=dedupe). Candidates written to .cache/candidates.json");
    return;
  }
  if (dd.kept.length === 0) throw new Error("nothing left to triage after prefilter and dedupe");

  // Fail early and plainly when the model cannot be reached at all.
  const hasCredentials =
    Boolean(
      process.env.ANTHROPIC_API_KEY ||
        process.env.ANTHROPIC_AUTH_TOKEN ||
        process.env.ANTHROPIC_PROFILE,
    ) || fs.existsSync(path.join(os.homedir(), ".config", "anthropic"));
  if (!hasCredentials) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set. Add it as a GitHub Actions secret, or put it in .env.local to run here.",
    );
  }

  // 6. Triage
  const tri = await triage(dd.kept, log);
  report.triage = tri.counts;
  log(`triage kept ${tri.counts.kept} of ${tri.counts.triaged}`);
  const keptByCategory: Record<string, number> = {};
  for (const t of tri.results) if (t.keep) keptByCategory[t.category] = (keptByCategory[t.category] ?? 0) + 1;
  report.keptByCategory = keptByCategory;
  log(`kept by category: ${JSON.stringify(keptByCategory)}`);
  if (DRY) {
    // Test runs print the near misses, which is what tuning the rubric needs.
    const nearMisses = tri.results
      .filter((t) => !t.keep && t.score >= 4)
      .sort((a, b) => b.score - a.score)
      .slice(0, 30);
    for (const t of nearMisses) {
      log(`near miss ${t.score} [${t.category}] ${t.item.title.slice(0, 90)} (${t.item.sourceName}): ${t.reason}`);
    }
    for (const category of ["women", "poverty"]) {
      const all = tri.results.filter((t) => t.category === category);
      log(`${category}: ${all.length} items judged, ${all.filter((t) => t.keep).length} kept`);
    }
  }
  if (tri.counts.triaged === 0) throw new Error("every triage batch failed (see the log above)");
  if (tri.counts.failedBatches > 0) warn(`${tri.counts.failedBatches} triage batches were skipped`);

  // 7. Select
  // Group the day's keepers by narrow topic so no subject shows up three times.
  const topicOf = await findTopics(
    tri.results.filter((t) => t.keep),
    log,
  );
  const topicSizes: Record<string, number> = {};
  for (const topic of topicOf.values()) topicSizes[topic] = (topicSizes[topic] ?? 0) + 1;
  report.topics = topicSizes;

  const sel = select(tri.results, topicOf);
  report.select = sel.counts;
  log(
    `selected ${sel.counts.selected} of ${sel.counts.candidates} candidates` +
      (sel.counts.topicCapped ? ` (${sel.counts.topicCapped} passed over as a third of the same topic)` : ""),
  );
  if (sel.counts.relaxedSourceCap) warn("per-source cap was relaxed to 6 to reach the floor");
  if (sel.picked.length === 0) throw new Error("triage found no stories that clear the bar");

  // 8. Enrich
  const enr = await enrich(sel.picked, log);
  report.enrich = enr.counts;
  log(`enriched ${enr.counts.enriched} (dropped ${enr.counts.insufficient} thin, ${enr.counts.invalid} rule breaks)`);
  for (const title of enr.counts.thinTitles) log(`too thin to write up: ${title}`);
  // The figure each "big number" share picture leads with (checked against the source text).
  const numbered = enr.stories.filter((s) => s.keyNumber);
  log(`key numbers on ${numbered.length} of ${enr.stories.length} cards`);
  for (const s of numbered) log(`key number: ${s.keyNumber!.value} | ${s.keyNumber!.label} | ${s.headline}`);

  // Hold the ceiling, keeping the strongest.
  const strongestFirst = [...enr.stories].sort((a, b) => b.triaged.score - a.triaged.score);
  // The same event from two outlets, caught by comparing our own headlines.
  const repeats = dropRepeatHeadlines(strongestFirst);
  if (repeats.dropped.length > 0) {
    log(`dropped ${repeats.dropped.length} repeat stories: ${repeats.dropped.map((d) => d.headline).join(" | ")}`);
  }
  // ...and the ones worded too differently for that, caught by one small model call.
  const repeatIds = await findRepeatIds(
    repeats.kept.map((e) => ({ id: e.triaged.item.id, headline: e.headline, summary: e.summary })),
    log,
  );
  const reworded = repeats.kept.filter((e) => repeatIds.has(e.triaged.item.id));
  if (reworded.length > 0) {
    log(`dropped ${reworded.length} reworded repeats: ${reworded.map((d) => d.headline).join(" | ")}`);
  }
  report.repeatHeadlines = [...repeats.dropped, ...reworded].map((d) => d.headline);
  const fresh = repeats.kept.filter((e) => !repeatIds.has(e.triaged.item.id));

  // ...and stories a daily reader already saw in the last few editions.
  const recent = loadRecentEditions(date, 5);
  const returning = await findReturningIds(
    fresh.map((e) => ({ id: e.triaged.item.id, headline: e.headline, summary: e.summary })),
    recent.flatMap((p) => p.headlines.map((headline) => ({ date: p.date, headline }))),
    log,
  );
  if (returning.size > 0) {
    log(
      `dropped ${returning.size} stories already told on an earlier day: ` +
        fresh
          .filter((e) => returning.has(e.triaged.item.id))
          .map((e) => `${e.headline} (was: ${returning.get(e.triaged.item.id)})`)
          .join(" | "),
    );
  }
  report.returningStories = fresh
    .filter((e) => returning.has(e.triaged.item.id))
    .map((e) => ({ headline: e.headline, earlier: returning.get(e.triaged.item.id) }));
  const finalists = fresh.filter((e) => !returning.has(e.triaged.item.id)).slice(0, EDITION_SIZE);
  if (finalists.length === 0) throw new Error("no stories survived enrichment");

  // 9. Images
  const img = await resolveImages(finalists, log);
  report.images = img.counts;

  // Order the feed.
  const stories = orderFeed(toStories(finalists, img.images));

  // 10. Affirmation
  const aff = await affirm(
    stories.map((s) => s.headline),
    date,
    log,
    recent.map((p) => p.affirmation).filter(Boolean),
  );
  report.affirmation = aff;

  // 10b. The opening line for the welcome tile. A day without one is fine.
  const hello = await writeHello(stories, log, recent.map((p) => p.hello).filter(Boolean));
  report.hello = hello;

  // 11. Write
  const edition = buildEdition(date, stories, aff.affirmation, hello.hello);

  // 12. Safety valves
  if (stories.length < 20) warn(`only ${stories.length} stories today (published anyway)`);
  else if (stories.length < FLOOR) warn(`${stories.length} stories, under the floor of ${FLOOR}`);
  const activeCategories = Object.values(edition.counts).filter((n) => n > 0).length;
  if (activeCategories < 6) warn(`only ${activeCategories} categories represented`);

  const perSource: Record<string, number> = {};
  for (const s of stories) perSource[s.source.name] = (perSource[s.source.name] ?? 0) + 1;

  writeEdition(edition);
  if (!DRY) {
    const titles = new Map(tri.results.map((t) => [t.item.id, t.item.title]));
    updateSeen(seenOnDisk, date, edition, tri.results, titles);
  }

  report.final = {
    stories: stories.length,
    perCategory: edition.counts,
    perSource,
    withImage: stories.filter((s) => s.image.kind !== "none").length,
  };
  report.usage = getUsage();
  report.warnings = warnings;
  report.finishedAt = new Date().toISOString();
  writeReport(date, report);

  const usage = getUsage();
  log(
    `done: ${stories.length} stories across ${activeCategories} categories, ` +
      `${usage.inputTokens} in / ${usage.outputTokens} out tokens, about $${usage.estimatedCostUsd.toFixed(4)}` +
      (DRY ? " (dry run: seen.json untouched)" : ""),
  );
  console.log("\nToday's headlines:");
  stories.forEach((s, i) =>
    console.log(`${String(i + 1).padStart(2)}. [${s.category}] ${s.headline} (${s.source.name})`),
  );
  console.log(`\nAffirmation: ${edition.affirmation}`);
  console.log(`Opening line: ${edition.hello ?? `(none: ${hello.note ?? "no line passed the checks"})`}`);
}

main().catch((err) => {
  // latest.json is only written on success, so yesterday's edition stays up.
  console.error(`[pipeline] FAILED: ${describeError(err)}`);
  try {
    writeJson(path.join(DATA_DIR, "reports", `${pacificDate()}-failed.json`), {
      date: pacificDate(),
      failedAt: new Date().toISOString(),
      error: describeError(err),
      usage: getUsage(),
      warnings,
    });
  } catch {
    // reporting the failure must not mask it
  }
  process.exit(1);
});
