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

## Fourth batch (2026-12-11): three tabs, streak, saved, settings, picture sharing

Blake's call after the research round (research/similar-apps.md, not pushed): prioritize daily habit, Duolingo-style ("almost gamify and pretty"). This overrides the earlier "no streaks" line in the research brief. He then asked for an Instagram-like layout: three tabs along the bottom, and no streak or flame inside the stories.

- **Tabs** (`components/AppShell.tsx`): Stories, Saved, Streak. Used by `/`, `/s/[date]/[slug]` and `/editions/[date]`. The feed stays mounted (hidden) behind the other tabs so switching back keeps the reader's place; it pauses reading-tracking and keys while hidden. The tab is mirrored in `?tab=saved|streak` with `replaceState`. Tapping the current tab goes back to the top. `/about` and `/editions` have no tab bar.
- **Streak** (`lib/streak.ts`, `components/StreakTab.tsx`): a day counts once the reader has read their daily goal (3, 5 or 10 stories, Settings, default 5) of the current edition, or reached its end screen. Reader's own local calendar days; alive until midnight of the day after the last counted day. Stored in `gnd:streak` (counted days, best, lifetime days, lifetime stories). Nothing appears in the feed: the Streak tab's flame lights up, pops once, and shows a dot until the tab is opened (`gnd:celebrated`), where the hero plays a one-time celebration (flame, sparks, number rolls over, today's calendar day pops; milestone titles at 1/3/7/14/30/50/100/200/365). The tab also shows today's goal bar, this month's calendar, totals and eight milestone badges. Not counted in archive editions. Android gets a tiny buzz (`lib/buzz.ts`).
- **Saved** (`lib/saved.ts`, `components/SavedTab.tsx`, `components/SaveButton.tsx`): heart on each card and in the story sheet. Stores the whole story object plus its edition date in `gnd:saved` (max 500). The tab is a two-column photo grid (thumbnails through the image optimizer, then the publisher's file, then the category color); a tile opens the usual story sheet. Remove has Undo.
- **Settings** (`components/SettingsSheet.tsx`, `lib/prefs.ts`, gear on the Saved tab, also "Change" under the Streak tab's goal): story types (12 toggles, stored as the hidden list in `gnd:prefs` so new categories start on, at least one stays on) and the daily goal. The feed filters by type in the browser; a shared story always shows; if nothing matches, everything shows with a note. `lib/prefs-script.ts` runs in the page head and hides the feed until the filter is applied, so a turned-off story never flashes.
- **End screen**: a hand-written affirmation that rotates by edition date (`lib/affirmations.ts`, 60 lines) replaces the pipeline's closing line. The pipeline still writes its `affirmation` field (`pipeline/affirm.ts`); that model call can be removed later. "New stories tomorrow morning." No streak here.
- **Share as a picture** (`components/ShareStory.tsx`, `lib/story-image.ts`): Share opens a sheet with the story drawn as a 1080x1920 picture on a canvas in the browser (no server cost). Type only, no publisher photo, source always printed. "Share picture" sends the file through the phone's share sheet; browsers that cannot share files get "Save picture". "Share link" stays.
- **AI note**: small print in the story sheet says the headline and summary were written by AI from the source's feed. Save and Share sit in their own labelled row under "Read the full story".
- **Missed morning run**: GitHub never started the 2026-12-11 scheduled run. `daily.yml` has two backup times (12:47 and 14:17 UTC) that skip if today's edition already exists. Manual runs always build.

## Fifth batch (2026-12-11, later): the filter is tuned to Blake's own picks

- **Card layout**: More, Save and Share sit at the bottom right of each card beside "via Source" (place under the source). The first-card line "32 good things today, then it ends" is gone; a line appears there only for shared links, archive and late editions, or when no story matches the reader's story types.
- **Calibration** (`pipeline/calibration/round-1.json`, `round-2.json`): Blake marked 200 real candidates yes or no, blind to what the filter had done (10 categories, 10 stories each, two rounds; the second round was chosen to probe the edges the first left open). Each entry keeps his answer, what the old filter did, and for round 2 what the round-1 prompt decided before he answered.
- **What he likes**, by how often he said yes (out of 20): Planet 17, Discovery 14, Clean Energy 12, Health 11, Human Progress 10, Community 10, Animals 7, Learning & Culture 7, Wellbeing 6, Kindness 5. The old rubric ("verified progress") agreed with him about half the time: it scored narrow trials, institutional milestones and process news high, and rejected striking early science, wow technology and fun.
- **`pipeline/prompts/triage.md` supersedes the rubric in PLAN.md section 5.** It asks "would a general reader be glad they read this", in tiers: CORE (nature coming back, wow science and tech, striking medical breakthroughs even when early, big-number progress, clean energy at scale or with a wow), SOMETIMES (clever city fixes, rulings, vivid archaeology, healthy trends), RARELY (kindness, charming animal findings), and a long NEVER list (animal rescues, psychology and diet findings, celebrity gifts, charity reports, school policy, funding, small routine items, stories that start sad). About 70 of his picks are quoted as examples. Early research is no longer marked down; the card writer still labels the stage and never writes "could" as a result.
- **Selection** (`pipeline/select.ts`): the edition is the strongest `EDITION_SIZE` (32) by score, and `CATEGORY_CAPS` gives less room to what he picks least (kindness 2, wellbeing 2, animals 4, learning 4, community 4). A slow day can come in under 30; do not loosen the bar to fill it.
- **How it was checked**: the production model (Haiku) judged the marked stories from the same title and feed text the pipeline sees. Agreement with Blake: old rubric about 51%; round-1 prompt 70% on 60 held-out round-1 stories and 63% on round 2; the tiered prompt 78% on all 200 (70% on the 143 not quoted as examples). By score, 8 to 9 were 33 yes and 1 no, and 7 were 27 yes and 6 no, which is what matters because the edition takes the top of the ranking. His own answers were not fully consistent between rounds, so about 80% is near the ceiling. A dry run (`gh workflow run daily.yml --ref <branch> -f publish=false`) on the day's real candidates kept 45 of 500.
- **To run another round**: dump recent feed items without the seen filter (fetch, prefilter with an empty seen file, dedupe), pick 100 that probe whatever is still unclear, show them blind, record answers in `pipeline/calibration/round-N.json`, have Haiku judge them with the current prompt before he answers, then fold the patterns (not every single pick) into triage.md. Keep some stories out of the examples so there is something honest to test on.
- **About page** now describes the bar as progress and wonder, and says early findings are labeled. The line about the founder marking 200 stories was removed at Blake's request (2026-12-11); do not add it back.

## Sixth batch (2026-12-11, evening): share upgrade

Blake's long-term goal is easy sharing by text and to Instagram Stories. What a website can and cannot do shaped this: Instagram's one-tap "Share to Story" with a tappable sticker is for native apps only (needs a Facebook App ID); from the web a reader can only hand Instagram a picture through the phone's share sheet and add a link sticker by hand.

- **Picture styles** (`lib/story-image.ts`, canvas, no server cost): `number` (the story's most striking figure, huge, on its category color), `headline` (headline and first sentence on dark), and a streak picture (`drawStreakImage`, flame and day count). Text stays between y=300 and y=1300 of 1920 and a band above the app's mark is left empty, so Instagram's controls and a link sticker have room. Still type only, no publisher photos.
- **Key number**: the card writer returns `keyNumber` and `keyNumberLabel` (`pipeline/prompts/enrich.md`); `checkedKeyNumber` in `pipeline/enrich.ts` keeps one only when every figure in it appears in the source text or our own card, so it cannot be invented. Stored on the story as `keyNumber: { value, label }`. About half of a day's cards get one. `lib/key-number.ts` falls back to a number read from our own headline for editions written before this.
- **Share sheet** (`components/ShareStory.tsx`): a style switch when the story has a number, "Share picture" (also copies the story link, with a line explaining the Instagram link sticker), "Text it" (`sms:` link with headline and address, phones only; iPhone and Android need different separators, see `smsHref`), and "Copy link".
- **Streak tab**: "Share my streak" (`components/ShareStreak.tsx`), drawn when the tab opens so the tap can share at once.
- **Link previews** (`app/s/[date]/[slug]/opengraph-image.tsx`) use the big-number layout when the story has a number, so a texted link matches the picture.
- **Still to do**: a short custom domain (the address is printed on every picture and the Vercel one is long), a test on a real iPhone (share sheet to Instagram and Messages), and one-tap Share to Story once there is an App Store app.
- **Next up, agreed order**: measuring (anonymous counts), first-open setup, streak freeze; then optional accounts (Blake leans toward sign-in with Apple, Google, or an email link so saved stories, streak and settings survive a new phone), then reminders.

## Seventh batch (2026-12-11, night): Settings built into the Saved tab

Blake liked the settings but found them hidden behind the gear, and the empty Saved page too blank.

- **Two views, one tab** (`components/SavedTab.tsx`): the title row is now two big words, "Saved" and "Settings" (a tablist; arrow keys switch). The gear is gone. Settings shows the same panel as before, inline. Blake likes the look of the story-type chips, the daily goal, and the Earlier editions and About rows: keep them.
- **`components/SettingsPanel.tsx`** holds the settings themselves. The Saved tab renders it inline; `SettingsSheet` wraps it for "Change" under the Streak tab's goal.
- **No suggested stories.** A row of today's stories with hearts was tried on the sparse Saved view and removed the same night: Blake does not want the tab suggesting what to heart. The empty state has one button back to Stories.
- **Grid stays 2 per row at every count.** Blake asked whether 3 per row is better once someone has more. Tested at 375px with 12 real saved stories: 3 per row makes 108px tiles, and even with the headline shrunk to 12px, 9 of 12 headlines were cut off (our headlines run 57 to 77 characters). Instagram and TikTok use 3 per row because the picture is the content; here the headline is what a reader recognises, and some stories have no photo at all, so photo-only tiles are out. If density ever matters more, the option is a compact list view, not a third column.
- **Saved-tile headlines are 13px** (was 15px), at Blake's request, on the saved tiles only. At 15px one in twelve test headlines was cut off at four lines; at 13px none are. Story cards are unchanged.
- About page: the line about the founder marking 200 stories is removed (Blake's request). Do not add it back.

## Eighth batch (2026-12-11, late): source row, Your feed card

- **Story sheet**: the photo credit shares the Source row. Every publisher photo so far (61 of 61) is credited to the story's own source, so the row reads "New Scientist (story and photo)"; a different credit shows as "Source · Photo: Name". Pexels credits keep their own row.
- **Your feed card** (`FeedCard` in `components/SavedTab.tsx`): Blake found the empty Saved view too blank and wanted preferences visible there. The card sits at the top of the Saved view (empty or not): twelve story-type circles, lit when on, plus the daily goal; tapping it opens the Settings view. Options weighed and passed over: the full controls inline (duplicates Settings), one long page without the two views (he likes the Saved / Settings look), opening on Settings when nothing is saved (confusing). An optional profile greeting or invitation is meant to sit above this card.
- **Optional profile, designed but not live** (branch `feature/profile`, pushed, NOT merged): `components/Profile.tsx` and `lib/profile.ts`. An invitation card at the top of the Saved view ("Make it yours", Create my profile / Not now), a sign-up sheet (three benefits, first name and email, "Send my sign-in code", reassurances, sign in), and a greeting once set ("Good morning, Name"). On that branch the profile is stored only in the browser so the design can be looked at; nothing is sent. Blake asked for: optional, welcomes by name, saves preferences, a short friendly invitation, clear benefits, reassurance, simple, on brand.
- **What real accounts need** (worked out 2026-12-11): sign-in by emailed six-digit code is the pick because it needs no password and works inside Instagram's in-app browser, where Google sign-in is blocked. That needs (1) a sign-in service and database (Supabase free plan), (2) an email sender, and (3) a domain of our own, because Supabase's built-in email only delivers to the project's own team and senders require a verified domain. Passkeys were passed over for now: they are tied to the web address, which is about to change. Available and priced that day on Vercel: goodnewsdaily.news ($17.99 first year, $31 renewal), getgoodnewsdaily.com ($11.90 flat), goodnewsdaily.today ($3.99 first year, $29.53 renewal), gnd.news ($17.99, $31). Taken: goodnewsdaily .com .app .co .org .net. Buying a domain and creating the Supabase and email-sender accounts are Blake's to approve and do. When accounts go live the About page ("no accounts") and the privacy wording must change, and the profile needs a delete button.
- **Accounts are paused** (Blake, 2026-12-11): he will come back to the web address later, and sign-in waits on it. Do not raise the domain or accounts again until he does.

## Ninth batch (2026-12-11, late): welcome tile

Blake wanted someone who opens the home link to know in three seconds where they are, what it is for, and what to do next.

- **`components/Cover.tsx`**: a full-height tile over the home feed with the mark, the name, one line ("Positive stories from around the world, fresh every morning."), the date and story count, and a bobbing cue ("Swipe up to start"; "Scroll or click to start" on computers). It follows a finger and lifts away on a swipe up or flick, a wheel scroll, the down arrow, Page Down, Space, or a tap on the cue; a short pull settles back. The first story is underneath.
- **Who sees it**: anyone on the home page who has not read a story of the current edition yet, so every new visitor and each reader once a morning. Not on shared story links (the story and its sheet lead there) and not on earlier editions.
- **No flash for returning readers**: the page-head script (`lib/prefs-script.ts`) sets `data-read="<edition date>"` on the page when today's progress has a seen story, and the tile carries a one-line style keyed to its edition date that hides it before the first paint. `Feed` then removes it.
- **Nothing is tracked under it**: `Feed` counts as inactive while `coverUp` is true (no seen stories, no keys, no reading time) and the feed is `inert`.

## Tenth batch (2026-12-11, night): streak freeze

- **Rules** (`lib/streak.ts`): a missed day does not end the streak while the reader holds a freeze; each missed day uses one. Everyone starts with 1 (readers from before this too), earns another for every 7 days read (`EARN_EVERY`), and holds at most 2 (`MAX_FREEZES`). A frozen day bridges the run but is not counted in its length. If the gap is longer than the freezes held, the streak ends and the freezes are kept. `gnd:streak` gained `frozen`, `freezes`, `toward`, `invites`.
- **When it is spent**: lazily, on the next visit. `viewStreak` shows the streak as already settled (no flash of a lost streak) and `settleStreak()` in `AppShell` saves it and shows a "Streak freeze used" toast once.
- **Send to 2 friends** (Blake's addition): out of freezes, or one freeze short of saving a streak a miss just ended, the Streak tab offers "Send to a friend". Two completed sends earn a freeze at once (`recordInvite`). On the day the reader comes back after a miss, that freeze also brings the lost streak back (`repair` in the streak view; the hero says "Save your N day streak"). A send counts when the phone's share sheet completes, or when the invitation is copied where there is no share sheet. Nothing confirms a friend opened it: that needs a server, so it waits for accounts.
- **Streak tab**: a freeze card under today's goal (how many are ready, how to earn the next, the invite button when relevant), an icy note in the hero when a freeze covered yesterday, and frozen days ringed in blue on the calendar.

## Eleventh batch (2026-12-11, night): the end screen does more

Blake's call: do not ask a new reader anything when they open. Let them read a day first, then offer the choices at the end.

- **"Make it yours"** (`components/SetupSheet.tsx`, card on `EndScreen`): shown at the end of an edition until the reader has saved picks once (`setup` in `gnd:prefs`) or has already changed story types or the goal by hand (`needsSetup`). The sheet holds story types and the daily goal and saves them together (`savePicks`), so the feed behind it does not reshuffle while they choose. Then "You're all set". **The account invitation belongs on that last step** ("keep these safe for the future"): Blake asked for it there; it waits on accounts (see the paused note above and `components/Profile.tsx` on `feature/profile`).
- **Staying at the end**: a change of story types normally sends the feed back to the top. When the reader is on the end screen it now keeps them at the (new) end.
- **"Want more"** (`lib/more.ts`, `app/more.json/route.ts`, `Feed`): the end screen offers up to 20 more stories (`MORE_SIZE`). They are unread stories from the last 6 editions, newest first, of the types the reader keeps on. `/more.json` is a static file rebuilt on each deploy and fetched only when a reader is 3 cards from the end. The added cards take the end screen's place (the reader lands on the first one), carry their own date in the counter ("33 / 52  Thu, Dec 10") and their own share link, and a second end screen follows with the same offers. Not offered in archive editions.
- **Why not 20 extra stories from today**: on a normal day only 8 to 20 candidates clear the bar beyond the 32, and they skew to the types Blake likes least (the category caps push kindness, wellbeing and animals out first). Recent days keep the quality bar. A reader who finishes everything every day will find nothing more, which fits "then it ends". If Blake wants fresh extras daily, the pipeline can write a `more` list, at a lower bar: his call.
- **Seen history** (`gnd:seen` in `lib/progress.ts`): ids of the last 600 stories read (one second on screen), so "Want more" never repeats one. It starts empty for readers from before this.
- `SettingsPanel.tsx` now exports `TypeGrid` and `GoalPicker` (controlled), used by Settings and by the setup sheet.
- **Counting return visits: live** (Blake said yes, 2026-12-11). `components/VisitCounts.tsx` wraps Vercel Web Analytics and uses its `beforeSend` option to count each home-page visit under one of three paths: `/home/new`, `/home/returning`, `/home/daily` (streak of 3 or more), worked out on the device. Other pages keep their own paths, so shared-story visits still show per story. No ids. Read it in the Vercel project under Analytics, Pages. The free plan has no custom events (Pro only), so finishes, saves and shares are not counted; that needs the 20 dollar plan. The About page and the Settings note were reworded to say exactly this: keep them in step with the code.

## Twelfth batch (2026-12-11, night): end screen corrections from Blake

- **"You took in N of 32" is gone** (he does not like it). Do not bring a read-count line back to the end screen.
- **End screens stay where they are.** The feed is now a list of slots (`Slot` in `Feed.tsx`): today's stories, an end screen, then each "Want more" batch followed by its own end screen. Tapping "Want more" adds the batch after the screen that was tapped and moves on to the first new story; scrolling back up finds that end screen still there ("More good news is just below."). `StoryCard` takes `snap` (its slot) apart from `index` (its story number).
- **Only unread stories, ever.** "Want more" leaves out anything in the seen history. For editions from before that history began on a phone (`gnd:seen-since`), there is no record per story, so an edition from a day the reader's streak counts as read is left out whole. Blake was shown yesterday's stories he had already read; this is the fix. When nothing is unread there is no button and the screen says "That's all for today. Come back tomorrow morning for more."
- **The setup card stays after picks are saved**, quieter: "Your picks are saved. On this phone for now. Profiles that keep them safe everywhere are coming soon." with "Change my picks". Blake expected a create-account button there right after saving; that button goes in this card (and on the sheet's last step) once accounts exist.
- **Stock photos for stories with no photo: built, switched off** (Blake asked 2026-12-11). `pipeline/images.ts` already searches Pexels with the card's `imageQuery` when a story has no usable publisher photo, and the sheet credits the photographer and Pexels ("stock photo, not from the story"). It only runs when the GitHub Actions secret `PEXELS_API_KEY` exists, and it does not (only `ANTHROPIC_API_KEY` is set), so one or two stories a day show the color panel. Blake has to make the free Pexels account and add the key himself; once it is there, do a dry run and check the log line for Pexels counts.

## Thirteenth batch (2026-12-11, night): quick wins and the weekly recap

Blake asked for the three quick wins and a weekly recap "in the style of a Spotify or YouTube recap": fun animations, stats about the reader, always positive.

- **Double-tap to save** (`components/StoryCard.tsx`): two quick taps on a card save the story and a heart bursts where the finger landed. It never unsaves. The cost is that a lone tap now waits 240ms (`DOUBLE_TAP_MS`) before opening the summary; keyboards and the More button open at once. Saves announce themselves with an event (`SAVED_EVENT` in `lib/saved.ts`) so the card's small heart pops however the save happened.
- **Today's list** (`components/TodayList.tsx`): the "6 / 32" counter on a card is a button (list icon) that opens a sheet of every headline in the feed. Read stories are dimmed and ticked, the one on screen is marked "Here", a tap jumps to it. "Want more" stories sit under their own edition date.
- **Text size** (Settings, `text` in `gnd:prefs`): Standard, Large, Largest. The head script sets `data-text` on the page before paint. It scales the card's summary and credit, the story sheet and the list by 14% or 28%; headlines by half that, so they still fit. Saved tiles are left alone (Blake wanted those small).
- **Reading journal** (`lib/journal.ts`, `gnd:journal`, on the device only): per day, how many stories of each type were read, their countries, the hour, the day's biggest numbers, and reading time. 40 days are kept. Story ids are stored only so nothing is counted twice. Not written for archive editions. On first run it takes in what was already read today.
- **The recap** (`lib/recap.ts`, `components/Recap.tsx`, `components/WeekCard.tsx`): weeks run Sunday to Saturday. From Sunday the Streak tab's card offers last week ("New", bright, with a dot on the tab and one toast), and it stays to be watched again until the next one. Before a first finished week exists the card shows the week so far with a "Sneak peek". Up to nine screens, each shown only when the week has something to say: opening, stories read (counts up), days (seven circles light up), story types (bars grow), the reader's type for the week (twelve names such as The Naturalist, one per story type, plus The All-Rounder), countries (flags), the biggest number they came across, their reading hour, and a summary card with "Share my week" (a picture drawn on a canvas, `drawRecapImage`).
- **How it plays**: like a phone story. A bar per screen fills along the top and moves on by itself; tap right for next, left for back, hold to pause, pull down or X to close. With reduced motion nothing travels and it moves on only when tapped.
- **Tone rule**: every line is encouraging whatever the numbers (`storiesLine`, `daysLine`). Never compare against a target or mention what was missed.
- **Could not be tested here**: real flags (this computer shows country letters where phones show flag pictures), and how the animations feel on a real phone.

## Fourteenth batch (2026-12-11, late night): share my day, today's number, morning habit

Blake picked these three from an audit of free products that sold for over a million dollars (Wordle, Morning Brew, BeReal and others), and asked for best practice that fits this app. Three research passes fed the designs; the sources are summarised in the notes at the top of `lib/day-share.ts`, `lib/guess.ts` and `lib/habit.ts`.

- **Countdown** (`lib/next-edition.ts`, `components/NextEdition.tsx`): the end screen says "New stories in 9h 12m" and "A fresh edition every day at 4:00 am" on the reader's own clock. An edition dated D is promised for 12:00 UTC on D (the run starts 11:17 UTC). Past that hour it says the stories are on their way and asks `/edition.json` (a tiny static file with the newest edition's date) every few minutes; when a newer one is out it offers "Read today's stories". Whole minutes only, marked as a timer so screen readers stay quiet.
- **A page left open overnight** (a home-screen app wakes up this way): once the next edition is due, `Feed` checks `/edition.json` whenever the page comes back into view. If nothing was read on that page it reloads once (guarded by a session flag); otherwise a toast offers the new edition.
- **Share my day** (`lib/day-share.ts`, `components/ShareDay.tsx`): replaces the end screen's plain Share. A sheet shows the message as a chat bubble, then Share, Text it or Copy. The text is words first (date, stories read), one short row of emoji (one per story type read, most-read first), the game result, the streak, and the address last. Deliberately not a long emoji grid: screen readers read every symbol, and emoji newer than 2017 show as boxes on old Android. Text only is passed to the share sheet with the link inside it, because some apps drop the text when a separate link is given.
- **Today's number** (`lib/guess.ts`, `components/GuessCard.tsx`): one screen in the feed after the third story (`GUESS_AFTER`). A later story's number is blanked out of its headline ("Ethiopia extends safe drinking water to ___ people") and the reader picks from four choices, lowest first. A miss shows an arrow (higher or lower) and rules out that side. Three picks, then the answer either way, with "Read the story" and a share line that carries the still-blank sentence and "Your guess?". Same puzzle for everyone: it is worked out from the edition alone, preferring big counts, then percentages. Wrong choices step by a ratio for counts and evenly for percentages, and are rounded like the real figure so the answer does not stand out. Only numbers the pipeline already checked are used (a headline figure or `story.keyNumber`). Never says "wrong" and uses no red. No second streak. Not in archive editions. Settings has a switch ("Today's number"). `gnd:guess` holds today's play and a small tally.
- **The feed's positions**: with the game there, a story's number and its place in the feed differ by one after the third story. `slotOfStory` and `endSlot` in `Feed.tsx` handle it; anything new that jumps to a story must use them.
- **Make it a morning habit** (`lib/habit.ts`, `components/HabitSheet.tsx`, one sheet opened by `openHabit()`): offered on the end screen (after the story-types offer, never beside it; "Not now" waits 14 days), and always under Settings. It replaced the old one-line iPhone tip.
  - Home screen: Android Chrome's install prompt when the browser offers one (caught in the page-head script), otherwise the menu steps; iPhone steps (Share, then Add to Home Screen; "tap the three dots first" covers iOS 26); inside Instagram, Facebook, TikTok and the like it says to open the page in the browser first, because those cannot add to the home screen and the link tricks that used to escape them no longer work.
  - **iPhone gives a home-screen app empty storage** (only cookies come along from Safari, and this site uses none). So the reader carries their own data: "Copy my streak" in Safari puts streak, saved stories, settings and the journal on the clipboard as one line (`lib/carry.ts`), and "Bring my streak" in the home-screen app reads it back. Nothing leaves the phone. A cookie would make this automatic, but the About page promises no cookies: that is Blake's call, not raised yet.
  - Reminder: a repeating event in the reader's own calendar, because a website cannot schedule a notification without a push server. iPhone Safari gets a calendar file from `/reminder.ics?t=0730&d=YYYYMMDD` (a real address is what Safari opens as "Add to Calendar"; no time zone, so 7:30 stays 7:30). Android and everything else gets Google Calendar's own new-event link with a daily repeat (the Android Google Calendar app cannot import files).
- **Could not be tested here** (needs a real phone): the iPhone "Add to Calendar" sheet and whether its alert fires, the Google Calendar link opening the app, Android's install prompt (it may need a service worker, which this site does not have; the menu steps are the fallback), the clipboard paste inside the home-screen app, and how the share text looks in Messages.
