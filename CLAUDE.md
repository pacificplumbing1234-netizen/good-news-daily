# Good News Daily

A "doom scroll, but good" daily feed. Full spec, editorial bar, and milestones: [PLAN.md](PLAN.md). Read it before changing behavior.

@AGENTS.md

## Commands

- `npm run dev` : run the site locally
- `npm run pipeline` : build today's edition (needs `ANTHROPIC_API_KEY`; `PEXELS_API_KEY` optional)
- `npm run pipeline -- --dry` : same, but leaves `data/seen.json` alone so it can be repeated
- `npm run pipeline -- --since=72h` : widen the time window (default 36h)
- `npm run pipeline -- --until=dedupe` : stop before any model call, print candidate counts
- `npm run feeds:check` : test every source, write `data/feeds-health.json`
- `npm run typecheck`, `npm run lint`, `npm run build`

Local keys go in `.env.local` (git-ignored). In GitHub they are Actions secrets.

## How it fits together

- `pipeline/` runs daily in GitHub Actions (`.github/workflows/daily.yml`), writes `data/editions/YYYY-MM-DD.json`, `data/latest.json`, `data/seen.json`, `data/reports/`, and commits. Vercel redeploys on the push.
- The site (`app/`, `components/`, `lib/`) is static, built from `data/*.json`. No database, no accounts, no cookies.
- Sources live in `pipeline/sources.ts`. Prompts live in `pipeline/prompts/*.md`.
- To hide a story: add its id or URL to `data/hidden.json` and commit.

## House rules

- Never use em dashes in user-facing copy, prompts, or generated text. Use commas, periods, or parentheses.
- Only official RSS/Atom feeds. Never copy full text, never work around a paywall or a bot block. One light request for an `og:image` at most, and only if robots.txt allows.
- Summaries are written from the feed's description only. Always credit and link the source.
- UI work follows the Emil Kowalski skills (`emil-design-eng`, `apple-design`, `mobile-native`, `review-animations`, `pick-ui-library`). Install with `npx skills@latest add emilkowalski/skills`. Drawer is Base UI Drawer and toasts are Sonner, per `pick-ui-library`.
- Blake works from his phone. Keep messages to him short.

## Decisions made on day 1 (2026-12-10)

