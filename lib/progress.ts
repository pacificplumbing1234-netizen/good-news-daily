// Reading progress lives only in this browser's localStorage. Nothing is sent
// anywhere. Every access is wrapped because private browsing can throw.

export interface Progress {
  /** edition date this progress belongs to */
  date: string;
  seenIds: string[];
  activeMs: number;
}

const KEY = "gnd:progress";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // storage full or blocked: progress simply does not persist
  }
}

/** Progress for this edition, or a fresh record when it is a new day. */
export function loadProgress(date: string): Progress {
  const raw = read(KEY);
  if (raw) {
    try {
      const p = JSON.parse(raw) as Partial<Progress>;
      if (p.date === date && Array.isArray(p.seenIds)) {
        return {
          date,
          seenIds: p.seenIds.filter((x): x is string => typeof x === "string"),
          activeMs: typeof p.activeMs === "number" && p.activeMs > 0 ? p.activeMs : 0,
        };
      }
    } catch {
      // corrupted: start over
    }
  }
  return { date, seenIds: [], activeMs: 0 };
}

export function saveProgress(progress: Progress): void {
  write(KEY, JSON.stringify(progress));
}

// Stories this reader has already seen on earlier days, so "Want more" only
// offers ones that are new to them. Ids only, newest last, capped.
const SEEN_KEY = "gnd:seen";
const MAX_SEEN = 600;

function readSeen(): string[] {
  try {
    const list = JSON.parse(read(SEEN_KEY) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/**
 * The day this history began on this phone. Editions from before it have no
 * record of which stories were read, so "Want more" has to judge them by day.
 */
export function seenSince(today: string): string {
  const stored = read(`${SEEN_KEY}-since`);
  if (stored && /^\d{4}-\d{2}-\d{2}$/.test(stored)) return stored;
  write(`${SEEN_KEY}-since`, today);
  return today;
}

export function seenHistory(): Set<string> {
  return new Set(readSeen());
}

export function rememberSeen(id: string): void {
  const list = readSeen();
  if (list.includes(id)) return;
  list.push(id);
  write(SEEN_KEY, JSON.stringify(list.slice(-MAX_SEEN)));
}

export function getFlag(name: string): boolean {
  return read(`gnd:${name}`) === "1";
}

export function setFlag(name: string): void {
  write(`gnd:${name}`, "1");
}
