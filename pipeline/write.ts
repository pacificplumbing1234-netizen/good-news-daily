import path from "node:path";
import { CATEGORY_IDS, type CategoryId, type Edition, type Story, type StoryImage } from "../lib/types";
import { cleanKeywords, type Enriched } from "./enrich";
import {
  DATA_DIR,
  EDITIONS_DIR,
  REPORTS_DIR,
  RESERVE_FILE,
  SEEN_FILE,
  pruneSeen,
  writeJson,
  type ReserveEntry,
  type SeenFile,
} from "./store";
import type { Triaged } from "./triage";

export function slugify(headline: string): string {
  return headline
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

export function toStories(
  enriched: Enriched[],
  images: Map<string, StoryImage>,
  /** slugs already used by stories in the edition, when adding to one */
  taken: Iterable<string> = [],
  /** the day's subject of each story ("space and astronomy"), added to its search words */
  topicOf: Map<string, string> = new Map(),
): Story[] {
  const usedSlugs = new Set<string>(taken);
  return enriched.map((e) => {
    const { item, score } = e.triaged;
    let slug = slugify(e.headline) || item.id;
    if (usedSlugs.has(slug)) slug = `${slug.slice(0, 53)}-${item.id.slice(0, 6)}`;
    usedSlugs.add(slug);
    const topic = topicOf.get(item.id);
    const keywords = cleanKeywords(e.keywords ?? [], topic ? [topic] : []);
    return {
      id: item.id,
      slug,
      category: e.category,
      headline: e.headline,
      summary: e.summary,
      ...(e.more ? { more: e.more } : {}),
      ...(e.whyItMatters ? { whyItMatters: e.whyItMatters } : {}),
      ...(keywords.length > 0 ? { keywords } : {}),
      ...(e.stage ? { stage: e.stage } : {}),
      ...(e.keyNumber ? { keyNumber: e.keyNumber } : {}),
      location: e.location,
      source: { name: item.sourceName, url: item.url },
      publishedAt: item.publishedAt ?? new Date().toISOString(),
      image: images.get(item.id) ?? { kind: "none", alt: "" },
      score,
    };
  });
}

export function buildEdition(
  date: string,
  stories: Story[],
  affirmation: string,
  hello?: string,
  /** stories the edition first went out with, when more were added later */
  firstCount?: number,
): Edition {
  const counts = Object.fromEntries(CATEGORY_IDS.map((c) => [c, 0])) as Record<CategoryId, number>;
  for (const s of stories) counts[s.category]++;
  return {
    date,
    generatedAt: new Date().toISOString(),
    stories,
    affirmation,
    ...(hello ? { hello } : {}),
    ...(firstCount ? { firstCount } : {}),
    counts,
  };
}

export function writeEdition(edition: Edition): void {
  writeJson(path.join(EDITIONS_DIR, `${edition.date}.json`), edition);
  writeJson(path.join(DATA_DIR, "latest.json"), edition);
}

export function writeReport(date: string, report: unknown): void {
  writeJson(path.join(REPORTS_DIR, `${date}.json`), report);
}

export function writeReserve(items: ReserveEntry[]): void {
  writeJson(RESERVE_FILE, { items });
}

/**
 * Remember what was published (never pick it again), what was rejected (by
 * triage, by the card writer, or as a repeat of another story: no need to pay
 * to read it again), and what cleared the bar but did not run. Those wait in
 * data/reserve.json and are marked here so the feeds do not supply them again.
 */
export function updateSeen(
  seen: SeenFile,
  date: string,
  edition: Edition,
  triaged: Triaged[],
  originalTitles: Map<string, string>,
  extra: {
    /** cleared the bar, not published today: id -> its url and the day it first cleared */
    reserved?: Map<string, { url: string; keptOn: string }>;
    /** dropped after triage for a reason that will not change: id -> url */
    rejected?: Map<string, string>;
  } = {},
): void {
  const next = pruneSeen(seen, date);
  for (const t of triaged) {
    if (!t.keep) next.items[t.item.id] = { url: t.item.url, date, r: "rejected" };
  }
  for (const [id, url] of extra.rejected ?? []) next.items[id] = { url, date, r: "rejected" };
  // Dated by the day it first cleared the bar, so re-running today does not
  // treat an older reserved story as today's own entry and read it again.
  for (const [id, e] of extra.reserved ?? []) next.items[id] = { url: e.url, date: e.keptOn, r: "reserved" };
  for (const s of edition.stories) {
    next.items[s.id] = {
      url: s.source.url,
      date,
      r: "published",
      t: originalTitles.get(s.id),
    };
  }
  writeJson(SEEN_FILE, next);
}
