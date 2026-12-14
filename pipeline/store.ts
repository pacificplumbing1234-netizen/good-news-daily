import fs from "node:fs";
import path from "node:path";
import type { CategoryId } from "../lib/types";
import type { RawItem } from "./normalize";

export const DATA_DIR = path.join(process.cwd(), "data");
export const EDITIONS_DIR = path.join(DATA_DIR, "editions");
export const REPORTS_DIR = path.join(DATA_DIR, "reports");

export function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n", "utf8");
}

/** Today's date as YYYY-MM-DD in America/Los_Angeles. */
export function pacificDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

// ---- recent editions --------------------------------------------------------

export interface PastEdition {
  date: string;
  affirmation: string;
  headlines: string[];
  /** that day's opening line, when it had one */
  hello: string;
}

/** The last few published editions before `today`, newest first. */
export function loadRecentEditions(today: string, days: number): PastEdition[] {
  let files: string[] = [];
  try {
    files = fs
      .readdirSync(EDITIONS_DIR)
      .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .map((f) => f.replace(/\.json$/, ""))
      .filter((d) => d < today)
      .sort()
      .reverse()
      .slice(0, days);
  } catch {
    return [];
  }
  const out: PastEdition[] = [];
  for (const date of files) {
    const e = readJson<{ affirmation?: string; hello?: string; stories?: { headline?: string }[] } | null>(
      path.join(EDITIONS_DIR, `${date}.json`),
      null,
    );
    if (!e) continue;
    out.push({
      date,
      affirmation: e.affirmation ?? "",
      hello: e.hello ?? "",
      headlines: (e.stories ?? []).map((s) => s.headline ?? "").filter(Boolean),
    });
  }
  return out;
}

// ---- seen.json -------------------------------------------------------------

export interface SeenEntry {
  url: string;
  /** edition date (YYYY-MM-DD) when it was recorded */
  date: string;
  /**
   * published in an edition; rejected (by triage, by the card writer, or as a
   * repeat: no need to pay to re-read it); or reserved: it cleared the bar and
   * is waiting in data/reserve.json, so the feeds need not supply it again.
   */
  r: "published" | "rejected" | "reserved";
  /** original feed title, kept for published stories so repeats can be caught */
  t?: string;
}

export interface SeenFile {
  items: Record<string, SeenEntry>;
}

export const SEEN_FILE = path.join(DATA_DIR, "seen.json");
export const SEEN_DAYS = 30;

export function loadSeen(): SeenFile {
  const f = readJson<SeenFile>(SEEN_FILE, { items: {} });
  return { items: f.items ?? {} };
}

export function pruneSeen(seen: SeenFile, today: string): SeenFile {
  const cutoff = new Date(`${today}T00:00:00Z`).getTime() - SEEN_DAYS * 86_400_000;
  const items: Record<string, SeenEntry> = {};
  for (const [id, entry] of Object.entries(seen.items)) {
    if (new Date(`${entry.date}T00:00:00Z`).getTime() >= cutoff) items[id] = entry;
  }
  return { items };
}

// ---- reserve.json ----------------------------------------------------------

/**
 * Stories that cleared the bar and did not make an edition: the day was full,
 * their story type had its share, or their subject already had two. They wait
 * here for a thinner day (weekends bring about half a weekday's news), so a
 * good story is not lost to a busy morning and a quiet morning is not short.
 * Good news keeps for a few days; after RESERVE_DAYS an entry is dropped.
 *
 * Since 2026-12-13 the best runner-ups wait here too (score 5: "real good news
 * with some scale, but ordinary: runs only on a slow day"). Sunday's and
 * Monday's editions are built from weekend news and came up well short of 30;
 * a weekday turns away two or three dozen runner-ups it has no use for. An
 * entry with a score under 6 is still a runner-up when it is read back: it
 * runs only on the rungs that fill a short day (see finalCut in select.ts).
 */
export interface ReserveEntry {
  item: RawItem;
  score: number;
  category: CategoryId;
  reason: string;
  /** edition date (YYYY-MM-DD) on which it first cleared the bar */
  keptOn: string;
}

export interface ReserveFile {
  items: ReserveEntry[];
}

export const RESERVE_FILE = path.join(DATA_DIR, "reserve.json");
/**
 * An entry can run up to this many days after it first cleared the bar. Five,
 * so that what Wednesday could not use is still there for Monday.
 */
export const RESERVE_DAYS = 5;
export const RESERVE_MAX = 80;
/** How many runner-ups are kept at most, strongest and newest first. */
export const RESERVE_RUNNER_UPS = 30;

export function loadReserve(): ReserveFile {
  const f = readJson<Partial<ReserveFile>>(RESERVE_FILE, {});
  return { items: Array.isArray(f.items) ? f.items.filter((e) => e && e.item && typeof e.item.id === "string") : [] };
}

/** Whole days from one YYYY-MM-DD to a later one. */
export function daysBetween(earlier: string, later: string): number {
  return Math.round((Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / 86_400_000);
}

// ---- hidden.json -----------------------------------------------------------

export interface HiddenFile {
  ids: string[];
  urls: string[];
  /** stories the owner took out with the master profile (kept in step by the timer) */
  fromVotes?: string[];
}

export const HIDDEN_FILE = path.join(DATA_DIR, "hidden.json");

export function loadHidden(): HiddenFile {
  const f = readJson<Partial<HiddenFile>>(HIDDEN_FILE, {});
  return { ids: [...(f.ids ?? []), ...(f.fromVotes ?? [])], urls: f.urls ?? [] };
}

// ---- feeds-health.json -----------------------------------------------------

export interface FeedHealth {
  id: string;
  name: string;
  url: string;
  ok: boolean;
  status: number;
  error?: string;
  itemCount: number;
  newestItem: string | null;
  itemsPerDay7d: number;
  consecutiveFailures: number;
  disabled: boolean;
  disabledReason?: string;
}

export interface FeedsHealthFile {
  checkedAt: string;
  feeds: FeedHealth[];
}

export const FEEDS_HEALTH_FILE = path.join(DATA_DIR, "feeds-health.json");

export function loadFeedsHealth(): FeedsHealthFile | null {
  return readJson<FeedsHealthFile | null>(FEEDS_HEALTH_FILE, null);
}
