import { CATEGORY_IDS, type CategoryId, type Story } from "../lib/types";
import type { Triaged } from "./triage";

export const TARGET = 45; // over-select ~20% so enrichment can reject some
export const FLOOR = 30;
export const FLOOR_WITH_BUFFER = 36;
export const CEILING = 50;
/**
 * Stories in a published edition: the strongest by score. Blake wants about 30.
 * The triage rubric (round 1, 2026-12-11) keeps more candidates than this on most
 * days, so the cut is what makes the edition picky.
 */
export const EDITION_SIZE = 32;
export const MAX_PER_SOURCE = 4;
export const RELAXED_MAX_PER_SOURCE = 6;
export const MAX_PER_CATEGORY = 8;
/**
 * Less room for the categories Blake picked from least often when he marked 200
 * stories (pipeline/calibration): kindness 5 of 20, wellbeing 6, learning 7,
 * animals 7, community 10; against planet 17, discovery 14, energy 12, health 11.
 */
export const CATEGORY_CAPS: Partial<Record<CategoryId, number>> = {
  kindness: 2,
  wellbeing: 2,
  animals: 4,
  learning: 4,
  community: 4,
};
/** A capped category is not topped up past its cap. */
export const MIN_PER_CATEGORY = 2;
export const MAX_PER_TOPIC = 2; // e.g. at most two breast cancer trials in one edition

function categoryCap(category: CategoryId): number {
  return CATEGORY_CAPS[category] ?? MAX_PER_CATEGORY;
}

export interface SelectCounts {
  candidates: number;
  selected: number;
  toppedUp: number;
  relaxedSourceCap: boolean;
  /** candidates passed over because their topic already had MAX_PER_TOPIC stories */
  topicCapped: number;
  perCategory: Record<string, number>;
  perSource: Record<string, number>;
}

/**
 * Per-source caps count by publisher name, so the four ScienceDaily feeds
 * share one allowance rather than getting four each.
 */
export function select(
  triaged: Triaged[],
  /** item id -> narrow topic label, from pipeline/topics.ts (optional) */
  topicOf: Map<string, string> = new Map(),
): { picked: Triaged[]; counts: SelectCounts } {
  const candidates = triaged
    .filter((t) => t.keep && t.score >= 6)
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.item.publishedAt ?? "").localeCompare(a.item.publishedAt ?? ""),
    );

  const picked: Triaged[] = [];
  const pickedIds = new Set<string>();
  const perSource = new Map<string, number>();
  const perCategory = new Map<CategoryId, number>();
  const perTopic = new Map<string, number>();
  const topicCappedIds = new Set<string>();

  /** True when this candidate's topic is already full. Never relaxed: variety is the point. */
  const topicFull = (t: Triaged) => {
    const topic = topicOf.get(t.item.id);
    if (!topic || (perTopic.get(topic) ?? 0) < MAX_PER_TOPIC) return false;
    topicCappedIds.add(t.item.id);
    return true;
  };

  const take = (t: Triaged) => {
    picked.push(t);
    pickedIds.add(t.item.id);
    const topic = topicOf.get(t.item.id);
    if (topic) perTopic.set(topic, (perTopic.get(topic) ?? 0) + 1);
    perSource.set(t.item.sourceName, (perSource.get(t.item.sourceName) ?? 0) + 1);
    perCategory.set(t.category, (perCategory.get(t.category) ?? 0) + 1);
  };

  const greedy = (sourceCap: number, stopAt: number) => {
    for (const t of candidates) {
      if (picked.length >= stopAt) break;
      if (pickedIds.has(t.item.id)) continue;
      if ((perSource.get(t.item.sourceName) ?? 0) >= sourceCap) continue;
      if ((perCategory.get(t.category) ?? 0) >= categoryCap(t.category)) continue;
      if (topicFull(t)) continue;
      take(t);
    }
  };

  // 1. Greedy pick with caps.
  greedy(MAX_PER_SOURCE, TARGET);

  // 2. Top up each category to a minimum of 2 when strong candidates exist.
  let toppedUp = 0;
  for (const category of CATEGORY_IDS) {
    for (const t of candidates) {
      if ((perCategory.get(category) ?? 0) >= MIN_PER_CATEGORY) break;
      if (picked.length >= CEILING) break;
      if (t.category !== category || pickedIds.has(t.item.id)) continue;
      if ((perSource.get(t.item.sourceName) ?? 0) >= RELAXED_MAX_PER_SOURCE) continue;
      if (topicFull(t)) continue;
      take(t);
      toppedUp++;
    }
  }

  // 3. Short of the floor (plus room for enrichment to reject a few): loosen
  //    the diversity cap, never the quality bar, and only as far as the floor.
  let relaxedSourceCap = false;
  if (picked.length < FLOOR_WITH_BUFFER && candidates.length > picked.length) {
    const before = picked.length;
    greedy(RELAXED_MAX_PER_SOURCE, FLOOR_WITH_BUFFER);
    relaxedSourceCap = picked.length > before;
  }

  return {
    picked,
    counts: {
      candidates: candidates.length,
      selected: picked.length,
      toppedUp,
      relaxedSourceCap,
      topicCapped: topicCappedIds.size,
      perCategory: Object.fromEntries(perCategory),
      perSource: Object.fromEntries(perSource),
    },
  };
}

/**
 * Feed order: open with the highest-scoring story that has an image, then
 * rotate categories so no two neighbors share one (whenever that is possible).
 */
export function orderFeed(stories: Story[]): Story[] {
  if (stories.length <= 1) return stories;
  const byScore = [...stories].sort(
    (a, b) => b.score - a.score || b.publishedAt.localeCompare(a.publishedAt),
  );

  const opener = byScore.find((s) => s.image.kind !== "none") ?? byScore[0];
  const queues = new Map<CategoryId, Story[]>();
  for (const s of byScore) {
    if (s === opener) continue;
    const q = queues.get(s.category) ?? [];
    q.push(s);
    queues.set(s.category, q);
  }

  const ordered: Story[] = [opener];
  let previous: CategoryId = opener.category;
  let remaining = stories.length - 1;

  while (remaining > 0) {
    // Among categories other than the previous one, take from the fullest
    // queue (ties go to the higher-scoring story). That keeps large categories
    // from piling up at the end, where they would be forced to sit together.
    let best: CategoryId | null = null;
    for (const [category, q] of queues) {
      if (q.length === 0 || category === previous) continue;
      if (best === null) {
        best = category;
        continue;
      }
      const bq = queues.get(best)!;
      if (q.length > bq.length || (q.length === bq.length && q[0].score > bq[0].score)) {
        best = category;
      }
    }
    // Only the previous category has stories left: adjacency is unavoidable.
    best ??= previous;
    const next = queues.get(best)!.shift()!;
    ordered.push(next);
    previous = next.category;
    remaining--;
  }
  return ordered;
}
