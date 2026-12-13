import { Readability } from "@mozilla/readability";
import { JSDOM, VirtualConsole } from "jsdom";
import pLimit from "p-limit";
import { titleTokens } from "./dedupe";
import { fetchPolitely, fetchText, type FetchResult } from "./fetch";
import { ROBOTS_TOKEN } from "./sources";

/**
 * Reading a story's own page.
 *
 * Blake, 2026-12-13: summaries should run five or six sentences, and the feeds
 * of most publishers carry only two or three lines. He agreed to let the card
 * writer read the article itself. This file is everything that rule allows,
 * and it is deliberately narrow:
 *
 * - Stories are still FOUND only in official feeds. A page is read only for a
 *   story already picked for the card writer, and only when its feed text is
 *   too short for a full summary (`needsPage`).
 * - One plain request per story, identified as us, with no cookies, at most
 *   one request at a time to a site. The photo step reuses the same copy
 *   (`fetchedPage`), so a story's page is never asked for twice.
 * - Only where the site allows it: its robots.txt must allow us, AND must not
 *   shut out AI readers (`AI_READERS`). A publisher who has told AI systems to
 *   stay away means us too, whatever name we go by. `NEVER_READ_HOSTS` is for
 *   any publisher who asks us directly.
 * - Never past a paywall or a block. A refusal (401, 403, 429, a captcha page)
 *   is taken as the answer: no second try, no other route, no archive copy.
 *   A page that marks itself as not free is not used, even for its free opening.
 * - The page's words are used to write our own summary and are then gone.
 *   They are never shown, never logged and never written to disk: not to the
 *   edition, the reserve, the inbox or the report. Keep it that way.
 *
 * When a page cannot be read for any reason the story simply keeps the summary
 * its feed text supports, as every story did before this.
 */

/** Switch for the whole thing. `npm run pipeline -- --no-pages` also turns it off for one run. */
export const READ_PAGES = true;

/** Publishers who have asked us not to read their pages (hostnames, no "www."). */
export const NEVER_READ_HOSTS = new Set<string>([]);

/** A story whose feed text has fewer words than this gets its page read. */
export const PAGE_WHEN_UNDER_WORDS = 200;
/** How much of the article the writer is given: the opening, where the facts are. */
const PAGE_TEXT_MAX_CHARS = 6_000;
/** Less than this is a stub, a teaser, or not the article at all. */
const PAGE_TEXT_MIN_WORDS = 150;
const PAGE_MAX_BYTES = 2_000_000;
const PAGE_TIMEOUT_MS = 9_000;

/**
 * Names AI companies give their readers. A site that disallows any of these
 * for the page has said "no AI readers", and we honor that. The first five are
 * Anthropic's (our writer is Claude); the rest are the names publishers most
 * often use to say it.
 */
const AI_READERS = [
  "claudebot",
  "claude-user",
  "claude-searchbot",
  "claude-web",
  "anthropic-ai",
  "gptbot",
  "chatgpt-user",
  "oai-searchbot",
  "google-extended",
  "ccbot",
  "perplexitybot",
];

const countWords = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export function needsPage(item: { description: string; detail?: string }): boolean {
  return countWords(item.detail ?? item.description) < PAGE_WHEN_UNDER_WORDS;
}

// ---- robots.txt ------------------------------------------------------------

interface RobotsGroup {
  agents: string[];
  allow: string[];
  disallow: string[];
}

const robotsCache = new Map<string, Promise<RobotsGroup[] | "unavailable">>();

function parseRobots(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], allow: [], disallow: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!current) continue;
      if (field === "allow" && value) current.allow.push(value);
      if (field === "disallow" && value) current.disallow.push(value);
    }
  }
  return groups;
}

