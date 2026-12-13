import fs from "node:fs";
import path from "node:path";
import pLimit from "p-limit";
import { z } from "zod";
import type { Edition } from "../lib/types";
import { checkedMore, cleanKeywords, sentenceCount } from "./enrich";
import { callStructured, describeError, isAuthError, loadPrompt } from "./llm";
import type { RawItem } from "./normalize";
import { needsPage, readPages } from "./page";
import { DATA_DIR, EDITIONS_DIR, readJson, writeJson } from "./store";

/**
 * Gives stories that are already published the two things added on 2026-12-13:
 * the longer summary (`more`) and search words (`keywords`).
 *
 * `npm run pipeline -- --extend` does today's edition, `--extend=all` every
 * edition, `--extend=2026-12-11` one day. With `--dry` it prints what it would
 * write and changes nothing.
 *
 * Nothing a reader already has is touched: headlines (which make the links),
 * the two-sentence summary and everything else stay as they are. Fields are
 * only added, and only where they are missing, so running it twice is safe.
 *
 * Search words need only our own headline and summary. The longer summary needs
 * something to be written from: the publisher's feed text, if the feeds (or the
 * day's inbox) still list the story, and the story's own page where that may
 * be read (pipeline/page.ts, the same rules as the daily run).
 */

// Small batches under a 16,000 token reply limit: see ENRICH_BATCH in enrich.ts.
const BATCH = 4;

const ExtendSchema = z.object({
  stories: z.array(z.object({ id: z.string(), more: z.array(z.string()), keywords: z.array(z.string()) })),
});

function editionDates(which: string): string[] {
  if (which !== "all") return /^\d{4}-\d{2}-\d{2}$/.test(which) ? [which] : [];
  try {
    return fs
      .readdirSync(EDITIONS_DIR)
      .map((f) => f.replace(/\.json$/, ""))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
  } catch {
    return [];
  }
}

