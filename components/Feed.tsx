"use client";

import { ArrowDown, ChevronDown, ChevronUp } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { affirmationFor } from "@/lib/affirmations";
import { buzz } from "@/lib/buzz";
import { daysBetween, formatEditionDate, formatLongDate, pacificToday } from "@/lib/format";
import { loadProgress, saveProgress, type Progress } from "@/lib/progress";
import { getPrefs, usePrefs } from "@/lib/prefs";
import { APP_NAME } from "@/lib/share";
import { addStoryRead, recordDay, setGoalProgress } from "@/lib/streak";
import type { Edition, Story } from "@/lib/types";
import { useTabs } from "./AppShell";
import { Cover } from "./Cover";
import { EndScreen, type EditionNumber } from "./EndScreen";
import { StoryCard } from "./StoryCard";
import { StoryDrawer } from "./StoryDrawer";

const noSubscribe = () => () => {};

const SEEN_VISIBLE_RATIO = 0.6;
const SEEN_DWELL_MS = 1000;
const ACTIVE_TICK_MS = 5000;
const IDLE_AFTER_MS = 30_000;
const RESUME_PILL_MS = 9000;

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
  const stories = noMatch ? allStories : filtered;
  const total = stories.length;
  const dateLabel = formatEditionDate(edition.date);

  const feedRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<Progress | null>(null);
  const lastInteraction = useRef(0);

  const [activeIndex, setActiveIndex] = useState(0);
  const [seenCount, setSeenCount] = useState(0);
  const [minutes, setMinutes] = useState(0);
  const [endReached, setEndReached] = useState(false);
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

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerStory, setDrawerStory] = useState<Story | null>(null);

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

  // Load this device's progress for today's edition (a new day starts fresh).
  useEffect(() => {
    const progress: Progress = archive
      ? { date: edition.date, seenIds: [], activeMs: 0 }
      : loadProgress(edition.date);
    progress.seenIds = progress.seenIds.filter((id) => todayIds.has(id));
    progressRef.current = progress;
    lastInteraction.current = Date.now();
    /* eslint-disable react-hooks/set-state-in-effect -- hydrating from localStorage, which the server cannot see */
    setSeenCount(progress.seenIds.length);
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
          setLiveUpTo((upTo) => Math.max(upTo, index + 3));
          if (index > 0) dismissResume(); // the resume offer steps aside once the reader moves on
          if (index === total) {
            setEndReached(true);
            setMinutes(Math.round((progressRef.current?.activeMs ?? 0) / 60_000));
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
              setSeenCount(progress.seenIds.length);
              if (!archive) addStoryRead();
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
  }, [total, stories, active, dismissResume, store, archive, reachGoal]);

  // A change of story types in Settings starts the feed again from the top.
  const shownStories = useRef(stories);
  useEffect(() => {
    if (shownStories.current === stories) return;
    shownStories.current = stories;
    feedRef.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [stories]);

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
    }, ACTIVE_TICK_MS);

    return () => {
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
      root?.removeEventListener("scroll", touch);
      window.clearInterval(interval);
    };
  }, [store, active]);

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
      const clamped = Math.max(0, Math.min(total, index));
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
    [total],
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
      if (!active || drawerOpen || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const onControl = t?.tagName === "BUTTON" || t?.tagName === "A";

      if (e.key === "ArrowDown" || e.key === "PageDown") step(1);
      else if (e.key === "ArrowUp" || e.key === "PageUp") step(-1);
      // Space still presses a focused button; anywhere else it pages like a browser.
      else if (e.key === " " && !onControl) step(e.shiftKey ? -1 : 1);
      else if (e.key === "Home") goTo(0);
      else if (e.key === "End") goTo(total);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, drawerOpen, goTo, step, total]);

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

  const openStory = useCallback((story: Story) => {
    setDrawerStory(story);
    setDrawerOpen(true);
  }, []);

  // Shared links: the recipient came for this one story, so show its summary
  // without making them discover the tap. The card appears first, then the sheet.
  useEffect(() => {
    if (!lead) return;
    const t = window.setTimeout(() => {
      setDrawerStory(lead);
      setDrawerOpen(true);
    }, 650);
    return () => window.clearTimeout(t);
  }, [lead]);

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
        {stories.map((story, index) => (
          <StoryCard
            key={story.id}
            story={story}
            index={index}
            total={total}
            dateLabel={dateLabel}
            shareDate={lead && story.id === lead.id ? (leadDate ?? edition.date) : edition.date}
            eager={index <= activeIndex + 2}
            live={index <= liveUpTo}
            hint={index === 0 ? firstHint : undefined}
            onOpen={openStory}
          />
        ))}

        <EndScreen
          index={total}
          active={endReached}
          total={total}
          seenCount={seenCount}
          minutes={minutes}
          affirmation={affirmationFor(edition.date)}
          numbers={numbers}
          mode={archive ? "archive" : daysLate >= 1 ? "late" : "today"}
          dateLabel={dateLabel}
          onRestart={() => jumpTo(0)}
        />
      </div>

      {coverUp && (
        <Cover
          date={edition.date}
          dateLabel={formatLongDate(edition.date)}
          total={total}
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
              jumpTo(resume.index);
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
          disabled={activeIndex >= total}
          onClick={() => step(1)}
        >
          <ChevronDown aria-hidden="true" />
        </button>
      </nav>

      <StoryDrawer
        story={drawerStory}
        shareDate={
          lead && drawerStory?.id === lead.id ? (leadDate ?? edition.date) : edition.date
        }
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </main>
  );
}
