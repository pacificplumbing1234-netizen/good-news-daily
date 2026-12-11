// Saved stories (the Saved tab), kept only in this browser. Each entry keeps a
// copy of the card as it was (our own headline and summary, the credit, link
// and photo address), so the tab works without fetching anything and survives
// the edition files moving on.

import { useSyncExternalStore } from "react";
import { createLocalStore } from "./local";
import { CATEGORY_IDS, type Story } from "./types";

const MAX_SAVED = 500;

export interface SavedEntry {
  story: Story;
  /** edition date the story came from (for its link) */
  date: string;
  /** ISO timestamp */
  savedAt: string;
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
  window.dispatchEvent(new CustomEvent(SAVED_EVENT, { detail: story.id }));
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
