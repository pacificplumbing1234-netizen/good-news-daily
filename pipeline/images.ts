import pLimit from "p-limit";
import type { StoryImage } from "../lib/types";
import type { Enriched } from "./enrich";
import { fetchText } from "./fetch";
import { decodeEntities } from "./normalize";
import { ROBOTS_TOKEN, USER_AGENT } from "./sources";

export interface ImageCounts {
  feed: number;
  ogImage: number;
  pexels: number;
  none: number;
  robotsBlocked: number;
  pexelsRequests: number;
}

// ---- robots.txt ------------------------------------------------------------

interface RobotsRules {
  allow: string[];
  disallow: string[];
}

const robotsCache = new Map<string, Promise<RobotsRules | "unavailable">>();

function parseRobots(text: string): RobotsRules {
  // Collect rules for the group that names us, else the "*" group.
  const groups: { agents: string[]; allow: string[]; disallow: string[] }[] = [];
  let current: (typeof groups)[number] | null = null;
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
  const named = groups.filter((g) => g.agents.some((a) => a.length > 2 && ROBOTS_TOKEN.includes(a)));
  const chosen = named.length ? named : groups.filter((g) => g.agents.includes("*"));
  return {
    allow: chosen.flatMap((g) => g.allow),
    disallow: chosen.flatMap((g) => g.disallow),
  };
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

/** Longest matching rule wins; ties go to allow. Unknown robots.txt means "do not fetch". */
async function robotsAllows(url: string): Promise<boolean> {
  const u = new URL(url);
  let pending = robotsCache.get(u.origin);
  if (!pending) {
    pending = (async () => {
      const res = await fetchText(`${u.origin}/robots.txt`, { timeoutMs: 5000, accept: "text/plain, */*" });
      if (res.ok) return parseRobots(res.text);
      // No robots.txt (404 and friends) means no restrictions.
      if (res.status >= 400 && res.status < 500 && res.status !== 429) return { allow: [], disallow: [] };
      return "unavailable" as const;
    })();
    robotsCache.set(u.origin, pending);
  }
  const rules = await pending;
  if (rules === "unavailable") return false;
  const path = u.pathname + u.search;
  const longest = (list: string[]) =>
    list.filter((r) => ruleMatches(r, path)).reduce((max, r) => Math.max(max, r.length), -1);
  return longest(rules.allow) >= longest(rules.disallow);
}

// ---- og:image --------------------------------------------------------------

function extractOgImage(html: string, pageUrl: string): string | undefined {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const wanted of ["og:image:secure_url", "og:image", "twitter:image", "twitter:image:src"]) {
    for (const tag of tags) {
      const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
      if (key !== wanted) continue;
      const content = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1];
      if (!content) continue;
      try {
        const u = new URL(decodeEntities(content.trim()), pageUrl);
        if (u.protocol === "http:") u.protocol = "https:";
        if (u.protocol !== "https:") continue;
        if (/\.(svg|gif)(\?|$)/i.test(u.pathname)) continue;
        // Site-wide placeholders are worse than our own designed fallback.
        if (/(default|placeholder|logo|favicon|social[-_]?share|og[-_]?default)/i.test(u.pathname)) continue;
        return u.toString();
      } catch {
        // try the next tag
      }
    }
  }
  return undefined;
}

// ---- Pexels ----------------------------------------------------------------

interface PexelsPhoto {
  id: number;
  url: string;
  alt?: string;
  photographer: string;
  photographer_url: string;
  src: { portrait?: string; large2x?: string; large?: string };
}

async function searchPexels(query: string, key: string, used: Set<number>): Promise<PexelsPhoto | null> {
  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=portrait&per_page=8`;
  try {
    const res = await fetch(url, {
      headers: { Authorization: key, "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { photos?: PexelsPhoto[] };
    const photo = (data.photos ?? []).find((p) => !used.has(p.id) && (p.src.portrait || p.src.large2x));
    if (!photo) return null;
    used.add(photo.id);
    return photo;
  } catch {
    return null;
  }
}

// ---- main ------------------------------------------------------------------

export async function resolveImages(
  stories: Enriched[],
  log: (msg: string) => void,
): Promise<{ images: Map<string, StoryImage>; counts: ImageCounts }> {
  const counts: ImageCounts = { feed: 0, ogImage: 0, pexels: 0, none: 0, robotsBlocked: 0, pexelsRequests: 0 };
  const images = new Map<string, StoryImage>();
  const pexelsKey = process.env.PEXELS_API_KEY?.trim();
  if (!pexelsKey) log("PEXELS_API_KEY not set: stories without a publisher image get the designed gradient card");
  const usedPexels = new Set<number>();

  // Hotlink only, never re-host. A small concurrency limit keeps us polite.
  const limit = pLimit(4);
  await Promise.all(
    stories.map((story) =>
      limit(async () => {
        const { item } = story.triaged;
        const publisher = (url: string): StoryImage => ({
          url,
          kind: "publisher",
          credit: `Photo: ${item.sourceName}`,
          creditUrl: item.url,
          alt: `Photo from the ${item.sourceName} story`,
        });

        // 1. The feed's own image.
        if (item.imageUrl) {
          counts.feed++;
          images.set(item.id, publisher(item.imageUrl));
          return;
        }

        // 2. The article's og:image: one GET, first 64 KB only, if robots.txt allows.
        if (await robotsAllows(item.url)) {
          const res = await fetchText(item.url, {
            timeoutMs: 5000,
            maxBytes: 64 * 1024,
            accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          });
          const og = res.ok ? extractOgImage(res.text, res.finalUrl ?? item.url) : undefined;
          if (og) {
            counts.ogImage++;
            images.set(item.id, publisher(og));
            return;
          }
        } else {
          counts.robotsBlocked++;
        }

        // 3. Pexels stock photo (credit to the photographer and Pexels is required).
        if (pexelsKey && story.imageQuery) {
          counts.pexelsRequests++;
          const photo = await searchPexels(story.imageQuery, pexelsKey, usedPexels);
          if (photo) {
            counts.pexels++;
            images.set(item.id, {
              url: photo.src.portrait ?? photo.src.large2x ?? photo.src.large,
              kind: "pexels",
              credit: `Photo by ${photo.photographer} on Pexels`,
              creditUrl: photo.url,
              photographerUrl: photo.photographer_url,
              alt: photo.alt?.trim() || `Stock photo: ${story.imageQuery}`,
            });
            return;
          }
        }

        // 4. No image: the card draws a gradient in the category color.
        counts.none++;
        images.set(item.id, { kind: "none", alt: "" });
      }),
    ),
  );

  return { images, counts };
}
