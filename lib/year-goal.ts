// The yearly goal: how many days of good news a reader wants in their year.
// Kept only in this browser.
//
// Why it is shaped this way (research pass, 2026-12-11):
// - It counts DAYS, not stories. A day counts exactly as the streak counts it,
//   so it cannot be padded by skimming and the reading itself is not measured
//   (counting what people read has been shown to make reading less enjoyable).
// - The choices are RANGES ("200 to 250"): the low end is the goal, the high
//   end a stretch. Range goals bring people back after a slow patch more than
//   a single number does, and none of them is "every day", so days off are
//   built in.
// - A pledge made before January gets a HEAD START: days read between the
//   pledge and New Year count, up to ten. People finish more often when they
//   start with some progress already made, and it gives December a point.
// - Falling short is never shown as a failure. The words are only ever "ahead",
//   "on pace", or how many days a week from here would get there; when even
//   that is out of reach it offers a goal that fits, with no penalty. The goal
//   can be changed or removed at any time.

import { useSyncExternalStore } from "react";
import { addDays, createLocalStore, localDay } from "./local";

export type PlanId = "some" | "most" | "daily";

export const PLANS: { id: PlanId; label: string; low: number; high: number }[] = [
  { id: "some", label: "A couple of days a week", low: 100, high: 150 },
  { id: "most", label: "Most days", low: 200, high: 250 },
  { id: "daily", label: "Nearly every day", low: 300, high: 330 },
];

/** Days read before the year starts that count toward it. */
export const HEAD_START_MAX = 10;
/** A pledge made by this day of January still gets the full year's numbers. */
const FULL_YEAR_UNTIL = "-01-07";

export interface Pledge {
  year: number;
  plan: PlanId;
  /** the goal */
  low: number;
  /** the stretch */
  high: number;
  /** the day it was made, YYYY-MM-DD */
  since: string;
  /** quarters of the goal already celebrated (25, 50, 75, 100) */
  cheered: number[];
}

interface YearData {
  pledges: Record<string, Pledge>;
  /** the year whose New Year invitation was already shown */
  asked: number;
}

const EMPTY: YearData = { pledges: {}, asked: 0 };

const store = createLocalStore<YearData>("gnd:year", (raw) => {
  if (!raw) return EMPTY;
  try {
    const p = JSON.parse(raw) as Partial<YearData>;
    const pledges: Record<string, Pledge> = {};
    for (const [key, v] of Object.entries(p.pledges ?? {})) {
      const plan = PLANS.find((x) => x.id === v?.plan);
      if (!plan || typeof v.year !== "number" || typeof v.low !== "number" || typeof v.high !== "number") continue;
      if (typeof v.since !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v.since)) continue;
      pledges[key] = {
        year: v.year,
        plan: plan.id,
        low: Math.max(1, Math.floor(v.low)),
        high: Math.max(1, Math.floor(v.high)),
        since: v.since,
        cheered: Array.isArray(v.cheered) ? v.cheered.filter((n): n is number => typeof n === "number") : [],
      };
    }
    return { pledges, asked: typeof p.asked === "number" ? p.asked : 0 };
  } catch {
    return EMPTY;
  }
});

const yearOf = (day: string) => Number(day.slice(0, 4));
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const daysIn = (y: number) => (isLeap(y) ? 366 : 365);

