import type { ImageLoader } from "next/image";
import type { StoryImage } from "./types";

// Stock photos (pipeline/images.ts). Unsplash's API rules ask that its photos
// are shown from its own addresses, so they are sized by Unsplash's image
// service (the w and q settings it documents) instead of our image optimizer.
// Every other photo goes through the optimizer as before.

const UNSPLASH_HOSTS = new Set(["images.unsplash.com", "plus.unsplash.com"]);

const unsplashLoader: ImageLoader = ({ src, width, quality }) => {
  const u = new URL(src);
  u.searchParams.set("w", String(width));
  u.searchParams.set("q", String(quality ?? 70));
  u.searchParams.set("auto", "format");
  u.searchParams.set("fit", "max");
  return u.toString();
};

/** The loader for a photo's address: Unsplash's own service, or none (our optimizer). */
export function photoLoader(url: string): ImageLoader | undefined {
  try {
    return UNSPLASH_HOSTS.has(new URL(url).hostname) ? unsplashLoader : undefined;
  } catch {
    return undefined;
  }
}

const UTM = "utm_source=good_news_daily&utm_medium=referral";

export const STOCK_LIBRARIES = {
  pexels: { name: "Pexels", home: "https://www.pexels.com" },
  unsplash: { name: "Unsplash", home: `https://unsplash.com/?${UTM}` },
} as const;

export type StockImage = StoryImage & { kind: keyof typeof STOCK_LIBRARIES };

/** A stock photo: not from the story, and every place that credits it says so. */
export function isStock(image: StoryImage): image is StockImage {
  return image.kind === "pexels" || image.kind === "unsplash";
}
