// The reading streak, kept only in this browser (no account, nothing sent).
//
// A day counts once the reader has read their daily goal of stories (3, 5 or
// 10, set in Settings; 5 by default) from the current edition, or reached its
// end screen. Days are the reader's own calendar days. The streak is the run
// of counted days ending today, or ending yesterday when today is not counted
// yet (it is still alive until midnight).

import { useMemo, useSyncExternalStore } from "react";
import { addDays, createLocalStore, localDay } from "./local";

/** Days kept for the calendar. The lifetime count lives in `total`. */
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
  /** counted days, for the calendar */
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

/** Count today. Safe to call repeatedly; returns true only when this call counted it. */
export function recordDay(now: Date = new Date()): boolean {
  const data = store.get();
  const today = localDay(now);
  const before = viewStreak(data, today);
  if (before.doneToday) return false;
  store.set({
    days: [...data.days, today].sort().slice(-MAX_DAYS),
    best: Math.max(data.best, before.current + 1),
    total: data.total + 1,
    stories: data.stories,
  });
  return true;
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
      isToday: day === streak.today,
      isFuture: day > streak.today,
    });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (CalendarDay | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return { title: `${MONTH_NAMES[m - 1]} ${y}`, weeks };
}
