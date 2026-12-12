// Optional profiles: sign in with an email and a six-digit code, no password.
//
// DESIGN FIRST. Every screen here is real; the service behind them is not
// built yet. Until it is:
//   - The whole feature is switched off for readers (PROFILES_LIVE = false).
//     Nobody is shown a sign-up that cannot sign them up, and the About page's
//     "no accounts" stays true.
//   - It can be looked at on any phone by opening the site once with
//     ?profile=preview (and switched off again with ?profile=off). In preview
//     the profile lives only in this browser and no email is sent.
//   - The one seam to the future service is `service` below: four calls.
//     Replacing the stand-in with real ones is the whole backend hookup.
//
// When it goes live: flip PROFILES_LIVE, replace `service`, update the About
// page and the Settings note (they say "no accounts"), and add the profile to
// what "Copy my streak" carries (lib/carry.ts).

import { useSyncExternalStore } from "react";
import { addDays, createLocalStore, localDay, readKey, writeKey } from "./local";

/** True once the sign-in service exists. Until then only a preview can see profiles. */
export const PROFILES_LIVE = false;

export interface Profile {
  email: string;
  /** first name, or "" when the reader skipped it */
  name: string;
  /** asked for the morning email */
  morning: boolean;
  /** the day the profile was made, YYYY-MM-DD */
  since: string;
}

interface ProfileData {
  profile: Profile | null;
  /** day "Not now" was tapped on an invitation */
  later: string;
}

const EMPTY: ProfileData = { profile: null, later: "" };

const store = createLocalStore<ProfileData>("gnd:profile", (raw) => {
  if (!raw) return EMPTY;
  try {
    const d = JSON.parse(raw) as Partial<ProfileData>;
    const p = d.profile;
    const profile =
      p && typeof p.email === "string" && looksLikeEmail(p.email)
        ? {
            email: p.email.slice(0, 120),
            name: typeof p.name === "string" ? p.name.trim().slice(0, 40) : "",
            morning: p.morning === true,
            since: typeof p.since === "string" ? p.since : "",
          }
        : null;
    return { profile, later: typeof d.later === "string" ? d.later : "" };
  } catch {
    return EMPTY;
  }
});

// ------------------------------------------------------------ preview switch

const PREVIEW_KEY = "gnd:profile-preview";
const PREVIEW_EVENT = "gnd:profile-preview-change";

/** Read ?profile=preview or ?profile=off from the address, once, then tidy the address. */
export function readPreviewSwitch(): void {
  const url = new URL(window.location.href);
  const value = url.searchParams.get("profile");
  if (value !== "preview" && value !== "off") return;
  try {
    if (value === "preview") window.localStorage.setItem(PREVIEW_KEY, "1");
    else window.localStorage.removeItem(PREVIEW_KEY);
  } catch {
    // storage blocked: the preview cannot be kept
  }
  url.searchParams.delete("profile");
  window.history.replaceState(null, "", url);
  window.dispatchEvent(new Event(PREVIEW_EVENT));
}

function subscribePreview(onChange: () => void): () => void {
  window.addEventListener(PREVIEW_EVENT, onChange);
  return () => window.removeEventListener(PREVIEW_EVENT, onChange);
}

/** Whether profiles are shown at all on this device. False on the server. */
export function useProfilesOn(): boolean {
  return useSyncExternalStore(
    subscribePreview,
    () => PROFILES_LIVE || readKey(PREVIEW_KEY) === "1",
    () => false,
  );
}

/** True when what is on screen is the preview, not the real thing. */
export const isPreview = () => !PROFILES_LIVE;

// ------------------------------------------------------------------- state

export interface ProfileState {
  /** profiles are shown on this device */
  on: boolean;
  profile: Profile | null;
  /** an invitation may be shown now (not signed in, and not within two weeks of "Not now") */
  invite: boolean;
}

const OFF: ProfileState = { on: false, profile: null, invite: false };
const ASK_AGAIN_DAYS = 14;

export function useProfile(): ProfileState {
  const on = useProfilesOn();
  const data = useSyncExternalStore<ProfileData | null>(store.subscribe, store.get, () => null);
  if (!on || !data) return OFF;
  const resting = data.later !== "" && addDays(data.later, ASK_AGAIN_DAYS) > localDay();
  return { on, profile: data.profile, invite: data.profile === null && !resting };
}

export function profileLater(): void {
  store.set({ ...store.get(), later: localDay() });
}

