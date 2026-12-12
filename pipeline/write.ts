import path from "node:path";
import { CATEGORY_IDS, type CategoryId, type Edition, type Story, type StoryImage } from "../lib/types";
import type { Enriched } from "./enrich";
import {
  DATA_DIR,
  EDITIONS_DIR,
  REPORTS_DIR,
  SEEN_FILE,
  pruneSeen,
  writeJson,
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

export function toStories(enriched: Enriched[], images: Map<string, StoryImage>): Story[] {
  const usedSlugs = new Set<string>();
  return enriched.map((e) => {
    const { item, score } = e.triaged;
    let slug = slugify(e.headline) || item.id;
    if (usedSlugs.has(slug)) slug = `${slug.slice(0, 53)}-${item.id.slice(0, 6)}`;
    usedSlugs.add(slug);
    return {
      id: item.id,
      slug,
      category: e.category,
      headline: e.headline,
      summary: e.summary,
      ...(e.whyItMatters ? { whyItMatters: e.whyItMatters } : {}),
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

export function buildEdition(date: string, stories: Story[], affirmation: string, hello?: string): Edition {
  const counts = Object.fromEntries(CATEGORY_IDS.map((c) => [c, 0])) as Record<CategoryId, number>;
  for (const s of stories) counts[s.category]++;
  return {
    date,
    generatedAt: new Date().toISOString(),
    stories,
    affirmation,
    ...(hello ? { hello } : {}),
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

/**
 * Remember what was published (never pick it again) and what triage rejected
 * (no need to pay to read it again). Stories that passed triage but missed the
 * cut stay eligible for tomorrow.
 */
export function updateSeen(
  seen: SeenFile,
  date: string,
  edition: Edition,
  triaged: Triaged[],
  originalTitles: Map<string, string>,
): void {
  const next = pruneSeen(seen, date);
  for (const t of triaged) {
    if (!t.keep) next.items[t.item.id] = { url: t.item.url, date, r: "rejected" };
  }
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