export async function extendEditions(
  raw: RawItem[],
  opts: { which: string; dry: boolean; pages: boolean; log: (msg: string) => void },
): Promise<void> {
  const { log } = opts;
  const dates = editionDates(opts.which);
  if (dates.length === 0) {
    log(`extend: no edition matches "${opts.which}"`);
    return;
  }
  const itemOf = new Map(raw.map((i) => [i.id, i]));
  const system = loadPrompt("extend");
  const limit = pLimit(4);
  const latest = readJson<Edition | null>(path.join(DATA_DIR, "latest.json"), null);

  for (const date of dates) {
    const file = path.join(EDITIONS_DIR, `${date}.json`);
    const edition = readJson<Edition | null>(file, null);
    if (!edition || !Array.isArray(edition.stories)) {
      log(`extend ${date}: no edition file`);
      continue;
    }
    const textOf = (id: string) => {
      const item = itemOf.get(id);
      return item ? (item.detail ?? item.description) : "";
    };
    // A story is short of its length with no further sentences, or with only
    // one or two (the aim is three: five sentences in all).
    const isShort = (s: (typeof edition.stories)[number]) => !s.more || sentenceCount(s.more) < 3;
    // The story's own page, for short stories whose feed text is thin or no
    // longer listed. In memory only, as in the daily run.
    const wants = opts.pages
      ? edition.stories.filter((s) => isShort(s) && needsPage({ description: textOf(s.id) }))
      : [];
    const pageOf = (
      await readPages(
        wants.map((s) => ({
          id: s.id,
          url: s.source.url,
          title: itemOf.get(s.id)?.title ?? s.headline,
          ownWords: !itemOf.has(s.id),
        })),
        log,
      )
    ).texts;
    // Worth asking the writer about: a story with nothing further and something
    // to write from, or one with a sentence or two whose page has now been read.
    const canGrow = (s: (typeof edition.stories)[number]) =>
      s.more ? isShort(s) && pageOf.has(s.id) : textOf(s.id).length > 0 || pageOf.has(s.id);
    const todo = edition.stories.filter((s) => !(s.keywords && s.keywords.length > 0) || canGrow(s));
    if (todo.length === 0) {
      log(`extend ${date}: nothing to add`);
      continue;
    }

    const batches: (typeof todo)[] = [];
    for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
    const answers = new Map<string, { more: string[]; keywords: string[] }>();
    await Promise.all(
      batches.map((batch, index) =>
        limit(async () => {
          const payload = batch.map((s) => ({
            id: s.id,
            category: s.category,
            headline: s.headline,
            summary: s.summary,
            // A story that already has its longer summary is only here for keywords.
            ...(canGrow(s) && textOf(s.id) ? { title: itemOf.get(s.id)!.title, text: textOf(s.id) } : {}),
            ...(canGrow(s) && pageOf.has(s.id) ? { page: pageOf.get(s.id) } : {}),
          }));
          for (let attempt = 1; attempt <= 2; attempt++) {
            try {
              const result = await callStructured({
                system,
                user: `Add to these ${batch.length} stories.\n\n${JSON.stringify(payload, null, 1)}`,
                schema: ExtendSchema,
                maxTokens: 16000,
              });
              for (const a of result.stories) answers.set(a.id, a);
              return;
            } catch (err) {
              if (isAuthError(err)) throw err;
              log(`extend ${date} batch ${index + 1}/${batches.length} attempt ${attempt} failed: ${describeError(err)}`);
            }
          }
        }),
      ),
    );

    let longer = 0;
    let worded = 0;
    const stories = edition.stories.map((s) => {
      const a = answers.get(s.id);
      if (!a) return s;
      const text = textOf(s.id);
      const page = pageOf.get(s.id) ?? "";
      const written = canGrow(s)
        ? checkedMore(
            a.more,
            { headline: s.headline, summary: s.summary, stage: s.stage },
            `${itemOf.get(s.id)?.title ?? ""} ${text} ${page}`,
          )
        : undefined;
      // What a story already has is replaced only by something fuller.
      const more = written && (!s.more || sentenceCount(written) > sentenceCount(s.more)) ? written : undefined;
      const keywords = s.keywords && s.keywords.length > 0 ? undefined : cleanKeywords(a.keywords);
      if (more) longer++;
      if (keywords && keywords.length > 0) worded++;
      if (opts.dry) {
        const from = page ? "page read" : text ? "feed text only" : "nothing to write from";
        log(`${date} | ${s.source.name} | ${from} | ${s.headline}\n    ${s.summary}\n    + ${more ?? s.more ?? "(nothing more)"}\n    keywords: ${(keywords ?? s.keywords ?? []).join(", ")}`);
      }
      // Field order as the pipeline writes it: more after summary, keywords after whyItMatters.
      const { id, slug, category, headline, summary, more: hadMore, whyItMatters, keywords: hadKeywords, ...rest } = s;
      const nextMore = more ?? hadMore;
      const nextKeywords = keywords && keywords.length > 0 ? keywords : hadKeywords;
      return {
        id,
        slug,
        category,
        headline,
        summary,
        ...(nextMore ? { more: nextMore } : {}),
        ...(whyItMatters ? { whyItMatters } : {}),
        ...(nextKeywords && nextKeywords.length > 0 ? { keywords: nextKeywords } : {}),
        ...rest,
      };
    });
    log(
      `extend ${date}: ${edition.stories.length} stories, ${todo.length} needed something, ` +
        `${longer} gained a longer summary, ${worded} gained search words` +
        (opts.dry ? " (dry run: nothing written)" : ""),
    );
    if (opts.dry) continue;
    // generatedAt stays: the edition was not rebuilt, its stories only gained fields.
    const next: Edition = { ...edition, stories };
    writeJson(file, next);
    if (latest?.date === date) writeJson(path.join(DATA_DIR, "latest.json"), next);
  }
}
