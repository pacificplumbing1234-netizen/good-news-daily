/**
 * npm run pipeline                      build today's edition
 * npm run pipeline -- --dry             same, but leave seen.json alone (safe to repeat)
 * npm run pipeline -- --since=72h       widen the time window (first run)
 * npm run pipeline -- --until=dedupe    stop before any model call and print counts
 * npm run pipeline -- --collect         gather new feed items into .inbox/ and stop (no model call)
 * npm run pipeline -- --append          add stories to today's edition (a top-up); what is there stays as it is
 * npm run pipeline -- --append --reread also judge again what was turned away today (after the rules changed)
 * npm run pipeline -- --extend          give today's published stories the longer summary and search words they lack
 * npm run pipeline -- --extend=all      the same for every edition (see pipeline/extend.ts)
 * npm run pipeline -- --no-pages        write from feed text only, without reading any story's own page (pipeline/page.ts)
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import pLimit from "p-limit";
import { affirm } from "./affirm";
import { dedupe, dropRepeatHeadlines } from "./dedupe";
import { enrich } from "./enrich";
import { extendEditions } from "./extend";
import { feedbackForTriage, loadVotes, markDownSources, sourcePenalties } from "./feedback";
import { fetchFeed, fetchText } from "./fetch";
import { resolveImages } from "./images";
import { loadInbox, mergeInbox, saveInbox } from "./inbox";
import { describeError, getUsage, MODEL } from "./llm";
import { READ_PAGES, canRead, needsPage, readPages } from "./page";
import { parseFeed, type RawItem } from "./normalize";
import { prefilter } from "./prefilter";
import { findRepeatIds, findReturningIds } from "./repeats";
import { MIN_EDITION, RUNNER_UP_SCORE, editionSizeFor, finalCut, orderFeed, select, type Seed } from "./select";
import { SOURCES } from "./sources";
import { findTopics } from "./topics";
import type { Edition } from "../lib/types";
import {
  DATA_DIR,
  EDITIONS_DIR,
  RESERVE_DAYS,
  RESERVE_MAX,
  RESERVE_RUNNER_UPS,
  daysBetween,
  loadFeedsHealth,
  loadHidden,
  loadRecentEditions,
  loadReserve,
  loadSeen,
  pacificDate,
  readJson,
  writeJson,
  type ReserveEntry,
  type SeenFile,
} from "./store";
import { triage, type Triaged } from "./triage";
import { buildEdition, toStories, updateSeen, writeEdition, writeReport, writeReserve } from "./write";

try {
  process.loadEnvFile(".env.local");
} catch {
  // No local env file: keys come from the environment (GitHub Actions secrets).
}

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const COLLECT = args.includes("--collect");
const APPEND = args.includes("--append");
const REREAD = args.includes("--reread");
const PAGES = READ_PAGES && !args.includes("--no-pages");
const extendArg = args.find((a) => a === "--extend" || a.startsWith("--extend="));
const EXTEND = extendArg ? (extendArg.split("=")[1] ?? "today") : null;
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

  // A top-up (--append) adds to the edition that is already out. The stories in
  // it are not touched: their headlines make their links, and readers have them.
  const existing = APPEND ? readJson<Edition | null>(path.join(EDITIONS_DIR, `${date}.json`), null) : null;
  if (APPEND && !COLLECT) {
    if (!existing || !Array.isArray(existing.stories) || existing.stories.length === 0) {
      log(`top-up: there is no edition for ${date} yet, so there is nothing to add to`);
      return;
    }
    if (existing.stories.length >= editionSizeFor(date)) {
      log(`top-up: the edition already has ${existing.stories.length} stories, which is full`);
      return;
    }
    log(`top-up: the edition has ${existing.stories.length} stories; the minimum is ${MIN_EDITION}`);
  }
  const already = existing?.stories ?? [];
  // Friday and Saturday hold a few back for Sunday and Monday (select.ts).
  const size = editionSizeFor(date);
  const room = size - already.length;
  const need = Math.max(0, MIN_EDITION - already.length);

  // Re-running a day rebuilds it from scratch, so today's own entries are
  // ignored. A top-up keeps them (what was judged this morning stays judged),
  // unless it is asked to read today's turned-away stories again.
  const seenOnDisk = loadSeen();
  const seen: SeenFile = {
    items: Object.fromEntries(
      Object.entries(seenOnDisk.items).filter(([, e]) =>
        APPEND ? !(REREAD && e.date === date && e.r === "rejected") : e.date !== date,
      ),
    ),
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
  // Many at once across sites; one at a time within a site (see fetchFeed).
  const limit = pLimit(16);
  const failed: { id: string; error: string }[] = [];
  const staleRecovered: string[] = [];
  const STALE_RETRY_MS = 5 * 86_400_000;
  const perFeed: Record<string, number> = {};
  const fetched: RawItem[] = (
    await Promise.all(
      sources.map((source) =>
        limit(async () => {
          const res = await fetchFeed(source.url);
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

  // What earlier looks gathered since the last edition (see pipeline/inbox.ts).
  const merged = mergeInbox(fetched, loadInbox());
  const raw = merged.items;
  if (merged.added > 0) log(`${merged.added} items from earlier looks today that the feeds no longer list`);
  report.fetch = {
    feeds: sources.length,
    failed,
    staleRecovered,
    items: raw.length,
    fromInbox: merged.added,
    perFeed,
  };
  if (raw.length === 0) throw new Error("no feed returned any items");

  if (COLLECT) {
    // Keep what a morning run could still use: in the time window, never judged
    // (today's judgments included, unlike a rebuild), not hidden, not junk.
    const keep = prefilter(raw, { sinceHours: SINCE_HOURS, now, seen: seenOnDisk, hidden });
    saveInbox(keep.kept);
    log(`collected: ${keep.kept.length} items waiting for the next edition (${fetched.length} listed by ${sources.length} feeds, ${merged.added} carried from earlier looks)`);
    return;
  }

  if (EXTEND) {
    // Stories already out gain what they lack; nothing else about them changes.
    await extendEditions(raw, { which: EXTEND === "today" ? date : EXTEND, dry: DRY, pages: PAGES, log });
    const usage = getUsage();
    log(`extend done: ${usage.inputTokens} in / ${usage.outputTokens} out tokens, about ${usage.estimatedCostUsd.toFixed(4)}`);
    return;
  }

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
  if (dd.kept.length === 0 && !APPEND) throw new Error("nothing left to triage after prefilter and dedupe");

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

  // The owner's votes from the master profile: examples for triage, and a
  // point off for sources he keeps voting down (pipeline/feedback.ts).
  const votes = await loadVotes(log);
  const penalized = sourcePenalties(votes);
  report.votes = { read: votes.length, markedDownSources: [...penalized] };

  // 6. Triage
  // (A top-up with nothing new to read still looks at the reserve.)
  const tri =
    dd.kept.length > 0
      ? await triage(dd.kept, log, feedbackForTriage(votes))
      : {
          results: [] as Triaged[],
          counts: { input: 0, batches: 0, failedBatches: 0, skippedItems: 0, triaged: 0, kept: 0 },
        };
  if (penalized.size > 0) {
    const n = markDownSources(tri.results, penalized);
    log(`votes: ${n} items from sources he keeps voting down lost a point (${[...penalized].join(", ")})`);
    tri.counts.kept = tri.results.filter((r) => r.keep).length;
  }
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
  if (tri.counts.triaged === 0 && dd.kept.length > 0) throw new Error("every triage batch failed (see the log above)");
  if (tri.counts.failedBatches > 0) warn(`${tri.counts.failedBatches} triage batches were skipped`);

  // The reserve: stories that cleared the bar on an earlier day and did not run
  // (the day was full, or their type or subject had its share). They compete
  // with today's on score, and on a thin day they fill it out.
  const freshIds = new Set(tri.results.map((t) => t.item.id));
  const hiddenIds = new Set(hidden.ids);
  const hiddenUrls = new Set(hidden.urls);
  const reserveIn = loadReserve().items.filter(
    (e) =>
      (APPEND || e.keptOn !== date) && // a rebuild of today starts from scratch
      daysBetween(e.keptOn, date) <= RESERVE_DAYS &&
      !freshIds.has(e.item.id) &&
      !hiddenIds.has(e.item.id) &&
      !hiddenUrls.has(e.item.url),
  );
  const keptOnOf = new Map(reserveIn.map((e) => [e.item.id, e.keptOn]));
  // Stories he has voted down never run again, whatever their score.
  const votedDown = new Set(votes.filter((v) => v.vote === "down").map((v) => v.id));
  const pool: Triaged[] = [
    ...tri.results.filter((t) => !votedDown.has(t.item.id)),
    // A runner-up that waited (score 5) is still a runner-up: it fills a short day only.
    ...reserveIn
      .filter((e) => !votedDown.has(e.item.id))
      .map((e) => {
        const score = penalized.has(e.item.sourceName) ? Math.max(0, e.score - 1) : e.score;
        return { item: e.item, keep: score >= 6, score, category: e.category, reason: e.reason };
      }),
  ];
  if (reserveIn.length > 0) {
    const waitingRunnerUps = reserveIn.filter((e) => e.score < 6).length;
    log(`${reserveIn.length - waitingRunnerUps} stories and ${waitingRunnerUps} runner-ups waiting in the reserve join today's ${tri.counts.kept}`);
  }
  /** Worth keeping for another day: cleared the bar, or is a runner-up. */
  const bankable = (t: Triaged) => (t.keep && t.score >= 6) || (!t.keep && t.score === RUNNER_UP_SCORE);

  const toReserve = (list: Triaged[]): ReserveEntry[] => {
    const usable = list
      .map((t) => ({
        item: t.item,
        score: t.score,
        category: t.category,
        reason: t.reason,
        keptOn: keptOnOf.get(t.item.id) ?? date,
      }))
      // still usable tomorrow
      .filter((e) => daysBetween(e.keptOn, date) < RESERVE_DAYS)
      .sort((a, b) => b.score - a.score || (b.item.publishedAt ?? "").localeCompare(a.item.publishedAt ?? ""));
    // Every story that cleared the bar, then the best of the runner-ups.
    return [
      ...usable.filter((e) => e.score >= 6),
      ...usable.filter((e) => e.score < 6).slice(0, RESERVE_RUNNER_UPS),
    ].slice(0, RESERVE_MAX);
  };
  /** Remember what was judged, bank what cleared the bar, empty the inbox. */
  const remember = (edition: Edition, leftover: Triaged[], rejected: Map<string, string>) => {
    if (DRY) return;
    const titles = new Map(pool.map((t) => [t.item.id, t.item.title]));
    // Only what is actually banked is marked as waiting; a runner-up that did
    // not make the reserve's limit stays marked as turned away.
    const banked = toReserve(leftover);
    updateSeen(seenOnDisk, date, edition, tri.results, titles, {
      reserved: new Map(banked.map((e) => [e.item.id, { url: e.item.url, keptOn: e.keptOn }])),
      rejected,
    });
    writeReserve(banked);
    // Everything gathered so far has now been judged.
    saveInbox([]);
  };
  /** A top-up that found nothing to add ends quietly: the edition is as it was. */
  const nothingToAdd = (why: string) => {
    log(`top-up: ${why}. The edition stays at ${already.length} stories.`);
    remember(existing!, pool.filter(bankable), new Map());
  };

  // 7. Select
  // Group by subject so none shows up more than twice. Runner-up stories are
  // grouped too (they may be needed on a thin day), and so are the stories
  // already in the edition when this is a top-up, so their subjects count.
  const alreadyAsItems: Triaged[] = already.map((s) => ({
    item: {
      id: s.id,
      title: s.headline,
      url: s.source.url,
      sourceId: s.source.name,
      sourceName: s.source.name,
      rssCategories: [],
      publishedAt: s.publishedAt,
      description: "",
    },
    keep: true,
    score: s.score,
    category: s.category,
    reason: "",
  }));
  const topicOf = await findTopics(
    [...alreadyAsItems, ...pool.filter((t) => t.keep || t.score === 5)],
    log,
  );
  const topicSizes: Record<string, number> = {};
  for (const topic of topicOf.values()) topicSizes[topic] = (topicSizes[topic] ?? 0) + 1;
  report.topics = topicSizes;
  log(`subjects: ${JSON.stringify(topicSizes)}`);

  const seed: Seed | undefined = existing
    ? {
        categories: already.map((s) => s.category),
        topics: already.map((s) => topicOf.get(s.id)).filter((t): t is string => Boolean(t)),
        sources: already.map((s) => s.source.name),
      }
    : undefined;
  // Which of these could only ever be two sentences: a short feed text and a
  // site that may not be read. Asked of the site's rules alone (no page is
  // fetched here). Between equal stories, select prefers one that can be told
  // in full, and gives such publishers a smaller allowance on a normal day.
  const shortOnly = new Set<string>();
  if (PAGES) {
    const ask = pLimit(8);
    await Promise.all(
      pool
        .filter((t) => bankable(t) && needsPage(t.item))
        .map((t) =>
          ask(async () => {
            if (!(await canRead(t.item.url))) shortOnly.add(t.item.id);
          }),
        ),
    );
    log(`${shortOnly.size} candidates could only be told in two sentences (short feed text, page not readable)`);
  }
  const sel = select(pool, topicOf, { seed, room, need, shortOnly });
  report.select = sel.counts;
  log(
    `selected ${sel.counts.selected} for the card writer: ${sel.counts.candidates} cleared the bar, ${sel.counts.runnerUps} runner-ups` +
      (sel.counts.topicCapped ? ` (${sel.counts.topicCapped} passed over: their subject was full)` : ""),
  );
  if (sel.counts.relaxedSourceCap) log("thin day: more than four stories from one publisher were allowed");
  if (sel.counts.thinDay) log("thin day: a story type was let past its usual room before the cards were written");
  if (sel.counts.runnerUpsPicked > 0) log(`thin day: ${sel.counts.runnerUpsPicked} runner-up stories sent to the card writer`);
  if (sel.picked.length === 0) {
    if (APPEND) return nothingToAdd("nothing new clears the bar");
    throw new Error("triage found no stories that clear the bar");
  }

  // 7b. The story's own page, for picked stories whose feed text is too short
  // for a full summary: one request each, only where the site allows it (see
  // pipeline/page.ts for the rules). The text goes to the card writer and is
  // never written anywhere.
  const pagesRead = await readPages(
    PAGES
      ? sel.picked
          .filter((t) => needsPage(t.item))
          .map((t) => ({ id: t.item.id, url: t.item.url, title: t.item.title }))
      : [],
    log,
  );
  report.pages = { ...pagesRead.counts, byHost: pagesRead.byHost };

  // 8. Enrich
  const enr = await enrich(sel.picked, log, pagesRead.texts);
  report.enrich = enr.counts;
  log(`enriched ${enr.counts.enriched} (dropped ${enr.counts.insufficient} thin, ${enr.counts.invalid} rule breaks)`);
  for (const title of enr.counts.thinTitles) log(`too thin to write up: ${title}`);
  // The figure each "big number" share picture leads with (checked against the source text).
  // How long the summaries came out: the two sentences on the card, plus up to four.
  const lengths = [0, 0, 0, 0, 0];
  for (const s of enr.stories) lengths[Math.min(4, (s.more?.match(/[.!?](\s|$)/g) ?? []).length)]++;
  report.summaryLengths = lengths;
  log(`longer summaries: ${lengths.map((n, i) => `${n} cards with ${i + 2} sentences`).join(", ")}`);
  log(`the writer offered more for ${enr.counts.moreOffered} cards; ${enr.counts.moreKept} kept some of it. ${enr.counts.withPage} cards were written with the story's own page.`);
  if (Object.keys(enr.counts.moreCut).length > 0) log(`sentences cut by the checks: ${JSON.stringify(enr.counts.moreCut)}`);
  if (DRY) {
    for (const s of enr.stories.slice(0, 16)) {
      const from = pagesRead.texts.has(s.triaged.item.id) ? "feed and page" : "feed only";
      log(`card (${s.triaged.item.sourceName}, ${from}): ${s.headline}\n    ${s.summary}\n    + ${s.more ?? "(nothing more: the source text was short)"}\n    keywords: ${(s.keywords ?? []).join(", ")}`);
    }
  }
  const numbered = enr.stories.filter((s) => s.keyNumber);
  log(`key numbers on ${numbered.length} of ${enr.stories.length} cards`);
  for (const s of numbered) log(`key number: ${s.keyNumber!.value} | ${s.keyNumber!.label} | ${s.headline}`);

  // Hold the ceiling, keeping the strongest.
  // (At the same score, a card with its longer summary goes ahead of one without.)
  const strongestFirst = [...enr.stories].sort(
    (a, b) => b.triaged.score - a.triaged.score || Number(Boolean(b.more)) - Number(Boolean(a.more)),
  );
  // The same event from two outlets, caught by comparing our own headlines
  // (and, in a top-up, the headlines already in the edition, which win).
  const repeatsAll = dropRepeatHeadlines([
    ...already.map((s) => ({ headline: s.headline, e: null as (typeof strongestFirst)[number] | null })),
    ...strongestFirst.map((e) => ({ headline: e.headline, e: e as (typeof strongestFirst)[number] | null })),
  ]);
  const repeats = {
    kept: repeatsAll.kept.flatMap((x) => (x.e ? [x.e] : [])),
    dropped: repeatsAll.dropped.flatMap((x) => (x.e ? [x.e] : [])),
  };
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
    [
      ...already.map((s) => ({ date, headline: s.headline })),
      ...recent.flatMap((p) => p.headlines.map((headline) => ({ date: p.date, headline }))),
    ],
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
  // The cut to the edition (see finalCut): the strongest, no story type over
  // its share, no subject more than twice; and if that is under the minimum,
  // one limit loosened at a time until it is reached. (`fresh` is strongest first.)
  const eligible = fresh.filter((e) => !returning.has(e.triaged.item.id));

  // 9. Images, for every card that could run, before the cut: a story with no
  // photo never runs (Blake, 2026-12-14), so the cut has to know which have one. The feed's photo, then the page's og:image (the copy read for the
  // summary, or one light request), then a stock photo when an Unsplash (or Pexels)
  // key is set.
  const img = await resolveImages(eligible, log);
  const hasPhoto = (e: (typeof eligible)[number]) => (img.images.get(e.triaged.item.id)?.kind ?? "none") !== "none";
  const photoless = new Set(eligible.filter((e) => !hasPhoto(e)).map((e) => e.triaged.item.id));
  log(`photos: ${eligible.length - photoless.size} of ${eligible.length} written cards have one`);
  // Strongest first; at the same score, a photo first, then a longer summary.
  eligible.sort(
    (a, b) =>
      b.triaged.score - a.triaged.score ||
      Number(hasPhoto(b)) - Number(hasPhoto(a)) ||
      Number(Boolean(b.more)) - Number(Boolean(a.more)),
  );
  const cut = finalCut(eligible, topicOf, { seed, room, need, photoless });
  const finalists = cut.kept;
  report.finalCut = { eligible: eligible.length, kept: finalists.length, left: cut.left, rungs: cut.rungs };
  log(`the cut: ${finalists.length} of ${eligible.length} written cards` + (APPEND ? ` join the ${already.length} already out` : "") + ` ${JSON.stringify(cut.rungs)}`);

  // What cleared the bar and did not run today waits in the reserve. What was
  // dropped for a reason that will not change (too thin to write up, a repeat
  // of another story, already told on an earlier day) is not read again.
  const finalIds = new Set(finalists.map((e) => e.triaged.item.id));
  const droppedForGood = new Map<string, string>();
  const urlOf = new Map(pool.map((t) => [t.item.id, t.item.url]));
  for (const id of [
    ...enr.droppedIds,
    ...repeats.dropped.map((e) => e.triaged.item.id),
    ...repeatIds,
    ...returning.keys(),
  ]) {
    const url = urlOf.get(id);
    if (url) droppedForGood.set(id, url);
  }
  const leftover = pool.filter((t) => bankable(t) && !finalIds.has(t.item.id) && !droppedForGood.has(t.item.id));
  const nextReserve = toReserve(leftover);
  const fromReserve = finalists.filter((e) => keptOnOf.has(e.triaged.item.id)).length;
  report.reserve = { waiting: reserveIn.length, used: fromReserve, saved: nextReserve.length };
  log(
    `reserve: ${fromReserve} of today's stories came from it; ${nextReserve.filter((e) => e.score >= 6).length} stories and ${nextReserve.filter((e) => e.score < 6).length} runner-ups wait for another day`,
  );

  if (finalists.length === 0) {
    if (APPEND) {
      log(`top-up: no written card made the cut. The edition stays at ${already.length} stories.`);
      remember(existing!, leftover, droppedForGood);
      return;
    }
    throw new Error("no stories survived enrichment");
  }

  report.images = {
    ...img.counts,
    writtenCards: eligible.length,
    published: finalists.length,
    publishedWithoutPhoto: finalists.filter((e) => photoless.has(e.triaged.item.id)).length,
  };

  // Order the feed. In a top-up the morning's stories keep their places and
  // the new ones follow, in an order of their own.
  const added = orderFeed(
    toStories(
      finalists,
      img.images,
      already.map((s) => s.slug),
      topicOf,
    ),
  );
  const stories = [...already, ...added];

  // 10. Affirmation (a top-up keeps the morning's)
  const aff: { affirmation: string } = existing
    ? { affirmation: existing.affirmation }
    : await affirm(
        stories.map((s) => s.headline),
        date,
        log,
        recent.map((p) => p.affirmation).filter(Boolean),
      );
  report.affirmation = aff;

  // The day's opening line (pipeline/hello.ts) is no longer written: the
  // welcome tile stopped showing it on 2026-12-12 ("too much wording on the
  // title card"). The module and its prompt are kept for a morning email, which
  // would want exactly that sentence. An edition that already has one keeps it.
  const hello: { hello?: string } = { hello: existing?.hello };

  // 11. Write
  const edition = buildEdition(
    date,
    stories,
    aff.affirmation,
    hello.hello,
    existing ? (existing.firstCount ?? already.length) : undefined,
  );

  // 12. Safety valves
  if (stories.length < MIN_EDITION) {
    warn(`${stories.length} stories, under the minimum of ${MIN_EDITION}: a top-up will try again later today`);
  }
  const activeCategories = Object.values(edition.counts).filter((n) => n > 0).length;
  if (activeCategories < 6) warn(`only ${activeCategories} categories represented`);

  const perSource: Record<string, number> = {};
  for (const s of stories) perSource[s.source.name] = (perSource[s.source.name] ?? 0) + 1;

  writeEdition(edition);
  remember(edition, leftover, droppedForGood);

  report.final = {
    stories: stories.length,
    perCategory: edition.counts,
    perSource,
    withImage: stories.filter((s) => s.image.kind !== "none").length,
  };
  report.usage = getUsage();
  report.warnings = warnings;
  report.finishedAt = new Date().toISOString();
  if (APPEND) report.topUp = { before: already.length, added: added.length };
  writeReport(APPEND ? `${date}-topup` : date, report);

  const usage = getUsage();
  log(
    `done: ${stories.length} stories across ${activeCategories} categories, ` +
      `${usage.inputTokens} in / ${usage.outputTokens} out tokens, about $${usage.estimatedCostUsd.toFixed(4)}` +
      (DRY ? " (dry run: seen.json untouched)" : ""),
  );
  console.log(APPEND ? `\nToday's headlines (${added.length} added, from number ${already.length + 1}):` : "\nToday's headlines:");
  stories.forEach((s, i) =>
    console.log(`${String(i + 1).padStart(2)}. [${s.category}] ${s.headline} (${s.source.name})`),
  );
  console.log(`\nAffirmation: ${edition.affirmation}`);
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
