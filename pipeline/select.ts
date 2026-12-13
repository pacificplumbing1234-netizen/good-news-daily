import { CATEGORY_IDS, type CategoryId, type Story } from "../lib/types";
import type { Triaged } from "./triage";

/** The most stories in a published edition (a rich day). */
export const EDITION_SIZE = 36;
/**
 * The fewest. Blake, 2026-12-12: "a minimum of 30 stories per day", on every
 * day. Most of this file exists to reach it without filling the day with one
 * thing: the reserve of earlier days' unused stories (run.ts), room for a story
 * type to pass its usual share, and, last, runner-up stories (RUNNER_UP_SCORE).
 * If a morning still comes up short, the timer starts a top-up later in the day
 * (`--append` in run.ts), which adds to the edition as more news arrives.
 */
export const MIN_EDITION = 30;
/**
 * Friday's and Saturday's editions stop a little short of a full one. They are
 * built from weekday news and are followed by Sunday's and Monday's, which are
 * built from weekend news and run short (21 stories by mid-morning on Sunday
 * 2026-12-13). What these two days do not run waits in the reserve for those.
 */
export const WEEKEND_SAVING_SIZE = 32;

/** The most stories the edition of this date (YYYY-MM-DD) may have. */
export function editionSizeFor(date: string): number {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 5 || day === 6 ? WEEKEND_SAVING_SIZE : EDITION_SIZE;
}
/** Cards written for each place to fill, so the card writer can reject some. */
const OVERSELECT = 1.35;

export const MAX_PER_SOURCE = 4;
/**
 * A publisher's allowance for stories that can only ever be two sentences:
 * its feed gives a short teaser and its site turns AI readers away, so the
 * page cannot be read (pipeline/page.ts). Phys.org and Medical Xpress were 20
 * of the first 113 stories. They are still welcome, two each on a normal day,
 * and the limit lifts with the others when a day is short.
 */
export const MAX_SHORT_ONLY_PER_SOURCE = 2;
export const RELAXED_MAX_PER_SOURCE = 6;
const LAST_RESORT_PER_SOURCE = 8;

/**
 * No story type has more than about a fifth of a full edition: 8 of 36. On a
 * thin day a type may pass that (see the rungs in `finalCut`), because most of
 * what clears the bar on any day is Discovery (27 of 44 on 2026-12-12) and on a
 * weekend the other types can be down to one or two stories each.
 */
export const MAX_CATEGORY_SHARE = 0.22;
export const FINAL_CATEGORY_CAP = Math.round(EDITION_SIZE * MAX_CATEGORY_SHARE);
export const THIN_DAY_CATEGORY_CAP = 14;
export const LAST_RESORT_CATEGORY_CAP = 18;
/**
 * Two types keep a smaller cap whatever the day: feel-good items and everyday
 * findings are easy to have too many of. Until 2026-12-12 animals, learning and
 * community were capped too, because Blake picked them least when he marked 200
 * stories. He then said other readers have other tastes, so they now have the
 * same room as everything else.
 */
export const CATEGORY_CAPS: Partial<Record<CategoryId, number>> = {
  kindness: 3,
  wellbeing: 4,
};
export const MIN_PER_CATEGORY = 2;

/**
 * At most two stories on one subject in an edition: two about space, two about
 * electric cars, two cancer trials (subjects come from pipeline/topics.ts). A
 * third only as the very last resort to reach MIN_EDITION.
 */
export const MAX_PER_TOPIC = 2;
export const LAST_RESORT_PER_TOPIC = 3;

/**
 * The triage prompt gives 5 to "real good news with some scale, but ordinary:
 * it runs only on a slow day". Those are the runner-ups. They are used only
 * when stories that scored 6 or more cannot fill MIN_EDITION.
 */
export const RUNNER_UP_SCORE = 5;

/** What is already in the edition, when adding to one (`--append`). One entry per story. */
export interface Seed {
  categories: CategoryId[];
  topics: string[];
  sources: string[];
}

