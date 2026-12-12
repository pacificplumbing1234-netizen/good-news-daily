// "Make it a morning habit": getting the site onto the home screen, and a
// daily reminder in the phone's own calendar. No account, no server.
//
// What browsers allow (checked 2026-12):
// - Android Chrome can offer an install prompt (`beforeinstallprompt`, caught
//   in the page-head script, lib/prefs-script.ts). Without it the browser
//   menu's "Add to Home screen" still works.
// - iPhone has no install API. The reader uses Share, then "Add to Home
//   Screen", so all the page can do is show the steps.
// - In-app browsers (Instagram, Facebook, TikTok and so on) cannot add to the
//   home screen at all. The honest answer there is "open this in your browser".
// - A site cannot schedule a notification by itself (that needs a push
//   server), so the reminder is a repeating calendar event.

import { useSyncExternalStore } from "react";
import { addDays, createLocalStore, localDay } from "./local";

export type Os = "ios" | "android" | "other";

export interface Device {
  os: Os;
  /** Safari on iPhone, as opposed to Chrome, Edge or Firefox there */
  iosSafari: boolean;
  /** the name of the app whose built-in browser this is, or "" */
  inApp: string;
  /** already opened from the home screen */
  standalone: boolean;
}

const IN_APP: [RegExp, string][] = [
  [/Instagram/i, "Instagram"],
  [/FBAN|FBAV|FB_IAB|FBIOS/i, "Facebook"],
  [/Messenger/i, "Messenger"],
  [/musical_ly|Bytedance|TikTok/i, "TikTok"],
  [/Barcelona/i, "Threads"],
  [/Twitter/i, "X"],
  [/LinkedInApp/i, "LinkedIn"],
  [/Snapchat/i, "Snapchat"],
  [/Line\//i, "Line"],
  [/MicroMessenger/i, "WeChat"],
];

export function readDevice(): Device {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const os: Os = ios ? "ios" : /Android/.test(ua) ? "android" : "other";
  const inApp = IN_APP.find(([re]) => re.test(ua))?.[1] ?? "";
  return {
    os,
    iosSafari: ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA/.test(ua) && !inApp,
    inApp,
    standalone:
      (navigator as Navigator & { standalone?: boolean }).standalone === true ||
      window.matchMedia("(display-mode: standalone)").matches,
  };
}

// --------------------------------------------------- Android's install prompt

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Announced by the page-head script when the browser says the site can be installed. */
export const INSTALLABLE_EVENT = "gnd:installable";

type WithPrompt = Window & { __gndInstall?: InstallPromptEvent | null };

function subscribeInstall(onChange: () => void): () => void {
  window.addEventListener(INSTALLABLE_EVENT, onChange);
  window.addEventListener("appinstalled", onChange);
  return () => {
    window.removeEventListener(INSTALLABLE_EVENT, onChange);
    window.removeEventListener("appinstalled", onChange);
  };
}

/** True when the browser has offered an install prompt that has not been used yet. */
export function useCanInstall(): boolean {
  return useSyncExternalStore(subscribeInstall, () => Boolean((window as WithPrompt).__gndInstall), () => false);
}

/** Show the browser's own install prompt. Resolves true when the reader accepts. */
export async function askToInstall(): Promise<boolean> {
  const w = window as WithPrompt;
  const event = w.__gndInstall;
  if (!event) return false;
  w.__gndInstall = null; // a prompt can be shown once
  window.dispatchEvent(new Event(INSTALLABLE_EVENT));
  try {
    await event.prompt();
    return (await event.userChoice).outcome === "accepted";
  } catch {
    return false;
  }
}

// ---------------------------------------------------------- what was offered

interface HabitData {
  /** day "Not now" was tapped on the end screen's offer */
  later: string;
  /** the reader acted: installed, or added a reminder */
  done: boolean;
  /** reminder time last chosen, "HH:MM" */
  time: string;
}

const store = createLocalStore<HabitData>("gnd:habit", (raw) => {
  try {
    const p = JSON.parse(raw ?? "{}") as Partial<HabitData>;
    return {
      later: typeof p.later === "string" ? p.later : "",
      done: p.done === true,
      time: typeof p.time === "string" && /^\d{2}:\d{2}$/.test(p.time) ? p.time : "",
    };
  } catch {
    return { later: "", done: false, time: "" };
  }
});

/** Days to leave the reader alone after "Not now". */
const ASK_AGAIN_DAYS = 14;

export function habitLater(): void {
  store.set({ ...store.get(), later: localDay() });
}

export function habitDone(time?: string): void {
  const data = store.get();
  store.set({ ...data, done: true, time: time ?? data.time });
}

export function getHabit(): HabitData {
  return store.get();
}

/**
 * Whether the end screen should offer it: not for someone already on the home
 * screen, not after they acted, and not for two weeks after "Not now".
 * False on the server and before hydration.
 */
export function useHabitOffer(): boolean {
  return useSyncExternalStore(
    store.subscribe,
    () => {
      const data = store.get();
      if (data.done) return false;
      if (data.later && addDays(data.later, ASK_AGAIN_DAYS) > localDay()) return false;
      return !readDevice().standalone;
    },
    () => false,
  );
}

// One sheet serves the end screen, Settings and the first home-screen launch.
export const OPEN_HABIT_EVENT = "gnd:open-habit";

export function openHabit(): void {
  window.dispatchEvent(new Event(OPEN_HABIT_EVENT));
}

// ------------------------------------------------------------- the reminder

/** A sensible first suggestion: half past seven. */
export const DEFAULT_REMINDER = "07:30";

/** The first day of the reminder: today if that time is still ahead, else tomorrow. */
function firstDay(time: string, now: Date = new Date()): string {
  const [h, m] = time.split(":").map(Number);
  const ahead = h * 60 + m > now.getHours() * 60 + now.getMinutes();
  return (ahead ? localDay(now) : addDays(localDay(now), 1)).replace(/-/g, "");
}

/** The calendar file (iPhone, and any calendar that opens .ics files). */
export function calendarFileHref(time: string): string {
  return `/reminder.ics?t=${time.replace(":", "")}&d=${firstDay(time)}`;
}

/** Google Calendar's own "new event" page, filled in (Android, and Google users anywhere). */
export function googleCalendarHref(time: string): string {
  const day = firstDay(time);
  const [h, m] = time.split(":").map(Number);
  const end = Math.min(h * 60 + m + 10, 23 * 60 + 59);
  const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}${String(minutes % 60).padStart(2, "0")}`;
  const home = `${window.location.origin}/`;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: "Good News Daily",
    // No time zone letter: the reader's own zone applies.
    dates: `${day}T${hhmm(h * 60 + m)}00/${day}T${hhmm(end)}00`,
    recur: "RRULE:FREQ=DAILY",
    details: `Today's good news is ready.\n${home}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** "07:30" as "7:30 am". */
export function clockLabel(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
