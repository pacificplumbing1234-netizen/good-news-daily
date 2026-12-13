import pLimit from "p-limit";
import { z } from "zod";
import { STAGES, type CategoryId, type Stage } from "../lib/types";
import { titleTokens } from "./dedupe";
import { callStructured, cleanCopy, describeError, isAuthError, loadPrompt } from "./llm";
import type { Triaged } from "./triage";

// Four at a time. The model's thinking counts toward the reply limit, and with
// a story's own page to read a batch of six ran out of room once in the
// 2026-12-13 trial (ten did before the pages). The limit itself cannot simply
// be raised: above 16,000 the SDK refuses a request that is not streamed
// ("Streaming is required for operations that may take longer than 10
// minutes"), which a trial with 24,000 found the hard way. Smaller batches
// cost almost nothing extra, since the instructions are cached.
export const ENRICH_BATCH = 4;
const ENRICH_MAX_TOKENS = 16_000;
/** The reason checkedMore gives for a sentence that repeats the source's wording. */
const LIFTED = "lifted from the source";

const CardSchema = z.object({
  id: z.string(),
  insufficient: z.boolean(),
  headline: z.string(),
  summary: z.string(),
  /** further sentences after the summary, one per item; often fewer than four, sometimes none */
  more: z.array(z.string()),
  whyItMatters: z.string().nullable(),
  /** search words, never shown */
  keywords: z.array(z.string()),
  stage: z.enum(STAGES),
  location: z.object({
    label: z.string().nullable(),
    countryCode: z.string().nullable(),
    isGlobal: z.boolean(),
  }),
  imageQuery: z.string(),
  keyNumber: z.string().nullable(),
  keyNumberLabel: z.string().nullable(),
});
const EnrichSchema = z.object({ stories: z.array(CardSchema) });
type Card = z.infer<typeof CardSchema>;

export interface Enriched {
  triaged: Triaged;
  category: CategoryId;
  headline: string;
  summary: string;
  more?: string;
  whyItMatters?: string;
  keywords?: string[];
  stage?: Stage;
  location: { label: string | null; countryCode?: string; isGlobal: boolean };
  imageQuery: string;
  keyNumber?: { value: string; label: string };
}

