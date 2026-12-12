import { CATEGORIES } from "./categories";
import type { CategoryId, Story } from "./types";

/**
 * Search over every story we have run (Blake, 2026-12-12: "make each story
 * have keywords so someone can search previous stories ... don't make the
 * keywords visible").
 *
 * It all happens in the reader's browser. /search.json is one small static
 * file, built on each deploy, with a line per story: its headline, type,
 * source, place and the keywords the card writer gave it. Nothing a reader
 * types is sent anywhere. Keywords are never shown; they only decide what is
 * found.
 *
 * Size: about 250 bytes a story, so roughly 3 MB (well under 1 MB compressed)
 * after a year of 30 a day. Past that, split the file by year.
 */

/** One story in /search.json. Short names keep the file small. */
export interface SearchEntry {
  /** story id */
  i: string;
  /** edition date, YYYY-MM-DD */
  d: string;
  /** headline */
  h: string;
  /** story type */
  c: CategoryId;
  /** source name */
  n: string;
  /** place, when the story has one */
  p?: string;
  /** keywords (lowercase) */
  k?: string[];
}

export function toSearchEntry(story: Story, date: string): SearchEntry {
  const place = story.location.isGlobal ? undefined : (story.location.label ?? undefined);
  return {
    i: story.id,
    d: date,
    h: story.headline,
    c: story.category,
    n: story.source.name,
    ...(place ? { p: place } : {}),
    ...(story.keywords && story.keywords.length > 0 ? { k: story.keywords } : {}),
  };
}

/** Lowercase, accents and punctuation removed, so "Café" finds "cafe". */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** A story's words, sorted by how much a match in them is worth. */
interface Prepared {
  entry: SearchEntry;
  /** whole keywords, for a query that is one of them exactly */
  phrases: Set<string>;
  keywords: string[];
  headline: string[];
  /** source, story type, place */
  other: string[];
}

export type PreparedIndex = Prepared[];

const wordsOf = (text: string) => fold(text).split(" ").filter(Boolean);

export function prepareIndex(entries: SearchEntry[]): PreparedIndex {
  return entries.map((entry) => {
    const phrases = (entry.k ?? []).map(fold).filter(Boolean);
    return {
      entry,
      phrases: new Set(phrases),
      keywords: phrases.flatMap((p) => p.split(" ")),
      headline: wordsOf(entry.h),
      other: wordsOf(`${entry.n} ${CATEGORIES[entry.c]?.label ?? ""} ${entry.p ?? ""}`),
    };
  });
}

/**
 * What a typed word must match. Plurals are trimmed so "whales" finds "whale"
 * and "batteries" finds "battery"; a very short word ("ev", "ai") has to match
 * a whole word, or it would find half the list.
 */
function stemOf(token: string): { stem: string; whole: boolean } {
  if (token.length < 3) return { stem: token, whole: true };
  let stem = token;
  if (token.length > 4 && token.endsWith("ies")) stem = token.slice(0, -3);
  else if (token.length > 4 && token.endsWith("es")) stem = token.slice(0, -2);
  else if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) stem = token.slice(0, -1);
  return { stem, whole: false };
}

function hit(words: string[], token: string, stem: string, whole: boolean): 0 | 1 | 2 {
  let best: 0 | 1 | 2 = 0;
  for (const w of words) {
    if (w === token) return 2;
    if (!whole && w.startsWith(stem)) best = 1;
  }
  return best;
}

/**
 * Stories that match every word typed, best first: a keyword counts most, then
 * the headline, then the source, type and place. Ties go to the newer story.
 */
export function searchStories(index: PreparedIndex, query: string, limit = 80): SearchEntry[] {
  const folded = fold(query);
  const tokens = folded.split(" ").filter(Boolean);
  if (tokens.length === 0) return [];
  const scored: { entry: SearchEntry; score: number }[] = [];
  for (const row of index) {
    let score = row.phrases.has(folded) ? 6 : 0;
    let all = true;
    for (const token of tokens) {
      const { stem, whole } = stemOf(token);
      const k = hit(row.keywords, token, stem, whole);
      const h = hit(row.headline, token, stem, whole);
      const o = hit(row.other, token, stem, whole);
      const best = Math.max(k ? 3 + k : 0, h ? 1 + h : 0, o ? o : 0);
      if (best === 0) {
        all = false;
        break;
      }
      score += best;
    }
    if (all) scored.push({ entry: row.entry, score });
  }
  scored.sort((a, b) => b.score - a.score || b.entry.d.localeCompare(a.entry.d));
  return scored.slice(0, limit).map((s) => s.entry);
}

/**
 * A few things to try, for the empty search box: the keywords that the most
 * stories share. Short ones only, and none that is just a story type's name.
 */
export function suggestions(entries: SearchEntry[], count = 8): string[] {
  const tally = new Map<string, number>();
  for (const e of entries) {
    for (const k of new Set(e.k ?? [])) {
      if (k.length > 18 || k.split(" ").length > 2) continue;
      tally.set(k, (tally.get(k) ?? 0) + 1);
    }
  }
  const typeNames = new Set(Object.values(CATEGORIES).map((c) => fold(c.label)));
  return [...tally.entries()]
    .filter(([k, n]) => n >= 2 && !typeNames.has(fold(k)))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, count)
    .map(([k]) => k);
}
