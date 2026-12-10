import fs from "node:fs";
import path from "node:path";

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

// ---- seen.json -------------------------------------------------------------

export interface SeenEntry {
  url: string;
  /** edition date (YYYY-MM-DD) when it was recorded */
  date: string;
  /** published in an edition, or rejected by triage (no need to pay to re-read it) */
  r: "published" | "rejected";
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

// ---- hidden.json -----------------------------------------------------------

export interface HiddenFile {
  ids: string[];
  urls: string[];
}

export const HIDDEN_FILE = path.join(DATA_DIR, "hidden.json");

export function loadHidden(): HiddenFile {
  const f = readJson<Partial<HiddenFile>>(HIDDEN_FILE, {});
  return { ids: f.ids ?? [], urls: f.urls ?? [] };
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
