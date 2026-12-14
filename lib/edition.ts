import fs from "node:fs";
import path from "node:path";
import { CATEGORY_IDS, type CategoryId, type Edition, type Story } from "./types";

// Server only. Editions are plain JSON files committed by the daily pipeline;
// synchronous reads here are prerendered into the static page at build time.

const DATA_DIR = path.join(process.cwd(), "data");
const EDITIONS_DIR = path.join(DATA_DIR, "editions");

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

/**
 * Hidden stories (data/hidden.json) are filtered out at build time. "fromVotes"
 * holds the stories the owner took out with the master profile; the timer
 * (.github/workflows/timer.yml) keeps it in step with his votes.
 */
function applyHidden(edition: Edition): Edition {
  const hidden = readJson<{ ids?: string[]; urls?: string[]; fromVotes?: string[] }>(path.join(DATA_DIR, "hidden.json"));
  const ids = new Set([...(hidden?.ids ?? []), ...(hidden?.fromVotes ?? [])]);
  const urls = new Set(hidden?.urls ?? []);
  if (ids.size === 0 && urls.size === 0) return edition;
  const stories = edition.stories.filter((s) => !ids.has(s.id) && !urls.has(s.source.url));
  const counts = Object.fromEntries(CATEGORY_IDS.map((c) => [c, 0])) as Record<CategoryId, number>;
  for (const s of stories) counts[s.category]++;
  return { ...edition, stories, counts };
}

export function loadLatest(): Edition | null {
  const edition = readJson<Edition>(path.join(DATA_DIR, "latest.json"));
  return edition && Array.isArray(edition.stories) ? applyHidden(edition) : null;
}

export function loadEdition(date: string): Edition | null {
  if (!DATE_RE.test(date)) return null; // also keeps the path inside data/editions
  const edition = readJson<Edition>(path.join(EDITIONS_DIR, `${date}.json`));
  return edition && Array.isArray(edition.stories) ? applyHidden(edition) : null;
}

/** Newest first. */
export function listEditionDates(): string[] {
  try {
    return fs
      .readdirSync(EDITIONS_DIR)
      .map((f) => f.replace(/\.json$/, ""))
      .filter((d) => DATE_RE.test(d))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

export function findStory(edition: Edition, slug: string): Story | undefined {
  return edition.stories.find((s) => s.slug === slug);
}

export interface EditionSummary {
  date: string;
  count: number;
  /** the edition's first headline, as a taste of the day */
  opener: string;
}

/** Every saved edition, newest first, for the "earlier editions" page. */
export function listEditions(): EditionSummary[] {
  const out: EditionSummary[] = [];
  for (const date of listEditionDates()) {
    const edition = loadEdition(date);
    if (!edition || edition.stories.length === 0) continue;
    out.push({ date, count: edition.stories.length, opener: edition.stories[0].headline });
  }
  return out;
}