/** Whole days from one YYYY-MM-DD to another. */
function between(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * The year a goal is about right now: this year, except in December with no
 * goal running, when it is time to look at the next one.
 */
export function goalYear(data: YearData, today: string = localDay()): number {
  const y = yearOf(today);
  return today.slice(5, 7) === "12" && !data.pledges[y] ? y + 1 : y;
}

const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/**
 * A plan's numbers for a pledge made today. The full year until the first
 * week of January; after that, the same pace over the days that are left.
 */
export function planNumbers(plan: PlanId, year: number, today: string = localDay()): { low: number; high: number } {
  const p = PLANS.find((x) => x.id === plan) ?? PLANS[1];
  if (today <= `${year}${FULL_YEAR_UNTIL}`) return { low: p.low, high: p.high };
  const left = between(today, `${year}-12-31`) + 1;
  const share = Math.max(0, left) / daysIn(year);
  const low = round5(p.low * share);
  return { low, high: Math.max(low + 5, round5(p.high * share)) };
}

/** The plan closest to how this reader has actually been reading (last four weeks). */
export function suggestedPlan(days: ReadonlySet<string>, today: string = localDay()): PlanId {
  let read = 0;
  let span = 0;
  const first = [...days].sort()[0];
  for (let i = 1; i <= 28; i++) {
    const day = addDays(today, -i);
    if (first === undefined || day < first) break; // not a reader yet that far back
    span++;
    if (days.has(day)) read++;
  }
  if (span < 5) return "most";
  const perWeek = (read / span) * 7;
  return perWeek >= 5.5 ? "daily" : perWeek >= 3.5 ? "most" : "some";
}

export function pledge(plan: PlanId, year: number, today: string = localDay()): void {
  const data = store.get();
  const numbers = planNumbers(plan, year, today);
  const before = data.pledges[year];
  store.set({
    ...data,
    pledges: {
      ...data.pledges,
      // Changing the goal keeps the day it began and what was already celebrated.
      [year]: { year, plan, ...numbers, since: before?.since ?? today, cheered: before?.cheered ?? [] },
    },
  });
}

export function removePledge(year: number): void {
  const data = store.get();
  const pledges = { ...data.pledges };
  delete pledges[year];
  store.set({ ...data, pledges });
}

export type Pace = "before" | "reached" | "ahead" | "onpace" | "catchup" | "far";

export interface YearProgress {
  pledge: Pledge;
  /** days counted so far, head start included */
  done: number;
  /** days banked before the year began (0 to HEAD_START_MAX) */
  headStart: number;
  pace: Pace;
  /** days ahead of an even pace (0 when not ahead) */
  ahead: number;
  /** days a week from here that reach the goal (catchup only) */
  perWeek: number;
  /** days until the year starts (before only) */
  startsIn: number;
  /** 0 to 1, toward the goal */
  fraction: number;
}

export function yearProgress(p: Pledge, days: ReadonlySet<string>, today: string = localDay()): YearProgress {
  const first = `${p.year}-01-01`;
  const last = `${p.year}-12-31`;
  // Counting starts with the year, or with the pledge when it was made later.
  const from = p.since > first ? p.since : first;

  let headStart = 0;
  let inYear = 0;
  for (const day of days) {
    if (day >= from && day <= last && day <= today) inYear++;
    else if (p.since < first && day >= p.since && day < first) headStart++;
  }
  headStart = Math.min(HEAD_START_MAX, headStart);
  const done = headStart + inYear;
  const fraction = Math.min(1, done / p.low);
  const base = { pledge: p, done, headStart, ahead: 0, perWeek: 0, startsIn: 0, fraction };

  if (today < first) return { ...base, pace: "before", startsIn: between(today, first) };
  if (done >= p.low) return { ...base, pace: "reached" };

  const span = between(from, last) + 1;
  const elapsed = Math.min(span, between(from, today) + 1);
  // An even pace toward what is left after the head start.
  const expected = headStart + ((p.low - headStart) * elapsed) / span;
  const lead = done - expected;
  if (lead >= 2) return { ...base, pace: "ahead", ahead: Math.floor(lead) };
  if (lead > -2) return { ...base, pace: "onpace" };

  const daysLeft = Math.max(1, between(today, last));
  const perWeek = Math.ceil(((p.low - done) / daysLeft) * 7);
  return perWeek > 6 ? { ...base, pace: "far" } : { ...base, pace: "catchup", perWeek };
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** One kind sentence about where the reader stands. Never the word "behind". */
export function paceLine(pr: YearProgress): string {
  const { pledge: p, done } = pr;
  switch (pr.pace) {
    case "before":
      return pr.headStart > 0
        ? `Starts January 1. Head start: ${days(pr.headStart)} banked.`
        : `Starts January 1. Days you read before then count as a head start, up to ${HEAD_START_MAX}.`;
    case "reached":
      return done >= p.high
        ? `Goal and stretch both reached. ${days(done)} of good news.`
        : `You reached your goal. ${p.high - done} more and you reach your stretch of ${p.high}.`;
    case "ahead":
      return `${days(pr.ahead)} ahead. That is breathing room for a busy week.`;
    case "onpace":
      return `Right on pace: ${done} good-news ${done === 1 ? "day" : "days"} so far.`;
    case "catchup":
      return `About ${pr.perWeek} a week from here gets you to ${p.low}.`;
    case "far":
      return "Years change. Want a goal that fits yours?";
  }
}

/** A few words for the slim line on the Streak tab. */
export function paceShort(pr: YearProgress): string {
  switch (pr.pace) {
    case "before":
      return pr.headStart > 0 ? `Head start: ${pr.headStart}` : "Starts Jan 1";
    case "reached":
      return "Goal reached";
    case "ahead":
      return `${pr.ahead} ahead`;
    case "onpace":
      return "On pace";
    default:
      return "";
  }
}

/**
 * The newest quarter of the goal the reader has just passed and not yet been
 * cheered for (25, 50, 75 or 100), marking it as cheered. Zero when none.
 */
export function takeCheer(today: string = localDay(), counted: ReadonlySet<string>): { quarter: number; done: number; year: number } | null {
  const data = store.get();
  const p = data.pledges[yearOf(today)];
  if (!p) return null;
  const pr = yearProgress(p, counted, today);
  if (pr.pace === "before") return null;
  const passed = [25, 50, 75, 100].filter((q) => pr.done >= (p.low * q) / 100 && !p.cheered.includes(q));
  if (passed.length === 0) return null;
  store.set({ ...data, pledges: { ...data.pledges, [p.year]: { ...p, cheered: [...p.cheered, ...passed] } } });
  return { quarter: passed[passed.length - 1], done: pr.done, year: p.year };
}

/**
 * Whether to invite a pledge now: once, around New Year (December 26 to
 * January 7), for a reader without a goal for that year.
 */
export function takeNewYearAsk(today: string = localDay()): number {
  const data = store.get();
  const md = today.slice(5);
  const year = md >= "12-26" ? yearOf(today) + 1 : md <= "01-07" ? yearOf(today) : 0;
  if (!year || data.pledges[year] || data.asked === year) return 0;
  store.set({ ...data, asked: year });
  return year;
}

// A tap on the New Year invitation asks the Streak tab to open the goal sheet.
export const OPEN_YEAR_EVENT = "gnd:open-year-goal";
let openAsked = false;

export function askOpenYearGoal(): void {
  openAsked = true;
  window.dispatchEvent(new Event(OPEN_YEAR_EVENT));
}

/** True once after `askOpenYearGoal`, for a Streak tab that was not showing yet. */
export function takeOpenYearRequest(): boolean {
  const asked = openAsked;
  openAsked = false;
  return asked;
}

export interface YearGoalState {
  /** the year in view */
  year: number;
  pledge: Pledge | null;
}

/** The goal in view, or null before the page has hydrated. */
export function useYearGoal(): YearGoalState | null {
  const data = useSyncExternalStore<YearData | null>(store.subscribe, store.get, () => null);
  if (!data) return null;
  const year = goalYear(data);
  return { year, pledge: data.pledges[year] ?? null };
}
