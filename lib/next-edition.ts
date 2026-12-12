// When the next edition is due, and whether a newer one is already out.
//
// Our own timer (.github/workflows/timer.yml) rings about every 15 minutes and
// starts the daily build at the first ring after 3am Pacific (11:00 UTC in
// winter); the site is rebuilt a few minutes later, so an edition dated D is
// promised for noon UTC on D: 4am in California, 7am in New York (an hour
// later in summer). If the build is late for any reason, the page says the
// stories are on their way instead of counting below zero.

import { useSyncExternalStore } from "react";
import { addDays } from "./local";

const DUE_HOUR_UTC = 12;

/** The moment (ms) the edition after `editionDate` is due. */
export function nextEditionAt(editionDate: string): number {
  return Date.parse(`${addDays(editionDate, 1)}T${String(DUE_HOUR_UTC).padStart(2, "0")}:00:00Z`);
}

/** "9h 12m", "42 min", "1 min". Whole minutes, rounded up, never zero. */
export function untilLabel(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** The due time on this reader's own clock: "7:00 am". */
export function dueClock(at: number): string {
  const t = new Date(at);
  const h = t.getHours();
  const m = t.getMinutes();
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/**
 * The date of the newest edition the site has, or null when it cannot be read.
 * Never served from a cache.
 */
export async function latestEditionDate(): Promise<string | null> {
  try {
    const res = await fetch(`/edition.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { date?: unknown };
    return typeof data.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : null;
  } catch {
    return null;
  }
}

/**
 * Show the newest edition. A full page load on purpose: the page in memory is
 * yesterday's, so moving around inside it would not help.
 */
export function openLatestEdition(): void {
  if (window.location.pathname === "/") window.location.reload();
  else window.location.href = new URL("/", window.location.origin).href;
}

// A clock for React that ticks once a minute. The server has no "now", so it
// reports null there and during hydration.
const listeners = new Set<() => void>();
let timer: number | undefined;
const minuteNow = () => Math.floor(Date.now() / 60_000);

function subscribe(onTick: () => void): () => void {
  listeners.add(onTick);
  if (timer === undefined) timer = window.setInterval(() => listeners.forEach((l) => l()), 15_000);
  const onShow = () => onTick(); // back from the background: catch up at once
  document.addEventListener("visibilitychange", onShow);
  return () => {
    listeners.delete(onTick);
    document.removeEventListener("visibilitychange", onShow);
    if (listeners.size === 0) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}

/** The current time in whole minutes since 1970, or null on the server. */
export function useMinute(): number | null {
  return useSyncExternalStore<number | null>(subscribe, minuteNow, () => null);
}