export interface CutOptions {
  seed?: Seed;
  /** places left before the edition is full (EDITION_SIZE on a fresh day) */
  room?: number;
  /** places left before the edition reaches its minimum (MIN_EDITION on a fresh day) */
  need?: number;
  /**
   * Ids of stories that can only be told in two sentences (short feed text and
   * a page that may not be read). At the same score, a story that can be told
   * in full goes first.
   */
  shortOnly?: ReadonlySet<string>;
  /**
   * finalCut only: ids of written cards with no usable photo (neither the
   * feed's, nor the page's, nor a stock one). Blake, 2026-12-13: "prioritize
   * having access to photos for each story". Such a card never takes a place
   * on a normal day; it can still fill a short one (the "no photo" rung).
   */
  photoless?: ReadonlySet<string>;
}

function tally<K>(keys: K[] = []): Map<K, number> {
  const m = new Map<K, number>();
  for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
  return m;
}

const typeCap = (category: CategoryId, cap: number) => Math.min(CATEGORY_CAPS[category] ?? Infinity, cap);

export interface SelectCounts {
  /** stories that scored 6 or more */
  candidates: number;
  /** stories that scored exactly 5 */
  runnerUps: number;
  selected: number;
  toppedUp: number;
  relaxedSourceCap: boolean;
  /** a type was let past its usual room because the day was thin */
  thinDay: boolean;
  /** runner-up stories sent to the card writer because the day was thin */
  runnerUpsPicked: number;
  /** candidates passed over because their subject was already full */
  topicCapped: number;
  perCategory: Record<string, number>;
  perSource: Record<string, number>;
}

/**
 * Which stories go to the card writer: more than the edition needs, because
 * the writer rejects some. Per-source caps count by publisher name, so the
 * ScienceDaily feeds share one allowance.
 */
