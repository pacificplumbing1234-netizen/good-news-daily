import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Older shared-story links render on first visit, so the server needs the
  // edition files that the build would otherwise leave out.
  outputFileTracingIncludes: {
    "/s/**": ["./data/editions/*.json", "./data/latest.json", "./data/hidden.json"],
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
