import { USER_AGENT } from "./sources";

export interface FetchResult {
  ok: boolean;
  status: number;
  text: string;
  error?: string;
  finalUrl?: string;
}

/**
 * Polite GET: identifies the bot, times out, and can stop reading after
 * `maxBytes` (used for the single og:image lookup, which only needs <head>).
 */
export async function fetchText(
  url: string,
  opts: { timeoutMs?: number; maxBytes?: number; accept?: string } = {},
): Promise<FetchResult> {
  const { timeoutMs = 10_000, maxBytes, accept } = opts;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          accept ??
          "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5",
      },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, status: res.status, text: "", error: `HTTP ${res.status}` };
    }
    if (!maxBytes || !res.body) {
      return { ok: true, status: res.status, text: await res.text(), finalUrl: res.url };
    }
    // Read only the first maxBytes, then hang up.
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
    await reader.cancel().catch(() => {});
    const buf = Buffer.concat(chunks).subarray(0, maxBytes);
    return { ok: true, status: res.status, text: buf.toString("utf8"), finalUrl: res.url };
  } catch (err) {
    const e = err as Error;
    const msg = e.name === "AbortError" ? `timeout after ${timeoutMs}ms` : e.message;
    return { ok: false, status: 0, text: "", error: msg };
  } finally {
    clearTimeout(timer);
  }
}

// ---- feeds, one publisher at a time ---------------------------------------

/** Sites that are one network behind the scenes, and count our requests together. */
const SAME_NETWORK: Record<string, string> = {
  "phys.org": "science-x",
  "medicalxpress.com": "science-x",
  "techxplore.com": "science-x",
};
const SAME_SITE_GAP_MS = 1_000;
const TOO_MANY_REQUESTS_PAUSE_MS = 8_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const lastRequestTo = new Map<string, Promise<unknown>>();

function siteOf(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return SAME_NETWORK[host] ?? host;
  } catch {
    return url;
  }
}

/**
 * Fetch a feed without crowding its publisher. We read up to a dozen feeds
 * from some sites (Phys.org and its sister sites, ScienceDaily, The Guardian).
 * Asking for them all at once got three answered "429 Too Many Requests" on
 * 2026-12-12, so feeds from one site are asked for one at a time, a second
 * apart. A 429 is a request to slow down, not a block: wait, ask once more,
 * and if the answer is still no, do without that feed this time.
 */
/**
 * One request to a site at a time, a second apart, for a story's own page
 * (pipeline/page.ts). It shares the queue with the feeds, so a page is never
 * asked for while a feed from the same site is. Unlike a feed there is no
 * second try: any refusal, a 429 included, is the answer.
 */
export function fetchPolitely(
  url: string,
  opts: { timeoutMs?: number; maxBytes?: number; accept?: string } = {},
): Promise<FetchResult> {
  const site = siteOf(url);
  const turn = (lastRequestTo.get(site) ?? Promise.resolve()).then(async () => {
    const res = await fetchText(url, opts);
    await sleep(SAME_SITE_GAP_MS);
    return res;
  });
  lastRequestTo.set(
    site,
    turn.catch(() => undefined),
  );
  return turn;
}

export function fetchFeed(url: string): Promise<FetchResult> {
  const site = siteOf(url);
  const turn = (lastRequestTo.get(site) ?? Promise.resolve()).then(async () => {
    let res = await fetchText(url);
    if (res.status === 429) {
      await sleep(TOO_MANY_REQUESTS_PAUSE_MS);
      res = await fetchText(url);
    }
    await sleep(SAME_SITE_GAP_MS);
    return res;
  });
  lastRequestTo.set(
    site,
    turn.catch(() => undefined),
  );
  return turn;
}