export function saveProfile(profile: Profile): void {
  store.set({ ...store.get(), profile });
  void service.save(profile);
}

export function updateProfile(change: Partial<Pick<Profile, "name" | "morning">>): void {
  const data = store.get();
  if (!data.profile) return;
  const profile = { ...data.profile, ...change };
  store.set({ ...data, profile });
  void service.save(profile);
}

/** Leave this device. The profile itself stays with the service. */
export function signOut(): void {
  store.set({ ...store.get(), profile: null });
}

/** Delete the profile for good, everywhere. */
export async function deleteProfile(): Promise<void> {
  await service.remove();
  store.set({ profile: null, later: "" });
}

// One sheet serves every invitation; `why` picks its opening words.
export type ProfileReason = "streak" | "saved" | "picks" | "settings";
export const OPEN_PROFILE_EVENT = "gnd:open-profile";

export function openProfile(why: ProfileReason = "settings"): void {
  window.dispatchEvent(new CustomEvent<ProfileReason>(OPEN_PROFILE_EVENT, { detail: why }));
}

/** "Good morning", by the reader's own clock. */
export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h >= 5 && h < 12) return "Good morning";
  if (h >= 12 && h < 18) return "Good afternoon";
  return "Good evening";
}

// ------------------------------------------------------------------- email

/** Tidy what was typed: no spaces, and the part after the @ in lower case. */
export function cleanEmail(raw: string): string {
  const text = raw.replace(/\s+/g, "");
  const at = text.lastIndexOf("@");
  return at < 0 ? text : text.slice(0, at + 1) + text.slice(at + 1).toLowerCase();
}

export function looksLikeEmail(text: string): boolean {
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(text) && text.length <= 120;
}

// Slips of the thumb seen again and again. A wrong address is the one mistake
// that locks someone out of a code-by-email sign-in, so it is worth one line.
const DOMAIN_FIXES: Record<string, string> = {
  "gmial.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmail.co": "gmail.com",
  "hotmial.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yhoo.com": "yahoo.com",
  "iclod.com": "icloud.com",
  "icoud.com": "icloud.com",
  "icloud.co": "icloud.com",
  "outlok.com": "outlook.com",
  "outloo.com": "outlook.com",
};
const ENDING_FIXES: [RegExp, string][] = [
  [/\.(con|cmo|ocm|vom|xom|comm|coom)$/, ".com"],
  [/\.(ner|nte)$/, ".net"],
  [/\.(ogr|orgg)$/, ".org"],
];

/** A likely correction for a mistyped address ("…@gmial.com"), or null. */
export function emailSuggestion(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const name = email.slice(0, at + 1);
  let domain = email.slice(at + 1).toLowerCase();
  for (const [wrong, right] of ENDING_FIXES) domain = domain.replace(wrong, right);
  domain = DOMAIN_FIXES[domain] ?? domain;
  const fixed = name + domain;
  return fixed !== email && looksLikeEmail(fixed) ? fixed : null;
}

// ------------------------------------------------- the seam to the service

export type SendResult = { ok: true } | { ok: false; why: "offline" | "busy" };
export type CheckResult =
  | { ok: true; /** a profile that already exists for this address, when signing back in */ known: Pick<Profile, "name" | "morning"> | null }
  | { ok: false; why: "wrong" | "expired" | "offline" };

export interface ProfileService {
  /** Email a six-digit code to this address. */
  sendCode(email: string): Promise<SendResult>;
  /** Check the code the reader typed. */
  checkCode(email: string, code: string): Promise<CheckResult>;
  /** Keep the profile (and, when live, the reader's streak, saves and settings). */
  save(profile: Profile): Promise<void>;
  /** Delete the profile and everything kept with it. */
  remove(): Promise<void>;
}

const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * The stand-in: nothing leaves the phone. It waits as a real service would, so
 * the waiting states can be seen; accepts any six digits except 000000, so the
 * "that code did not match" state can be seen too.
 */
const standIn: ProfileService = {
  async sendCode() {
    await pause(900);
    return navigator.onLine ? { ok: true } : { ok: false, why: "offline" };
  },
  async checkCode(_email, code) {
    await pause(800);
    if (!navigator.onLine) return { ok: false, why: "offline" };
    return code === "000000" ? { ok: false, why: "wrong" } : { ok: true, known: null };
  },
  async save() {
    writeKey("gnd:profile-saved", new Date().toISOString());
  },
  async remove() {
    await pause(500);
  },
};

export const service: ProfileService = standIn;
