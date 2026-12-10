import type { RawItem } from "./normalize";
import type { HiddenFile, SeenFile } from "./store";

/**
 * Free, conservative filtering. Nothing here judges sentiment: "Child deaths
 * fall by half" contains "deaths" and is great news. Sentiment is the model's job.
 */

const BLOCKED_CATEGORY = /\b(affiliates?|sponsored|deals?|gifts?|horoscopes?|shopping|advertorial|partner content|coupons?)\b/i;

const RECURRING_COLUMN = [
  /good news in history/i,
  /\bhoroscopes?\b/i,
  /\bon this day\b/i,
  /\bthis day in history\b/i,
  /^quote of the day/i,
  /\bweekly (roundup|round-up|digest|newsletter)\b/i,
];

export interface PrefilterCounts {
  input: number;
  undated: number;
  outsideWindow: number;
  seen: number;
  hidden: number;
  blockedCategory: number;
  recurringColumn: number;
  tooThin: number;
  kept: number;
}

export function prefilter(
  items: RawItem[],
  opts: { sinceHours: number; now: Date; seen: SeenFile; hidden: HiddenFile },
): { kept: RawItem[]; counts: PrefilterCounts } {
  const cutoff = opts.now.getTime() - opts.sinceHours * 3_600_000;
  const seenUrls = new Set(Object.values(opts.seen.items).map((e) => e.url));
  const hiddenIds = new Set(opts.hidden.ids);
  const hiddenUrls = new Set(opts.hidden.urls);

  const counts: PrefilterCounts = {
    input: items.length,
    undated: 0,
    outsideWindow: 0,
    seen: 0,
    hidden: 0,
    blockedCategory: 0,
    recurringColumn: 0,
    tooThin: 0,
    kept: 0,
  };

  const kept: RawItem[] = [];
  for (const item of items) {
    if (!item.publishedAt) {
      counts.undated++;
      continue;
    }
    const t = new Date(item.publishedAt).getTime();
    // Allow a little clock skew for items stamped slightly in the future.
    if (t < cutoff || t > opts.now.getTime() + 6 * 3_600_000) {
      counts.outsideWindow++;
      continue;
    }
    if (opts.seen.items[item.id] || seenUrls.has(item.url)) {
      counts.seen++;
      continue;
    }
    if (hiddenIds.has(item.id) || hiddenUrls.has(item.url)) {
      counts.hidden++;
      continue;
    }
    if (item.rssCategories.some((c) => BLOCKED_CATEGORY.test(c))) {
      counts.blockedCategory++;
      continue;
    }
    if (RECURRING_COLUMN.some((re) => re.test(item.title))) {
      counts.recurringColumn++;
      continue;
    }
    // A bare title with no description cannot support an accurate summary.
    if (item.description.length < 60) {
      counts.tooThin++;
      continue;
    }
    kept.push(item);
  }
  counts.kept = kept.length;
  return { kept, counts };
}
