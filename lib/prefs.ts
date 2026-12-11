// Reader preferences, kept only in this browser: which kinds of story the feed
// shows, and how many stories make a day count toward the streak.

import { useSyncExternalStore } from "react";
import { createLocalStore } from "./local";
import { PREFS_KEY } from "./prefs-script";
import { CATEGORY_IDS, type CategoryId } from "./types";

export const GOALS = [
  { value: 3, label: "Light" },
  { value: 5, label: "Steady" },
  { value: 10, label: "Deep" },
] as const;

export type Goal = (typeof GOALS)[number]["value"];

export interface Prefs {
  /** categories turned off. Stored as "off" so new categories start on. */
  hidden: CategoryId[];
  /** stories a day for the streak */
  goal: Goal;
}

export const DEFAULT_PREFS: Prefs = { hidden: [], goal: 5 };

function parse(raw: string | null): Prefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const p = JSON.parse(raw) as Partial<Prefs>;
    const hidden = Array.isArray(p.hidden)
      ? p.hidden.filter((c): c is CategoryId => (CATEGORY_IDS as readonly string[]).includes(c as string))
      : [];
    const goal = GOALS.some((g) => g.value === p.goal) ? (p.goal as Goal) : DEFAULT_PREFS.goal;
    // At least one kind of story always stays on.
    return { hidden: hidden.length >= CATEGORY_IDS.length ? [] : hidden, goal };
  } catch {
    return DEFAULT_PREFS;
  }
}

const store = createLocalStore<Prefs>(PREFS_KEY, parse);

export function getPrefs(): Prefs {
  return store.get();
}

/** Current preferences. The server (and the first render) sees the defaults. */
export function usePrefs(): Prefs {
  return useSyncExternalStore(store.subscribe, store.get, store.getServer);
}

export function setCategoryShown(category: CategoryId, shown: boolean): void {
  const prefs = store.get();
  const hidden = shown ? prefs.hidden.filter((c) => c !== category) : [...new Set([...prefs.hidden, category])];
  if (hidden.length >= CATEGORY_IDS.length) return; // keep at least one on
  store.set({ ...prefs, hidden });
}

export function showAllCategories(): void {
  store.set({ ...store.get(), hidden: [] });
}

export function setGoal(goal: Goal): void {
  store.set({ ...store.get(), goal });
}
