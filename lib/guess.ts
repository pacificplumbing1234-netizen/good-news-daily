// "Today's number": one small game a day. A story's striking number is blanked
// out of its sentence and the reader picks it from a few choices, with a
// "higher" or "lower" nudge after a miss. Same puzzle for everyone that day.
//
// Everything is worked out in the browser from the edition the page already
// has. The number itself is one the pipeline has checked against the source
// (story.keyNumber) or one read from our own checked headline, so the game
// never invents a figure; only the wrong choices are made up, and they are
// never shown as facts.

import { useSyncExternalStore } from "react";
import { keyNumberFromHeadline } from "./key-number";
import { createLocalStore } from "./local";
import type { Story } from "./types";

/** Choices on the card. */
export const GUESS_CHOICES = 4;
/** Picks allowed. With a higher/lower nudge after each miss, careful play always gets there. */
export const GUESS_TRIES = 3;
/** The game sits after this many stories, and its story comes later than that. */
export const GUESS_AFTER = 3;

const SCALES = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 } as const;
type Scale = keyof typeof SCALES;

interface Parsed {
  /** "$" or "" */
  prefix: string;
  /** the figure as a plain number, scale word applied */
  amount: number;
  /** digits after the decimal point as printed ("9.4" is 1) */
  decimals: number;
  /** digits that carry meaning ("85" is 2, "1,000" is 1, "912" is 3) */
  digits: number;
  scale: Scale | null;
  percent: boolean;
  /** " miles", " gigawatts", or "" */
  unit: string;
}

const VALUE_RE =
  /^([$€£]?)(\d[\d,]*(?:\.\d+)?)(?:\s(thousand|million|billion|trillion))?(?:\s?(%)|\s([a-z][a-z-]*))?$/i;

function parse(value: string): Parsed | null {
  const m = value.trim().match(VALUE_RE);
  if (!m) return null;
  const raw = m[2].replace(/,/g, "");
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  const scale = m[3] ? (m[3].toLowerCase() as Scale) : null;
  const percent = m[4] === "%";
  if (percent && num >= 100) return null; // "100%" leaves nothing to guess above it
  const decimals = raw.includes(".") ? raw.length - raw.indexOf(".") - 1 : 0;
  const digits = Math.max(1, raw.replace(".", "").replace(/^0+/, "").replace(/0+$/, "").length);
  return {
    prefix: m[1],
    amount: num * (scale ? SCALES[scale] : 1),
    decimals,
    digits,
    scale,
    percent,
    unit: m[5] ? ` ${m[5]}` : "",
  };
}

/** A small, stable number from a story id, so every reader gets the same choices. */
function seedOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function roundTo(n: number, digits: number): number {
  if (n === 0) return 0;
  const power = Math.pow(10, digits - 1 - Math.floor(Math.log10(Math.abs(n))));
  return Math.round(n * power) / power;
}

