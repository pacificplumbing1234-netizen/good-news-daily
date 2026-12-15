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

/** Story text: 0 as designed, 1 large, 2 largest. */
export const TEXT_SIZES = [
  { value: 0, label: "Standard" },
  { value: 1, label: "Large" },
  { value: 2, label: "Largest" },
] as const;

export type TextSize = (typeof TEXT_SIZES)[number]["value"];

/** Light, dark, or whatever the phone is set to. Dark is the app's own look. */
export const THEMES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "auto", label: "Match phone" },
] as const;

export type ThemeChoice = (typeof THEMES)[number]["value"];

export interface Prefs {
  /** categories turned off. Stored as "off" so new categories start on. */
  hidden: CategoryId[];
  /** stories a day for the streak */
  goal: Goal;
  /** true once the reader has been through "Make it yours" at the end of an edition */
  setup: boolean;
  /** size of the words on stories and in the story sheet */
  text: TextSize;
  /** show "Today's number", the daily game, in the feed */
  game: boolean;
  /** light or dark (lib/theme.ts shows it) */
  theme: ThemeChoice;
}

export const DEFAULT_PREFS: Prefs = { hidden: [], goal: 5, setup: false, text: 0, game: true, theme: "dark" };

/**
 * The same list object for as long as its contents are the same. The feed starts
 * over when this list changes, so a change of anything else (light or dark, text
 * size, the goal) must hand it the list it already has.
 */
let lastHidden: CategoryId[] = DEFAULT_PREFS.hidden;
function steady(hidden: CategoryId[]): CategoryId[] {
  if (hidden.join() !== lastHidden.join()) lastHidden = hidden;
  return lastHidden;
}

function parse(raw: string | null): Prefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const p = JSON.parse(raw) as Partial<Prefs>;
    const hidden = Array.isArray(p.hidden)
      ? p.hidden.filter((c): c is CategoryId => (CATEGORY_IDS as readonly string[]).includes(c as string))
      : [];
    const goal = GOALS.some((g) => g.value === p.goal) ? (p.goal as Goal) : DEFAULT_PREFS.goal;
    // At least one kind of story always stays on.
    const text = TEXT_SIZES.some((t) => t.value === p.text) ? (p.text as TextSize) : DEFAULT_PREFS.text;
    return {
      hidden: steady(hidden.length >= CATEGORY_IDS.length ? [] : hidden),
      goal,
      setup: p.setup === true,
      text,
      game: p.game !== false,
      theme: THEMES.some((t) => t.value === p.theme) ? (p.theme as ThemeChoice) : DEFAULT_PREFS.theme,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

const store = createLocalStore<Prefs>(PREFS_KEY, parse);

export function getPrefs(): Prefs {
  return store.get();
}

/** Called on every change of a preference, in this tab or another. */
export const subscribePrefs = store.subscribe;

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

/**
 * Text size applies at once: the page carries it as data-text, which the
 * stylesheet reads (the head script sets the same mark before the first paint).
 */
export function setTextSize(text: TextSize): void {
  store.set({ ...store.get(), text });
  if (text > 0) document.documentElement.setAttribute("data-text", String(text));
  else document.documentElement.removeAttribute("data-text");
}

/** Only saves the choice. Use chooseTheme (lib/theme.ts), which also shows it. */
export function saveTheme(theme: ThemeChoice): void {
  store.set({ ...store.get(), theme });
}

export function setGameShown(game: boolean): void {
  store.set({ ...store.get(), game });
}

/** The choices made in "Make it yours", saved in one go. */
export function savePicks(hidden: CategoryId[], goal: Goal): void {
  store.set({
    ...store.get(),
    hidden: hidden.length >= CATEGORY_IDS.length ? [] : hidden,
    goal,
    setup: true,
  });
}

/**
 * Whether to offer "Make it yours": not yet done, and nothing changed by hand
 * in Settings either (someone who already tuned their feed needs no invitation).
 */
export function needsSetup(prefs: Prefs): boolean {
  return !prefs.setup && prefs.hidden.length === 0 && prefs.goal === DEFAULT_PREFS.goal;
}
