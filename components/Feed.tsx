"use client";

import { ArrowDown, ChevronDown, ChevronUp } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import { affirmationFor } from "@/lib/affirmations";
import { buzz } from "@/lib/buzz";
import { dayShareText } from "@/lib/day-share";
import { GUESS_AFTER, guessFor, guessResult } from "@/lib/guess";
import { readDevice, useHabitOffer } from "@/lib/habit";
import { daysBetween, formatEditionDate, formatLongDate, pacificToday } from "@/lib/format";
import { addReadingTime, logReads } from "@/lib/journal";
import { localDay } from "@/lib/local";
import { MORE_SIZE, type MoreEdition, type MoreStory } from "@/lib/more";
import { latestEditionDate, nextEditionAt, openLatestEdition } from "@/lib/next-edition";
import {
  loadProgress,
  rememberSeen,
  saveProgress,
  seenHistory,
  seenSince,
  type Progress,
} from "@/lib/progress";
import { getPrefs, needsSetup, usePrefs } from "@/lib/prefs";
import { APP_NAME } from "@/lib/share";
import { addStoryRead, countedDays, currentStreak, recordDay, setGoalProgress } from "@/lib/streak";
import type { CategoryId, Edition, Story } from "@/lib/types";
import { useTabs } from "./AppShell";
import { Cover } from "./Cover";
import { EndScreen, type EditionNumber } from "./EndScreen";
import { GuessCard } from "./GuessCard";
import { SetupSheet } from "./SetupSheet";
import { ShareDay } from "./ShareDay";
import { StoryCard, photoUrl } from "./StoryCard";
import { StoryDrawer } from "./StoryDrawer";
import { TodayList, type ListRow } from "./TodayList";

const noSubscribe = () => () => {};

const SEEN_VISIBLE_RATIO = 0.6;
const SEEN_DWELL_MS = 1000;
const ACTIVE_TICK_MS = 5000;
const IDLE_AFTER_MS = 30_000;
const RESUME_PILL_MS = 9000;

/** One screen of the feed: a story, the day's game, or an end screen. */
type Slot = { kind: "story"; story: Story; n: number } | { kind: "game" } | { kind: "end"; order: number };

