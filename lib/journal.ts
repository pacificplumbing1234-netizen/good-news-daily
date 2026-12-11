// The reading journal: what this reader read, day by day, kept only in this
// browser (nothing is sent anywhere). It feeds the weekly recap on the Streak
// tab (lib/recap.ts). A day holds counts rather than a history of pages: how
// many stories of each type, which countries they came from, the hour they
// were read, the most striking numbers in them, and the time spent reading.
// Story ids are kept only so a story is never counted twice.

import { useSyncExternalStore } from "react";
import { keyNumberOf } from "./key-number";
import { addDays, createLocalStore, localDay } from "./local";
import { CATEGORY_IDS, type CategoryId, type Story } from "./types";

/** Enough for last week's recap and the week in progress, with room to spare. */
const KEEP_DAYS = 40;
const MAX_IDS = 150;
const MAX_NUMBERS = 3;

export interface JournalNumber {
  /** as printed: "15 million", "90%" */
  value: string;
  /** what it counts (a short phrase, or the story's headline) */
  label: string;
  /** rough size, for picking the biggest */
  size: number;
}

export interface DayLog {
  /** stories read that day */
  ids: string[];
  cats: Partial<Record<CategoryId, number>>;
  /** country code to stories */
  places: Record<string, number>;
  /** hour of the day (0 to 23) to stories */
  hours: Record<string, number>;
  /** the day's biggest numbers, largest first */
  nums: JournalNumber[];
  /** time spent reading, in milliseconds */
  ms: number;
}

/** Keyed by the reader's own calendar day, YYYY-MM-DD. */
export type Journal = Record<string, DayLog>;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function blank(): DayLog {
  return { ids: [], cats: {}, places: {}, hours: {}, nums: [], ms: 0 };
}

function counts(v: unknown, ok: (key: string) => boolean): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== "object") return out;
  for (const [key, n] of Object.entries(v as Record<string, unknown>)) {
    if (ok(key) && typeof n === "number" && Number.isFinite(n) && n > 0) out[key] = Math.floor(n);
  }
  return out;
}

function parse(raw: string | null): Journal {
  if (!raw) return {};
  try {
    const data = JSON.parse(raw) as Record<string, Partial<DayLog>>;
    const out: Journal = {};
    if (!data || typeof data !== "object") return out;
    for (const [day, log] of Object.entries(data)) {
      if (!DAY_RE.test(day) || !log || typeof log !== "object") continue;
      out[day] = {
        ids: Array.isArray(log.ids) ? log.ids.filter((x): x is string => typeof x === "string") : [],
        cats: counts(log.cats, (k) => (CATEGORY_IDS as readonly string[]).includes(k)),
        places: counts(log.places, (k) => /^[A-Z]{2}$/.test(k)),
        hours: counts(log.hours, (k) => /^\d{1,2}$/.test(k) && Number(k) < 24),
        nums: Array.isArray(log.nums)
          ? log.nums
              .filter(
                (n): n is JournalNumber =>
                  !!n && typeof n.value === "string" && typeof n.label === "string" && typeof n.size === "number",
              )
              .slice(0, MAX_NUMBERS)
          : [],
        ms: typeof log.ms === "number" && log.ms > 0 ? log.ms : 0,
      };
    }
    return out;
  } catch {
    return {};
  }
}

const store = createLocalStore<Journal>("gnd:journal", parse);

/** "15 million" is bigger than "90%": a rough size for ranking printed numbers. */
export function numberSize(value: string): number {
  const m = value.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(thousand|million|billion|trillion)?/i);
  if (!m) return 0;
  const unit = (m[2] ?? "").toLowerCase();
  const times = unit === "thousand" ? 1e3 : unit === "million" ? 1e6 : unit === "billion" ? 1e9 : unit === "trillion" ? 1e12 : 1;
  return Number(m[1]) * times;
}

function withStory(day: DayLog, story: Story, hour: number | null): DayLog {
  const next: DayLog = {
    ...day,
    ids: [...day.ids, story.id].slice(-MAX_IDS),
    cats: { ...day.cats, [story.category]: (day.cats[story.category] ?? 0) + 1 },
  };
  const place = story.location.countryCode;
  if (place && /^[A-Z]{2}$/.test(place)) next.places = { ...day.places, [place]: (day.places[place] ?? 0) + 1 };
  if (hour !== null) next.hours = { ...day.hours, [hour]: (day.hours[hour] ?? 0) + 1 };
  const key = keyNumberOf(story);
  if (key) {
    next.nums = [...day.nums, { value: key.value, label: key.label, size: numberSize(key.value) }]
      .sort((a, b) => b.size - a.size)
      .slice(0, MAX_NUMBERS);
  }
  return next;
}

function prune(journal: Journal, today: string): Journal {
  const oldest = addDays(today, -KEEP_DAYS);
  const out: Journal = {};
  for (const [day, log] of Object.entries(journal)) if (day >= oldest) out[day] = log;
  return out;
}

/**
 * Note stories as read today. A story already in the journal (on any day) is
 * left alone, so this is safe to repeat. `timed` is false for stories read
 * before the journal existed, whose hour is not known.
 */
export function logReads(stories: Story[], timed: boolean, now: Date = new Date()): void {
  if (stories.length === 0) return;
  const journal = store.get();
  const known = new Set<string>();
  for (const log of Object.values(journal)) for (const id of log.ids) known.add(id);
  const fresh = stories.filter((s) => !known.has(s.id));
  if (fresh.length === 0) return;
  const today = localDay(now);
  let day = journal[today] ?? blank();
  for (const story of fresh) day = withStory(day, story, timed ? now.getHours() : null);
  store.set(prune({ ...journal, [today]: day }, today));
}

/** Add to today's reading time. */
export function addReadingTime(ms: number, now: Date = new Date()): void {
  const journal = store.get();
  const today = localDay(now);
  const day = journal[today] ?? blank();
  store.set({ ...journal, [today]: { ...day, ms: day.ms + ms } });
}

export function getJournal(): Journal {
  return store.get();
}

export const subscribeJournal = store.subscribe;

/** The journal, or null before the page has hydrated (the server cannot see it). */
export function useJournal(): Journal | null {
  return useSyncExternalStore<Journal | null>(store.subscribe, store.get, () => null);
}
