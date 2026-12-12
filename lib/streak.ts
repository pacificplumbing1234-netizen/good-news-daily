// The reading streak, kept only in this browser (no account, nothing sent).
//
// A day counts once the reader has read their daily goal of stories (3, 5 or
// 10, set in Settings; 5 by default) from the current edition, or reached its
// end screen. Days are the reader's own calendar days. The streak is the run
// of counted days ending today, or ending yesterday when today is not counted
// yet (it is still alive until midnight).
//
// Streak freezes: a missed day does not end the run while the reader holds a
// freeze. Each missed day uses one. Everyone starts with one, earns another for
// every EARN_EVERY days read, and can hold MAX_FREEZES. A frozen day bridges
// the run but is not counted in its length. If a gap is longer than the
// freezes held, the streak ends and the freezes are kept.
//
// A reader who is out of freezes can earn one at once by sending the app to
// INVITES_PER_FREEZE friends (counted when the share sheet completes; with no
// server there is no way to know the friend opened it). Earned on the day they
// come back after a miss, it also restores the streak that miss just ended.

import { useMemo, useSyncExternalStore } from "react";
import { addDays, createLocalStore, localDay } from "./local";

/** Days kept for the calendar. The lifetime count lives in `total`. */
const MAX_DAYS = 400;

export const MAX_FREEZES = 2;
/** Days read to earn the next freeze. */
export const EARN_EVERY = 7;
const START_FREEZES = 1;
/** Friends to send the app to for one freeze. */
export const INVITES_PER_FREEZE = 2;

