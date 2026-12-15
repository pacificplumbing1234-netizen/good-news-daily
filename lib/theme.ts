// Light and dark. The choice is one of the reader's preferences (gnd:prefs, so
// it stays on this device and travels with "Copy my streak"). What it changes is
// one mark on the page, data-theme="light", which the stylesheet reads; without
// the mark the app is dark, as it was designed. The same mark is set before the
// first paint by the head script (lib/prefs-script.ts): keep the two in step.

import { getPrefs, saveTheme, type ThemeChoice } from "./prefs";
import { THEME_COLORS } from "./prefs-script";

export type Look = "light" | "dark";

const PHONE_IS_LIGHT = "(prefers-color-scheme: light)";
const REVEAL_MS = 480;

/** What a choice looks like right now: "auto" asks the phone. */
export function lookOf(choice: ThemeChoice): Look {
  if (choice !== "auto") return choice;
  return window.matchMedia(PHONE_IS_LIGHT).matches ? "light" : "dark";
}

/** The look on screen at this moment. */
export function currentLook(): Look {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function paint(look: Look): void {
  const page = document.documentElement;
  if (look === "light") page.setAttribute("data-theme", "light");
  else page.removeAttribute("data-theme");
  // The color of the phone's own bar around the page.
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[look]);
}

/** Bring the page in line with the saved choice (another tab, or the phone, changed it). */
export function syncTheme(): void {
  const look = lookOf(getPrefs().theme);
  if (look !== currentLook()) paint(look);
}

/** Keep following the saved choice and, for "auto", the phone. Returns the way to stop. */
export function watchTheme(subscribe: (onChange: () => void) => () => void): () => void {
  const phone = window.matchMedia(PHONE_IS_LIGHT);
  const stop = subscribe(syncTheme);
  phone.addEventListener("change", syncTheme);
  syncTheme();
  return () => {
    stop();
    phone.removeEventListener("change", syncTheme);
  };
}

/**
 * Save a choice and show it. When the look changes, the new one opens out in a
 * circle from the button that was pressed. Browsers without view transitions,
 * and readers who asked for less motion, get the change at once.
 */
export function chooseTheme(choice: ThemeChoice, from?: Element): void {
  const look = lookOf(choice);
  const apply = () => {
    paint(look);
    saveTheme(choice);
  };
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (look === currentLook() || calm || !from || typeof document.startViewTransition !== "function") {
    apply();
    return;
  }

  const box = from.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const reach = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const page = document.documentElement;
  page.setAttribute("data-theme-moving", "");
  const change = document.startViewTransition(apply);
  change.ready
    .then(() =>
      page.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] },
        { duration: REVEAL_MS, easing: "cubic-bezier(0.77, 0, 0.175, 1)", pseudoElement: "::view-transition-new(root)" },
      ),
    )
    .catch(() => {}); // the change itself has still been made
  void change.finished.finally(() => page.removeAttribute("data-theme-moving")).catch(() => {});
}