export function select(
  triaged: Triaged[],
  /** item id -> subject label, from pipeline/topics.ts (optional) */
  topicOf: Map<string, string> = new Map(),
  opts: CutOptions = {},
): { picked: Triaged[]; counts: SelectCounts } {
  const room = Math.max(0, opts.room ?? EDITION_SIZE);
  const need = Math.max(0, opts.need ?? MIN_EDITION);
  const shortOnly = opts.shortOnly ?? new Set<string>();
  const isShort = (t: Triaged) => Number(shortOnly.has(t.item.id));
  // The feed's own photo is the one sign of a photo known this early (the page's
  // is looked for after the cards are written).
  const noFeedPhoto = (t: Triaged) => Number(!t.item.imageUrl);
  // Strongest first; at the same score, one that can be told in full, then one
  // that comes with a photo; then the newest.
  const byStrength = (a: Triaged, b: Triaged) =>
    b.score - a.score ||
    isShort(a) - isShort(b) ||
    noFeedPhoto(a) - noFeedPhoto(b) ||
    (b.item.publishedAt ?? "").localeCompare(a.item.publishedAt ?? "");
  const candidates = triaged.filter((t) => t.keep && t.score >= 6).sort(byStrength);
  const runnerUps = triaged.filter((t) => !t.keep && t.score === RUNNER_UP_SCORE).sort(byStrength);

  const picked: Triaged[] = [];
  const pickedIds = new Set<string>();
  const perSource = tally(opts.seed?.sources);
  const perCategory = tally(opts.seed?.categories);
  const perTopic = tally(opts.seed?.topics);
  const topicCappedIds = new Set<string>();

  const take = (t: Triaged) => {
    picked.push(t);
    pickedIds.add(t.item.id);
    const topic = topicOf.get(t.item.id);
    if (topic) perTopic.set(topic, (perTopic.get(topic) ?? 0) + 1);
    perSource.set(t.item.sourceName, (perSource.get(t.item.sourceName) ?? 0) + 1);
    perCategory.set(t.category, (perCategory.get(t.category) ?? 0) + 1);
  };

  /** One pass over a list under one set of limits. Returns how many it took. */
  const pass = (
    list: Triaged[],
    limits: { source: number; type: number; topic: number; stopAt: number; shortSource?: number },
  ): number => {
    let took = 0;
    for (const t of list) {
      if (picked.length >= limits.stopAt) break;
      if (pickedIds.has(t.item.id)) continue;
      const sourceCap = shortOnly.has(t.item.id) ? Math.min(limits.source, limits.shortSource ?? limits.source) : limits.source;
      if ((perSource.get(t.item.sourceName) ?? 0) >= sourceCap) continue;
      if ((perCategory.get(t.category) ?? 0) >= typeCap(t.category, limits.type)) continue;
      const topic = topicOf.get(t.item.id);
      if (topic && (perTopic.get(topic) ?? 0) >= limits.topic) {
        topicCappedIds.add(t.item.id);
        continue;
      }
      take(t);
      took++;
    }
    return took;
  };

  // Limits before the cards are written sit a little above the published ones.
  const usual = { type: FINAL_CATEGORY_CAP + 2, topic: MAX_PER_TOPIC + 1 };
  const full = Math.ceil(room * OVERSELECT);
  const enough = need > 0 ? Math.ceil(need * OVERSELECT) + 2 : 0;

  // 1. The strongest, under the usual limits.
  pass(candidates, { source: MAX_PER_SOURCE, shortSource: MAX_SHORT_ONLY_PER_SOURCE, ...usual, stopAt: full });

  // 2. Top up each type to a minimum of 2 when strong candidates exist.
  let toppedUp = 0;
  for (const category of CATEGORY_IDS) {
    for (const t of candidates) {
      if ((perCategory.get(category) ?? 0) >= MIN_PER_CATEGORY) break;
      if (picked.length >= full + 5) break;
      if (t.category !== category || pickedIds.has(t.item.id)) continue;
      if ((perSource.get(t.item.sourceName) ?? 0) >= RELAXED_MAX_PER_SOURCE) continue;
      const topic = topicOf.get(t.item.id);
      if (topic && (perTopic.get(topic) ?? 0) >= usual.topic) continue;
      take(t);
      toppedUp++;
    }
  }

  // Short of the minimum (plus room for the writer to reject a few): loosen
  // one thing at a time, in the order that costs the least.
  // 3. More from one publisher.
  const relaxedSourceCap =
    picked.length < enough && pass(candidates, { source: RELAXED_MAX_PER_SOURCE, ...usual, stopAt: enough }) > 0;
  // 4. A story type past its usual share.
  const thinDay =
    picked.length < enough &&
    pass(candidates, {
      source: RELAXED_MAX_PER_SOURCE,
      type: THIN_DAY_CATEGORY_CAP + 2,
      topic: usual.topic,
      stopAt: enough,
    }) > 0;
  // 5. Runner-up stories, under the usual limits, then with a type past its share.
  let runnerUpsPicked = 0;
  if (picked.length < enough) {
    runnerUpsPicked += pass(runnerUps, { source: RELAXED_MAX_PER_SOURCE, ...usual, stopAt: enough });
  }
  if (picked.length < enough) {
    runnerUpsPicked += pass(runnerUps, {
      source: RELAXED_MAX_PER_SOURCE,
      type: THIN_DAY_CATEGORY_CAP + 2,
      topic: usual.topic,
      stopAt: enough,
    });
  }
  // 6. Last resort: anything that scored 5 or more, with every limit at its loosest.
  if (picked.length < enough) {
    const loosest = {
      source: LAST_RESORT_PER_SOURCE,
      type: LAST_RESORT_CATEGORY_CAP + 2,
      topic: LAST_RESORT_PER_TOPIC + 1,
      stopAt: enough,
    };
    pass(candidates, loosest);
    runnerUpsPicked += pass(runnerUps, loosest);
  }

  return {
    picked,
    counts: {
      candidates: candidates.length,
      runnerUps: runnerUps.length,
      selected: picked.length,
      toppedUp,
      relaxedSourceCap,
      thinDay,
      runnerUpsPicked,
      topicCapped: topicCappedIds.size,
      perCategory: Object.fromEntries(perCategory),
      perSource: Object.fromEntries(perSource),
    },
  };
}

