// npx tsx scripts/probe-sources.ts [list ...]
//
// Tests candidate sources with our own reader before they are added to pipeline/sources.ts.
// Candidates are JSON arrays in .cache/candidates/<list>.json (git-ignored), objects with
// name, feed, homepage and categories. Give list names to test only those.
// Added 2026-12-13 (thirtieth batch in CLAUDE.md), when 203 candidates were tested this way.
// A source passes only if all of these hold:
//   feed     the feed answers with items we can parse
//   active   newest item at most 10 days old, and at least 3 items in the last 14 days
//   length   enough text for five sentences: feed text of 200+ words, or the page may be
//            read (robots.txt allows us and no AI reader is turned away) and gives an article
//   photo    the newest items have a usable photo (the feed's, or the page's og:image),
//            checked against the same size bar as the pipeline (600x360 or larger)
// Prints sizes and outcomes only, never article text. Writes .cache/candidates/results.json.
import fs from "node:fs";
import path from "node:path";
import pLimit from "p-limit";
import { fetchFeed, fetchText } from "../pipeline/fetch";
import { extractOgImage } from "../pipeline/images";
import { probePhoto } from "../pipeline/image-size";
import { parseFeed, type RawItem } from "../pipeline/normalize";
import { canRead, readPages, robotsAllows } from "../pipeline/page";
import { SOURCES } from "../pipeline/sources";

const DIR = path.join(process.cwd(), ".cache", "candidates");
// Optional: only these lists (file names without .json), written to results-<names>.json.
const ONLY = process.argv.slice(2);
const OUT = path.join(DIR, ONLY.length ? `results-${ONLY.join("-")}.json` : "results.json");
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const median = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);
const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

interface Candidate {
  name: string;
  feed: string;
  homepage: string;
  categories: string[];
  note?: string;
  from?: string;
}

const known = new Set(SOURCES.flatMap((s) => [host(s.homepage), host(s.url)]));
const knownFeeds = new Set(SOURCES.map((s) => s.url));
const candidates: Candidate[] = [];
const seen = new Set<string>();
for (const file of fs.readdirSync(DIR).filter((f) => f.endsWith(".json") && !f.startsWith("results") && (ONLY.length === 0 || ONLY.includes(f.replace(/\.json$/, ""))))) {
  let list: Candidate[] = [];
  try {
    list = JSON.parse(fs.readFileSync(path.join(DIR, file), "utf8"));
  } catch {
    console.log(`could not read ${file}`);
    continue;
  }
  for (const c of list) {
    if (!c?.feed || !c?.name) continue;
    if (seen.has(c.feed) || knownFeeds.has(c.feed)) continue;
    seen.add(c.feed);
    candidates.push({ ...c, from: file.replace(/\.json$/, "") });
  }
}
console.log(`${candidates.length} candidates`);

async function photoOf(item: RawItem): Promise<string | null> {
  if (item.imageUrl && (await probePhoto(item.imageUrl)).ok) return "feed";
  if (!(await robotsAllows(item.url))) return null;
  const res = await fetchText(item.url, {
    timeoutMs: 6000,
    maxBytes: 64 * 1024,
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
  });
  const og = res.ok ? extractOgImage(res.text, res.finalUrl ?? item.url) : undefined;
  if (og && (await probePhoto(og)).ok) return "page";
  return null;
}

(async () => {
  const limit = pLimit(10);
  const results: Record<string, unknown>[] = await Promise.all(
    candidates.map((c) =>
      limit(async () => {
        const out: Record<string, unknown> = { name: c.name, feed: c.feed, homepage: c.homepage, categories: c.categories, from: c.from };
        if (known.has(host(c.homepage))) return { ...out, pass: false, why: "publisher already in our list" };
        const res = await fetchFeed(c.feed);
        if (!res.ok) return { ...out, pass: false, why: `feed ${res.error ?? res.status}` };
        let items: RawItem[];
        try {
          items = await parseFeed(res.text, { id: "probe", name: c.name, url: c.feed, homepage: c.homepage, categories: "all", originality: 2, enabled: true } as never);
        } catch {
          return { ...out, pass: false, why: "feed does not parse" };
        }
        if (items.length === 0) return { ...out, pass: false, why: "no items" };
        items.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
        const newest = items[0].publishedAt ? Date.parse(items[0].publishedAt) : 0;
        const ageDays = newest ? Math.round((Date.now() - newest) / 864e5) : 999;
        const last14 = items.filter((i) => i.publishedAt && Date.now() - Date.parse(i.publishedAt) < 14 * 864e5).length;
        const feedWords = median(items.slice(0, 10).map((i) => words(i.detail ?? i.description)));
        Object.assign(out, { ageDays, last14, feedWords });
        if (ageDays > 10 || last14 < 3) return { ...out, pass: false, why: `not active enough (newest ${ageDays} days, ${last14} in 14 days)` };

        const sample = items.slice(0, 2);
        // Length: feed text, or a readable page that gives an article.
        let length = feedWords >= 200 ? "feed text" : "";
        if (!length) {
          if (await canRead(sample[0].url)) {
            const read = await readPages(sample.map((i) => ({ id: i.id, url: i.url, title: i.title })), () => {});
            if (read.texts.size > 0) length = `page (${median([...read.texts.values()].map(words))} words)`;
            else length = "";
            if (!length) Object.assign(out, { pageOutcome: Object.entries(read.counts).filter(([k, v]) => k !== "wanted" && v > 0).map(([k]) => k).join(",") });
          } else {
            Object.assign(out, { pageOutcome: "not readable" });
          }
        }
        if (!length) return { ...out, pass: false, why: "too short for five sentences (short feed, page not readable)" };

        // Photos on the newest two items.
        const photos = await Promise.all(sample.map(photoOf));
        const withPhoto = photos.filter(Boolean).length;
        Object.assign(out, { length, photos: photos.map((p) => p ?? "none").join(",") });
        if (withPhoto === 0) return { ...out, pass: false, why: "no usable photo on its newest items" };
        return { ...out, pass: true, photoBoth: withPhoto === sample.length };
      }),
    ),
  );
  fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
  const pass = results.filter((r) => r.pass);
  console.log(`passed ${pass.length} of ${results.length}`);
  const why: Record<string, number> = {};
  for (const r of results) if (!r.pass) {
    const k = String(r.why).replace(/\d+/g, "N").replace(/\(.*\)/, "").trim();
    why[k] = (why[k] ?? 0) + 1;
  }
  console.log(JSON.stringify(why, null, 1));
})();