export interface EnrichCounts {
  input: number;
  insufficient: number;
  invalid: number;
  failedBatches: number;
  enriched: number;
  problems: string[];
  /** feed titles of stories the writer judged too thin (or not good news on a closer read) */
  thinTitles: string[];
  /** cards the writer offered further sentences for, and cards that kept at least one */
  moreOffered: number;
  moreKept: number;
  /** why further sentences were cut, by reason (see checkedMore) */
  moreCut: Record<string, number>;
  /** cards written with the story's own page as well as its feed text */
  withPage: number;
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export function sentenceCount(s: string): number {
  // Count sentence ends, ignoring decimals ("3.5") and common abbreviations.
  const cleaned = s
    .replace(/\d\.\d/g, "0")
    .replace(/\b(U\.S|U\.K|U\.N|Dr|Mr|Mrs|Ms|St|vs|approx|e\.g|i\.e)\./gi, "$1");
  return (cleaned.match(/[.!?](\s|$)/g) ?? []).length;
}

/** Returns a list of rule breaks, empty when the card is publishable. */
export function validateCard(
  card: {
    headline: string;
    summary: string;
    more?: string;
    whyItMatters?: string;
    stage?: Stage;
  },
  /** the title and text the card was written from, to check the summary is not lifted from it */
  sourceText?: string,
): string[] {
  const issues: string[] = [];
  if (sourceText && copiesSource(card.summary, sourceRuns(sourceText, SUMMARY_COPY_RUN), SUMMARY_COPY_RUN)) {
    issues.push(`summary repeats ${SUMMARY_COPY_RUN} words in a row from the source: write it in your own words`);
  }
  const all = `${card.headline} ${card.summary} ${card.more ?? ""} ${card.whyItMatters ?? ""}`;
  if (words(card.headline) > 12) issues.push(`headline is ${words(card.headline)} words (max 12)`);
  if (words(card.headline) < 3) issues.push("headline is too short");
  if (/[!?]/.test(card.headline)) issues.push("headline has ! or ?");
  if (words(card.summary) > 45) issues.push(`summary is ${words(card.summary)} words (max 45)`);
  if (sentenceCount(card.summary) !== 2) issues.push("summary must be exactly 2 sentences");
  if (card.whyItMatters && words(card.whyItMatters) > 15) {
    issues.push(`whyItMatters is ${words(card.whyItMatters)} words (max 15)`);
  }
  if (/[—―]/.test(all)) issues.push("contains an em dash");
  if (/\bcure[sd]?\b/i.test(all) && card.stage !== "approved") {
    issues.push('uses "cure" for something not approved');
  }
  return issues;
}

/** Lowercase words with accents and punctuation removed, for comparing wording. */
function plainWords(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * "Our own words" is a promise on the About page, so it is checked: nothing we
 * publish may repeat this many words in a row from what it was written from.
 * A further sentence that does is cut; a summary that does is sent back.
 */
const MORE_COPY_RUN = 10;
const SUMMARY_COPY_RUN = 12;

/** Every run of `length` words in the source. */
export function sourceRuns(sourceText: string, length: number): Set<string> {
  const w = plainWords(sourceText);
  const runs = new Set<string>();
  for (let i = 0; i + length <= w.length; i++) runs.add(w.slice(i, i + length).join(" "));
  return runs;
}

export function copiesSource(text: string, runs: Set<string>, length: number): boolean {
  const w = plainWords(text);
  for (let i = 0; i + length <= w.length; i++) if (runs.has(w.slice(i, i + length).join(" "))) return true;
  return false;
}

/** Capitalized words that are not anyone's name, or that a source may spell another way. */
const NOT_A_NAME = new Set([
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october",
  "november", "december", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "united", "states", "kingdom", "european", "union", "nations",
]);

/**
 * A name the source never mentions. Two or more capitalized words in a row
 * ("Mike Braun", "Science Advances", "Johannes Gutenberg University") are
 * someone or something's name, and each word of it has to be in the source
 * (compared on its first five letters, so "American" passes for "America").
 * The word that opens the sentence is capitalized anyway and is not checked.
 */
function unknownName(sentence: string, sourceText: string): string | null {
  const known = new Set<string>();
  for (const w of plainWords(sourceText)) known.add(w.length < 5 ? w : w.slice(0, 5));
  const tokens = sentence.split(/\s+/).filter(Boolean);
  let run: { word: string; first: boolean }[] = [];
  const bad = (): string | null => {
    if (run.length >= 2) {
      for (const { word, first } of run) {
        if (first) continue;
        for (const part of plainWords(word.replace(/['’]s$/i, ""))) {
          if (part.length < 3 || NOT_A_NAME.has(part)) continue;
          if (!known.has(part.length < 5 ? part : part.slice(0, 5))) return word;
        }
      }
    }
    run = [];
    return null;
  };
  for (let i = 0; i < tokens.length; i++) {
    const bare = tokens[i].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    const capital = /^\p{Lu}/u.test(bare);
    if (capital) run.push({ word: bare, first: i === 0 });
    // A name ends at the first lowercase word, and at a comma or a full stop.
    if (!capital || /[,.;:!?)]$/.test(tokens[i])) {
      const found = bad();
      if (found) return found;
    }
  }
  return bad();
}

/** The longer summary: at most this many sentences after the two on the card. */
export const MORE_MAX_SENTENCES = 4;
const MORE_MAX_WORDS = 90;
const MORE_SENTENCE_MAX_WORDS = 34;
/**
 * Our whole summary never runs past this share of the text it was written
 * from. A publisher's 50-word teaser cannot honestly be turned into six
 * sentences, so a short text gets a short summary.
 */
const MORE_SHARE = 0.75;

/**
 * The sentences shown after the card's two, when a reader opens it. The writer
 * is asked for up to four; this keeps only what holds up, in order, and stops
 * at the first sentence that does not: too long, a figure that is not in the
 * source text (so none can be invented), a name the source never mentions,
 * ten words in a row lifted from the source, "cure" for something not
 * approved, or more words than the source text can honestly support. A
 * sentence that only says again what the card already says is skipped. Nothing
 * left means the card simply has its two sentences, as every card did before
 * 2026-12-13. `cut` collects the reasons, for the run's log.
 */
export function checkedMore(
  sentences: string[],
  card: { headline: string; summary: string; stage?: Stage },
  sourceText: string,
  cut: Record<string, number> = {},
): string | undefined {
  const stop = (why: string) => {
    cut[why] = (cut[why] ?? 0) + 1;
  };
  const runs = sourceRuns(sourceText, MORE_COPY_RUN);
  const namesFrom = `${sourceText} ${card.headline} ${card.summary}`;
  const haystack = `${sourceText} ${card.headline} ${card.summary}`.replace(/,/g, "");
  const budget = Math.min(MORE_MAX_WORDS, Math.floor(words(sourceText) * MORE_SHARE) - words(card.summary));
  const said = new Set([...titleTokens(card.headline), ...titleTokens(card.summary)]);
  const kept: string[] = [];
  let used = 0;
  for (const raw of sentences.slice(0, MORE_MAX_SENTENCES)) {
    let s = cleanCopy(raw).replace(/\s+/g, " ").trim();
    if (!s) continue;
    if (!/[.!?]["”')\]]?$/.test(s)) s += ".";
    const n = words(s);
    if (n < 4 || n > MORE_SENTENCE_MAX_WORDS || sentenceCount(s) > 2) {
      stop("too long or not one sentence");
      break;
    }
    if (/\bcure[sd]?\b/i.test(s) && card.stage !== "approved") {
      stop("says cure");
      break;
    }
    const figures = s.replace(/,/g, "").match(/\d+(?:\.\d+)?/g) ?? [];
    if (!figures.every((f) => haystack.includes(f))) {
      stop("a figure not in the source");
      break;
    }
    if (unknownName(s, namesFrom)) {
      stop("a name not in the source");
      break;
    }
    // Not a wrong fact, only someone else's wording: this sentence goes and
    // the ones after it are still looked at.
    if (copiesSource(s, runs, MORE_COPY_RUN)) {
      stop(LIFTED);
      continue;
    }
    if (used + n > budget) {
      stop("more than the source supports");
      break;
    }
    const tokens = titleTokens(s);
    const repeated = [...tokens].filter((w) => said.has(w)).length;
    if (tokens.size < 3 || repeated / tokens.size >= 0.8) {
      stop("says the card again");
      continue;
    }
    for (const w of tokens) said.add(w);
    kept.push(s);
    used += n;
  }
  return kept.length > 0 ? kept.join(" ") : undefined;
}

/** Words nobody would search for, or that fit every story here. */
const KEYWORD_NOISE = new Set([
  "good news", "news", "story", "stories", "study", "studies", "research", "researchers", "scientists",
  "science", "new", "report", "update", "world", "people", "progress", "positive news", "breakthrough",
]);

/**
 * Search words for a story (lib/search.ts reads them; nothing shows them).
 * Lowercase, no punctuation, at most three words each, no repeats, at most ten.
 */
export function cleanKeywords(list: string[], extra: string[] = []): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of [...list, ...extra]) {
    const k = raw
      .toLowerCase()
      .normalize("NFKC")
      .replace(/[^\p{L}\p{N}' -]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (k.length < 2 || k.length > 32 || k.split(" ").length > 3) continue;
    if (KEYWORD_NOISE.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
    if (out.length >= 10) break;
  }
  return out;
}

const WORN_OPENERS = /^(this\s+)?(shows?|signals?|means|offers?|helps?|highlights?|proves?|demonstrates?)\b/i;

/**
 * A why-it-matters line earns its place only if it adds something. Lines that
 * open with a stock verb, or whose words are mostly already in the headline and
 * summary, are dropped (the card simply shows no such line).
 */
export function isWeakWhy(why: string, headline: string, summary: string): boolean {
  if (WORN_OPENERS.test(why.trim())) return true;
  const words = titleTokens(why);
  if (words.size < 3) return true;
  const said = new Set([...titleTokens(headline), ...titleTokens(summary)]);
  const repeated = [...words].filter((w) => said.has(w)).length;
  return repeated / words.size >= 0.6;
}

/**
 * The number for the "big number" share picture. Kept only when it is short, is
 * not a bare year, and every figure in it appears in the source text or in our
 * own headline and summary (so the writer cannot invent one). A bad one is
 * dropped quietly: the card is still fine without it.
 */
export function checkedKeyNumber(
  value: string | null,
  label: string | null,
  sourceText: string,
): { value: string; label: string } | undefined {
  if (!value || !label) return undefined;
  const v = cleanCopy(value).replace(/\s+/g, " ").trim();
  const l = cleanCopy(label).replace(/[.]$/, "").trim();
  if (v.length < 1 || v.length > 16 || !/\d/.test(v)) return undefined;
  if (/^(19|20)\d{2}$/.test(v)) return undefined;
  if (words(l) < 2 || words(l) > 12 || /[—―]/.test(v + l)) return undefined;
  const haystack = sourceText.replace(/,/g, "");
  const figures = v.replace(/,/g, "").match(/\d+(?:\.\d+)?/g) ?? [];
  if (!figures.every((f) => haystack.includes(f))) return undefined;
  // "nearly 19%" and "Up to 100" both arrive; print them the same way.
  return { value: v.charAt(0).toUpperCase() + v.slice(1), label: l };
}

/** What a card was written from: the feed's title and text, and the story's own page when it was read. */
const sourceOf = (triaged: Triaged, page?: string) =>
  `${triaged.item.title} ${triaged.item.detail ?? triaged.item.description}${page ? ` ${page}` : ""}`;

function toEnriched(card: Card, triaged: Triaged, page?: string, cut?: Record<string, number>): Enriched {
  const isGlobal = card.location.isGlobal || /^(global|worldwide)$/i.test(card.location.label ?? "");
  const label = isGlobal ? "Global" : card.location.label ? cleanCopy(card.location.label) : null;
  const code = card.location.countryCode?.trim().toUpperCase();
  const headline = cleanCopy(card.headline).replace(/[.]$/, "");
  const summary = cleanCopy(card.summary);
  const why = card.whyItMatters ? cleanCopy(card.whyItMatters) : "";
  const sourceText = sourceOf(triaged, page);
  const keywords = cleanKeywords(card.keywords);
  return {
    triaged,
    category: triaged.category,
    headline,
    summary,
    more: checkedMore(card.more, { headline, summary, stage: card.stage }, sourceText, cut),
    whyItMatters: why && !isWeakWhy(why, headline, summary) ? why : undefined,
    keywords: keywords.length > 0 ? keywords : undefined,
    stage: card.stage,
    location: {
      label,
      countryCode: !isGlobal && code && /^[A-Z]{2}$/.test(code) ? code : undefined,
      isGlobal,
    },
    imageQuery: cleanCopy(card.imageQuery).split(/\s+/).slice(0, 5).join(" "),
    keyNumber: checkedKeyNumber(
      card.keyNumber,
      card.keyNumberLabel,
      `${sourceText} ${headline} ${summary}`,
    ),
  };
}

async function enrichBatch(
  system: string,
  batch: Triaged[],
  pages: Map<string, string>,
  fixes?: Map<string, string[]>,
): Promise<Card[]> {
  const payload = batch.map((t) => ({
    id: t.item.id,
    source: t.item.sourceName,
    category: t.category,
    title: t.item.title,
    text: t.item.detail ?? t.item.description,
    // The story's own page, when it was read (pipeline/page.ts). Sent to the
    // writer and nowhere else.
    ...(pages.has(t.item.id) ? { page: pages.get(t.item.id) } : {}),
    ...(fixes?.get(t.item.id)
      ? { fixThese: fixes.get(t.item.id), note: "Your previous card broke the rules listed in fixThese. Write it again." }
      : {}),
  }));
  const result = await callStructured({
    system,
    user: `Write cards for these ${batch.length} stories.\n\n${JSON.stringify(payload, null, 1)}`,
    schema: EnrichSchema,
    maxTokens: ENRICH_MAX_TOKENS,
  });
  return result.stories;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export async function enrich(
  picked: Triaged[],
  log: (msg: string) => void,
  /** story id to the text of its own page, for the stories whose page was read */
  pages: Map<string, string> = new Map(),
): Promise<{ stories: Enriched[]; counts: EnrichCounts; droppedIds: string[] }> {
  const system = loadPrompt("enrich");
  const limit = pLimit(4);
  const counts: EnrichCounts = {
    input: picked.length,
    insufficient: 0,
    invalid: 0,
    failedBatches: 0,
    enriched: 0,
    problems: [],
    thinTitles: [],
    moreOffered: 0,
    moreKept: 0,
    moreCut: {},
    withPage: 0,
  };
  const byId = new Map(picked.map((t) => [t.item.id, t]));

  const runBatches = async (items: Triaged[], fixes?: Map<string, string[]>) => {
    const batches = chunk(items, ENRICH_BATCH);
    const settled = await Promise.all(
      batches.map((batch, index) =>
        limit(async () => {
          for (let attempt = 1; attempt <= 2; attempt++) {
            try {
              return await enrichBatch(system, batch, pages, fixes);
            } catch (err) {
              if (isAuthError(err)) throw err;
              log(`enrich batch ${index + 1}/${batches.length} attempt ${attempt} failed: ${describeError(err)}`);
            }
          }
          // Still failing (usually a reply that ran out of room): halve the
          // batch and give each half one more try before giving up on it.
          if (batch.length > 1) {
            const mid = Math.ceil(batch.length / 2);
            const halves = [batch.slice(0, mid), batch.slice(mid)];
            const rescued: Card[] = [];
            for (const half of halves) {
              try {
                rescued.push(...(await enrichBatch(system, half, pages, fixes)));
              } catch (err) {
                if (isAuthError(err)) throw err;
                counts.failedBatches++;
                log(`enrich half-batch of ${half.length} failed: ${describeError(err)}`);
              }
            }
            return rescued;
          }
          counts.failedBatches++;
          return [] as Card[];
        }),
      ),
    );
    return settled.flat();
  };

  const good = new Map<string, Enriched>();
  const needsFix = new Map<string, string[]>();
  /** judged too thin, or still breaking a rule after the repair pass: not worth another try */
  const droppedIds: string[] = [];

  const sort = (cards: Card[], final: boolean) => {
    for (const card of cards) {
      const triaged = byId.get(card.id);
      if (!triaged || good.has(card.id)) continue;
      if (card.insufficient) {
        counts.insufficient++;
        counts.thinTitles.push(`[${triaged.category}] ${triaged.item.title} (${triaged.item.sourceName})`);
        droppedIds.push(card.id);
        needsFix.delete(card.id);
        continue;
      }
      const page = pages.get(card.id);
      // Reasons are only counted for the version of the card that is kept.
      const cut: Record<string, number> = {};
      const enriched = toEnriched(card, triaged, page, cut);
      const issues = validateCard(enriched, sourceOf(triaged, page));
      // Further sentences that repeated the source's wording were cut. The
      // first time, the card goes back to be written in its own words; if it
      // comes back the same way, it simply runs without those sentences.
      if (!final && issues.length === 0 && cut[LIFTED]) {
        issues.push(
          `${cut[LIFTED]} of the "more" sentences repeated ten or more words in a row from the source. Write every sentence in your own words and your own sentence structure`,
        );
      }
      if (issues.length === 0) {
        good.set(card.id, enriched);
        needsFix.delete(card.id);
        if (card.more.some((s) => s.trim())) counts.moreOffered++;
        if (enriched.more) counts.moreKept++;
        if (page) counts.withPage++;
        for (const [why, n] of Object.entries(cut)) counts.moreCut[why] = (counts.moreCut[why] ?? 0) + n;
      } else if (final) {
        counts.invalid++;
        counts.problems.push(`${card.id}: ${issues.join("; ")}`);
        droppedIds.push(card.id);
        needsFix.delete(card.id);
      } else {
        needsFix.set(card.id, issues);
      }
    }
  };

  sort(await runBatches(picked), false);

  // One repair pass for cards that broke a length or wording rule.
  if (needsFix.size > 0) {
    const retry = [...needsFix.keys()].map((id) => byId.get(id)!);
    const why: Record<string, number> = {};
    for (const issues of needsFix.values()) {
      for (const issue of issues) {
        const kind = issue.replace(/\d+/g, "N").slice(0, 60);
        why[kind] = (why[kind] ?? 0) + 1;
      }
    }
    log(`re-writing ${retry.length} cards that broke a rule: ${JSON.stringify(why)}`);
    sort(await runBatches(retry, new Map(needsFix)), true);
  }

  // Keep the selection order.
  const stories = picked.map((t) => good.get(t.item.id)).filter((s): s is Enriched => Boolean(s));
  counts.enriched = stories.length;
  return { stories, counts, droppedIds };
}
