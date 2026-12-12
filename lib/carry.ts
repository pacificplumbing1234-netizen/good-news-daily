// Carrying a reader's streak, saved stories and settings from Safari to the
// home-screen app on iPhone.
//
// iPhone gives a site added to the home screen its own empty storage: nothing
// kept in Safari comes along except cookies, and this site keeps everything in
// local storage and uses no cookies. Android does not have this problem.
//
// So the reader carries it over themselves: "Copy my streak" in Safari puts
// everything on the clipboard as one line of text, and "Bring my streak" in
// the home-screen app reads it back. Nothing leaves the phone.

const PREFIX = "GND1:";

/** Everything worth keeping. Today's reading place comes too. */
const KEYS = [
  "gnd:streak",
  "gnd:saved",
  "gnd:prefs",
  "gnd:journal",
  "gnd:recap",
  "gnd:guess",
  "gnd:progress",
  "gnd:seen",
  "gnd:seen-since",
  "gnd:first-day",
  "gnd:celebrated",
];

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(code: string): string {
  const binary = atob(code);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** True when this browser holds something a reader would miss. */
export function hasSomethingToCarry(): boolean {
  try {
    const streak = JSON.parse(window.localStorage.getItem("gnd:streak") ?? "{}") as { total?: number };
    const saved = JSON.parse(window.localStorage.getItem("gnd:saved") ?? "[]") as unknown[];
    return (streak.total ?? 0) > 0 || (Array.isArray(saved) && saved.length > 0);
  } catch {
    return false;
  }
}

/** One line of text holding the reader's data, for the clipboard. */
export function packState(): string {
  const data: Record<string, string> = {};
  for (const key of KEYS) {
    try {
      const value = window.localStorage.getItem(key);
      if (value !== null) data[key] = value;
    } catch {
      // unreadable: leave it out
    }
  }
  return PREFIX + toBase64(JSON.stringify(data));
}

/** Whether a piece of text looks like something `packState` made. */
export function looksPacked(text: string): boolean {
  return text.trim().startsWith(PREFIX);
}

/**
 * Put carried data in place. Returns false when the text is not ours. Only
 * the keys this site uses are written, and only when they hold valid JSON.
 */
export function unpackState(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed.startsWith(PREFIX)) return false;
  try {
    const data = JSON.parse(fromBase64(trimmed.slice(PREFIX.length))) as Record<string, unknown>;
    let wrote = 0;
    for (const key of KEYS) {
      const value = data[key];
      if (typeof value !== "string") continue;
      if (key !== "gnd:seen-since" && key !== "gnd:first-day") JSON.parse(value); // throws on rubbish
      window.localStorage.setItem(key, value);
      wrote++;
    }
    return wrote > 0;
  } catch {
    return false;
  }
}
