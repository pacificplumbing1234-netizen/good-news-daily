// The master profile on this phone (see lib/votes.ts for how it is kept to
// the owner alone). Two things are kept in this browser:
//   gnd:master        this phone's key, its code, and whether it is approved
//   gnd:master-votes  the votes made here, so the buttons show them at once
//                     and a vote made offline is sent later
// Neither is in "Copy my streak" (lib/carry.ts): a phone's home-screen app is
// paired on its own, so the key never goes onto the clipboard.

import { useSyncExternalStore } from "react";
import { createLocalStore } from "./local";
import type { Story } from "./types";
import { masterCode, type DownReason, type Vote } from "./votes";

export interface MasterState {
  key: string;
  code: string;
  approved: boolean;
  /** the server said the votes storage is connected */
  storage?: boolean;
  checkedAt?: string;
}

const masterStore = createLocalStore<MasterState | null>("gnd:master", (raw) => {
  if (!raw) return null;
  try {
    const m = JSON.parse(raw) as Partial<MasterState>;
    return typeof m.key === "string" && typeof m.code === "string"
      ? { key: m.key, code: m.code, approved: m.approved === true, storage: m.storage, checkedAt: m.checkedAt }
      : null;
  } catch {
    return null;
  }
});

export type LocalVote = Vote & { sent?: boolean };
const votesStore = createLocalStore<Record<string, LocalVote>>("gnd:master-votes", (raw) => {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, LocalVote>;
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
});

export function useMaster(): MasterState | null {
  return useSyncExternalStore(masterStore.subscribe, masterStore.get, () => null);
}

/** True only on a phone the server has approved. Everyone else sees nothing. */
export function useIsMaster(): boolean {
  return useMaster()?.approved === true;
}

export function useMasterVotes(): Record<string, LocalVote> {
  return useSyncExternalStore(votesStore.subscribe, votesStore.get, () => EMPTY);
}
const EMPTY: Record<string, LocalVote> = {};

async function call(action: string, extra: Record<string, unknown> = {}): Promise<Response | null> {
  const m = masterStore.get();
  if (!m) return null;
  try {
    return await fetch("/api/master", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: m.key, action, ...extra }),
    });
  } catch {
    return null; // offline
  }
}

/** Make a key for this phone (once) and return its code, for the owner to send. */
export async function becomeMaster(): Promise<MasterState> {
  const existing = masterStore.get();
  if (existing) return existing;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const key = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const state: MasterState = { key, code: await masterCode(key), approved: false };
  masterStore.set(state);
  return state;
}

/** Ask the server whether this phone is approved. */
export async function checkMaster(): Promise<MasterState | null> {
  const m = masterStore.get();
  if (!m) return null;
  const res = await call("status");
  if (!res?.ok) return m;
  const data = (await res.json()) as { approved?: boolean; storage?: boolean };
  const next = { ...m, approved: data.approved === true, storage: data.storage, checkedAt: new Date().toISOString() };
  masterStore.set(next);
  return next;
}

/** Forget the key on this phone. The code stays on the approved list until it is taken off. */
export function forgetMaster(): void {
  masterStore.set(null);
  votesStore.set({});
}

/** Send votes that have not reached the server yet. Returns how many are still waiting. */
export async function sendWaiting(): Promise<number> {
  const all = votesStore.get();
  let waiting = 0;
  for (const v of Object.values(all)) {
    if (v.sent) continue;
    const res = await call("vote", { vote: v });
    if (res?.ok) {
      const now = votesStore.get();
      if (now[v.id]?.at === v.at) votesStore.set({ ...now, [v.id]: { ...now[v.id], sent: true } });
    } else waiting++;
  }
  return waiting;
}

/** Bring this phone's copy in line with the server's (for the master page). */
export async function pullVotes(): Promise<boolean> {
  const res = await call("list");
  if (!res?.ok) return false;
  const data = (await res.json()) as { votes?: Vote[] };
  const local = votesStore.get();
  const merged: Record<string, LocalVote> = {};
  for (const v of data.votes ?? []) merged[v.id] = { ...v, sent: true };
  // A vote made here that has not been sent yet wins over the server's copy.
  for (const v of Object.values(local)) if (!v.sent) merged[v.id] = v;
  votesStore.set(merged);
  return true;
}

export interface VoteInput {
  vote: "up" | "down";
  reasons?: DownReason[];
  note?: string;
  remove?: boolean;
}

/**
 * Record a vote: on this phone at once, then on the server. Resolves to true
 * when the server has it, false when it waits on this phone to be sent later.
 */
export async function castVote(story: Story, date: string, input: VoteInput): Promise<boolean> {
  const vote: LocalVote = {
    id: story.id,
    date,
    headline: story.headline,
    source: story.source.name,
    url: story.source.url,
    category: story.category,
    vote: input.vote,
    reasons: input.vote === "down" ? (input.reasons ?? []) : [],
    ...(input.note?.trim() ? { note: input.note.trim().slice(0, 280) } : {}),
    ...(input.vote === "down" && input.remove ? { remove: true } : {}),
    at: new Date().toISOString(),
    sent: false,
  };
  votesStore.set({ ...votesStore.get(), [story.id]: vote });
  const res = await call("vote", { vote });
  if (!res?.ok) return false;
  const now = votesStore.get();
  if (now[story.id]?.at === vote.at) votesStore.set({ ...now, [story.id]: { ...vote, sent: true } });
  return true;
}

export async function takeBackVote(id: string): Promise<boolean> {
  const rest = { ...votesStore.get() };
  delete rest[id];
  votesStore.set(rest);
  const res = await call("unvote", { id });
  return Boolean(res?.ok);
}

/** The votes as a spreadsheet (CSV), newest first. */
export function votesCsv(votes: LocalVote[]): string {
  const cell = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = [["Edition", "Vote", "Headline", "Source", "Reasons", "Note", "Taken out", "Link"]];
  for (const v of [...votes].sort((a, b) => b.at.localeCompare(a.at))) {
    rows.push([
      v.date,
      v.vote === "up" ? "More like this" : "Should not run",
      v.headline,
      v.source,
      v.reasons.join("; "),
      v.note ?? "",
      v.remove ? "yes" : "",
      v.url,
    ]);
  }
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

/**
 * On opening the app: once a day, check that this phone is still approved (a
 * code taken off the list turns the buttons off), then send any votes that
 * were made offline. Does nothing on a phone that never asked to be master.
 */
export async function refreshMaster(): Promise<void> {
  const m = masterStore.get();
  if (!m) return;
  const stale = !m.checkedAt || Date.now() - Date.parse(m.checkedAt) > 86_400_000;
  if (!m.approved || stale) {
    const next = await checkMaster();
    if (!next?.approved) return;
  }
  await sendWaiting();
}
