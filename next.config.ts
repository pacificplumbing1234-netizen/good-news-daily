import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

/**
 * Photo hosts the image optimizer may fetch from: exactly the hosts that appear
 * in the newest editions, nothing else. The site is rebuilt after every daily
 * commit, so this list always matches what is on screen. Next.js allows at most
 * 50 patterns, so older editions drop off first (their cards fall back to
 * loading the photo straight from the publisher).
 */
function editionImageHosts(): string[] {
  const dir = path.join(process.cwd(), "data", "editions");
  const hosts: string[] = [];
  const add = (file: string) => {
    try {
      const edition = JSON.parse(fs.readFileSync(file, "utf8")) as {
        stories?: { image?: { url?: string } }[];
      };
      for (const story of edition.stories ?? []) {
        const url = story.image?.url;
        if (!url) continue;
        try {
          const u = new URL(url);
          if (u.protocol === "https:" && !hosts.includes(u.hostname)) hosts.push(u.hostname);
        } catch {
          // not a URL: the card will show its color panel
        }
      }
    } catch {
      // missing or unreadable edition: skip it
    }
  };
  add(path.join(process.cwd(), "data", "latest.json"));
  try {
    const files = fs
      .readdirSync(dir)
      .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .sort()
      .reverse();
    for (const f of files) {
      if (hosts.length >= 50) break;
      add(path.join(dir, f));
    }
  } catch {
    // no editions yet
  }
  return hosts.slice(0, 50);
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Older shared-story links render on first visit, so the server needs the
  // edition files that the build would otherwise leave out.
  outputFileTracingIncludes: {
    "/s/**": ["./data/editions/*.json", "./data/latest.json", "./data/hidden.json"],
    "/editions/**": ["./data/editions/*.json", "./data/hidden.json"],
  },
  images: {
    remotePatterns: editionImageHosts().map((hostname) => ({ protocol: "https" as const, hostname })),
    // Three widths cover phones (2x and 3x) and the desktop column. Fewer sizes
    // means fewer transformations against the free monthly allowance.
    deviceSizes: [640, 828, 1200],
    imageSizes: [],
    qualities: [70],
    formats: ["image/webp"],
    // An edition's photos never change, so keep the resized copies for a month.
    minimumCacheTTL: 2_678_400,
  },
  // The offline worker must never be served from a cache, or a faulty copy
  // could not be replaced.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
