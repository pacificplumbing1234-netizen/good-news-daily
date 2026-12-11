"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { localDay, readKey, writeKey } from "@/lib/local";
import { countedDays, currentStreak } from "@/lib/streak";

// Page-view counts (Vercel Web Analytics): cookie-free, no ids. So that we can
// tell whether readers come back, the browser adds one word to each visit to
// the home page, worked out here from what is already on the device:
//
//   new        first day on this device, nothing read on an earlier day
//   returning  has been here on an earlier day
//   daily      on a streak of three days or more
//
// The word travels as the page's path ("/home/new"), which the free plan can
// count; it has no custom events. Nothing else about the reader is sent: not
// the streak length, not what they read or saved. The About page says this in
// plain words; keep the two in step.

type Reader = "new" | "returning" | "daily";

const FIRST_DAY_KEY = "gnd:first-day";

function reader(): Reader {
  const today = localDay();
  let first = readKey(FIRST_DAY_KEY);
  if (!first || !/^\d{4}-\d{2}-\d{2}$/.test(first)) {
    first = today;
    writeKey(FIRST_DAY_KEY, today);
  }
  if (currentStreak() >= 3) return "daily";
  const earlier = first < today || [...countedDays()].some((day) => day < today);
  return earlier ? "returning" : "new";
}

function label(event: BeforeSendEvent): BeforeSendEvent {
  try {
    const url = new URL(event.url);
    if (url.pathname !== "/") return event; // shared stories, About and the rest keep their own paths
    url.pathname = `/home/${reader()}`;
    url.search = "";
    return { ...event, url: url.toString() };
  } catch {
    return event; // storage blocked or an odd address: count the visit as it is
  }
}

export function VisitCounts() {
  return <Analytics beforeSend={label} />;
}
