// "Your week in good news": the weekly recap on the Streak tab, worked out on
// this device from the reading journal (lib/journal.ts), the streak and the
// saved stories. Nothing is sent anywhere.
//
// A week runs Sunday to Saturday, like the Streak tab's calendar. Its recap is
// ready from the Sunday after and stays until the next one replaces it. The
// week in progress can be previewed ("Sneak peek") when no finished week has
// anything in it yet.
//
// Tone: only ever encouraging. A light week is described as warmly as a heavy
// one, and nothing is compared against a target.

import { useSyncExternalStore } from "react";
import { CATEGORIES } from "./categories";
import { formatShortDay } from "./format";
import { getJournal, subscribeJournal, type Journal } from "./journal";
import { addDays, createLocalStore, localDay } from "./local";
import type { SavedEntry } from "./saved";
import type { Streak } from "./streak";
import { CATEGORY_IDS, type CategoryId } from "./types";

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

export interface Persona {
  /** the story type it comes from, or "all" for a reader of everything */
  id: CategoryId | "all";
  name: string;
  line: string;
}

const PERSONAS: Record<CategoryId, { name: string; line: string }> = {
  health: { name: "The Healer", line: "Breakthroughs that help people live longer were your kind of news." },
  science: { name: "The Explorer", line: "You followed the discoveries, wherever they led." },
  planet: { name: "The Naturalist", line: "Nature coming back was your kind of news." },
  energy: { name: "The Spark", line: "Clean power is what lit you up." },
  progress: { name: "The Optimist", line: "You kept an eye on the big picture getting better." },
  community: { name: "The Neighbor", line: "People fixing things together caught your eye." },
  wellbeing: { name: "The Calm One", line: "You read up on living well." },
  kindness: { name: "The Big Heart", line: "Stories of kindness found you." },
  animals: { name: "The Animal Whisperer", line: "Creatures great and small had your attention." },
  learning: { name: "The Scholar", line: "Culture and learning pulled you in." },
  women: { name: "The Champion", line: "You cheered for women and girls getting ahead." },
  poverty: { name: "The Builder", line: "You followed lives being lifted." },
};

const ALL_ROUNDER: Persona = {
  id: "all",
  name: "The All-Rounder",
  line: "A little of everything. No one kind of good news could hold you.",
};

export interface RecapDay {
  day: string;
  letter: string;
  /** read at least one story, or counted for the streak */
  read: boolean;
  /** a streak freeze covered it */
  frozen: boolean;
  isToday: boolean;
  isFuture: boolean;
}

export interface Recap {
  /** the Sunday the week starts on */
  start: string;
  /** "Dec 6 to Dec 12" */
  label: string;
  /** the week is still running */
  partial: boolean;
  stories: number;
  /** whole minutes spent reading */
  minutes: number;
  days: RecapDay[];
  daysRead: number;
  /** days of the week that have happened so far (7 for a finished week) */
  daysSoFar: number;
  /** the streak as it stands now */
  streak: number;
  /** story types read, most first */
  types: { id: CategoryId; n: number }[];
  persona: Persona | null;
  /** country codes, most stories first */
  countries: string[];
  bigNumber: { value: string; label: string; big: boolean } | null;
  hour: { hour: number; clock: string; ampm: string; name: string; line: string } | null;
  saved: number;
}

/** The Sunday on or before `day`. */
export function weekStart(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return addDays(day, -new Date(Date.UTC(y, m - 1, d)).getUTCDay());
}

function hourName(hour: number): { name: string; line: string } {
  if (hour >= 5 && hour < 9) return { name: "Sunrise reader", line: "Good news before most people are up." };
  if (hour >= 9 && hour < 12) return { name: "Morning reader", line: "A bright start to the day." };
  if (hour >= 12 && hour < 14) return { name: "Lunch break reader", line: "Good news with your lunch." };
  if (hour >= 14 && hour < 18) return { name: "Afternoon reader", line: "A lift for the afternoon." };
  if (hour >= 18 && hour < 22) return { name: "Evening reader", line: "A good way to wind down." };
  return { name: "Night owl", line: "Good news before bed." };
}

