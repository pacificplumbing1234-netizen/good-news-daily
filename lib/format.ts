// Date formatting that gives the same answer on the server and in every
// browser time zone, so hydration never disagrees.

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-10" -> "Thu, Dec 10" */
export function formatEditionDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS[weekday]}, ${MONTHS[m - 1]} ${d}`;
}

/** ISO timestamp -> "Dec 9, 2026" (UTC calendar day) */
export function formatPublished(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "";
  return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}, ${t.getUTCFullYear()}`;
}

/** ISO timestamp -> "Dec 9" (UTC calendar day), for the opened card's small print */
export function formatPublishedShort(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "";
  return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}`;
}

/**
 * The opening sentence of a two-sentence summary, for the card face.
 * A sentence ends at . ! or ? followed by a space and a capital (or the end),
 * so decimals such as "3.8 million" do not split it.
 */
export function firstSentence(text: string): string {
  const trimmed = text.trim();
  const match = trimmed.match(/^[\s\S]*?[.!?](?=["”')\]]?\s+["“'(\[]?[A-Z0-9]|["”')\]]?$)/);
  if (!match) return trimmed;
  const end = match[0].length;
  // keep a closing quote or bracket that belongs to the sentence
  const closer = /^["”')\]]/.test(trimmed.slice(end)) ? 1 : 0;
  return trimmed.slice(0, end + closer);
}

/** Today's date (YYYY-MM-DD) in the edition's time zone. Browser-side only: it reads the clock. */
export function pacificToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Whole days from one YYYY-MM-DD date to another (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const LONG_WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12-10" -> "Thursday, December 10" */
export function formatLongDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${LONG_WEEKDAYS[weekday]}, ${LONG_MONTHS[m - 1]} ${d}`;
}

/** "2026-12-06" -> "Dec 6" */
export function formatShortDay(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}