/** The rungs of `finalCut`, in order. Each one loosens a single thing. */
const RUNGS = [
  { name: "usual", minScore: 6, type: FINAL_CATEGORY_CAP, topic: MAX_PER_TOPIC, fill: "room" },
  // Strong stories with no photo, held out of "usual", come back first when the day is short.
  { name: "no photo", minScore: 6, type: FINAL_CATEGORY_CAP, topic: MAX_PER_TOPIC, fill: "need" },
  { name: "type past its share", minScore: 6, type: THIN_DAY_CATEGORY_CAP, topic: MAX_PER_TOPIC, fill: "need" },
  { name: "runner-up", minScore: RUNNER_UP_SCORE, type: FINAL_CATEGORY_CAP, topic: MAX_PER_TOPIC, fill: "need" },
  { name: "runner-up, type past its share", minScore: RUNNER_UP_SCORE, type: THIN_DAY_CATEGORY_CAP, topic: MAX_PER_TOPIC, fill: "need" },
  { name: "last resort", minScore: RUNNER_UP_SCORE, type: LAST_RESORT_CATEGORY_CAP, topic: LAST_RESORT_PER_TOPIC, fill: "need" },
] as const;

/**
 * The cut from written cards to the published edition. Pass the cards
 * strongest first.
 *
 * The first rung is the edition as it should be: stories that scored 6 or more
 * and have a photo, no type over its share, no subject more than twice, up to
 * the day's size. If that leaves the edition under MIN_EDITION, each later rung
 * loosens one thing and fills only as far as the minimum: strong stories with
 * no photo, then a type past its share, then runner-up stories, then both,
 * then a third story on a subject.
 *
 * What is left over is not thrown away: the caller banks the stories that
 * scored 6 or more for a thinner day (data/reserve.json).
 */
export function finalCut<T extends { triaged: Triaged; category: CategoryId }>(
  strongestFirst: T[],
  topicOf: Map<string, string> = new Map(),
  opts: CutOptions = {},
): { kept: T[]; rungs: Record<string, number>; left: number } {
  const room = Math.max(0, opts.room ?? EDITION_SIZE);
  const need = Math.min(room, Math.max(0, opts.need ?? MIN_EDITION));
  const kept: T[] = [];
  const keptIds = new Set<string>();
  const perCategory = tally(opts.seed?.categories);
  const perTopic = tally(opts.seed?.topics);
  const rungs: Record<string, number> = {};
  const photoless = opts.photoless ?? new Set<string>();

  for (const rung of RUNGS) {
    const stopAt = rung.fill === "room" ? room : need;
    let took = 0;
    for (const e of strongestFirst) {
      if (kept.length >= stopAt) break;
      const id = e.triaged.item.id;
      if (keptIds.has(id) || e.triaged.score < rung.minScore) continue;
      if (rung.name === "usual" && photoless.has(id)) continue;
      if ((perCategory.get(e.category) ?? 0) >= typeCap(e.category, rung.type)) continue;
      const topic = topicOf.get(id);
      if (topic && (perTopic.get(topic) ?? 0) >= rung.topic) continue;
      kept.push(e);
      keptIds.add(id);
      took++;
      perCategory.set(e.category, (perCategory.get(e.category) ?? 0) + 1);
      if (topic) perTopic.set(topic, (perTopic.get(topic) ?? 0) + 1);
    }
    if (took > 0) rungs[rung.name] = took;
  }
  return { kept, rungs, left: strongestFirst.length - kept.length };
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