export function buildRecap(
  journal: Journal,
  streak: Streak,
  saved: readonly SavedEntry[],
  start: string,
  today: string = localDay(),
): Recap {
  const end = addDays(start, 6);
  const partial = today <= end;

  const days: RecapDay[] = [];
  const cats = new Map<CategoryId, number>();
  const places = new Map<string, number>();
  const hours = new Map<number, number>();
  let stories = 0;
  let ms = 0;
  let best: { value: string; label: string; size: number } | null = null;

  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    const log = journal[day];
    const count = log?.ids.length ?? 0;
    days.push({
      day,
      letter: DAY_LETTERS[i],
      read: count > 0 || streak.days.has(day),
      frozen: streak.frozen.has(day),
      isToday: day === today,
      isFuture: day > today,
    });
    if (!log) continue;
    stories += count;
    ms += log.ms;
    for (const id of CATEGORY_IDS) {
      const n = log.cats[id];
      if (n) cats.set(id, (cats.get(id) ?? 0) + n);
    }
    for (const [code, n] of Object.entries(log.places)) places.set(code, (places.get(code) ?? 0) + n);
    for (const [h, n] of Object.entries(log.hours)) hours.set(Number(h), (hours.get(Number(h)) ?? 0) + n);
    for (const num of log.nums) if (!best || num.size > best.size) best = num;
  }

  const types = [...cats.entries()].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n);

  // The reader's type for the week: their top story type, unless they read
  // widely enough that no single type stands out.
  let persona: Persona | null = null;
  if (types.length > 0 && stories >= 3) {
    const top = types[0];
    const spread = types.length >= 5 && top.n / stories < 0.25;
    persona = spread ? ALL_ROUNDER : { id: top.id, ...PERSONAS[top.id] };
  }

  // The hour most of the reading happened in (the earliest, on a tie).
  let hour: Recap["hour"] = null;
  const timed = [...hours.values()].reduce((a, b) => a + b, 0);
  if (timed >= 3) {
    const [h] = [...hours.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    hour = { hour: h, clock: String(h % 12 === 0 ? 12 : h % 12), ampm: h < 12 ? "am" : "pm", ...hourName(h) };
  }

  const savedInWeek = saved.filter((e) => {
    const day = localDay(new Date(e.savedAt));
    return day >= start && day <= end;
  }).length;

  return {
    start,
    label: `${formatShortDay(start)} to ${formatShortDay(end)}`,
    partial,
    stories,
    minutes: Math.round(ms / 60_000),
    days,
    daysRead: days.filter((d) => d.read).length,
    daysSoFar: days.filter((d) => !d.isFuture).length,
    streak: streak.current,
    types,
    persona,
    countries: [...places.entries()].sort((a, b) => b[1] - a[1]).map(([code]) => code),
    bigNumber: best ? { value: best.value, label: best.label, big: best.size >= 1000 } : null,
    hour,
    saved: savedInWeek,
  };
}

/** A line under the story count. Always kind, whatever the number. */
export function storiesLine(recap: Recap): string {
  if (recap.minutes >= 2) return `That is about ${recap.minutes} minutes of nothing but good news.`;
  if (recap.stories >= 40) return "You could not get enough of the good stuff.";
  if (recap.stories >= 15) return "That is a lot of good news in one head.";
  if (recap.stories >= 5) return "A steady dose of good news.";
  return "Every one of them good.";
}

export function daysLine(recap: Recap): string {
  if (recap.daysRead >= 7) return "A perfect week.";
  if (recap.partial && recap.daysRead === recap.daysSoFar) return "Not a day missed.";
  if (recap.daysRead >= 5) return "Nearly every day. That is a habit.";
  if (recap.daysRead >= 3) return "A good rhythm.";
  return "Every visit counts.";
}

/** Two to four numbers for the last screen and the share picture. */
export function summaryStats(recap: Recap): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  if (recap.stories > 0) out.push({ value: String(recap.stories), label: recap.stories === 1 ? "story read" : "stories read" });
  if (recap.daysRead > 0) {
    out.push({
      value: recap.partial ? String(recap.daysRead) : `${recap.daysRead} of 7`,
      label: recap.partial ? (recap.daysRead === 1 ? "day so far" : "days so far") : "days",
    });
  }
  if (recap.countries.length >= 2) out.push({ value: String(recap.countries.length), label: "countries" });
  if (recap.streak >= 2) out.push({ value: String(recap.streak), label: "day streak" });
  else if (recap.minutes >= 2) out.push({ value: String(recap.minutes), label: "minutes of good news" });
  else if (recap.saved > 0) out.push({ value: String(recap.saved), label: recap.saved === 1 ? "story saved" : "stories saved" });
  return out.slice(0, 4);
}

