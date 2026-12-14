/**
 * Public address of the site, used for absolute links in share previews.
 * NEXT_PUBLIC_SITE_URL wins (set it when a custom domain is added); on Vercel
 * the production URL is provided automatically.
 */
export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

/** Public code repository (also where readers and publishers can reach us). */
export const REPO_URL = "https://github.com/pacificplumbing1234-netizen/good-news-daily";

/** Shown on the About page when set. Left empty until Blake picks one. */
export const CONTACT_EMAIL = "";

/**
 * The live site, for the pipeline (which runs in GitHub Actions, where Vercel's
 * own variables are not set) to reach the site's routes. LIVE_SITE_URL wins.
 */
export const LIVE_SITE = (process.env.LIVE_SITE_URL ?? "https://good-news-daily-seven.vercel.app").replace(/\/$/, "");

/** "owner/name" of the repository, as GitHub writes it in its sign-in tokens. */
export const REPO = REPO_URL.replace("https://github.com/", "");