const withCommas = (n: number, decimals: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** Print a figure the way the real one is printed, so no choice stands out by its shape. */
function print(n: number, like: Parsed): string {
  let body: string;
  if (like.percent) {
    body = `${withCommas(n, like.decimals)}%`;
  } else if (n >= 1e6 && (like.digits <= 3 || like.scale)) {
    const scale: Scale = n >= 1e12 ? "trillion" : n >= 1e9 ? "billion" : "million";
    const inScale = n / SCALES[scale];
    // "1.5 million", "85 million": one decimal only when the figure is small.
    const decimals = inScale < 10 && Math.round(inScale * 10) % 10 !== 0 ? 1 : 0;
    body = `${withCommas(inScale, decimals)} ${scale}`;
  } else {
    body = withCommas(n, n < 100 ? like.decimals : 0);
  }
  return `${like.prefix}${body}${like.percent ? "" : like.unit}`;
}

/**
 * The real figure and believable wrong ones, lowest first. Percentages step
 * evenly; counts step by a ratio, since nobody can tell 15 million from 16.
 * Wrong choices are rounded as the real one is, so the odd one out is not the answer.
 */
function choicesFor(real: Parsed, seed: number): { values: number[]; answer: number } | null {
  const want = GUESS_CHOICES;
  for (let attempt = 0; attempt < 6; attempt++) {
    let at = (seed + attempt) % want;
    const values: number[] = [];
    if (real.percent) {
      const p = real.amount;
      const base = p < 12 ? Math.max(1, p / 3) : p < 40 ? 6 + (seed % 3) : 9 + (seed % 5);
      const step = real.decimals > 0 ? Number((base * (1 + attempt * 0.25)).toFixed(real.decimals)) : Math.round(base * (1 + attempt * 0.25));
      if (step <= 0) continue;
      // Keep every choice between 1% and 99%.
      while (at > 0 && p - at * step < 1) at--;
      while (at < want - 1 && p + (want - 1 - at) * step > 99) at++;
      for (let i = 0; i < want; i++) values.push(Number((p + (i - at) * step).toFixed(real.decimals)));
      if (values[0] < (real.decimals > 0 ? 0.1 : 1) || values[want - 1] > 99) continue;
    } else {
      const ratio = [2.2, 2.5, 3, 1.9][(seed + attempt) % 4] + attempt * 0.4;
      // A very exact figure ("193,664") keeps exact-looking rivals; others are rounded alike.
      const digits = real.digits > 3 ? 0 : real.digits;
      for (let i = 0; i < want; i++) {
        if (i === at) {
          values.push(real.amount);
          continue;
        }
        const raw = real.amount * Math.pow(ratio, i - at);
        const rounded = digits === 0 ? Math.round(raw) : roundTo(raw, Math.max(digits, raw >= 1e6 ? 2 : 1));
        values.push(real.decimals > 0 && rounded < 100 ? Number(rounded.toFixed(real.decimals)) : Math.round(rounded) || rounded);
      }
      if (values.some((v) => v <= 0)) continue;
    }
    const printed = values.map((v) => print(v, real));
    const distinct = new Set(printed).size === want;
    const rising = values.every((v, i) => i === 0 || v > values[i - 1]);
    if (distinct && rising) return { values, answer: at };
  }
  return null;
}

export interface Guess {
  /** the story the number comes from */
  story: Story;
  /** the sentence before and after the blank */
  before: string;
  after: string;
  /** the choices as printed, lowest first */
  choices: string[];
  /** which choice is right */
  answer: number;
}

/** How striking a number is as a puzzle: big counts first, then percentages, then the rest. */
function appeal(p: Parsed): number {
  if (p.amount >= 1e6) return 3;
  if (p.percent) return 2;
  return 1;
}

function guessFrom(story: Story): (Guess & { appeal: number }) | null {
  // Preferred: the number sits in the headline, so the headline is the puzzle.
  const inHeadline = keyNumberFromHeadline(story.headline);
  let value = inHeadline?.value;
  let before = "";
  let after = "";
  if (value) {
    const at = story.headline.indexOf(value);
    before = story.headline.slice(0, at);
    after = story.headline.slice(at + value.length);
  } else if (story.keyNumber?.value && story.keyNumber.label) {
    // Otherwise the card writer's number and its label: "___ trees planted in one season".
    value = story.keyNumber.value;
    after = ` ${story.keyNumber.label}`;
  }
  if (!value) return null;
  const real = parse(value);
  if (!real) return null;
  const made = choicesFor(real, seedOf(story.id));
  if (!made) return null;
  const choices = made.values.map((v) => print(v, real));
  // The right choice is printed exactly as the story prints it.
  choices[made.answer] = value;
  if (new Set(choices).size !== choices.length) return null;
  return { story, before, after, choices, answer: made.answer, appeal: appeal(real) };
}

/**
 * Today's puzzle, or null on a day with no good number. Taken from stories
 * that come after the game's place in the feed, so it is a guess and not a
 * memory test. The same for every reader: it depends only on the edition.
 */
export function guessFor(stories: readonly Story[], skip?: string): Guess | null {
  let best: (Guess & { appeal: number }) | null = null;
  for (let i = GUESS_AFTER; i < stories.length; i++) {
    if (stories[i].id === skip) continue;
    const made = guessFrom(stories[i]);
    if (made && (!best || made.appeal > best.appeal)) best = made;
  }
  if (!best) return null;
  const { appeal: _appeal, ...guess } = best;
  void _appeal;
  return guess;
}

// ------------------------------------------------------------ what was played

export interface GuessPlay {
  /** edition date the play belongs to */
  date: string;
  /** the choices picked, in order (indexes) */
  picks: number[];
  /** finished: got it, or out of tries */
  done: boolean;
  /** got it */
  won: boolean;
}

interface GuessData {
  play: GuessPlay | null;
  /** days played, days won, and wins on the first, second and third pick */
  played: number;
  won: number;
  wonIn: [number, number, number];
}

const EMPTY: GuessData = { play: null, played: 0, won: 0, wonIn: [0, 0, 0] };

const store = createLocalStore<GuessData>("gnd:guess", (raw) => {
  if (!raw) return EMPTY;
  try {
    const p = JSON.parse(raw) as Partial<GuessData>;
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    const play =
      p.play && typeof p.play.date === "string" && Array.isArray(p.play.picks)
        ? {
            date: p.play.date,
            picks: p.play.picks.filter((x): x is number => typeof x === "number").slice(0, GUESS_TRIES),
            done: p.play.done === true,
            won: p.play.won === true,
          }
        : null;
    const wonIn = Array.isArray(p.wonIn) ? p.wonIn : [];
    return { play, played: n(p.played), won: n(p.won), wonIn: [n(wonIn[0]), n(wonIn[1]), n(wonIn[2])] };
  } catch {
    return EMPTY;
  }
});

const FRESH = (date: string): GuessPlay => ({ date, picks: [], done: false, won: false });

/** Today's play, or a fresh one when the stored play is from another day. */
export function playFor(data: GuessData, date: string): GuessPlay {
  return data.play && data.play.date === date ? data.play : FRESH(date);
}

/** Record a pick. Returns the play as it now stands. */
export function pick(date: string, choice: number, answer: number): GuessPlay {
  const data = store.get();
  const play = playFor(data, date);
  if (play.done || play.picks.includes(choice)) return play;
  const picks = [...play.picks, choice];
  const won = choice === answer;
  const done = won || picks.length >= GUESS_TRIES;
  const next: GuessPlay = { date, picks, done, won };
  const wonIn: [number, number, number] = [...data.wonIn];
  if (won) wonIn[picks.length - 1] += 1;
  store.set({
    play: next,
    played: data.played + (done ? 1 : 0),
    won: data.won + (won ? 1 : 0),
    wonIn,
  });
  return next;
}

export interface GuessState {
  play: GuessPlay;
  played: number;
  won: number;
}

/** Today's play and the lifetime tally, or null before the page has hydrated. */
export function useGuess(date: string): GuessState | null {
  const data = useSyncExternalStore<GuessData | null>(store.subscribe, store.get, () => null);
  return data ? { play: playFor(data, date), played: data.played, won: data.won } : null;
}

/** How many numbers this reader has got right, ever (0 before the page has hydrated). */
export function useGuessWins(): number {
  return useSyncExternalStore(store.subscribe, () => store.get().won, () => 0);
}

/**
 * The play as a row of symbols for sharing: an arrow for each miss (which way
 * the answer lay), then a tick. Gives nothing away.
 */
export function guessPath(play: GuessPlay, answer: number): string {
  return play.picks.map((p) => (p === answer ? "✅" : p < answer ? "⬆️" : "⬇️")).join("");
}

/** A finished play for the "Share my day" text, or null. */
export function guessResult(date: string, answer: number): { tries: number; path: string } | null {
  const play = playFor(store.get(), date);
  if (!play.done) return null;
  return { tries: play.won ? play.picks.length : 0, path: guessPath(play, answer) };
}