/** The color a recap leans on: its top story type's, or the flame's. */
export function recapColors(recap: Recap): { accent: string; deep: string } {
  const id = recap.persona && recap.persona.id !== "all" ? recap.persona.id : recap.types[0]?.id;
  return id ? { accent: CATEGORIES[id].accent, deep: CATEGORIES[id].deep } : { accent: "#ffb14d", deep: "#6e2f0a" };
}

/** A country code as its flag ("BR" to the flag of Brazil). */
export function flagOf(code: string): string {
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

// ---------------------------------------------------------- what to show now

export interface RecapNow {
  /** last week's recap, when there is something in it */
  ready: Recap | null;
  /** ready and not watched yet */
  fresh: boolean;
  /** the week in progress */
  soFar: Recap;
  /** when the week in progress will be ready: "Sunday" or "tomorrow" */
  arrives: string;
}

interface Marks {
  /** week (its Sunday) whose recap was last watched */
  seen: string;
  /** week whose recap was last announced with a toast */
  told: string;
}

const marks = createLocalStore<Marks>("gnd:recap", (raw) => {
  try {
    const p = JSON.parse(raw ?? "{}") as Partial<Marks>;
    return { seen: typeof p.seen === "string" ? p.seen : "", told: typeof p.told === "string" ? p.told : "" };
  } catch {
    return { seen: "", told: "" };
  }
});

export function markRecapSeen(week: string): void {
  const m = marks.get();
  if (m.seen !== week) marks.set({ ...m, seen: week });
}

export function markRecapTold(week: string): void {
  const m = marks.get();
  if (m.told !== week) marks.set({ ...m, told: week });
}

/** The week (its Sunday) whose recap was last watched, or null before hydration. */
export function useRecapSeen(): string | null {
  return useSyncExternalStore<string | null>(marks.subscribe, () => marks.get().seen, () => null);
}

function storiesIn(journal: Journal, start: string): number {
  let n = 0;
  for (let i = 0; i < 7; i++) n += journal[addDays(start, i)]?.ids.length ?? 0;
  return n;
}

/**
 * Last week's recap is ready and has not been watched: the week (its Sunday)
 * it covers, or "" when there is nothing waiting. Cheap enough for the tab bar.
 */
export function recapWaiting(today: string = localDay()): string {
  const last = addDays(weekStart(today), -7);
  if (marks.get().seen === last) return "";
  return storiesIn(getJournal(), last) > 0 ? last : "";
}

/** Whether the recap toast for `week` is still to be shown. */
export function recapUntold(week: string): boolean {
  return marks.get().told !== week;
}

function subscribeWaiting(onChange: () => void): () => void {
  const a = subscribeJournal(onChange);
  const b = marks.subscribe(onChange);
  return () => {
    a();
    b();
  };
}

/** True while a finished week's recap waits to be watched (for the tab's dot). */
export function useRecapWaiting(): boolean {
  return useSyncExternalStore(subscribeWaiting, () => recapWaiting() !== "", () => false);
}

export function recapNow(
  journal: Journal,
  streak: Streak,
  saved: readonly SavedEntry[],
  seen: string,
  today: string = localDay(),
): RecapNow {
  const thisWeek = weekStart(today);
  const lastWeek = addDays(thisWeek, -7);
  const last = storiesIn(journal, lastWeek) > 0 ? buildRecap(journal, streak, saved, lastWeek, today) : null;
  return {
    ready: last,
    fresh: last !== null && seen !== lastWeek,
    soFar: buildRecap(journal, streak, saved, thisWeek, today),
    arrives: addDays(today, 1) === addDays(thisWeek, 7) ? "tomorrow" : "Sunday",
  };
}

// A tap on the "your week is ready" toast asks the Streak tab to play it.
export const PLAY_RECAP_EVENT = "gnd:play-recap";
let playAsked = false;

export function askToPlayRecap(): void {
  playAsked = true;
  window.dispatchEvent(new Event(PLAY_RECAP_EVENT));
}

/** True once after `askToPlayRecap`, for a Streak tab that was not mounted yet. */
export function takePlayRequest(): boolean {
  const asked = playAsked;
  playAsked = false;
  return asked;
}
