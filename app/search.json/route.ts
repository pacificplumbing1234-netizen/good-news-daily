import { listEditionDates, loadEdition } from "@/lib/edition";
import { toSearchEntry, type SearchEntry } from "@/lib/search";

/**
 * Every story we have run, one short line each, newest first: what the search
 * page looks through (lib/search.ts). Built once per deploy from the edition
 * files and fetched only when a reader opens the search page.
 */
export function GET() {
  const stories: SearchEntry[] = [];
  const have = new Set<string>();
  for (const date of listEditionDates()) {
    for (const story of loadEdition(date)?.stories ?? []) {
      if (have.has(story.id)) continue;
      have.add(story.id);
      stories.push(toSearchEntry(story, date));
    }
  }
  return Response.json({ stories });
}