- Drawer: Base UI Drawer instead of Vaul (the `pick-ui-library` skill's current pick).
- Structured model output uses `messages.parse` with a zod schema (structured outputs) rather than a forced tool call.
- Per-source cap counts by publisher name, so ScienceDaily's four feeds share one allowance of 4. If a day is short of 36 picks the cap relaxes to 6; the quality bar never relaxes.
- `seen.json` also remembers items triage rejected, so they are not paid for twice.
- Defaults taken from PLAN.md section 15: public repo, analytics off, about 3 to 4am Pacific, small "minutes well spent" line.
- Live site: https://good-news-daily-seven.vercel.app (Vercel Hobby, redeploys on every push, including the bot's daily commit).
- First real runs (three manual 72h runs on day 1) led to: `max_tokens` 16000 with a halve-and-retry for enrich batches (thinking counts toward the cap), required evidence stage, a second duplicate check on our own headlines (`dropRepeatHeadlines`), a one-time dated retry when a busy feed's newest item is 5+ days old (Good News Network serves a stale cached copy now and then), and stricter triage wording on deals, plans, and product news.
- A 72h window yields about 55 keepers from 52 feeds. A normal 36h day will be lower; if editions sit under 30 for three days, add feeds before loosening the bar (PLAN.md section 5).
- The manual "Run workflow" button takes a `since` value (default 36h). Re-running on the same day rebuilds that day's edition from scratch.

## Audit batch (2026-12-10, later the same day)

- Photos are served through the Next/Vercel image optimizer (`getImageProps` in `components/StoryCard.tsx`, three widths, WebP, 31-day cache). Allowed hosts are read from the newest editions in `next.config.ts` at build time (max 50). Fallback chain: optimized, then direct from the publisher, then the category panel. This replaced plain hotlinking for speed (LCP 7.7 s to about 2 s on a slow phone); Blake approved the trade-off that Vercel re-serves the photos. Hobby allowance is 5,000 transformations a month; expected use is about 1,000 to 3,000.
- Card face shows the summary's first sentence (`firstSentence` in `lib/format.ts`); `whyItMatters` now appears only in the sheet.
- Pipeline: photo size bar in `pipeline/image-size.ts` (640x360 minimum, 2.4 max aspect), topic cap of 2 via `pipeline/topics.ts`, reworded-repeat check in `pipeline/repeats.ts`.
- To test the pipeline without changing the live edition: run the workflow by hand with "publish" unticked (`gh workflow run daily.yml -f since=72h -f publish=false`) and read the log. Do not re-publish an edition that people already have open: regenerated headlines change slugs and break shared links.
- Still open from the audit: the end screen's emotional payoff, a sticky "Read the full story" button on small phones, aggregator sources that link to a re-teller rather than the original, a daily reminder, an archive, and a check on a real iPhone.

## Second batch (2026-12-10, evening)

- Goal is 30 solid stories on a normal day. Levers used: 78 enabled feeds, two new categories (`animals`, `learning`), 48h default window. A fresh 48h test gave 36 stories across 9 categories for about 7 cents. Real single days will be lower; judge after three unattended mornings before adding more.
- `findReturningIds` (pipeline/repeats.ts) drops stories already told in the last five editions. `isWeakWhy` (pipeline/enrich.ts) drops why-it-matters lines that restate the card. The closing line prompt is shown recent days' lines so its shape varies.
- Photos wider than about 4:5 are shown whole over a blurred copy of themselves (`data-fit="contain"` in StoryCard); tall photos fill the frame.
- Only the first four cards are fully built at load; the rest are light shells (button, color panel, headline) that fill in as the reader approaches (`liveUpTo` in Feed). Shells keep every headline available to screen readers.
- End screen: closing line leads, then "N of 32", then three numbers computed from the edition (countries, milestones and approvals, sources), then a small Share.
- `/editions` lists past editions; `/editions/[date]` replays one in archive mode (no progress saved). An edition that is a day or more old says so on the first card and the end screen.
- Vercel Web Analytics component is in the layout (cookie-free). It only records once Blake presses Enable under Analytics in the Vercel project.
- One font file now (Newsreader roman); nothing in the UI uses italic.

## Third batch (2026-12-10, night)

- Twelve categories now: added `women` (Women & Girls) and `poverty` (Out of Poverty) at Blake's request (girls in school, safer births, wells, clean water, power, income reaching poor communities). Triage routes those stories there ahead of progress, learning, and health.
- 113 enabled feeds. Charity and UN feeds were hard to find: about 120 probed across three rounds, most block automated readers, are stale, or have no feed. Expect 0 to 2 stories a day in each of the two new categories; a 48h test gave one each.
- Deviation from PLAN.md section 2.5 ("description only"): the card writer reads up to 2,000 characters of the text a publisher puts in its own feed (`detail` on RawItem), because the first 600 characters of a feature are often an anecdote and good stories were being dropped as too thin. Triage still reads 600. Nothing extra is fetched or displayed.
- Test runs (`publish` off) now log kept-by-category, near misses with reasons, and titles dropped as too thin. Read those before changing the rubric.
- Vercel Web Analytics is enabled and receiving page views (checked: the view request returns 200).

## Fourth batch (2026-12-11): streak, your page, picture sharing

Blake's call after the research round (research/similar-apps.md): prioritize daily habit, Duolingo-style ("almost gamify and pretty"). This overrides the earlier "no streaks" line in the research brief.

- **Streak** (`lib/streak.ts`, `components/Streak.tsx`, `components/StreakCelebration.tsx`): a day counts once the reader has read `DAILY_GOAL` (5) stories of the current edition, or reached its end screen. Days are the reader's own local calendar days. The streak stays alive until midnight of the day after the last counted day. Stored in `gnd:streak` (counted days, best, lifetime days, lifetime stories read). A flame pill sits at the top of every card (ring fills toward the goal, flame lights at the goal) and links to `/me`. Earning the day opens a celebration dialog once (number rolls over, week row, milestone titles at 3/7/14/30/50/100/200/365). Not shown or counted in archive editions. Android gets a tiny buzz (`lib/buzz.ts`); iPhones have no web vibration.
- **Your page** (`/me`, `components/YourPage.tsx`): streak, best, days read, stories read, saved count, eight milestone badges, and saved stories. Everything is localStorage only; the page is an empty shell on the server.
- **Saved stories** (`lib/saved.ts`, `components/SaveButton.tsx`): heart on each card and in the story sheet. Stores a small copy of the card (our headline and summary, credit, link) in `gnd:saved`, so the page needs no fetch. Remove has Undo.
- **End screen**: the closing line is now a hand-written affirmation that rotates by edition date (`lib/affirmations.ts`, 60 lines, same for everyone that day). The pipeline still writes its own `affirmation` field (`pipeline/affirm.ts`); the site no longer shows it, and that model call can be removed later. "New stories tomorrow morning" plus a streak block and a "Your page" button.
- **Share as a picture** (`components/ShareStory.tsx`, `lib/story-image.ts`): Share on a card or in the sheet opens a sheet with the story drawn as a 1080x1920 picture on a canvas in the browser (no server cost). Type only, no publisher photo, source always printed. "Share picture" uses the phone's share sheet with the file; browsers that cannot share files get "Save picture". "Share link" is still there.
- **AI note**: small print under the story sheet's buttons says the headline and summary were written by AI from the source's feed.
- **Card top row**: the date now shows only on the first card's count pill, to make room for the flame.
- **Missed morning run**: GitHub never started the 2026-12-11 scheduled run. `daily.yml` now has two backup times (12:47 and 14:17 UTC) that skip if today's edition already exists. Manual runs always build.
