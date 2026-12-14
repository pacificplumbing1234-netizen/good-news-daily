// The owner's votes on stories, shared by the master profile (browser), the
// votes route (server) and the pipeline. See CLAUDE.md, thirty-first batch.
//
// Blake, 2026-12-13: "a master profile so I can [vote stories up or down]
// which will help train the model and selecting them in the future ... make
// this so even if I share the link, it won't show up for other people but
// just myself."
//
// How "just myself" works: a phone becomes the master by making a long random
// key that never leaves it except to our own server. The server knows a phone
// only by a short code made from that key (masterCode), and accepts votes only
// from keys whose code is listed in data/masters.json, which is in the repo
// and changed only by a commit. A link carries no key, so a shared link shows
// nothing extra, and a key on another phone is not on the list.

/** What the owner can say about a story. */
export const DOWN_REASONS = {
  small: "Too small",
  "not-good": "Not good news",
  boring: "Not interesting",
  repeat: "Seen it before",
  wrong: "Something is wrong in it",
  other: "Other",
} as const;
export type DownReason = keyof typeof DOWN_REASONS;

export interface Vote {
  /** story id */
  id: string;
  /** edition date the story ran in */
  date: string;
  headline: string;
  source: string;
  url: string;
  category: string;
  vote: "up" | "down";
  reasons: DownReason[];
  /** a few words of his own, optional */
  note?: string;
  /** take the story out of the edition for everyone (data/hidden.json) */
  remove?: boolean;
  /** ISO time of the vote */
  at: string;
}

export interface VotesFile {
  votes: Record<string, Vote>;
  updatedAt: string;
}

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * The public name of a master key: 16 letters and digits from its SHA-256
 * (80 bits, far too many to guess), grouped in fours. Safe to show and to send
 * in a message; the key itself is never shown.
 */
export async function masterCode(key: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5 && out.length < 16) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    if (out.length >= 16) break;
  }
  return out.match(/.{4}/g)!.join("-");
}

/** Make sure a vote from the browser has only what we store, and sane lengths. */
export function cleanVote(raw: unknown): Vote | null {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Record<string, unknown>;
  const str = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : "");
  const id = str(v.id, 40);
  const vote = v.vote === "up" || v.vote === "down" ? v.vote : null;
  if (!id || !vote) return null;
  const reasons = Array.isArray(v.reasons)
    ? [...new Set(v.reasons.filter((r): r is DownReason => typeof r === "string" && r in DOWN_REASONS))]
    : [];
  const note = str(v.note, 280);
  return {
    id,
    date: /^\d{4}-\d{2}-\d{2}$/.test(str(v.date, 10)) ? str(v.date, 10) : "",
    headline: str(v.headline, 200),
    source: str(v.source, 100),
    url: str(v.url, 500),
    category: str(v.category, 30),
    vote,
    reasons: vote === "down" ? reasons : [],
    ...(note ? { note } : {}),
    ...(vote === "down" && v.remove === true ? { remove: true } : {}),
    at: new Date().toISOString(),
  };
}

/**
 * Who a GitHub Actions sign-in token for reading the votes is made out to.
 * The pipeline asks GitHub for a token with this audience; the votes route
 * accepts only tokens from GitHub, for this audience, from this repository.
 */
export const VOTES_AUDIENCE = "good-news-daily-votes";
