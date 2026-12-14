import { listEditionDates, loadEdition, loadLatest } from "@/lib/edition";
import type { MoreEdition } from "@/lib/more";

/** How many earlier editions "Want more" can draw from. */
const DAYS_BACK = 6;

/**
 * The stories of the last few editions before today's, for "Want more" at the
 * end of the feed. Built once per deploy (it only reads the data files), and
 * fetched by the browser only when a reader nears the end.
 */
export function GET() {
  const today = loadLatest()?.date;
  const editions: MoreEdition[] = [];
  for (const date of listEditionDates()) {
    if (date === today) continue;
    const edition = loadEdition(date);
    // A story with no photo is not offered (Blake, 2026-12-14: no photo, no story).
    if (edition) editions.push({ date: edition.date, stories: edition.stories.filter((s) => s.image.kind !== "none") });
    if (editions.length >= DAYS_BACK) break;
  }
  return Response.json({ editions });
}
