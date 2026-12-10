# Good News Daily: Build Plan for Claude Code

Working title. Owner: Blake. Written Dec 9, 2026 for a one-day proof of concept.

**Goal for tomorrow:** a public link Blake can text to friends and family. It opens to today's 30 to 50 genuinely good news stories, one full-screen card per swipe. Tap a card for a short summary and a link to the original. The feed ends with a "you're all caught up" screen and an affirmation. A new edition appears every morning with nobody touching it. No login, no personal data, about $1 a month to run.

---

## 0. Instructions for Claude Code

1. Read this whole file before writing code. Build in the milestone order in section 12.
2. Install Blake's preferred UI skills first and use them for every interface decision: `npx skills@latest add emilkowalski/skills` (use `emil-design-eng`, `apple-design`, `mobile-native`, `review-animations`, `pick-ui-library` where they apply).
3. Never use em dashes in any user-facing copy, prompts, or generated text. Use commas, periods, or parentheses. Add this rule to the LLM prompts too.
4. Save this file in the repo as `PLAN.md` and create a short `CLAUDE.md` that points to it and lists the commands (`npm run dev`, `npm run pipeline`, `npm run pipeline -- --dry`, `npm run feeds:check`).
5. Ask Blake only at the decision points in section 15. Otherwise pick the sensible default and note it.
6. Blake works from his phone a lot. Keep progress messages short and send him the preview URL as soon as something is clickable.

---

## 1. What we're building

A "doom scroll, but good" feed. Short, positive, real news from around the world (and later, locally), presented like Reels or TikTok: one full-screen story per swipe, a finite daily set, and a satisfying end.

**The experience**

- Open the link (or the home-screen icon). Today's edition loads instantly.
- Each card: image, category chip, short headline, evidence-stage tag, source name, and a location pin in the bottom corner.
- Tap a card: a bottom sheet slides up with a two-sentence summary, why it matters, credits, and a "Read the full story" button that opens the original source.
- Swipe up for the next story. One card per swipe, never skipping.
- After the last story: "You're all caught up. You took in 41 good things today." plus an affirmation tied to today's stories. No infinite feed.
- Share button on every card sends a link with a nice preview image.

**Not in v1:** accounts, login, comments, personal data, native app, Instagram automation, monetization, a database.

---

## 2. Editorial principles (the bar every story must clear)

These decide whether the product feels credible or corny. The best-known product in this space, Fix the News, explicitly defines good news as real progress rather than cute-animal fluff, and that is the bar here.

1. **Real progress.** A concrete improvement for people, animals, or the planet that has happened or been demonstrated. Not "could," "might," or "aims to."
2. **No hype.** Every card shows an evidence stage (early research, clinical trial, approved, happening now, milestone). A mouse study says "in mice." Never "cure" unless the source says a treatment is approved and curative.
3. **Not "new," better.** A new AI model, gadget, or funding round is not good news. The test is whether life got better for real people or the planet.
4. **Short.** Headline of 12 words or fewer. Summary of two sentences.
5. **Respect sources.** Our own headline and our own short summary, written from the feed's description only. Always credit the source and link to it. Never copy full text, never get around a paywall, honor robots.txt, and identify the bot with a clear User-Agent. ScienceDaily's feed terms ask for exactly this (attribution, a link back, no full text), and Phys.org requires credit on any reuse of its feeds.
6. **Finite.** 30 to 50 stories a day, then it ends.
7. **Private.** No accounts, no cookies, no tracking of individuals. Progress is stored only on the viewer's own device.
8. **Not a replacement for news.** The About page says this complements real news rather than replacing it.

---

## 3. Architecture

### Decision: no database for v1

```
GitHub Actions (daily, ~3:17am Pacific)
  -> pipeline script (TypeScript)
       fetch RSS feeds -> normalize -> prefilter -> dedupe
       -> Claude Haiku 5.5 triage -> select 30-50 -> Claude enrich
       -> images -> affirmation
  -> writes data/editions/YYYY-MM-DD.json, data/latest.json, data/seen.json, data/reports/YYYY-MM-DD.json
  -> commits to the repo
Vercel (Hobby) sees the commit and redeploys the Next.js site
  -> static pages built from data/*.json
Friends open the URL or add it to their home screen
```

