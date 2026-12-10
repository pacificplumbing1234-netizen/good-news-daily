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

export function getFlag(name: string): boolean {
  return read(`gnd:${name}`) === "1";
}

export function setFlag(name: string): void {
  write(`gnd:${name}`, "1");
}
