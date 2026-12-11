// Small JSON stores kept in this browser's localStorage, readable from React
// with useSyncExternalStore. Nothing here is ever sent anywhere. Every access
// is wrapped because private browsing and full storage can throw.

const CHANGE = "gnd:store-change";

export function readKey(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeKey(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // storage full or blocked: the change simply does not persist
  }
  window.dispatchEvent(new CustomEvent(CHANGE, { detail: key }));
}

export interface LocalStore<T> {
  /** current value (the same object until the stored text changes) */
  get: () => T;
  /** value used on the server and during hydration */
  getServer: () => T;
  subscribe: (onChange: () => void) => () => void;
  set: (value: T) => void;
}

/**
 * One key, parsed once per change. `parse` receives the raw text (or null)
 * and must always return a usable value.
 */
export function createLocalStore<T>(key: string, parse: (raw: string | null) => T): LocalStore<T> {
  const empty = parse(null);
  let lastRaw: string | null | undefined;
  let lastValue = empty;

  const get = () => {
    const raw = readKey(key);
    if (raw !== lastRaw) {
      lastRaw = raw;
      lastValue = raw === null ? empty : parse(raw);
    }
    return lastValue;
  };

  const subscribe = (onChange: () => void) => {
    const onLocal = (e: Event) => {
      if ((e as CustomEvent<string>).detail === key) onChange();
    };
    // another tab of the same site changed it
    const onStorage = (e: StorageEvent) => {
      if (e.key === key || e.key === null) onChange();
    };
    window.addEventListener(CHANGE, onLocal);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHANGE, onLocal);
      window.removeEventListener("storage", onStorage);
    };
  };

  return {
    get,
    getServer: () => empty,
    subscribe,
    set: (value: T) => writeKey(key, JSON.stringify(value)),
  };
}

/** This device's calendar date (YYYY-MM-DD) in its own time zone. */
export function localDay(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** YYYY-MM-DD shifted by whole days (calendar math, no time zone surprises). */
export function addDays(day: string, delta: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + delta));
  return t.toISOString().slice(0, 10);
}
