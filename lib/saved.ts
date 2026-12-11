// Saved stories ("Your page"), kept only in this browser. Each entry is a
// small copy of the card (our own headline and summary, the credit and link),
// so the page works without fetching anything and survives the edition files
// moving on.

import { useSyncExternalStore } from "react";
import { createLocalStore } from "./local";
import { CATEGORY_IDS, STAGES, type CategoryId, type Stage, type Story } from "./types";

const MAX_SAVED = 500;

export interface SavedStory {
  id: string;
  slug: string;
  /** edition date the story came from (for its link) */
  date: string;
  category: CategoryId;
  headline: string;
  summary: string;
  stage?: Stage;
  source: { name: string; url: string };
  place: string | null;
  /** ISO timestamp */
  savedAt: string;
}

function isSaved(x: unknown): x is SavedStory {
  if (!x || typeof x !== "object") return false;
  const s = x as Partial<SavedStory>;
  return (
    typeof s.id === "string" &&
    typeof s.slug === "string" &&
    typeof s.date === "string" &&
    typeof s.headline === "string" &&
    typeof s.summary === "string" &&
    (CATEGORY_IDS as readonly string[]).includes(s.category as string) &&
    (s.stage === undefined || (STAGES as readonly string[]).includes(s.stage)) &&
    typeof s.source?.name === "string" &&
    typeof s.source?.url === "string"
  );
}

function parse(raw: string | null): SavedStory[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? list.filter(isSaved).slice(0, MAX_SAVED) : [];
  } catch {
    return [];
  }
}

const store = createLocalStore<SavedStory[]>("gnd:saved", parse);

/** Save or unsave. Returns true when the story is now saved. */
export function toggleSaved(story: Story, date: string): boolean {
  const list = store.get();
  if (list.some((s) => s.id === story.id)) {
    store.set(list.filter((s) => s.id !== story.id));
    return false;
  }
  const entry: SavedStory = {
    id: story.id,
    slug: story.slug,
    date,
    category: story.category,
    headline: story.headline,
    summary: story.summary,
    stage: story.stage,
    source: { name: story.source.name, url: story.source.url },
    place: story.location.isGlobal ? "Global" : story.location.label,
    savedAt: new Date().toISOString(),
  };
  store.set([entry, ...list].slice(0, MAX_SAVED));
  return true;
}

export function removeSaved(id: string): void {
  store.set(store.get().filter((s) => s.id !== id));
}

/** Put a removed story back where it was (for "Undo"). */
export function restoreSaved(entry: SavedStory, index: number): void {
  const list = store.get().filter((s) => s.id !== entry.id);
  list.splice(Math.max(0, Math.min(index, list.length)), 0, entry);
  store.set(list.slice(0, MAX_SAVED));
}

/** Every saved story, newest first, or null before the page has hydrated. */
export function useSavedStories(): SavedStory[] | null {
  return useSyncExternalStore<SavedStory[] | null>(store.subscribe, store.get, () => null);
}

export function useIsSaved(id: string): boolean {
  return useSyncExternalStore(
    store.subscribe,
    () => store.get().some((s) => s.id === id),
    () => false,
  );
}
