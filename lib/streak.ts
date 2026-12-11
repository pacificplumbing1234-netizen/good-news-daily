// The reading streak, kept only in this browser (no account, nothing sent).
//
// A day counts once the reader has read DAILY_GOAL stories of the current
// edition, or reached its end screen. Days are the reader's own calendar days.
// The streak is the run of counted days ending today, or ending yesterday when
// today is not counted yet (it is still alive until midnight).

import { useMemo, useSyncExternalStore } from "react";
import { addDays, createLocalStore, localDay } from "./local";

export const DAILY_GOAL = 5;

/** Days kept for the calendar views. The lifetime count lives in `total`. */
const MAX_DAYS = 400;

interface StreakData {
  /** counted days, YYYY-MM-DD, ascending, unique */
  days: string[];
  best: number;
  /** all counted days, ever */
  total: number;
  /** all stories read, ever */
  stories: number;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parse(raw: string | null): StreakData {
  const empty: StreakData = { days: [], best: 0, total: 0, stories: 0 };
  if (!raw) return empty;
  try {
    const p = JSON.parse(raw) as Partial<StreakData>;
    const days = Array.isArray(p.days)
      ? [...new Set(p.days.filter((d): d is string => typeof d === "string" && DAY_RE.test(d)))].sort()
      : [];
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    return {
      days,
      best: num(p.best),
      total: Math.max(num(p.total), days.length),
      stories: num(p.stories),
    };
  } catch {
    return empty;
  }
}

const store = createLocalStore<StreakData>("gnd:streak", parse);

/** Length of the run of counted days that ends on `end`. */
function runEndingOn(days: ReadonlySet<string>, end: string): number {
  let n = 0;
  let day = end;
  while (days.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

export interface Streak {
  current: number;
  doneToday: boolean;
  best: number;
  total: number;
  stories: number;
  /** counted days, for calendars */
  days: ReadonlySet<string>;
  today: string;
}

export function viewStreak(data: StreakData, today: string = localDay()): Streak {
  const days = new Set(data.days);
  const doneToday = days.has(today);
  const current = doneToday ? runEndingOn(days, today) : runEndingOn(days, addDays(today, -1));
  return {
    current,
    doneToday,
    best: Math.max(data.best, current),
    total: data.total,
    stories: data.stories,
    days,
    today,
  };
}

export interface DayResult {
  /** true when this call counted today (false if it was already counted) */
  extended: boolean;
  current: number;
  previous: number;
  /** the very first counted day on this device */
  first: boolean;
}

/** Count today. Safe to call repeatedly; only the first call each day changes anything. */
export function recordDay(now: Date = new Date()): DayResult {
  const data = store.get();
  const today = localDay(now);
  const before = viewStreak(data, today);
  if (before.doneToday) {
    return { extended: false, current: before.current, previous: before.current, first: false };
  }
  const days = [...data.days, today].sort().slice(-MAX_DAYS);
  const next: StreakData = {
    days,
    best: Math.max(data.best, before.current + 1),
    total: data.total + 1,
    stories: data.stories,
  };
  store.set(next);
  return {
    extended: true,
    current: before.current + 1,
    previous: before.current,
    first: data.total === 0,
  };
}

/** One more story read (lifetime count for the profile page). */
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

// Today's progress toward the goal (0 to 1). Not stored: the feed sets it from
// the edition's reading progress so the streak pill can show a filling ring.
let goal = 0;
const goalListeners = new Set<() => void>();

export function setGoalProgress(value: number): void {
  const v = Math.max(0, Math.min(1, value));
  if (v === goal) return;
  goal = v;
  goalListeners.forEach((l) => l());
}

export function useGoalProgress(): number {
  return useSyncExternalStore(
    (l) => {
      goalListeners.add(l);
      return () => goalListeners.delete(l);
    },
    () => goal,
    () => 0,
  );
}

/** Words for a streak length worth celebrating more than usual. */
export function milestoneTitle(n: number): string | null {
  switch (n) {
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

export interface WeekDay {
  day: string;
  /** "M", "T", ... */
  letter: string;
  done: boolean;
  isToday: boolean;
}

const LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

/** The last seven days, oldest first, ending today. */
export function lastSevenDays(streak: Streak): WeekDay[] {
  const out: WeekDay[] = [];
  for (let i = 6; i >= 0; i--) {
    const day = addDays(streak.today, -i);
    const [y, m, d] = day.split("-").map(Number);
    out.push({
      day,
      letter: LETTERS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()],
      done: streak.days.has(day),
      isToday: i === 0,
    });
  }
  return out;
}
