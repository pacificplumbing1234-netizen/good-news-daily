import pLimit from "p-limit";
import type { StoryImage } from "../lib/types";
import type { Enriched } from "./enrich";
import { fetchText } from "./fetch";
import { probePhoto, type Dimensions } from "./image-size";
import { decodeEntities } from "./normalize";
import { fetchedPage, robotsAllows } from "./page";
import { USER_AGENT } from "./sources";

export interface ImageCounts {
  feed: number;
  ogImage: number;
  pexels: number;
  none: number;
  robotsBlocked: number;
  pexelsRequests: number;
  unsplash: number;
  /** searches and download notices sent to Unsplash (both count toward its hourly limit) */
  unsplashRequests: number;
  /** photos that failed the size bar and were passed over */
  rejected: number;
}

// ---- og:image --------------------------------------------------------------

export function extractOgImage(html: string, pageUrl: string): string | undefined {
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

// ---- Unsplash --------------------------------------------------------------
//
// Since 2026-12-14 (Pexels stopped giving out new keys). Unsplash's API rules,
// which this follows: photos are shown from Unsplash's own image addresses
// (hotlinked, never copied or re-served by us: the site sizes them through
// Unsplash's own image service, see lib/photo.ts); when a photo is used, its
// download_location is called once; the credit names the photographer and
// Unsplash, each linked with utm_source and utm_medium=referral. A new app is
// limited to 50 requests an hour, so a run stops asking at UNSPLASH_BUDGET.

const UTM = "utm_source=good_news_daily&utm_medium=referral";
const UNSPLASH_BUDGET = 40;

export function withUtm(url: string): string {
  return url + (url.includes("?") ? "&" : "?") + UTM;
}

interface UnsplashPhoto {
  id: string;
  width: number;
  height: number;
  alt_description?: string | null;
  urls: { raw: string };
  links: { html: string; download_location: string };
  user: { name: string; links: { html: string } };
}

interface UnsplashBudget {
  left: number;
  /** set once Unsplash answers 401, 403 or 429: no more requests this run */
  stopped: boolean;
  /** the answer that stopped it, for the log */
  stoppedWith?: number;
}

async function unsplashGet(url: string, key: string, budget: UnsplashBudget, counts: ImageCounts): Promise<Response | null> {
  if (budget.stopped || budget.left <= 0) return null;
  budget.left--;
  counts.unsplashRequests++;
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1", "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401 || res.status === 403 || res.status === 429) {
      budget.stopped = true;
      budget.stoppedWith ??= res.status;
    }
    return res.ok ? res : null;
  } catch {
    return null;
  }
}

async function searchUnsplash(
  query: string,
  key: string,
  used: Set<string>,
  budget: UnsplashBudget,
  counts: ImageCounts,
): Promise<UnsplashPhoto | null> {
  const url =
    `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}` +
    "&orientation=portrait&per_page=10&content_filter=high";
  const res = await unsplashGet(url, key, budget, counts);
  if (!res) return null;
  try {
    const data = (await res.json()) as { results?: UnsplashPhoto[] };
    const photo = (data.results ?? []).find(
      (p) => !used.has(p.id) && p.urls?.raw && p.links?.download_location && p.user?.name && p.width >= 600,
    );
    if (!photo) return null;
    used.add(photo.id);
    // Unsplash asks to be told when one of its photos is used.
    await unsplashGet(photo.links.download_location, key, budget, counts);
    return photo;
  } catch {
    return null;
  }
}

// ---- main ------------------------------------------------------------------

/** What the image step needs to know about one story. */
export interface PhotoRequest {
  id: string;
  /** canonical article URL */
  url: string;
  sourceName: string;
  /** image found in the feed item, if any */
  feedImageUrl?: string;
  /** stock photo search words */
  imageQuery?: string;
}