export function Feed({
  edition,
  lead,
  leadDate,
  archive = false,
}: {
  edition: Edition;
  /** an earlier edition opened from the archive: nothing is remembered about it */
  archive?: boolean;
  /** a shared story to show first (deep links) */
  lead?: Story;
  /** the edition date the shared story came from */
  leadDate?: string;
}) {
  // The tab bar: this feed only tracks reading and takes keys while Stories is showing.
  const tabs = useTabs();
  const storiesShowing = !tabs || tabs.tab === "stories";
  // The welcome tile covers the home feed until the reader lifts it. Nothing is
  // tracked underneath it, and it is not shown on shared links or old editions.
  const [coverUp, setCoverUp] = useState(!lead && !archive);
  const liftCover = useCallback(() => setCoverUp(false), []);
  const active = storiesShowing && !coverUp;

  // Story types the reader turned off in Settings. The server renders every
  // story; the browser applies the choice right after (see PREFS_HEAD_SCRIPT).
  const prefs = usePrefs();
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const hidden = useMemo(() => new Set(prefs.hidden), [prefs.hidden]);
  const allStories = useMemo(
    () => (lead ? [lead, ...edition.stories.filter((s) => s.id !== lead.id)] : edition.stories),
    [edition.stories, lead],
  );
  const filtered = useMemo(
    // A shared story always shows, whatever its type.
    () => allStories.filter((s) => s === lead || !hidden.has(s.category)),
    [allStories, hidden, lead],
  );
  // If nothing today matches the chosen types, show everything rather than nothing.
  const noMatch = hidden.size > 0 && filtered.length === 0;
  const baseStories = noMatch ? allStories : filtered;
  // "Want more": each tap adds a batch of unread stories after the end screen it
  // was tapped on, and a new end screen after them. Earlier end screens stay.
  const [batches, setBatches] = useState<MoreStory[][]>([]);
  const extra = useMemo(() => batches.flat(), [batches]);
  const stories = useMemo(
    () => (extra.length > 0 ? [...baseStories, ...extra.map((x) => x.story)] : baseStories),
    [baseStories, extra],
  );
  /** edition date of each added story (its link and its date label come from there) */
  const extraDates = useMemo(() => new Map(extra.map((x) => [x.story.id, x.date])), [extra]);
  const total = stories.length;
  const dateLabel = formatEditionDate(edition.date);
  // "Today's number" (lib/guess.ts): the same puzzle for every reader, made
  // from the whole edition. It sits a few stories in, before its own story.
  // Only the morning's stories count on a day that was added to later, so the
  // puzzle stays the same all day.
  const guess = useMemo(
    () =>
      archive
        ? null
        : guessFor(edition.firstCount ? edition.stories.slice(0, edition.firstCount) : edition.stories, lead?.id),
    [archive, edition.stories, edition.firstCount, lead],
  );
  const gameAt = guess && prefs.game && hydrated && baseStories.length > GUESS_AFTER ? GUESS_AFTER : -1;
  /** where today's first end screen sits */
  const endSlot = baseStories.length + (gameAt >= 0 ? 1 : 0);
  // A reader who turned some story types off may meet the game's story before
  // the game. Then it asks what they remember instead of what they guess.
  const guessRead = useMemo(() => {
    if (!guess) return false;
    const at = baseStories.findIndex((s) => s.id === guess.story.id);
    return at >= 0 && at < GUESS_AFTER;
  }, [guess, baseStories]);
  /** feed position of story number n (the game takes one place) */
  const slotOfStory = useCallback((n: number) => (gameAt >= 0 && n >= gameAt ? n + 1 : n), [gameAt]);
  // The feed in order: today's stories, an end screen, then each added batch
  // with an end screen of its own. A slot's position is its scroll-snap index.
  const slots = useMemo(() => {
    const out: Slot[] = [];
    let n = 0;
    for (const story of baseStories) {
      if (n === gameAt) out.push({ kind: "game" });
      out.push({ kind: "story", story, n: n++ });
    }
    out.push({ kind: "end", order: 0 });
    batches.forEach((batch, i) => {
      for (const x of batch) out.push({ kind: "story", story: x.story, n: n++ });
      out.push({ kind: "end", order: i + 1 });
    });
    return out;
  }, [baseStories, batches, gameAt]);
  const lastSlot = slots.length - 1;

  const feedRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<Progress | null>(null);
  const lastInteraction = useRef(0);

  const [activeIndex, setActiveIndex] = useState(0);
  /** how many end screens the reader has reached so far */
  const [endsReached, setEndsReached] = useState(0);
  /** the reader has arrived at the game's screen (its words come in then) */
  const [gameReached, setGameReached] = useState(false);
  const [resume, setResume] = useState<{ index: number; leaving: boolean } | null>(null);
  // Cards up to this index are fully built. The rest are light shells until the
  // reader gets near them, which keeps the first load small.
  const [liveUpTo, setLiveUpTo] = useState(3);
  // How many days old this edition is (0 = today's). Known only in the browser.
  const [daysLate, setDaysLate] = useState(0);

  /** Remember progress on this device, except for editions opened from the archive. */
  const store = useCallback(
    (progress: Progress) => {
      if (!archive) saveProgress(progress);
    },
    [archive],
  );

  // A story card opens in place: its whole summary comes up under a strip of
  // its photo. One at a time, and it closes when the reader moves on.
  const [openId, setOpenId] = useState<string | null>(null);
  // The sheet is still how "Today's number" shows its story.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerStory, setDrawerStory] = useState<Story | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  // "Make it a morning habit" on the end screen: not for readers already on
  // the home screen, nor for two weeks after "Not now" (lib/habit.ts).
  const habitOffer = useHabitOffer();
  // The list of every story, opened from a card's "6 / 32" counter.
  const [listOpen, setListOpen] = useState(false);
  const [listSeen, setListSeen] = useState<ReadonlySet<string>>(() => new Set());
  const openList = useCallback(() => {
    setListSeen(new Set(progressRef.current?.seenIds ?? []));
    setListOpen(true);
  }, []);
  // "Share my day": the text is put together at the moment the sheet opens.
  const [dayOpen, setDayOpen] = useState(false);
  const [dayText, setDayText] = useState("");
  // Earlier editions, fetched once the reader nears the end (for "Want more").
  const [recent, setRecent] = useState<MoreEdition[] | null>(null);

  // The streak: today counts once the daily goal (Settings) is read or the end is
  // reached. Nothing shows here; the Streak tab's flame lights up instead.
  const reachGoal = useCallback(
    (seen: number, atEnd: boolean) => {
      if (archive) return;
      const goal = Math.min(getPrefs().goal, total);
      setGoalProgress(seen, goal);
      if (seen < goal && !atEnd) return;
      if (recordDay()) buzz([12, 70, 28]);
    },
    [archive, total],
  );

  // The daily goal can change in Settings while the feed is open.
  useEffect(() => {
    if (!archive) setGoalProgress(progressRef.current?.seenIds.length ?? 0, Math.min(prefs.goal, total));
  }, [archive, prefs.goal, total]);

  const todayIds = useMemo(() => new Set(stories.map((s) => s.id)), [stories]);
  const byId = useMemo(() => new Map(stories.map((s) => [s.id, s])), [stories]);

  // Load this device's progress for today's edition (a new day starts fresh).
  useEffect(() => {
    const progress: Progress = archive
      ? { date: edition.date, seenIds: [], activeMs: 0 }
      : loadProgress(edition.date);
    progress.seenIds = progress.seenIds.filter((id) => todayIds.has(id));
    progressRef.current = progress;
    lastInteraction.current = Date.now();
    // The journal behind the weekly recap (lib/journal.ts). Stories read
    // before it existed are added once, without an hour.
    if (!archive && progress.seenIds.length > 0) {
      const seen = new Set(progress.seenIds);
      logReads(stories.filter((s) => seen.has(s.id)), false);
    }
    /* eslint-disable react-hooks/set-state-in-effect -- hydrating from localStorage, which the server cannot see */
    // Already reading today's edition: no welcome tile on the way back in.
    if (progress.seenIds.length > 0) setCoverUp(false);
    reachGoal(progress.seenIds.length, false);
    if (!archive) setDaysLate(Math.max(0, daysBetween(edition.date, pacificToday())));

    // Same-day return visit: offer to resume at the first unseen card.
    if (!lead && !archive && progress.seenIds.length > 0) {
      const seen = new Set(progress.seenIds);
      const firstUnseen = stories.findIndex((s) => !seen.has(s.id));
      // Not worth offering when the next unread card is one swipe away.
      if (firstUnseen >= 2) setResume({ index: firstUnseen, leaving: false });
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [archive, edition.date, lead, stories, todayIds, reachGoal]);

  const dismissResume = useCallback(() => {
    setResume((r) => (r && !r.leaving ? { ...r, leaving: true } : r));
    window.setTimeout(() => setResume(null), 180);
  }, []);

  // Which card is on screen, and which cards have really been seen:
  // at least 60% visible for at least one second.
  // Paused while another tab covers the feed; re-created on return, which also
  // re-reports the card on screen.
  useEffect(() => {
    const root = feedRef.current;
    if (!root || !active) return;
    const timers = new Map<Element, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          const index = Number(el.dataset.snap);
          const visible = entry.isIntersecting && entry.intersectionRatio >= SEEN_VISIBLE_RATIO;

          if (!visible) {
            const t = timers.get(el);
            if (t !== undefined) window.clearTimeout(t);
            timers.delete(el);
            continue;
          }

          setActiveIndex(index);
          setOpenId((id) => (id !== null && id !== el.dataset.story ? null : id));
          setLiveUpTo((upTo) => Math.max(upTo, index + 3));
          if (index > 0) dismissResume(); // the resume offer steps aside once the reader moves on
          if (el.dataset.game !== undefined) {
            setGameReached(true);
            continue;
          }
          const order = el.dataset.end;
          if (order !== undefined) {
            setEndsReached((n) => Math.max(n, Number(order) + 1));
            reachGoal(progressRef.current?.seenIds.length ?? 0, true);
            continue;
          }

          const id = el.dataset.story;
          if (!id || timers.has(el)) continue;
          timers.set(
            el,
            window.setTimeout(() => {
              timers.delete(el);
              const progress = progressRef.current;
              if (!progress || progress.seenIds.includes(id)) return;
              progress.seenIds.push(id);
              store(progress);
              if (!archive) {
                addStoryRead();
                rememberSeen(id);
                const story = byId.get(id);
                if (story) logReads([story], true);
              }
              reachGoal(progress.seenIds.length, false);
            }, SEEN_DWELL_MS),
          );
        }
      },
      { root, threshold: [SEEN_VISIBLE_RATIO] },
    );

    root.querySelectorAll("[data-snap]").forEach((el) => observer.observe(el));
    return () => {
      observer.disconnect();
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [slots, byId, active, dismissResume, store, archive, reachGoal]);

  // A change of story types starts the feed again from the top, without any
  // added stories. A reader who makes the change from the end screen ("Make it
  // yours") stays at the end instead.
  const atEnd = useRef(false);
  useEffect(() => {
    atEnd.current = slots[activeIndex]?.kind === "end";
  }, [activeIndex, slots]);
  const shownStories = useRef(baseStories);
  useEffect(() => {
    if (shownStories.current === baseStories) return;
    shownStories.current = baseStories;
    // The added stories belonged to the list that was just replaced.
    setBatches([]);
    const root = feedRef.current;
    if (!root) return;
    root.scrollTo({
      top: atEnd.current ? endSlot * root.clientHeight : 0,
      behavior: "instant",
    });
  }, [baseStories, endSlot]);

  // "Want more" draws on the last few editions. Fetched only near the end.
  const nearEnd = endsReached > 0 || activeIndex >= endSlot - 3;
  useEffect(() => {
    if (archive || !nearEnd || recent !== null) return;
    let cancelled = false;
    fetch("/more.json")
      .then((r) => (r.ok ? (r.json() as Promise<{ editions?: MoreEdition[] }>) : null))
      .then((data) => {
        if (!cancelled) setRecent(Array.isArray(data?.editions) ? data.editions : []);
      })
      .catch(() => {
        if (!cancelled) setRecent([]);
      });
    return () => {
      cancelled = true;
    };
  }, [archive, nearEnd, recent]);

  // What is left to offer: only stories this reader has not seen. Not in the
  // feed already, not read on an earlier day, and of a type they keep on.
  // Newest edition first. Often there is nothing, and that is fine.
  const morePool = useMemo(() => {
    if (!recent) return [];
    const have = new Set(stories.map((s) => s.id));
    const seen = seenHistory();
    const since = seenSince(localDay());
    const readDays = countedDays();
    const out: MoreStory[] = [];
    for (const day of recent) {
      // From before the per-story history began there is no record of what was
      // read, so an edition from a day the reader read counts as seen in full.
      if (day.date < since && readDays.has(day.date)) continue;
      for (const story of day.stories) {
        if (have.has(story.id) || seen.has(story.id) || hidden.has(story.category)) continue;
        have.add(story.id);
        out.push({ story, date: day.date });
      }
    }
    return out;
  }, [recent, stories, hidden]);

  // The end screen the reader tapped stays where it is (Blake's call: it is
  // still there when they scroll back up). The new stories go after it, a new
  // end screen after them, and the feed moves on to the first new story.
  const landOn = useRef<number | null>(null);
  const loadMore = useCallback(() => {
    if (morePool.length === 0) return;
    landOn.current = lastSlot + 1;
    setBatches((prev) => [...prev, morePool.slice(0, MORE_SIZE)]);
  }, [morePool, lastSlot]);
  useLayoutEffect(() => {
    const index = landOn.current;
    const root = feedRef.current;
    if (index === null || !root) return;
    landOn.current = null;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.scrollTo({ top: index * root.clientHeight, behavior: reduce ? "instant" : "smooth" });
  }, [batches]);

  // Active time: only while Stories is showing, the page is visible, and there
  // was interaction in the last 30 seconds.
  useEffect(() => {
    if (!active) return;
    const touch = () => {
      lastInteraction.current = Date.now();
    };
    const root = feedRef.current;
    window.addEventListener("pointerdown", touch, { passive: true });
    window.addEventListener("keydown", touch);
    root?.addEventListener("scroll", touch, { passive: true });

    const interval = window.setInterval(() => {
      const progress = progressRef.current;
      if (!progress) return;
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastInteraction.current > IDLE_AFTER_MS) return;
      progress.activeMs += ACTIVE_TICK_MS;
      store(progress);
      if (!archive) addReadingTime(ACTIVE_TICK_MS);
    }, ACTIVE_TICK_MS);

    return () => {
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
      root?.removeEventListener("scroll", touch);
      window.clearInterval(interval);
    };
  }, [store, active, archive]);

  // ...or after a few seconds if they stay on the first card.
  useEffect(() => {
    if (!resume || resume.leaving) return;
    const t = window.setTimeout(dismissResume, RESUME_PILL_MS);
    return () => window.clearTimeout(t);
  }, [resume, dismissResume]);

  /** The card nearest the top of the feed right now (the end screen is index `total`). */
  const currentIndex = useCallback(() => {
    const root = feedRef.current;
    return root ? Math.round(root.scrollTop / root.clientHeight) : 0;
  }, []);

  // Where a programmatic scroll is headed, so quick repeated key presses or
  // clicks each move one more card instead of re-aiming at the same one.
  const targetRef = useRef<number | null>(null);

  const goTo = useCallback(
    (index: number, how: "smooth" | "instant" = "smooth") => {
      const root = feedRef.current;
      if (!root) return;
      const clamped = Math.max(0, Math.min(lastSlot, index));
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      targetRef.current = clamped;
      root.scrollTo({
        top: clamped * root.clientHeight,
        behavior: how === "instant" || reduce ? "instant" : "smooth",
      });
      window.setTimeout(() => {
        if (targetRef.current === clamped) targetRef.current = null;
      }, 700);
    },
    [lastSlot],
  );

  const step = useCallback(
    (delta: 1 | -1) => goTo((targetRef.current ?? currentIndex()) + delta),
    [goTo, currentIndex],
  );

  // A long jump would smooth-scroll past a dozen cards, so it cuts instead.
  const jumpTo = useCallback((index: number) => goTo(index, "instant"), [goTo]);

  // Computer keyboards: arrows, Page Up/Down, Space, Home and End move by one card.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!active || drawerOpen || setupOpen || listOpen || dayOpen) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const onControl = t?.tagName === "BUTTON" || t?.tagName === "A";

      if (e.key === "Escape") {
        if (openId === null) return;
        setOpenId(null);
      } else if (e.key === "ArrowDown" || e.key === "PageDown") step(1);
      else if (e.key === "ArrowUp" || e.key === "PageUp") step(-1);
      // Space still presses a focused button; anywhere else it pages like a browser.
      else if (e.key === " " && !onControl) step(e.shiftKey ? -1 : 1);
      else if (e.key === "Home") goTo(0);
      else if (e.key === "End") goTo(lastSlot);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, drawerOpen, setupOpen, listOpen, dayOpen, openId, goTo, step, lastSlot]);

  // Tapping the Stories tab while already on it goes back to the first card.
  useEffect(() => {
    if (!tabs) return;
    tabs.setStoriesTop(() => jumpTo(0));
    return () => tabs.setStoriesTop(null);
  }, [tabs, jumpTo]);

  // Mouse wheels: one click of a wheel scrolls too little to cross to the next
  // card, so the browser snaps back and nothing seems to happen. When a wheel
  // gesture ends on the card it started on, finish the move for the reader.
  // Trackpad and touch swipes already land on the next card and are left alone.
  useEffect(() => {
    const root = feedRef.current;
    if (!root) return;
    let travelled = 0;
    let startIndex = 0;
    let gesture = false;
    let timer: number | undefined;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // pinch-zoom
      if (!gesture) {
        gesture = true;
        travelled = 0;
        startIndex = targetRef.current ?? currentIndex();
      }
      travelled += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        gesture = false;
        if (Math.abs(travelled) < 80) return; // a stray nudge, not a scroll
        if ((targetRef.current ?? currentIndex()) === startIndex) {
          goTo(startIndex + Math.sign(travelled));
        }
      }, 140);
    };

    root.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      root.removeEventListener("wheel", onWheel);
      window.clearTimeout(timer);
    };
  }, [goTo, currentIndex]);

  /** A card was tapped: open it, or close it if it is the open one. */
  const toggleStory = useCallback((story: Story) => {
    setOpenId((id) => (id === story.id ? null : story.id));
  }, []);
  /** "Today's number" shows its story in the sheet, without leaving the game. */
  const openStory = useCallback((story: Story) => {
    setDrawerStory(story);
    setDrawerOpen(true);
  }, []);

  // Shared links: the recipient came for this one story, so show its summary
  // without making them discover the tap. The card appears first, then opens.
  useEffect(() => {
    if (!lead) return;
    const t = window.setTimeout(() => {
      // Unless the reader has already swiped on. (A page that loads while it is
      // not on screen has no height yet, and then there is no position to read.)
      if (!(currentIndex() > 0)) setOpenId(lead.id);
    }, 650);
    return () => window.clearTimeout(t);
  }, [lead, currentIndex]);

  // A line under the first card, only when something is out of the ordinary.
  // A normal day has none (Blake asked to drop "32 good things today, then it ends").
  const firstHint = lead
    ? "Shared with you. Swipe up for today's good news."
    : archive
      ? `An earlier edition: ${total} good things from ${dateLabel}.`
      : daysLate === 1
        ? "Yesterday's edition. Today's is on its way."
        : daysLate > 1
          ? `From ${dateLabel}. A new edition is on its way.`
          : noMatch
            ? "None of today's stories match your picks, so here is everything."
            : undefined;

  const openShareDay = useCallback(() => {
    const read: CategoryId[] = [];
    for (const id of progressRef.current?.seenIds ?? []) {
      const story = byId.get(id);
      if (story) read.push(story.category);
    }
    setDayText(
      dayShareText({
        dateLabel,
        read,
        streak: currentStreak(),
        guess: guess ? guessResult(edition.date, guess.answer) : null,
        url: window.location.origin,
      }),
    );
    setDayOpen(true);
  }, [byId, dateLabel, guess, edition.date]);

  // On the home-screen app, save the whole day's photos once the page is
  // quiet, so the edition reads complete with no signal. Browser tabs keep
  // only what was looked at, and a phone asking to save data is left alone.
  useEffect(() => {
    if (archive || !("serviceWorker" in navigator) || !readDevice().standalone) return;
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const timer = window.setTimeout(() => {
      const urls = edition.stories.map(photoUrl).filter((u): u is string => u !== null);
      if (urls.length === 0) return;
      void navigator.serviceWorker.ready
        .then((registration) => registration.active?.postMessage({ type: "warm", urls }))
        .catch(() => undefined);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [archive, edition.stories]);

  // A page left open overnight (a home-screen app wakes up this way) still
  // shows yesterday. Once the next edition is due, look for it whenever the
  // page comes back into view: move straight to it if nothing has been read
  // here, otherwise offer it.
  useEffect(() => {
    if (archive) return;
    let asked = 0;
    let found = false;
    const look = () => {
      if (found || document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now < nextEditionAt(edition.date) || now - asked < 5 * 60_000) return;
      asked = now;
      void latestEditionDate().then((date) => {
        if (found || date === null || date <= edition.date) return;
        found = true;
        const untouched = (progressRef.current?.seenIds.length ?? 0) === 0;
        let reloaded = "";
        try {
          reloaded = window.sessionStorage.getItem("gnd:reloaded-for") ?? "";
          if (untouched && !lead && reloaded !== date) window.sessionStorage.setItem("gnd:reloaded-for", date);
        } catch {
          reloaded = date; // no session storage: never reload by itself
        }
        if (untouched && !lead && reloaded !== date) return window.location.reload();
        toast("Today’s edition is here", {
          id: "fresh",
          duration: 12_000,
          action: { label: "Read it", onClick: openLatestEdition },
        });
      });
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [archive, edition.date, lead]);

  // The list behind the counter: every story in feed order, under "Today" or
  // the date of the earlier edition it came from ("Want more").
  const listRows = useMemo<ListRow[]>(() => {
    const todayGroup = archive || daysLate >= 1 ? dateLabel : "Today";
    const rows: ListRow[] = [];
    slots.forEach((slot, i) => {
      if (slot.kind !== "story") return;
      const from = extraDates.get(slot.story.id);
      rows.push({
        slot: i,
        n: slot.n,
        story: slot.story,
        group: from ? formatEditionDate(from) : todayGroup,
      });
    });
    return rows;
  }, [slots, extraDates, archive, daysLate, dateLabel]);

  // Today in numbers, for the end screen: plain counts taken from what was shown.
  const numbers = useMemo<EditionNumber[]>(() => {
    const list = stories;
    const countries = new Set(list.map((s) => s.location.countryCode).filter(Boolean)).size;
    const sources = new Set(list.map((s) => s.source.name)).size;
    const milestones = list.filter((s) => s.stage === "milestone" || s.stage === "approved").length;
    // The story count is already in the sentence above these, so it is not repeated here.
    const out: EditionNumber[] = [];
    if (countries >= 2) out.push({ label: "countries", value: countries });
    if (milestones >= 2) out.push({ label: "milestones and approvals", value: milestones });
    if (sources >= 2) out.push({ label: "sources", value: sources });
    return out;
  }, [stories]);

  return (
    <main className="shell">
      <h1 className="sr-only">
        {APP_NAME}, {dateLabel}
      </h1>

      {/* data-ready lifts the brief hide that PREFS_HEAD_SCRIPT applies for filtered feeds. */}
      <div
        ref={feedRef}
        className="feed"
        tabIndex={-1}
        data-ready={hydrated ? "" : undefined}
        inert={coverUp}
      >
        {slots.map((slot, i) =>
          slot.kind === "game" ? (
            guess && (
              <GuessCard
                key="game"
                guess={guess}
                date={edition.date}
                dateLabel={dateLabel}
                snap={i}
                reached={gameReached}
                read={guessRead}
                onOpen={openStory}
              />
            )
          ) : slot.kind === "story" ? (
            <StoryCard
              key={slot.story.id}
              story={slot.story}
              index={slot.n}
              snap={i}
              total={total}
              dateLabel={
                extraDates.has(slot.story.id)
                  ? formatEditionDate(extraDates.get(slot.story.id)!)
                  : archive || daysLate >= 1
                    ? dateLabel
                    : undefined
              }
              shareDate={
                extraDates.get(slot.story.id) ??
                (lead && slot.story.id === lead.id ? (leadDate ?? edition.date) : edition.date)
              }
              eager={i <= activeIndex + 2}
              live={i <= liveUpTo}
              hint={i === 0 ? firstHint : undefined}
              open={openId === slot.story.id}
              onOpen={toggleStory}
              onList={openList}
            />
          ) : (
            <EndScreen
              key={`end-${slot.order}`}
              index={i}
              order={slot.order}
              active={endsReached > slot.order}
              affirmation={affirmationFor(edition.date)}
              numbers={numbers}
              mode={archive ? "archive" : daysLate >= 1 ? "late" : "today"}
              dateLabel={dateLabel}
              editionDate={edition.date}
              onShareDay={archive ? undefined : openShareDay}
              below={slot.order < batches.length}
              more={slot.order === batches.length ? Math.min(morePool.length, MORE_SIZE) : 0}
              onMore={loadMore}
              setup={!hydrated || archive ? "hidden" : needsSetup(prefs) ? "offer" : "done"}
              onSetup={() => setSetupOpen(true)}
              habit={habitOffer && !archive && slot.order === 0}
            />
          ),
        )}
      </div>

      {coverUp && (
        <Cover
          date={edition.date}
          dateLabel={formatLongDate(edition.date)}
          enabled={storiesShowing}
          onDone={liftCover}
        />
      )}

      {resume && activeIndex === 0 && (
        <div className="resume-wrap">
          <button
            type="button"
            className="resume glass"
            data-leaving={resume.leaving ? "" : undefined}
            onClick={() => {
              jumpTo(slotOfStory(resume.index));
              dismissResume();
            }}
          >
            <ArrowDown aria-hidden="true" />
            Pick up at story {resume.index + 1}
          </button>
        </div>
      )}

      {/* Shown beside the column on computers only (see .desk-nav in globals.css). */}
      <nav className="desk-nav" aria-label="Move between stories">
        <button
          type="button"
          className="icon-btn glass"
          aria-label="Previous story"
          disabled={activeIndex === 0}
          onClick={() => step(-1)}
        >
          <ChevronUp aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-btn glass"
          aria-label="Next story"
          disabled={activeIndex >= lastSlot}
          onClick={() => step(1)}
        >
          <ChevronDown aria-hidden="true" />
        </button>
      </nav>

      <StoryDrawer
        story={drawerStory}
        shareDate={
          (drawerStory && extraDates.get(drawerStory.id)) ??
          (lead && drawerStory?.id === lead.id ? (leadDate ?? edition.date) : edition.date)
        }
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
      <SetupSheet open={setupOpen} onOpenChange={setSetupOpen} />
      <ShareDay text={dayText} open={dayOpen} onOpenChange={setDayOpen} />
      <TodayList
        open={listOpen}
        onOpenChange={setListOpen}
        title={archive || daysLate >= 1 ? `Stories from ${dateLabel}` : "Today’s stories"}
        rows={listRows}
        current={activeIndex}
        seen={listSeen}
        onPick={(slot) => {
          setListOpen(false);
          jumpTo(slot);
        }}
      />
    </main>
  );
}
