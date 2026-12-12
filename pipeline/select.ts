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
/** Before the cards are written: a little over the final share, so the writer can reject some. */
export const MAX_PER_CATEGORY = 9;
/**
 * In the published edition no story type has more than about a fifth of a full
 * day: 7 of 32. The number is not scaled down on a thin day. What read as
 * lopsided on 2026-12-12 (14 stories, 7 of them Discovery) was four of those
 * being about space, which the subject cap below handles; cutting Discovery to
 * three would only have made a short day shorter.
 */
export const MAX_CATEGORY_SHARE = 0.22;
/**
 * A thin day. Most days most of what clears the bar is Discovery (27 of 44 on
 * 2026-12-12), and on a weekend the other types can be down to one or two
 * stories each. Holding Discovery to 7 then leaves an edition of 17. So when
 * the edition would be under THIN_DAY stories, a type may go past its share, up
 * to THIN_DAY_CATEGORY_CAP, until the edition reaches THIN_DAY. The subject cap
 * still holds, so the extra Discovery stories are about different things.
 * Types Blake picks least (CATEGORY_CAPS) keep their own smaller caps.
 */
export const THIN_DAY = 24;
export const THIN_DAY_CATEGORY_CAP = 12;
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
/**
 * At most two stories on one subject in an edition: two about space, two about
 * electric cars, two cancer trials (subjects come from pipeline/topics.ts).
 * One more is let through before the cards are written, in case one is dropped.
 */
export const MAX_PER_TOPIC = 2;
export const MAX_PER_TOPIC_BEFORE_WRITING = 3;

function categoryCap(category: CategoryId): number {
  return CATEGORY_CAPS[category] ?? MAX_PER_CATEGORY;
}

export interface SelectCounts {
  candidates: number;
  selected: number;
  toppedUp: number;
  relaxedSourceCap: boolean;
  /** a type was let past its usual room because the day was thin */
  thinDay: boolean;
  /** candidates passed over because their subject was already full */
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
    if (!topic || (perTopic.get(topic) ?? 0) < MAX_PER_TOPIC_BEFORE_WRITING) return false;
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

  const greedy = (sourceCap: number, stopAt: number, thinDay = false) => {
    for (const t of candidates) {
      if (picked.length >= stopAt) break;
      if (pickedIds.has(t.item.id)) continue;
      if ((perSource.get(t.item.sourceName) ?? 0) >= sourceCap) continue;
      // On a thin day a type may go past its usual room (see THIN_DAY), a
      // little over the published cap so the card writer can reject some.
      const cap = thinDay
        ? Math.min(CATEGORY_CAPS[t.category] ?? Infinity, THIN_DAY_CATEGORY_CAP + 2)
        : categoryCap(t.category);
      if ((perCategory.get(t.category) ?? 0) >= cap) continue;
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

  // 4. Still short of a thin day's worth: let a type past its usual room.
  let thinDay = false;
  if (picked.length < THIN_DAY + 6 && candidates.length > picked.length) {
    const before = picked.length;
    greedy(RELAXED_MAX_PER_SOURCE, THIN_DAY + 6, true);
    thinDay = picked.length > before;
  }

  return {
    picked,
    counts: {
      candidates: candidates.length,
      selected: picked.length,
      toppedUp,
      relaxedSourceCap,
      thinDay,
      topicCapped: topicCappedIds.size,
      perCategory: Object.fromEntries(perCategory),
      perSource: Object.fromEntries(perSource),
    },
  };
}

/** The most stories one type may have in the published edition. */
export const FINAL_CATEGORY_CAP = Math.round(EDITION_SIZE * MAX_CATEGORY_SHARE);

/**
 * The cut from written cards to the published edition: the strongest stories,
 * with no story type over its share and no subject more than twice. Pass the
 * cards strongest first. What is left over is not thrown away: the caller banks
 * it for a thinner day (data/reserve.json).
 */
export function finalCut<T extends { triaged: Triaged; category: CategoryId }>(
  strongestFirst: T[],
  topicOf: Map<string, string> = new Map(),
  size: number = EDITION_SIZE,
): { kept: T[]; overCategory: number; overTopic: number; overSize: number; filled: number } {
  const kept: T[] = [];
  const passedOver: T[] = [];
  const perCategory = new Map<CategoryId, number>();
  const perTopic = new Map<string, number>();
  let overCategory = 0;
  let overTopic = 0;
  let overSize = 0;
  for (const e of strongestFirst) {
    if (kept.length >= size) {
      overSize++;
      continue;
    }
    const limit = Math.min(CATEGORY_CAPS[e.category] ?? Infinity, FINAL_CATEGORY_CAP);
    if ((perCategory.get(e.category) ?? 0) >= limit) {
      overCategory++;
      passedOver.push(e);
      continue;
    }
    const topic = topicOf.get(e.triaged.item.id);
    if (topic && (perTopic.get(topic) ?? 0) >= MAX_PER_TOPIC) {
      overTopic++;
      continue;
    }
    kept.push(e);
    perCategory.set(e.category, (perCategory.get(e.category) ?? 0) + 1);
    if (topic) perTopic.set(topic, (perTopic.get(topic) ?? 0) + 1);
  }

  // A thin day: fill toward THIN_DAY with stories held back only by their
  // type's share. Never a third story on one subject.
  let filled = 0;
  const floor = Math.min(THIN_DAY, size);
  for (const e of passedOver) {
    if (kept.length >= floor) break;
    const limit = Math.min(CATEGORY_CAPS[e.category] ?? Infinity, THIN_DAY_CATEGORY_CAP);
    if ((perCategory.get(e.category) ?? 0) >= limit) continue;
    const topic = topicOf.get(e.triaged.item.id);
    if (topic && (perTopic.get(topic) ?? 0) >= MAX_PER_TOPIC) continue;
    kept.push(e);
    filled++;
    overCategory--;
    perCategory.set(e.category, (perCategory.get(e.category) ?? 0) + 1);
    if (topic) perTopic.set(topic, (perTopic.get(topic) ?? 0) + 1);
  }
  return { kept, overCategory, overTopic, overSize, filled };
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