**Why this shape**

- The whole product is "one JSON file per day." A database adds setup, keys, and failure modes without adding anything to v1.
- Git gives free history, easy rollback, and a simple way to hide a story (edit `data/hidden.json`, commit).
- It uses tools Blake already uses (GitHub, Next.js, Vercel) with near-zero prep.

**Why GitHub Actions instead of Vercel Cron**

- Vercel Cron on Hobby can only run once per day, fires anywhere within the scheduled hour, and functions are capped at 300 seconds. It also has nowhere to save output without adding storage.
- GitHub Actions can run for minutes, commits the output directly, and has a "Run workflow" button for manual re-runs.
- GitHub can delay scheduled runs under load, so schedule at an odd minute (not :00).

**Make the repo public (recommended)**

- Vercel Hobby blocks deployments from private repos when the commit author is not the account owner, and the daily commit comes from a bot. Community reports show this block hitting solo Hobby users on private repos. A public repo avoids it.
- GitHub Actions is free for public repos.
- In public repos, GitHub disables scheduled workflows after 60 days with no repo activity. The daily commit counts as activity, so this never triggers while the pipeline runs.
- Nothing secret lives in the repo. API keys go in GitHub Secrets.
- If Blake prefers private: create a Vercel Deploy Hook, store it as the `VERCEL_DEPLOY_HOOK_URL` secret, and call it at the end of the workflow instead of relying on the push.

**When to add Supabase (phase 2, not tomorrow)**

Add it only for things that need shared state: anonymous "this made my day" counts, an admin page, or an Instagram posting queue. Gotchas if you do:

- Free plan allows 2 active projects, and pauses a project after a week of low database activity (the daily pipeline write keeps it awake).
- Since May 30, 2026, new projects do not expose new `public` tables to the Data API automatically. Every table needs explicit `GRANT` statements (plus RLS policies) in the same migration that creates it, or supabase-js returns errors.

### Stack

