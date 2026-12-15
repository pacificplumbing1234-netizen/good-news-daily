"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect } from "react";
import { subscribePrefs } from "@/lib/prefs";
import { chooseTheme, currentLook, watchTheme } from "@/lib/theme";

/** Mounted once in the layout: follows the saved choice, other tabs and the phone. */
export function ThemeWatcher() {
  useEffect(() => watchTheme(subscribePrefs), []);
  return null;
}

/**
 * One tap between light and dark, on the app's name bar. It shows where the tap
 * goes: a sun in the dark, a moon in the light (the stylesheet picks which).
 * "Match phone" lives in Settings; a tap here is a choice of its own.
 */
export function ThemeButton() {
  return (
    <button
      type="button"
      className="icon-btn theme-btn"
      aria-label="Switch between light and dark"
      onClick={(e) => chooseTheme(currentLook() === "light" ? "dark" : "light", e.currentTarget)}
    >
      <Sun className="theme-sun" aria-hidden="true" />
      <Moon className="theme-moon" aria-hidden="true" />
    </button>
  );
}
