// "Share my day": a few lines of plain text a reader can drop into any chat.
// In the spirit of Wordle's grid: it shows off the day without giving any
// story away, reads fine without a picture, and looks like nothing else.
//
// The words come first and the emoji after, so a screen reader says what this
// is before it reads out symbols, and there is one short row of them (a long
// grid of emoji is a minute of noise for someone listening). The row is the
// day's mix: one symbol per story type read, most-read first. The address is
// the last line, where chat apps turn it into a preview card.

import { APP_NAME } from "./share";
import type { CategoryId } from "./types";

/**
 * One emoji per story type. Single symbols from 2017 or earlier, so older
 * Android phones (which cannot update their emoji) still show them.
 */
export const TYPE_EMOJI: Record<CategoryId, string> = {
  health: "💊",
  science: "🔬",
  planet: "🌱",
  energy: "⚡",
  progress: "📈",
  community: "🤝",
  wellbeing: "🧘",
  kindness: "💛",
  animals: "🐾",
  learning: "📚",
  women: "👩",
  poverty: "💧",
};


export interface DayShare {
  /** "Fri, Dec 11" */
  dateLabel: string;
  /** the type of each story read today, in the order they were read */
  read: CategoryId[];
  /** days in a row, as it stands now */
  streak: number;
  /** "Today's number" result, when it was played: 1 to 3 tries, or 0 for a miss */
  guess?: { tries: number; path: string } | null;
  /** the site's address */
  url: string;
}

/** The day's mix: one symbol per story type read, the most-read type first. */
export function dayMix(read: CategoryId[]): string {
  const counts = new Map<CategoryId, number>();
  for (const c of read) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([c]) => TYPE_EMOJI[c])
    .join("");
}

export function dayShareText(day: DayShare): string {
  const lines = [`${APP_NAME} · ${day.dateLabel}`];
  if (day.read.length === 0) {
    lines.push("☀️ Positive stories from around the world, fresh every morning.");
  } else {
    const n = day.read.length;
    lines.push(`☀️ ${n} good news ${n === 1 ? "story" : "stories"} today`);
    lines.push(dayMix(day.read));
  }
  if (day.guess) {
    lines.push(
      day.guess.tries > 0
        ? `🎯 Today's number in ${day.guess.tries} ${day.guess.path}`
        : `🎯 Today's number ${day.guess.path}`,
    );
  }
  if (day.streak >= 2) lines.push(`🔥 ${day.streak} day streak`);
  lines.push(day.url);
  return lines.join("\n");
}