| Piece | Choice | Notes |
|---|---|---|
| Site | Next.js (latest stable, App Router, TypeScript) | Static generation from `data/*.json` |
| Styling | Tailwind | Tokens for category colors and motion |
| Detail sheet | Vaul (Emil Kowalski's drawer) | Confirm with the `pick-ui-library` skill |
| Icons | lucide-react | One icon per category, plus MapPin, Share |
| Share previews | `next/og` ImageResponse | Per-story preview images |
| Hosting | Vercel Hobby | Free, non-commercial use |
| Scheduler | GitHub Actions | Daily plus manual trigger |
| LLM | Claude Haiku 5.5 (`claude-haiku-5-5`) | Triage, enrichment, affirmation |
| Feeds | `rss-parser` (or `fast-xml-parser`) | Handle RSS and Atom, media tags |
| Validation | `zod` | Validate every LLM response |
| Concurrency | `p-limit` | Polite parallel fetching |
| Stock fallback | Pexels API | See section 6, step 9 |
| Script runner | `tsx` | `npm run pipeline` |

### Repo layout

```
app/
  page.tsx                      today's feed (server component loads latest.json)
  s/[date]/[slug]/page.tsx      shared-story deep link
  s/[date]/[slug]/opengraph-image.tsx
  about/page.tsx                what this is, editorial bar, sources, privacy
  opengraph-image.tsx           site-wide preview image
  manifest.ts                   PWA manifest
components/
  Feed.tsx  StoryCard.tsx  StoryDrawer.tsx  EndScreen.tsx
  CategoryChip.tsx  LocationPin.tsx  StageTag.tsx  ProgressCount.tsx  ShareButton.tsx
lib/
  categories.ts  edition.ts  progress.ts (safe localStorage)  share.ts
pipeline/
  run.ts  sources.ts  fetch.ts  normalize.ts  prefilter.ts  dedupe.ts
  triage.ts  select.ts  enrich.ts  images.ts  affirm.ts  write.ts
  check-feeds.ts  prompts/triage.md  prompts/enrich.md  prompts/affirm.md
  fallback-affirmations.json
data/
  editions/  latest.json  seen.json  hidden.json  reports/  feeds-health.json
.github/workflows/daily.yml
PLAN.md  CLAUDE.md
```

---

## 4. Categories (8)

| id | Label | Includes | Suggested accent | Icon |
|---|---|---|---|---|
| `health` | Health | Treatments, trials, approvals, public health wins, disease declines | Coral | HeartPulse |
| `science` | Discovery | Research findings, space, new tools and knowledge | Violet | FlaskConical |
| `planet` | Planet | Species recovery, restoration, reforestation, protected areas, cleaner rivers and air | Green | Leaf |
| `energy` | Clean Energy | Renewables deployed, records, climate solutions at scale | Amber | Sun |
| `progress` | Human Progress | Education (including girls' schooling), poverty, rights, access, safety | Blue | TrendingUp |
| `community` | Community | Cities and neighborhoods solving problems, local wins | Orange | Users |
| `wellbeing` | Wellbeing | Mental health advances with evidence, happiness and connection research | Teal | Brain |
| `kindness` | Kindness | People doing good with real impact | Pink | HandHeart |

Let the design skills set the exact palette. Colors must pass contrast on both the chip and the end screen.

**Fluff guard:** `kindness` is capped at 5 stories per day. It is the category most likely to drift toward viral feel-good filler.

---

## 5. Sources

### Rules

- Only use official RSS or Atom feeds. No scraping of article pages except a single lightweight request to read an `og:image` tag (section 6, step 9).
- Cap each feed at its 40 most recent items per run.
- Every source must be credited on the card and in the drawer, and listed on the About page.
- Use the positive-filtered feed when a publisher offers one (Mongabay's main feed includes bad news, its "happy-upbeat" topic feed does not).

### Starter list

"Confirmed" means the feed URL was seen working during research. "Verify" means `npm run feeds:check` must confirm it on day 1. Drop any feed that fails.

| Source | Feed URL | Main categories | Status | Notes |
|---|---|---|---|---|
| Good News Network | https://www.goodnewsnetwork.org/feed/ | all | Confirmed | Filter out items in Affiliates, Horoscopes, Good Gifts, and the daily "Good News in History" column |
| Positive News (UK) | https://www.positive.news/feed/ | all | Confirmed | High quality, solutions-focused |
| Mongabay, happy-upbeat topic | https://news.mongabay.com/feed/?s=&type=post&topic=happy-upbeat-environmental | planet | Confirmed | Use this, not the main Mongabay feed |
| ScienceDaily Top Science | https://www.sciencedaily.com/rss/top/science.xml | science | Confirmed | Terms: no full text, credit and link back |
| ScienceDaily Top Health | https://www.sciencedaily.com/rss/top/health.xml | health | Confirmed | Same |
| ScienceDaily Top Environment | https://www.sciencedaily.com/rss/top/environment.xml | planet, energy | Confirmed | Same |
| ScienceDaily Top Society | https://www.sciencedaily.com/rss/top/society.xml | progress, wellbeing | Confirmed | Same |
| The Oaklandside | https://oaklandside.org/feed/ | community | Confirmed | Local, low yield of good news, that's fine |
| Phys.org | https://phys.org/rss-feed/ | science, planet | Verify | Credit to Phys.org is required by their terms |
| Medical Xpress | https://medicalxpress.com/rss-feed/ | health, wellbeing | Verify | Same publisher as Phys.org |
| EurekAlert (AAAS) | Find the "latest news releases" RSS link on https://www.eurekalert.org/about-us | science, health | Verify | University and journal press releases, often the original source |
| The Optimist Daily | https://www.optimistdaily.com/feed/ | all | Verify | |
| Jane Goodall Good for All News | https://news.janegoodall.org/feed/ | planet, kindness | Verify | |
| Science News | https://www.sciencenews.org/feed | science, health | Verify | |
| Berkeleyside | https://www.berkeleyside.org/feed | community | Verify | Local |
| Guardian "The Upside" | https://www.theguardian.com/world/series/the-upside/rss | progress, community | Verify | Check it still publishes |

**Candidates to evaluate if volume is low:** UN News, NASA news releases, NIH news releases, Canary Media (clean energy), Yale Environment 360, Grist, The Better India, Good Good Good, Reasons to be Cheerful, KQED, SF Standard. Fix the News is the quality benchmark (weekly, partly paid); use it as inspiration rather than a feed.

### Yield math

Roughly 15 to 20 working feeds at up to 40 items each gives 400 to 800 raw items per day. After dedupe and the editorial filter, the dedicated good-news feeds keep a high share and the science feeds keep a small share. That should land 30 to 50 strong stories most days. If the daily report shows fewer than 30 for three days running, add candidate feeds before loosening the bar.

### Feed health check (`npm run feeds:check`)

For each source: HTTP status, parse success, item count, newest item date, average items per day over the last 7 days. Write `data/feeds-health.json` and print a table. Mark a feed disabled if it fails twice in a row or has nothing newer than 14 days. Run it on day 1 and weekly inside the workflow.

---

## 6. Pipeline spec (`npm run pipeline`)

`--dry` runs everything but skips the commit. `--since=72h` overrides the time window (use for the first run).

1. **Fetch.** All enabled feeds in parallel (limit 8), 10 second timeout, User-Agent `GoodNewsDaily/0.1 (+https://<site>/about)`. Send `If-None-Match` and `If-Modified-Since` when known (nice to have).
2. **Normalize** each item to:
   `{ id: sha1(canonicalUrl).slice(0,12), title, url (strip utm and tracking params), sourceId, sourceName, rssCategories, publishedAt, description (HTML stripped, max 600 chars), imageUrl? }`.
   Find images in `media:content`, `media:thumbnail`, image `enclosure`, then the first `<img>` in `content:encoded`.
3. **Time window.** Keep items published in the last 36 hours (72 on the first run).
4. **Prefilter (free, conservative).** Drop items already in `seen.json` (last 30 days), items in `hidden.json`, items whose RSS category is in a blocklist (Affiliates, Sponsored, Deals, Gifts, Horoscopes, Shopping), and recurring columns such as "Good News in History." Do **not** filter by scary words here. "Child deaths fall by half" contains "deaths" and is great news. Sentiment is the model's job.
5. **Dedupe.** Exact URL match, then near-duplicate titles (normalized token Jaccard similarity of 0.6 or more). Keep the version from the more original source (research outlet or press release over aggregator).
6. **Triage (Claude Haiku 5.5).** Batches of 25 items. Input per item: id, source, title, description. Output per item via a tool schema: `{ id, keep, score (0-10), category, reason (max 10 words) }`. Validate with zod, retry a failed batch once, then skip it and log.
7. **Select.**
   - Candidates: `keep && score >= 6`, sorted by score, then recency.
   - Greedy pick with caps: max 4 per source, max 8 per category (`kindness` max 5).
   - Then top up each category to a minimum of 2 if strong candidates exist.
   - Target 45 (over-select about 20 percent so enrichment can reject some), final floor 30, ceiling 50.
   - Order the feed: open with the highest-scoring story that has an image, then rotate categories so no two neighbors share one.
8. **Enrich (Claude Haiku 5.5).** Batches of 10 selected stories. Output: headline, summary, whyItMatters, stage, location, imageQuery, insufficient. Drop any story marked `insufficient`. See prompts in section 7.
9. **Images**, in priority order:
   1. The feed's own image (from step 2).
   2. The article's `og:image`: one GET of the page, read only the first 64 KB, 5 second timeout, skip if robots.txt disallows the path.
   3. Pexels search using `imageQuery` (portrait orientation). Store photographer name and photo URL for the credit line. Pexels allows 200 requests per hour and 20,000 per month for free; we need about 20 a day.
   4. No image: the card uses a designed gradient in the category color with the category icon.
   - Do not use the Unsplash API here. Its guidelines say the API is for non-automated use, and this pipeline picks images automatically.
   - Hotlink images; do not re-host publisher images. Always show the source credit.
10. **Affirmation.** One call with today's final headlines. Fallback: a random line from `pipeline/fallback-affirmations.json` (write 30, in Blake's grounded tone).
11. **Write.** `data/editions/YYYY-MM-DD.json` (date in America/Los_Angeles), copy to `data/latest.json`, add ids and URLs to `seen.json` and prune entries older than 30 days. Write `data/reports/YYYY-MM-DD.json` with counts at every stage, per-category and per-source counts, token usage, and estimated cost.
12. **Safety valves.** If the final count is under 20, publish anyway and log a warning in the report. If the pipeline throws or produces 0 stories, do not touch `latest.json` (yesterday's edition stays up) and exit non-zero so GitHub emails Blake.

**Cost guard:** keep every Haiku request well under 100,000 input tokens. Haiku 5.5's price is five times higher for prompts above that size. Batches of 25 items are around 5,000 tokens, so this is easy.

### Edition schema

```ts
type CategoryId = 'health' | 'science' | 'planet' | 'energy'
  | 'progress' | 'community' | 'wellbeing' | 'kindness';

type Stage = 'early-research' | 'clinical-trial' | 'approved'
  | 'happening-now' | 'milestone';

interface Story {
  id: string;                 // 12-char hash of canonical URL
  slug: string;               // kebab-case headline, max 60 chars
  category: CategoryId;
  headline: string;           // max 12 words, our words
  summary: string;            // 2 sentences, max 45 words, our words
  whyItMatters?: string;      // max 15 words
  stage?: Stage;
  location: { label: string | null; countryCode?: string; isGlobal: boolean };
  source: { name: string; url: string };
  publishedAt: string;        // ISO
  image: {
    url?: string;
    kind: 'publisher' | 'pexels' | 'none';
    credit?: string;          // "Photo: Mongabay" or "Photo by Jane Doe on Pexels"
    creditUrl?: string;
    alt: string;
  };
  score: number;
}

interface Edition {
  date: string;               // YYYY-MM-DD, America/Los_Angeles
  generatedAt: string;
  stories: Story[];
  affirmation: string;
  counts: Record<CategoryId, number>;
}
```

---

## 7. Prompt drafts

Model: `claude-haiku-5-5`. Use tool use (a JSON schema) for structured output. Put the rubric in the system prompt so it is cached across batches.

### Triage system prompt

```
You are the editor of Good News Daily, a short daily feed of genuinely good news.
For each item, decide whether it reports real progress: a concrete improvement for
people, animals, or the planet that has happened or been demonstrated. Examples:
a trial result, an approval, a policy taking effect, a species recovering, a record
for clean energy, a measurable drop in poverty or disease, a community solving a problem.

Keep (score 6 to 10):
- Health and medical advances with evidence (higher for human trials and approvals)
- Scientific discoveries that meaningfully expand knowledge or tools
- Species recovery, habitat restoration, new protected areas, pollution falling
- Clean energy and climate solutions being deployed or hitting records
- Measurable human progress: education, poverty, health access, rights, safety
- Communities and cities solving real problems
- Mental health and wellbeing advances backed by evidence
- People doing good with real, specific impact

Reject (keep = false):
- Partisan politics, elections, campaigns, politicians as the subject, culture-war topics
  (a law or policy that measurably helps people or nature is fine; the fight over it is not)
- Crime, violence, war, disasters, accidents, even with a silver lining
- Product launches, AI model releases, gadgets, funding rounds, stocks, company PR
- Celebrity, entertainment, sports results
- Sponsored, affiliate, shopping, horoscopes, listicles, recurring "on this day" columns
- Opinion, speculation, or "could / might / aims to" stories with no result yet
- Stories where the main point is a problem and the good part is minor

Scoring: 10 = major, verified, large-scale progress. 8 = clearly significant.
6 = small but real. Below 6 = reject.
Subtract 2 for lab, cell, or animal-only results. Subtract 2 for thin or promotional text.

Categories: health, science, planet, energy, progress, community, wellbeing, kindness.
reason: at most 10 words. Never use em dashes.
```

### Enrichment system prompt

```
Write a card for each story using ONLY facts in the provided title and description.
Do not add numbers, names, places, or claims that are not in the text.

headline: max 12 words. Plain, specific, present tense. Lead with what happened.
  No clickbait, no exclamation marks, no em dashes, no questions.
summary: exactly 2 sentences, max 45 words total. What happened, then the key detail.
whyItMatters: optional, max 15 words.
stage: early-research (lab, cell, or animal study), clinical-trial, approved,
  happening-now (deployed, in effect, observed), or milestone (record, recovery, first).
  For animal or cell studies, say so in the headline, for example "in mice".
  Never use the word "cure" unless the source says a treatment is approved and curative.
location: the most specific real place the story is about, as "City, Country",
  "Region, Country", or "Country". For US stories use the state: "Oakland, California".
  Use "Global" for worldwide stories. Use null if the text does not say. Never guess.
imageQuery: 2 to 4 concrete nouns for a stock photo search, such as "sea turtle beach".
  Never include people's names.
insufficient: true if the text is too thin to write an accurate summary.
```

### Affirmation prompt

```
Here are today's good news headlines. Write one affirmation, max 18 words,
tied to one or two specific stories. Grounded and warm, not cheesy.
No exclamation marks, no em dashes, no "you" commands.
Style example: "Today, kiwi came home to Wellington after 150 years. Good things are still happening."
```

---

## 8. Front end spec

### Feed (the core)

- Native vertical scroll snapping, no swipe library. Container: full viewport height (`100dvh`), `overflow-y: auto`, `scroll-snap-type: y mandatory`, `overscroll-behavior-y: contain`. Each card: full height, `scroll-snap-align: start`, `scroll-snap-stop: always` (one card per swipe). This feels native on iOS and keeps keyboard and screen reader scrolling working.
- Respect safe areas (`env(safe-area-inset-*)`) so nothing hides under the notch or home bar.
- Render all cards (50 is small) but lazy-load images, and preload the next two.
- Use plain `<img loading="lazy" decoding="async">` rather than Next's image optimizer to stay inside Hobby's image quotas. Add the hosts to CSP if one is set.

### Card layout (top to bottom)

- Top: small progress count ("12 / 41") and the edition date, low contrast.
- Image area, about 55 percent of the height, with a dark gradient scrim at the bottom for legibility. No image: category gradient and icon.
- Category chip (color, icon, label) top-left over the image.
- Headline, large (about 26 to 30px), max 3 lines.
- Stage tag (small pill) and the why-it-matters line.
- Bottom row: "via {Source}" on the left, MapPin icon plus location on the right. "Global" shows a globe icon instead.
- A subtle "tap for more" affordance on the first card only.

### Detail sheet (tap a card)

Vaul bottom sheet with: headline, summary, why it matters, stage, location, published date, source credit, image credit (Pexels credits link to the photographer and Pexels as their guidelines require), a primary "Read the full story at {Source}" button (opens in a new tab), and a Share button.

### Share (the growth loop for friends and family)

- Web Share API (`navigator.share`) with the story deep link `/s/{date}/{slug}`. Fallback: copy link and show a small toast.
- The deep-link page shows that story first, then "Keep going" into today's feed.
- Every deep link has a preview image from `next/og`: category color, headline, location, and the app name, so it looks good in iMessage and WhatsApp.
- Pre-render story pages for the last 7 days; render older ones on demand.

### End screen

- Last snap item in the feed.
- "You're all caught up." Then "You took in {N} good things today." Then the affirmation.
- Optional small secondary line: "{M} minutes well spent." (Blake prefers the win to be about positivity, not time, so keep it small or leave it out.)
- Buttons: "Share Good News Daily" (shares the home URL) and "New edition tomorrow morning."
- On iOS Safari only, a one-time tip: "Add to Home Screen for a daily dose."
- A short, tasteful celebration (a few particles or a soft glow). Respect `prefers-reduced-motion`.

### Progress (on device only)

- Mark a story seen when at least 60 percent of it is visible for at least 1 second (IntersectionObserver).
- Store `{ date, seenIds, activeMs }` in localStorage, wrapped in try/catch (private browsing can throw).
- Count active time only while the tab is visible and there was interaction in the last 30 seconds.
- Same-day return visit: offer to resume at the first unseen card. New day: reset.

### PWA and polish

- `manifest.ts`: name, short name, icons (192, 512, maskable), `display: standalone`, theme and background colors, `start_url: "/"`. Add `apple-touch-icon` and iOS web app meta tags. No service worker needed for v1.
- About page: what this is, the editorial bar from section 2, the source list with links, image credit policy, and a plain privacy statement (no accounts, no cookies, nothing personal collected).
- Accessibility: WCAG AA contrast on the scrim, semantic `<article>` per card, image alt text, visible focus states, reduced motion.
- Motion and feel: follow the Emil Kowalski skills (ease-out on enter, short durations, soft shadows, no bounce except the celebration). Run `review-animations` before calling the UI done.
- Tone: calm and warm, not saccharine. Think good editorial design, not a greeting card.

---

## 9. Privacy

- No login, accounts, cookies, or personal data.
- Reading progress stays in the viewer's own browser.
- Analytics: off by default. If Blake wants usage numbers, Vercel Web Analytics is cookieless and collects no personal identifiers (decision point in section 15).
- Images load from publishers and Pexels, so those hosts see a normal web request. Mention this on the About page.

---

## 10. Cost

| Item | Monthly cost |
|---|---|
| Vercel Hobby | $0 |
| GitHub Actions (public repo) | $0 |
| Claude Haiku 5.5 at $0.10 per million input tokens and $0.50 per million output tokens: roughly 130K input and 25K output tokens a day | About $0.03 a day, about $1 a month |
| Pexels API | $0 |
| Custom domain (optional) | About $1 a month if bought |
| **Total** | **About $1 a month** |

Set a low monthly spend limit (for example $5) on the API key in the Claude Console. The Batch API would halve the model cost again but is not worth the extra delay at this scale.

---

## 11. Blake's prep (about 15 minutes)

1. Create an Anthropic API key in the Claude Console and set a monthly spend limit.
2. Create a free Pexels account and copy the API key (issued instantly).
3. Let Claude Code create the GitHub repo (`gh repo create good-news-daily --public`) and add secrets with `gh secret set ANTHROPIC_API_KEY` and `gh secret set PEXELS_API_KEY`.
4. In Vercel, import the repo on the Hobby plan (one click once it exists).
5. Pick a contact email for the About page and the User-Agent.

---

## 12. Build milestones (tomorrow, in order)

| # | Milestone | Done when | Rough time |
|---|---|---|---|
| M0 | Scaffold | Next.js, TypeScript, Tailwind, skills installed, repo layout, types, `CLAUDE.md` and `PLAN.md` committed | 30 min |
| M1 | Sources | `sources.ts` written, `feeds:check` run, dead feeds disabled, table shown to Blake | 45 min |
| M2 | Pipeline dry run | `npm run pipeline -- --dry --since=72h` writes an edition with 30 to 50 stories across at least 6 categories, plus a report. Send Blake a plain list of today's headlines to sanity check | 2 hrs |
| M3 | Feed UI | Swipe feed renders the real edition, one card per swipe on iPhone Safari, drawer opens, end screen shows correct count and affirmation | 2 to 3 hrs |
| M4 | Share, PWA, About | Deep links with preview images, manifest and icons, About page | 1 hr |
| M5 | Automate and deploy | Workflow committed, run once with "Run workflow," Vercel deploys, public URL works on Blake's phone | 45 min |
| M6 | Quality pass | Blake scrolls the live edition and flags misses. Tune the rubric, caps, and sources. Run `review-animations` | 1 hr |

**If time runs short, cut in this order:** per-story preview images (use the site-wide one), Pexels fallback (gradient cards only), resume-where-you-left-off, the celebration animation.

**Definition of done:** a public URL Blake can text to family that shows today's 30 to 50 stories, swipes one at a time, opens summaries with source links, ends with the caught-up screen and affirmation, and refreshes itself every morning.

### Workflow file

```yaml
# .github/workflows/daily.yml
name: Daily edition
on:
  schedule:
    - cron: "17 11 * * *"   # 3:17am PST / 4:17am PDT (cron is UTC; odd minute avoids peak delays)
  workflow_dispatch:
permissions:
  contents: write
jobs:
  edition:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4        # use the latest major version
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run pipeline
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
          PEXELS_API_KEY: ${{ secrets.PEXELS_API_KEY }}
      - name: Commit edition
        run: |
          git config user.name "good-news-bot"
          git config user.email "github-actions[bot]@users.noreply.github.com"
          git add data
          git diff --cached --quiet || git commit -m "edition: $(TZ=America/Los_Angeles date +%F)"
          git push
      # Private repo only: trigger the deploy explicitly
      # - run: curl -fsS -X POST "${{ secrets.VERCEL_DEPLOY_HOOK_URL }}"
```

Add a weekly job (or a Monday step) that runs `npm run feeds:check` and commits `feeds-health.json`.

### Hiding a story

Add its id or URL to `data/hidden.json` and commit. The site filters hidden stories at build time and the pipeline never picks them again. Blake can ask Claude Code to do this from his phone.

---

## 13. Later phases (not tomorrow)

- **Local mode.** A "Bay Area" toggle using the location field, plus more local feeds (Berkeleyside, Oaklandside, KQED, SF Standard). Expect low yield; local good news is rarer than global. GDELT's free news API is an option for wider discovery but is noisy.
- **Mute categories.** Per-device category preferences in localStorage.
- **"This made my day" tap.** Anonymous counts in Supabase that feed back into ranking (see section 3 gotchas).
- **Instagram account.** A daily carousel of the top 5 to 10 as designed text cards. Use only our own designs, never publisher thumbnails or stock photos with restrictive terms, and post through Instagram's official API (needs a Business or Creator account).
- **Archive.** Yesterday's edition and a "best of the week."

---

## 14. What projects like this usually get wrong

- **Fluff drift.** Good news products slide toward cute animals and viral kindness clips and lose credibility. The rubric, the stage tags, and the kindness cap are the defense. Fix the News built a large audience precisely by refusing that kind of story.
- **Hype.** "Breakthrough cure" headlines on mouse studies. The stage tag and the "in mice" rule handle this.
- **Silent source death.** Feeds break and nobody notices. The weekly health check and daily report catch it.
- **The same story five times.** Big stories run everywhere. Dedupe and the per-source cap handle it.
- **Sponsored content sneaking in.** Some good news sites mix in affiliate and shopping posts. Category filtering handles it.
- **Over-building.** No database, accounts, or native app until friends are actually using it daily.

---

## 15. Decision points for Blake

Defaults in bold. Ask only if Blake is around; otherwise use the default and note it.

1. Name: **"Good News Daily" working title** (easy to change later).
2. Repo: **public** (avoids the Vercel Hobby deploy block and makes Actions free) or private with a deploy hook.
3. Analytics: **off**, or Vercel Web Analytics (cookieless).
4. Edition time: **about 3 to 4am Pacific**.
5. End screen time line: **small secondary line** or leave it out.
6. Contact email for the About page.

---

## Reference links

- Emil Kowalski skills: https://github.com/emilkowalski/skills
- Vaul drawer: https://github.com/emilkowalski/vaul
- Vercel Cron limits: https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing
- Vercel Fluid compute limits: https://vercel.com/changelog/higher-defaults-and-limits-for-vercel-functions-running-fluid-compute
- Vercel commit author and deploy blocking: https://vercel.com/kb/guide/why-aren-t-commits-triggering-deployments-on-vercel
- GitHub Actions limits and scheduled workflow rules: https://docs.github.com/en/actions/reference/usage-limits-billing-and-administration
- Supabase Data API grants change: https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically
- Supabase free plan pausing: https://supabase.com/docs/guides/platform/free-plan-pausing
- Claude API pricing: https://platform.claude.com/docs/en/about-claude/pricing
- Pexels API docs: https://www.pexels.com/api/documentation/
- Unsplash API guidelines: https://help.unsplash.com/api-guidelines/unsplash-api-guidelines
- ScienceDaily feeds and terms: https://www.sciencedaily.com/newsfeeds.htm
- Mongabay happy-upbeat topic: https://news.mongabay.com/list/happy-upbeat-environmental/
- Fix the News (quality benchmark): https://fixthenews.com/about