export async function resolvePhotos(
  requests: PhotoRequest[],
  log: (msg: string) => void,
): Promise<{ images: Map<string, StoryImage>; counts: ImageCounts }> {
  const counts: ImageCounts = {
    feed: 0,
    ogImage: 0,
    pexels: 0,
    none: 0,
    robotsBlocked: 0,
    pexelsRequests: 0,
    unsplash: 0,
    unsplashRequests: 0,
    rejected: 0,
  };
  const images = new Map<string, StoryImage>();
  const pexelsKey = process.env.PEXELS_API_KEY?.trim();
  const unsplashKey = process.env.UNSPLASH_ACCESS_KEY?.trim();
  if (!pexelsKey && !unsplashKey)
    log("no stock photo key set (UNSPLASH_ACCESS_KEY or PEXELS_API_KEY): a story with no usable publisher photo cannot run");
  const usedPexels = new Set<number>();
  const usedUnsplash = new Set<string>();
  const unsplashBudget: UnsplashBudget = { left: UNSPLASH_BUDGET, stopped: false };

  // Hotlink only, never re-host. A small concurrency limit keeps us polite.
  const limit = pLimit(4);
  await Promise.all(
    requests.map((req) =>
      limit(async () => {
        const publisher = (url: string, size: Dimensions | null): StoryImage => ({
          url,
          kind: "publisher",
          credit: `Photo: ${req.sourceName}`,
          creditUrl: req.url,
          alt: `Photo from the ${req.sourceName} story`,
          ...(size ? { width: size.width, height: size.height } : {}),
        });
        /** Applies the quality bar (pipeline/image-size.ts). */
        const usable = async (url: string, from: string): Promise<Dimensions | null | false> => {
          const verdict = await probePhoto(url);
          if (verdict.ok) return verdict.size;
          counts.rejected++;
          log(`photo skipped for ${req.id} (${from}): ${verdict.reason}`);
          return false;
        };

        // 1. The feed's own image.
        if (req.feedImageUrl) {
          const size = await usable(req.feedImageUrl, "feed");
          if (size !== false) {
            counts.feed++;
            images.set(req.id, publisher(req.feedImageUrl, size));
            return;
          }
        }

        // 2. The article's og:image, if robots.txt allows. When the page was
        // already read for the summary (pipeline/page.ts) that copy is used, so
        // a story's page is asked for once at most. Otherwise: one GET, first
        // 64 KB only.
        if (await robotsAllows(req.url)) {
          const res = await (fetchedPage(req.url) ??
            fetchText(req.url, {
              timeoutMs: 5000,
              maxBytes: 64 * 1024,
              accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
            }));
          const og = res.ok ? extractOgImage(res.text, res.finalUrl ?? req.url) : undefined;
          if (og && og !== req.feedImageUrl) {
            const size = await usable(og, "og:image");
            if (size !== false) {
              counts.ogImage++;
              images.set(req.id, publisher(og, size));
              return;
            }
          }
        } else {
          counts.robotsBlocked++;
        }

        // 3. Pexels stock photo (credit to the photographer and Pexels is required).
        if (pexelsKey && req.imageQuery) {
          counts.pexelsRequests++;
          const photo = await searchPexels(req.imageQuery, pexelsKey, usedPexels);
          if (photo) {
            counts.pexels++;
            images.set(req.id, {
              url: photo.src.portrait ?? photo.src.large2x ?? photo.src.large,
              kind: "pexels",
              credit: `Photo by ${photo.photographer} on Pexels`,
              creditUrl: photo.url,
              photographerUrl: photo.photographer_url,
              alt: photo.alt?.trim() || `Stock photo: ${req.imageQuery}`,
            });
            return;
          }
        }

        // 4. Unsplash stock photo (credit to the photographer and Unsplash is required).
        if (unsplashKey && req.imageQuery) {
          const photo = await searchUnsplash(req.imageQuery, unsplashKey, usedUnsplash, unsplashBudget, counts);
          if (photo) {
            counts.unsplash++;
            images.set(req.id, {
              url: photo.urls.raw,
              kind: "unsplash",
              credit: `Photo by ${photo.user.name} on Unsplash`,
              creditUrl: withUtm(photo.links.html),
              photographerUrl: withUtm(photo.user.links.html),
              alt: photo.alt_description?.trim() || `Stock photo: ${req.imageQuery}`,
              width: photo.width,
              height: photo.height,
            });
            return;
          }
        }

        // 5. No image: the story cannot run (finalCut leaves it out).
        counts.none++;
        images.set(req.id, { kind: "none", alt: "" });
      }),
    ),
  );

  log(
    `photo sources: feed ${counts.feed}, page ${counts.ogImage}, Pexels ${counts.pexels}, ` +
      `Unsplash ${counts.unsplash} (${counts.unsplashRequests} requests), none ${counts.none}`,
  );
  if (unsplashBudget.stoppedWith)
    log(
      `Unsplash answered ${unsplashBudget.stoppedWith} and was not asked again this run` +
        (unsplashBudget.stoppedWith === 401 ? " (the key is not accepted: check UNSPLASH_ACCESS_KEY)" : " (hourly limit)"),
    );
  return { images, counts };
}

export function resolveImages(stories: Enriched[], log: (msg: string) => void) {
  return resolvePhotos(
    stories.map((story) => ({
      id: story.triaged.item.id,
      url: story.triaged.item.url,
      sourceName: story.triaged.item.sourceName,
      feedImageUrl: story.triaged.item.imageUrl,
      imageQuery: story.imageQuery,
    })),
    log,
  );
}
