"use client";

import { useSyncExternalStore } from "react";
import { createLocalStore } from "./local";

// DESIGN PREVIEW (branch feature/profile, not on main). The profile here lives
// only in this browser so the invitation, the sheet and the greeting can be
// looked at. Real accounts need a sign-in service and a database; when those
// exist, this store becomes the signed-in session and the copy stays as is.

export interface Profile {
  /** first name, as typed */
  name: string;
  email: string;
}

interface ProfileData {
  profile: Profile | null;
  /** the reader tapped "Not now" on the invitation */
  inviteDismissed: boolean;
}

const EMPTY: ProfileData = { profile: null, inviteDismissed: false };

function parse(raw: string | null): ProfileData {
  if (!raw) return EMPTY;
  try {
    const d = JSON.parse(raw) as Partial<ProfileData>;
    const p = d.profile;
    const profile =
      p && typeof p.name === "string" && p.name.trim() && typeof p.email === "string"
        ? { name: p.name.trim().slice(0, 40), email: p.email.trim().slice(0, 120) }
        : null;
    return { profile, inviteDismissed: d.inviteDismissed === true };
  } catch {
    return EMPTY;
  }
}

const store = createLocalStore<ProfileData>("gnd:profile", parse);

/** null until the browser has been read, so nothing flashes on load. */
export function useProfile(): ProfileData | null {
  return useSyncExternalStore(store.subscribe, store.get, () => null);
}

export function saveProfile(profile: Profile): void {
  store.set({ ...store.get(), profile });
}

export function dismissInvite(): void {
  store.set({ ...store.get(), inviteDismissed: true });
}

export function clearProfile(): void {
  store.set({ ...store.get(), profile: null });
}

/** "Good morning", by the reader's own clock. */
export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 5) return "Good evening";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}