function ruleMatches(rule: string, path: string): boolean {
  const anchored = rule.endsWith("$");
  const body = anchored ? rule.slice(0, -1) : rule;
  const pattern = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${pattern}${anchored ? "$" : ""}`).test(path);
}

/** Longest matching rule wins; ties go to allow. */
function groupsAllow(groups: RobotsGroup[], path: string): boolean {
  const allow = groups.flatMap((g) => g.allow);
  const disallow = groups.flatMap((g) => g.disallow);
  const longest = (list: string[]) =>
    list.filter((r) => ruleMatches(r, path)).reduce((max, r) => Math.max(max, r.length), -1);
  return longest(allow) >= longest(disallow);
}

function robotsFor(url: URL): Promise<RobotsGroup[] | "unavailable"> {
  let pending = robotsCache.get(url.origin);
  if (!pending) {
    pending = (async () => {
      const res = await fetchText(`${url.origin}/robots.txt`, { timeoutMs: 5000, accept: "text/plain, */*" });
      if (res.ok) return parseRobots(res.text);
      // No robots.txt (404 and friends) means no restrictions.
      if (res.status >= 400 && res.status < 500 && res.status !== 429) return [];
      return "unavailable" as const;
    })();
    robotsCache.set(url.origin, pending);
  }
  return pending;
}

/** The rules that apply to us: the group that names us, else the "*" group. */
function oursOf(groups: RobotsGroup[]): RobotsGroup[] {
  const named = groups.filter((g) => g.agents.some((a) => a.length > 2 && ROBOTS_TOKEN.includes(a)));
  return named.length ? named : groups.filter((g) => g.agents.includes("*"));
}

/**
 * May we make a request for this address at all (the photo step's one look at
 * a page uses this)? A robots.txt we could not read means "do not fetch".
 */
export async function robotsAllows(url: string): Promise<boolean> {
  const u = new URL(url);
  const groups = await robotsFor(u);
  if (groups === "unavailable") return false;
  return groupsAllow(oursOf(groups), u.pathname + u.search);
}

/**
 * May we read this page to write from it? Stricter: we must be allowed, and no
 * AI reader may be turned away from it.
 */
async function mayRead(url: string): Promise<"yes" | "robots" | "ai-opt-out"> {
  const u = new URL(url);
  const groups = await robotsFor(u);
  if (groups === "unavailable") return "robots";
  const path = u.pathname + u.search;
  if (!groupsAllow(oursOf(groups), path)) return "robots";
  for (const agent of AI_READERS) {
    const theirs = groups.filter((g) => g.agents.includes(agent));
    if (theirs.length > 0 && !groupsAllow(theirs, path)) return "ai-opt-out";
  }
  return "yes";
}

/**
 * Going by the site's rules alone, could this story's page be read? No page is
 * fetched: only the site's robots.txt, which is kept for the rest of the run.
 * Selection uses it to prefer, between equal stories, one that can be told in full.
 */
export async function canRead(url: string): Promise<boolean> {
  try {
    if (NEVER_READ_HOSTS.has(new URL(url).hostname.replace(/^www\./, ""))) return false;
    return (await mayRead(url)) === "yes";
  } catch {
    return false;
  }
}

// ---- the page itself -------------------------------------------------------

const pages = new Map<string, Promise<FetchResult>>();

/** The copy of a page already fetched in this run, if there is one (the photo step reuses it). */
export function fetchedPage(url: string): Promise<FetchResult> | undefined {
  return pages.get(url);
}

function fetchPage(url: string): Promise<FetchResult> {
  let pending = pages.get(url);
  if (!pending) {
    pending = fetchPolitely(url, {
      timeoutMs: PAGE_TIMEOUT_MS,
      maxBytes: PAGE_MAX_BYTES,
      accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
    });
    pages.set(url, pending);
  }
  return pending;
}

/** The page says, in its own markup, that the article is not free to read. */
function marksItselfPaid(html: string): boolean {
  if (/"isAccessibleForFree"\s*:\s*"?false"?/i.test(html)) return true;
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (key !== "article:content_tier") continue;
    const tier = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    if (tier === "locked" || tier === "metered") return true;
  }
  return false;
}

/**
 * Lines a site puts around its articles that are no part of them: asking for
 * subscriptions and donations, newsletter sign-ups, comment and affiliate
 * notices. The writer is told to ignore such lines too; this takes the common
 * ones out before it ever sees them.
 */
const SITE_PROMPT =
  /\b(subscri(be|ption)|newsletter|patreon|substack|donat(e|ion)|affiliate links?|comment policy|sign up (for|to)|click here|follow us on|all rights reserved|cookies?)\b/i;

function withoutSitePrompts(text: string): string {
  return text
    .split(/(?<=[.!?])\s+(?=["“(]?[A-Z0-9])/)
    .filter((sentence) => !SITE_PROMPT.test(sentence))
    .join(" ");
}

/**
 * The article's words, taken from the page the way a browser's reader view
 * does (Mozilla's Readability). Scripts on the page are never run and nothing
 * else is loaded. Returns null when no article can be made out.
 */
export function articleText(html: string, url: string): string | null {
  let dom: JSDOM | null = null;
  try {
    // A console of its own, attached to nothing, so a page's broken CSS is not printed.
    dom = new JSDOM(html, { url, virtualConsole: new VirtualConsole() });
    const article = new Readability(dom.window.document, { maxElemsToParse: 60_000 }).parse();
    const text = withoutSitePrompts((article?.textContent ?? "").replace(/\s+/g, " ").trim());
    if (!text) return null;
    if (text.length <= PAGE_TEXT_MAX_CHARS) return text;
    // Stop at the end of a sentence, not mid-word.
    const cut = text.slice(0, PAGE_TEXT_MAX_CHARS);
    const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
    return end > PAGE_TEXT_MAX_CHARS * 0.6 ? cut.slice(0, end + 1) : cut;
  } catch {
    return null;
  } finally {
    dom?.window.close();
  }
}

export type PageOutcome =
  | "read"
  /** the site's robots.txt does not allow us, or could not be read */
  | "robots"
  /** the site turns AI readers away */
  | "ai-opt-out"
  /** the publisher asked us not to */
  | "asked-not-to"
  /** the site refused the request (401, 403, 429, a timeout) */
  | "refused"
  | "paywall"
  /** no article could be made out, or too little of one */
  | "thin"
  /** the page was not about this story (a consent page, a redirect) */
  | "other-page";

export interface PageWant {
  id: string;
  url: string;
  /** the story's title, to check that the page is about it */
  title: string;
  /** our own headline rather than the publisher's title: a looser match is expected */
  ownWords?: boolean;
}

export interface PagesRead {
  /** story id to article text. In memory only: never write this anywhere. */
  texts: Map<string, string>;
  counts: Record<PageOutcome, number> & { wanted: number };
  /** which sites gave which answer, for the report (hostnames only, no text) */
  byHost: Record<string, PageOutcome>;
}

async function readOne(want: PageWant): Promise<{ outcome: PageOutcome; text?: string }> {
  let host: string;
  try {
    host = new URL(want.url).hostname.replace(/^www\./, "");
  } catch {
    return { outcome: "refused" };
  }
  if (NEVER_READ_HOSTS.has(host)) return { outcome: "asked-not-to" };
  const allowed = await mayRead(want.url);
  if (allowed !== "yes") return { outcome: allowed };

  const res = await fetchPage(want.url);
  if (!res.ok) return { outcome: res.status === 402 ? "paywall" : "refused" };
  if (marksItselfPaid(res.text)) return { outcome: "paywall" };

  const text = articleText(res.text, res.finalUrl ?? want.url);
  if (!text || countWords(text) < PAGE_TEXT_MIN_WORDS) return { outcome: "thin" };

  // The page has to be about this story: most of the title's words appear in it.
  const title = [...titleTokens(want.title)];
  const body = titleTokens(text);
  const found = title.filter((w) => body.has(w)).length;
  if (title.length >= 2 && found / title.length < (want.ownWords ? 0.4 : 0.5)) return { outcome: "other-page" };

  return { outcome: "read", text };
}

/** Read the pages of these stories, where that is allowed. Failures are quiet: the story keeps its feed text. */
export async function readPages(wants: PageWant[], log: (msg: string) => void): Promise<PagesRead> {
  const counts: PagesRead["counts"] = {
    wanted: wants.length,
    read: 0,
    robots: 0,
    "ai-opt-out": 0,
    "asked-not-to": 0,
    refused: 0,
    paywall: 0,
    thin: 0,
    "other-page": 0,
  };
  const texts = new Map<string, string>();
  const byHost: Record<string, PageOutcome> = {};
  if (wants.length === 0) return { texts, counts, byHost };

  // A few sites at once; one request at a time within a site (fetchPolitely).
  const limit = pLimit(6);
  await Promise.all(
    wants.map((want) =>
      limit(async () => {
        const { outcome, text } = await readOne(want).catch(() => ({ outcome: "refused" as const, text: undefined }));
        counts[outcome]++;
        try {
          byHost[new URL(want.url).hostname.replace(/^www\./, "")] = outcome;
        } catch {
          // not a URL: already counted as refused
        }
        if (outcome === "read" && text) texts.set(want.id, text);
      }),
    ),
  );
  const notRead = (Object.entries(counts) as [string, number][])
    .filter(([k, n]) => k !== "wanted" && k !== "read" && n > 0)
    .map(([k, n]) => `${n} ${k}`)
    .join(", ");
  log(`article pages: read ${counts.read} of ${counts.wanted} wanted` + (notRead ? ` (left alone: ${notRead})` : ""));
  return { texts, counts, byHost };
}