interface StreakData {
  /** counted days, YYYY-MM-DD, ascending, unique */
  days: string[];
  best: number;
  /** all counted days, ever */
  total: number;
  /** all stories read, ever */
  stories: number;
  /** missed days a freeze covered, YYYY-MM-DD, ascending, unique */
  frozen: string[];
  /** freezes held, 0 to MAX_FREEZES */
  freezes: number;
  /** days read toward the next freeze, 0 to EARN_EVERY - 1 */
  toward: number;
  /** invitations sent toward the next freeze, 0 to INVITES_PER_FREEZE - 1 */
  invites: number;
  /** all invitations sent, ever (for the milestone badges) */
  invited: number;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parse(raw: string | null): StreakData {
  const empty: StreakData = {
    days: [],
    best: 0,
    total: 0,
    stories: 0,
    frozen: [],
    freezes: START_FREEZES,
    toward: 0,
    invites: 0,
    invited: 0,
  };
  if (!raw) return empty;
  try {
    const p = JSON.parse(raw) as Partial<StreakData>;
    const days = Array.isArray(p.days)
      ? [...new Set(p.days.filter((d): d is string => typeof d === "string" && DAY_RE.test(d)))].sort()
      : [];
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    const counted = new Set(days);
    const frozen = Array.isArray(p.frozen)
      ? [
          ...new Set(
            p.frozen.filter((d): d is string => typeof d === "string" && DAY_RE.test(d) && !counted.has(d)),
          ),
        ].sort()
      : [];
    return {
      days,
      best: num(p.best),
      total: Math.max(num(p.total), days.length),
      stories: num(p.stories),
      frozen,
      // Readers from before freezes existed start with one, like everyone else.
      freezes: typeof p.freezes === "number" ? Math.min(MAX_FREEZES, num(p.freezes)) : START_FREEZES,
      toward: Math.min(EARN_EVERY - 1, num(p.toward)),
      invites: Math.min(INVITES_PER_FREEZE - 1, num(p.invites)),
      invited: Math.max(num(p.invited), num(p.invites)),
    };
  } catch {
    return empty;
  }
}

const store = createLocalStore<StreakData>("gnd:streak", parse);

/**
 * Days read in the run that ends on `end`. Frozen days keep the run going
 * but are not counted. Zero when `end` is neither read nor frozen.
 */
function runEndingOn(days: ReadonlySet<string>, frozen: ReadonlySet<string>, end: string): number {
  let n = 0;
  let day = end;
  for (;;) {
    if (days.has(day)) n++;
    else if (!frozen.has(day)) break;
    day = addDays(day, -1);
  }
  return n;
}

/**
 * Spend freezes on the days missed since the reader was last here, when there
 * are enough to bridge the whole gap up to yesterday. Returns the same object
 * when nothing changes.
 */
function settle(data: StreakData, today: string): StreakData {
  if (data.freezes <= 0 || data.days.length === 0) return data;
  const last = [...data.days, ...data.frozen].filter((d) => d < today).sort().pop();
  if (!last) return data;
  const missed: string[] = [];
  for (let day = addDays(last, 1); day < today; day = addDays(day, 1)) {
    missed.push(day);
    if (missed.length > data.freezes) return data; // too long a gap: the streak ends
  }
  if (missed.length === 0) return data;
  return {
    ...data,
    frozen: [...data.frozen, ...missed].sort().slice(-MAX_DAYS),
    freezes: data.freezes - missed.length,
  };
}

/**
 * A run that a missed day has just ended, and that one more freeze would bring
 * back today. Null when nothing was lost, or the gap is too long to bridge.
 */
function repairable(data: StreakData, today: string): { days: number } | null {
  if (data.days.length === 0) return null;
  const last = [...data.days, ...data.frozen].filter((d) => d < today).sort().pop();
  if (!last) return null;
  let gap = 0;
  for (let day = addDays(last, 1); day < today; day = addDays(day, 1)) {
    if (++gap > MAX_FREEZES) return null;
  }
  if (gap === 0 || gap - data.freezes !== 1) return null;
  const days = runEndingOn(new Set(data.days), new Set(data.frozen), last);
  return days > 0 ? { days } : null;
}

export interface Streak {
  current: number;
  doneToday: boolean;
  best: number;
  total: number;
  stories: number;
  /** counted days, for the calendar */
  days: ReadonlySet<string>;
  /** days a freeze covered, for the calendar */
  frozen: ReadonlySet<string>;
  /** freezes held right now */
  freezes: number;
  /** days of reading until the next freeze, or null when holding the most allowed */
  nextFreezeIn: number | null;
  /** missed days just before today that a freeze covered (0 when none) */
  justFrozen: number;
  /** invitations sent toward a freeze */
  invites: number;
  /** all invitations sent, ever */
  invited: number;
  /** a streak a miss just ended, which one more freeze would restore today */
  repair: { days: number } | null;
  today: string;
}

export function viewStreak(stored: StreakData, today: string = localDay()): Streak {
  // Shown as if settled, so a saved streak never flashes as lost on arrival.
  const data = settle(stored, today);
  const days = new Set(data.days);
  const frozen = new Set(data.frozen);
  const doneToday = days.has(today);
  const yesterday = addDays(today, -1);
  const current = runEndingOn(days, frozen, doneToday ? today : yesterday);
  let justFrozen = 0;
  for (let day = yesterday; frozen.has(day); day = addDays(day, -1)) justFrozen++;
  return {
    current,
    doneToday,
    best: Math.max(data.best, current),
    total: data.total,
    stories: data.stories,
    days,
    frozen,
    freezes: data.freezes,
    nextFreezeIn: data.freezes >= MAX_FREEZES ? null : EARN_EVERY - data.toward,
    justFrozen,
    invites: data.invites,
    invited: data.invited,
    repair: repairable(data, today),
    today,
  };
}

/**
 * Save any freezes spent on missed days. Returns how many were used just now,
 * and the streak they protected (0 freezes when nothing changed).
 */
export function settleStreak(now: Date = new Date()): { used: number; streak: number } {
  const stored = store.get();
  const today = localDay(now);
  const settled = settle(stored, today);
  if (settled === stored) return { used: 0, streak: 0 };
  store.set(settled);
  return { used: stored.freezes - settled.freezes, streak: viewStreak(settled, today).current };
}

/** Count today. Safe to call repeatedly; returns true only when this call counted it. */
export function recordDay(now: Date = new Date()): boolean {
  const today = localDay(now);
  const data = settle(store.get(), today);
  const before = viewStreak(data, today);
  if (before.doneToday) return false;
  // Every EARN_EVERY days read earns a freeze, up to MAX_FREEZES.
  let { freezes, toward } = data;
  if (freezes < MAX_FREEZES) {
    toward += 1;
    if (toward >= EARN_EVERY) {
      freezes += 1;
      toward = 0;
    }
  } else {
    toward = 0;
  }
  store.set({
    ...data,
    days: [...data.days, today].sort().slice(-MAX_DAYS),
    best: Math.max(data.best, before.current + 1),
    total: data.total + 1,
    freezes,
    toward,
  });
  return true;
}

/**
 * The reader sent the app to a friend. Every INVITES_PER_FREEZE sends earn a
 * freeze (when there is room for one), which at once covers a day just missed.
 * Returns whether this send earned it, and the streak now standing.
 */
export function recordInvite(now: Date = new Date()): { granted: boolean; streak: number } {
  const data = store.get();
  const invited = data.invited + 1;
  // Holding the most freezes allowed: the send still counts toward the badges.
  if (data.freezes >= MAX_FREEZES) {
    store.set({ ...data, invited });
    return { granted: false, streak: 0 };
  }
  const invites = data.invites + 1;
  if (invites < INVITES_PER_FREEZE) {
    store.set({ ...data, invites, invited });
    return { granted: false, streak: 0 };
  }
  const today = localDay(now);
  const next = settle({ ...data, invites: 0, invited, freezes: data.freezes + 1 }, today);
  store.set(next);
  return { granted: true, streak: viewStreak(next, today).current };
}

/** The streak length right now (outside React). */
export function currentStreak(): number {
  return viewStreak(store.get()).current;
}

/** The days this reader has counted, as kept for the calendar. */
export function countedDays(): ReadonlySet<string> {
  return new Set(store.get().days);
}

/** One more story read (lifetime count for the Streak tab). */
export function addStoryRead(): void {
  const data = store.get();
  store.set({ ...data, stories: data.stories + 1 });
}

/** The streak as of now, or null before the page has hydrated (the server cannot see it). */
export function useStreak(): Streak | null {
  const data = useSyncExternalStore<StreakData | null>(store.subscribe, store.get, () => null);
  // Recomputed when the data changes. The date is read at that moment; a page
  // left open past midnight catches up on the next change.
  return useMemo(() => (data ? viewStreak(data) : null), [data]);
}

// Today's progress toward the goal, from the feed's reading progress. Not
// stored: the feed stays mounted behind the other tabs and keeps it current.
export interface GoalProgress {
  seen: number;
  goal: number;
}

let goalProgress: GoalProgress = { seen: 0, goal: 0 };
const goalListeners = new Set<() => void>();

export function setGoalProgress(seen: number, goal: number): void {
  if (seen === goalProgress.seen && goal === goalProgress.goal) return;
  goalProgress = { seen, goal };
  goalListeners.forEach((l) => l());
}

const SERVER_GOAL: GoalProgress = { seen: 0, goal: 0 };

export function useGoalProgress(): GoalProgress {
  return useSyncExternalStore(
    (l) => {
      goalListeners.add(l);
      return () => goalListeners.delete(l);
    },
    () => goalProgress,
    () => SERVER_GOAL,
  );
}

// The day the Streak tab last celebrated, so the celebration plays once per
// earned day and the tab can show a dot until then.
const celebrated = createLocalStore<string>("gnd:celebrated", (raw) => {
  try {
    const v = JSON.parse(raw ?? '""') as unknown;
    return typeof v === "string" ? v : "";
  } catch {
    return "";
  }
});

export function useCelebratedDay(): string | null {
  return useSyncExternalStore<string | null>(celebrated.subscribe, celebrated.get, () => null);
}

export function markCelebrated(day: string): void {
  celebrated.set(day);
}

// Milestone badges the reader has already seen as earned, so a badge pops
// once, the first time the Streak tab shows it earned.
const seenBadges = createLocalStore<string[]>("gnd:badges", (raw) => {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
});

export function getSeenBadges(): string[] {
  return seenBadges.get();
}

export function markBadgesSeen(keys: string[]): void {
  const have = seenBadges.get();
  const add = keys.filter((k) => !have.includes(k));
  if (add.length > 0) seenBadges.set([...have, ...add]);
}

/** Words for a streak length worth celebrating more than usual. */
export function milestoneTitle(n: number): string | null {
  switch (n) {
    case 1:
      return "Your streak has started!";
    case 3:
      return "3 days in a row!";
    case 7:
      return "One week streak!";
    case 14:
      return "Two weeks strong!";
    case 30:
      return "A whole month of good news!";
    case 50:
      return "50 days of good news!";
    case 100:
      return "100 day streak!";
    case 200:
      return "200 days. Incredible.";
    case 365:
      return "One full year of good news!";
    default:
      return null;
  }
}

export interface CalendarDay {
  day: string;
  /** day of the month */
  n: number;
  done: boolean;
  /** a freeze covered this missed day */
  frozen: boolean;
  isToday: boolean;
  isFuture: boolean;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** This month as calendar rows (Sunday first). Blank cells are null. */
export function monthCalendar(streak: Streak): { title: string; weeks: (CalendarDay | null)[][] } {
  const [y, m] = streak.today.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (CalendarDay | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (let d = 1; d <= daysInMonth; d++) {
    const day = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({
      day,
      n: d,
      done: streak.days.has(day),
      frozen: streak.frozen.has(day),
      isToday: day === streak.today,
      isFuture: day > streak.today,
    });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (CalendarDay | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return { title: `${MONTH_NAMES[m - 1]} ${y}`, weeks };
}
