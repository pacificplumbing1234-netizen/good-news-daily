// Saved stories (the Saved tab), kept only in this browser. Each entry keeps a
// copy of the card (our own headline and summary, the credit, link and photo
// address), so the tab works without fetching anything and survives the edition
// files moving on. The copy is brought up to date from its edition once, on a
// later day (refreshSaved), because an edition can gain things after a story is
// saved from it: a longer summary, a photo.

import { useSyncExternalStore } from "react";
import { createLocalStore, localDay } from "./local";
import { CATEGORY_IDS, type Story } from "./types";

const MAX_SAVED = 500;

export interface SavedEntry {
  story: Story;
  /** edition date the story came from (for its link) */
  date: string;
  /** ISO timestamp */
  savedAt: string;
  /** the reader's day (YYYY-MM-DD) on which this copy was last brought up to date */
  fresh?: string;
}

function isEntry(x: unknown): x is SavedEntry {
  if (!x || typeof x !== "object") return false;
  const e = x as Partial<SavedEntry>;
  const s = e.story as Partial<Story> | undefined;
  return (
    typeof e.date === "string" &&
    typeof e.savedAt === "string" &&
    !!s &&
    typeof s.id === "string" &&
    typeof s.slug === "string" &&
    typeof s.headline === "string" &&
    typeof s.summary === "string" &&
    (CATEGORY_IDS as readonly string[]).includes(s.category as string) &&
    typeof s.source?.name === "string" &&
    typeof s.source?.url === "string" &&
    typeof s.location === "object" &&
    typeof s.image === "object"
  );
}

function parse(raw: string | null): SavedEntry[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? list.filter(isEntry).slice(0, MAX_SAVED) : [];
  } catch {
    return [];
  }
}

const store = createLocalStore<SavedEntry[]>("gnd:saved", parse);

/** Fired with the story id each time a story is saved, so its heart can pop. */
export const SAVED_EVENT = "gnd:saved-now";

/** Make the story's heart pop: it was just saved, or saved again by a double tap. */
export function popHeart(id: string): void {
  window.dispatchEvent(new CustomEvent(SAVED_EVENT, { detail: id }));
}

export function isSaved(id: string): boolean {
  return store.get().some((e) => e.story.id === id);
}

/** Save or unsave. Returns true when the story is now saved. */
export function toggleSaved(story: Story, date: string): boolean {
  const list = store.get();
  if (list.some((e) => e.story.id === story.id)) {
    store.set(list.filter((e) => e.story.id !== story.id));
    return false;
  }
  store.set([{ story, date, savedAt: new Date().toISOString() }, ...list].slice(0, MAX_SAVED));
  popHeart(story.id);
  return true;
}

/** Put a removed story back where it was (for "Undo"). */
export function restoreSaved(entry: SavedEntry, index: number): void {
  const list = store.get().filter((e) => e.story.id !== entry.story.id);
  list.splice(Math.max(0, Math.min(index, list.length)), 0, entry);
  store.set(list.slice(0, MAX_SAVED));
}

export function getSaved(): SavedEntry[] {
  return store.get();
}

/** A copy needs a look until it has been checked on a day after its edition's own. */
const isStale = (e: SavedEntry) => !e.fresh || e.fresh <= e.date;
/** Editions asked for in one go, so a long list of old saves is spread over a few visits. */
const REFRESH_DAYS_AT_ONCE = 8;
let refreshing = false;

/**
 * Bring saved copies up to date. Blake, 2026-12-13: stories saved before the
 * longer summaries existed kept opening with their two sentences. Each copy is
 * replaced by its edition's current version of the same story (the edition's
 * stories are a small static file per day), and marked so it is not asked for
 * again. A story that is no longer in its edition, or an edition that cannot be
 * fetched, leaves the copy as it is. Called when the Saved tab opens.
 */
export async function refreshSaved(): Promise<void> {
  if (refreshing) return;
  const dates = [...new Set(store.get().filter(isStale).map((e) => e.date))].slice(0, REFRESH_DAYS_AT_ONCE);
  if (dates.length === 0) return;
  refreshing = true;
  try {
    const current = new Map<string, Story>();
    const answered = new Set<string>();
    await Promise.all(
      dates.map(async (date) => {
        try {
          const res = await fetch(`/editions/${date}/stories.json`);
          // A day that no longer exists has nothing newer to offer: settled.
          if (res.status === 404) return void answered.add(date);
          if (!res.ok) return;
          const data = (await res.json()) as { stories?: Story[] };
          for (const s of data.stories ?? []) current.set(s.id, s);
          answered.add(date);
        } catch {
          // offline, or the fetch failed: try again another time
        }
      }),
    );
    if (answered.size === 0) return;
    const today = localDay();
    // Read the list again: the reader may have saved or removed something meanwhile.
    const next = store.get().map((e) => {
      if (!answered.has(e.date) || !isStale(e)) return e;
      const updated: SavedEntry = { ...e, story: current.get(e.story.id) ?? e.story, fresh: today };
      return isEntry(updated) ? updated : { ...e, fresh: today };
    });
    store.set(next);
  } finally {
    refreshing = false;
  }
}

/** Every saved story, newest first, or null before the page has hydrated. */
export function useSavedStories(): SavedEntry[] | null {
  return useSyncExternalStore<SavedEntry[] | null>(store.subscribe, store.get, () => null);
}

export function useIsSaved(id: string): boolean {
  return useSyncExternalStore(
    store.subscribe,
    () => store.get().some((e) => e.story.id === id),
    () => false,
  );
}
