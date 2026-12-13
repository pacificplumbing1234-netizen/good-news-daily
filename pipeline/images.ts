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
    rejected: 0,
  };
  const images = new Map<string, StoryImage>();
  const pexelsKey = process.env.PEXELS_API_KEY?.trim();
  if (!pexelsKey) log("PEXELS_API_KEY not set: stories without a usable publisher image get the designed color panel");
  const usedPexels = new Set<number>();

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

        // 4. No image: the card draws a panel in the category color.
        counts.none++;
        images.set(req.id, { kind: "none", alt: "" });
      }),
    ),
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
