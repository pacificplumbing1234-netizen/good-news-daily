"use client";

import { BookOpen, ChevronDown, Heart, Send, Snowflake, Target, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { toast } from "sonner";
import { CATEGORIES } from "@/lib/categories";
import { useGuessWins } from "@/lib/guess";
import { usePrefs } from "@/lib/prefs";
import { useSavedStories } from "@/lib/saved";
import { APP_NAME } from "@/lib/share";
import {
  INVITES_PER_FREEZE,
  MAX_FREEZES,
  getSeenBadges,
  markBadgesSeen,
  markCelebrated,
  milestoneTitle,
  monthCalendar,
  recordInvite,
  useCelebratedDay,
  useGoalProgress,
  useStreak,
  type Streak,
} from "@/lib/streak";
import type { CategoryId } from "@/lib/types";
import { ShareStreak } from "./ShareStreak";
import { KeepSafeRow } from "./Profile";
import { FlameIcon, FlameLine } from "./Streak";
import { WeekCard } from "./WeekCard";
import { YearGoal } from "./YearGoal";

// Sparks that burst out of the flame when the day is celebrated. Fixed values.
const SPARKS: { a: string; r: string; c: CategoryId; s: string; delay: string }[] = [
  { a: "-80deg", r: "7.5rem", c: "energy", s: "7px", delay: "0ms" },
  { a: "-40deg", r: "6.5rem", c: "health", s: "6px", delay: "30ms" },
  { a: "-5deg", r: "7rem", c: "kindness", s: "5px", delay: "60ms" },
  { a: "30deg", r: "6rem", c: "energy", s: "6px", delay: "20ms" },
  { a: "70deg", r: "6.75rem", c: "community", s: "7px", delay: "50ms" },
  { a: "110deg", r: "7.25rem", c: "women", s: "5px", delay: "10ms" },
  { a: "150deg", r: "6.25rem", c: "health", s: "6px", delay: "70ms" },
  { a: "190deg", r: "7rem", c: "energy", s: "7px", delay: "40ms" },
  { a: "230deg", r: "6.5rem", c: "kindness", s: "5px", delay: "25ms" },
  { a: "265deg", r: "7.5rem", c: "community", s: "6px", delay: "55ms" },
];

const WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

interface Badge {
  key: string;
  icon: LucideIcon | typeof FlameLine;
  color: string;
  title: string;
  have: number;
  need: number;
}

function badges(streak: Streak, saved: number, wins: number): Badge[] {
  // palette names, not copies of their values (app/globals.css)
  const flame = "var(--color-flame)";
  const book = CATEGORIES.science.accent;
  const heart = "var(--color-heart)";
  const game = CATEGORIES.poverty.accent;
  return [
    { key: "s3", icon: FlameLine, color: flame, title: "3 day streak", have: streak.best, need: 3 },
    { key: "s7", icon: FlameLine, color: flame, title: "One week", have: streak.best, need: 7 },
    { key: "s30", icon: FlameLine, color: flame, title: "One month", have: streak.best, need: 30 },
    { key: "s100", icon: FlameLine, color: flame, title: "100 days", have: streak.best, need: 100 },
    { key: "r10", icon: BookOpen, color: book, title: "10 stories", have: streak.stories, need: 10 },
    { key: "r100", icon: BookOpen, color: book, title: "100 stories", have: streak.stories, need: 100 },
    { key: "r500", icon: BookOpen, color: book, title: "500 stories", have: streak.stories, need: 500 },
    { key: "h1", icon: Heart, color: heart, title: "First save", have: saved, need: 1 },
    { key: "h10", icon: Heart, color: heart, title: "10 saves", have: saved, need: 10 },
    { key: "g10", icon: Target, color: game, title: "10 numbers guessed", have: wins, need: 10 },
  ];
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const INVITE_TEXT = "Positive stories from around the world, fresh every morning. I think you'd like it.";

/**
 * Out of freezes: send the app to two friends and one is earned on the spot.
 * A send counts when the phone's share sheet completes (or, without one, when
 * the invitation is copied). Nothing checks who received it.
 *
 * Shown only when the reader has no freeze left (or a streak to bring back).
 * Blake, 2026-12-12: no refer-a-friend section while freezes are available.
 */
function FreezeInvite({ sent }: { sent: number }) {
  const send = async () => {
    const url = `${window.location.origin}/`;
    let done = false;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: APP_NAME, text: INVITE_TEXT, url });
        done = true;
      } catch (err) {
        if ((err as DOMException)?.name === "AbortError") return; // closed the sheet: not a send
      }
    }
    if (!done) {
      try {
        await navigator.clipboard.writeText(`${INVITE_TEXT} ${url}`);
        toast("Invitation copied", { description: "Paste it into a message to a friend." });
      } catch {
        toast("Could not copy the invitation", { description: url });
        return;
      }
    }
    const result = recordInvite();
    if (result.granted) {
      toast("Streak freeze earned", {
        id: "freeze",
        description:
          result.streak > 0
            ? `Your ${result.streak} day streak is safe.`
            : "It will cover the next day you miss.",
      });
    }
  };

  return (
    <div className="freeze-invite">
      <button type="button" className="btn btn-ice btn-small" onClick={() => void send()}>
        <Send aria-hidden="true" />
        Send to a friend
      </button>
      <span>
        {sent} of {INVITES_PER_FREEZE} sent
      </span>
    </div>
  );
}

/**
 * The Streak tab, kept to four things (2026-12-12, "less is more"): the day
 * count with today's progress, this month's calendar, a short list (streak
 * freeze, weekly recap, yearly goal, milestones) and three totals. The first
 * visit after earning the day plays a small celebration (the flame lights,
 * the number rolls over).
 *
 * What went: the page title, a second headline in the hero, the separate
 * "Today" card (its bar is in the hero), the week's seven flames (the calendar
 * shows the same days), the invitation while freezes are left, the always-open
 * grid of twelve badges, and the note at the foot.
 */
export function StreakTab() {
  const streak = useStreak();
  const celebratedDay = useCelebratedDay();
  const progress = useGoalProgress();
  const prefs = usePrefs();
  const saved = useSavedStories();
  const wins = useGuessWins();

  // Milestones earned since the reader last looked pop once, in turn.
  const earned = streak
    ? badges(streak, saved?.length ?? 0, wins)
        .filter((b) => b.have >= b.need)
        .map((b) => b.key)
    : [];
  const earnedKey = earned.join(",");
  const [newBadges] = useState(() => {
    const seen = getSeenBadges();
    return earned.filter((k) => !seen.includes(k));
  });
  // The badges stay folded away unless there is a new one to unlock.
  const [badgesOpen, setBadgesOpen] = useState(() => newBadges.length > 0);
  // The milestones sit low on the page. A new one waits, looking locked, until
  // the reader scrolls to it, then unlocks in front of them.
  const badgesRef = useRef<HTMLUListElement>(null);
  const [badgesShown, setBadgesShown] = useState(false);
  const loaded = streak !== null; // the list is on the page only once the streak is known
  useEffect(() => {
    const el = badgesRef.current;
    if (!el || badgesShown) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setBadgesShown(true);
      },
      { threshold: 0.35 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [badgesShown, loaded, badgesOpen]);
  useEffect(() => {
    if (badgesShown && earnedKey) markBadgesSeen(earnedKey.split(","));
  }, [badgesShown, earnedKey]);

  // Decided once, on arrival: celebrate if today is earned and not yet celebrated.
  const [celebrate] = useState(
    () => Boolean(streak?.doneToday) && celebratedDay !== null && celebratedDay !== streak?.today,
  );

  useEffect(() => {
    if (celebrate && streak) markCelebrated(streak.today);
  }, [celebrate, streak]);

  if (!streak) {
    return (
      <section className="tab-page">
        <div className="tab-loading" aria-busy="true" />
      </section>
    );
  }

  const n = streak.current;
  const goal = progress.goal > 0 ? progress.goal : prefs.goal;
  const seen = streak.doneToday ? goal : Math.min(progress.seen, goal);
  const left = Math.max(0, goal - seen);

  const friends = `Send ${APP_NAME} to ${INVITES_PER_FREEZE} friends`;

  // One line under the number. A headline only for a moment that earns one:
  // the day just done, or a streak that can still be brought back.
  let title: string | null = null;
  let sub: string;
  if (streak.repair && !celebrate) {
    title = `Save your ${streak.repair.days} day streak`;
    sub = `You missed a day. ${friends} today and it comes back.`;
  } else if (celebrate) {
    title = milestoneTitle(n) ?? `Day ${n} done!`;
    sub = `Come back tomorrow to make it ${n + 1}.`;
  } else if (streak.doneToday) {
    sub = `Done for today. Come back tomorrow to make it ${n + 1}.`;
  } else if (n > 0) {
    sub = `Read ${plural(left, "more story", "more stories")} today to make it ${n + 1}.`;
  } else if (streak.total > 0) {
    sub = `Read ${plural(goal, "story", "stories")} today to start a new streak.`;
  } else {
    sub = `Read ${plural(goal, "story", "stories")} in a day to start your streak.`;
  }

  const cal = monthCalendar(streak);

  // Streak freezes. With one in hand the row says what it is for and no more.
  const next = streak.nextFreezeIn;
  const outOfFreezes = streak.freezes === 0;
  let freezeLine = "Covers a day you miss.";
  if (streak.repair) {
    freezeLine = `${friends} today to bring your streak back.`;
  } else if (outOfFreezes) {
    freezeLine =
      next === null
        ? `None left. Send to ${INVITES_PER_FREEZE} friends for one now.`
        : `None left. Read ${plural(next, "more day", "more days")} to earn one, or send to ${INVITES_PER_FREEZE} friends for one now.`;
  }
  const all = badges(streak, saved?.length ?? 0, wins);

  return (
    <section className="tab-page streak-page" aria-labelledby="streak-title">
      <h1 id="streak-title" className="sr-only">
        Streak
      </h1>

      <div
        className="streak-hero"
        data-lit={streak.doneToday ? "" : undefined}
        data-celebrate={celebrate ? "" : undefined}
      >
        <div className="streak-hero-glow" aria-hidden="true" />
        <div className="streak-hero-flame" aria-hidden="true">
          {celebrate && (
            <div className="sparks">
              {SPARKS.map((s) => (
                <i
                  key={s.a}
                  style={
                    {
                      "--a": s.a,
                      "--r": s.r,
                      "--c": CATEGORIES[s.c].accent,
                      "--s": s.s,
                      "--delay": s.delay,
                    } as CSSProperties
                  }
                />
              ))}
            </div>
          )}
          <FlameIcon lit={streak.doneToday} className="streak-hero-icon" />
        </div>

        {/* On the celebration the old number rolls up and away as the new one arrives. */}
        <div className="streak-hero-num" aria-hidden="true">
          {celebrate && n > 0 && <span className="num-old">{n - 1}</span>}
          <span className="num-new">{n}</span>
        </div>
        <p className="streak-hero-unit">
          <span className="sr-only">{n} </span>
          day streak
        </p>
        {title && <h2 className="streak-hero-title">{title}</h2>}
        <p className="streak-hero-sub">{sub}</p>
        {/* Today's goal, as a thin bar under the line that states it. */}
        {!streak.doneToday && goal > 0 && (
          <div
            className="goal-bar"
            role="progressbar"
            aria-label="Today's goal"
            aria-valuemin={0}
            aria-valuemax={goal}
            aria-valuenow={seen}
          >
            <i style={{ "--w": `${(seen / goal) * 100}%` } as CSSProperties} />
          </div>
        )}
        {streak.justFrozen > 0 && (
          <p className="freeze-note">
            <Snowflake aria-hidden="true" />
            A freeze covered {streak.justFrozen === 1 ? "yesterday" : `${streak.justFrozen} missed days`}
          </p>
        )}
        {n >= 1 && <ShareStreak days={n} />}
      </div>

      {/* A streak worth losing is the moment a profile makes sense (only when profiles are on). */}
      <KeepSafeRow streak={n} />

      <section className="cal" aria-labelledby="cal-title">
        <h2 id="cal-title">{cal.title}</h2>
        <div className="cal-grid">
          {WEEKDAY_LETTERS.map((l, i) => (
            <span key={i} className="cal-letter" aria-hidden="true">
              {l}
            </span>
          ))}
          {cal.weeks.flat().map((d, i) =>
            d ? (
              <span
                key={d.day}
                className="cal-day"
                data-done={d.done ? "" : undefined}
                data-frozen={d.frozen ? "" : undefined}
                data-today={d.isToday ? "" : undefined}
                data-future={d.isFuture ? "" : undefined}
                data-celebrate={celebrate && d.isToday ? "" : undefined}
                aria-label={`${cal.title.split(" ")[0]} ${d.n}${d.done ? ", read" : ""}${d.frozen ? ", covered by a streak freeze" : ""}${d.isToday ? ", today" : ""}`}
              >
                {d.n}
              </span>
            ) : (
              <span key={`blank-${i}`} className="cal-blank" aria-hidden="true" />
            ),
          )}
        </div>
      </section>

      <div className="s-list">
        <div className="s-row" data-open={outOfFreezes || streak.repair ? "" : undefined}>
          <span className="s-row-text">
            <strong>Streak freeze</strong>
            <span>{freezeLine}</span>
          </span>
          <span className="freeze-pips" role="img" aria-label={`${streak.freezes} of ${MAX_FREEZES} ready`}>
            {Array.from({ length: MAX_FREEZES }, (_, i) => (
              <i key={i} data-on={i < streak.freezes ? "" : undefined} />
            ))}
          </span>
        </div>
        {(outOfFreezes || streak.repair) && <FreezeInvite sent={streak.invites} />}

        {/* The weekly recap and the yearly goal: a line each, opening what they always opened. */}
        <WeekCard />
        <YearGoal />

        <button
          type="button"
          className="s-row"
          aria-expanded={badgesOpen}
          aria-controls="badges"
          onClick={() => setBadgesOpen((open) => !open)}
        >
          <span className="s-row-text">
            <strong>
              Milestones
              {newBadges.length > 0 && !badgesShown && <em className="s-tag">New</em>}
            </strong>
          </span>
          <span className="s-row-go">
            {earned.length} of {all.length}
            <ChevronDown aria-hidden="true" data-open={badgesOpen ? "" : undefined} />
          </span>
        </button>
      </div>

      {badgesOpen && (
        <ul className="badges" id="badges" ref={badgesRef}>
          {all.map((b) => {
            const Icon = b.icon;
            const fresh = newBadges.indexOf(b.key);
            const earned = b.have >= b.need && (fresh < 0 || badgesShown);
            return (
              <li
                key={b.key}
                data-earned={earned ? "" : undefined}
                data-new={fresh >= 0 && badgesShown ? "" : undefined}
                style={{ "--badge": b.color, "--i": Math.max(0, fresh) } as CSSProperties}
              >
                <span className="badge-coin" aria-hidden="true">
                  <Icon />
                </span>
                <span className="badge-title">{b.title}</span>
                <span className="badge-progress">
                  {earned ? "Earned" : `${Math.min(b.have, b.need)} of ${b.need}`}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <dl className="streak-stats">
        <div>
          <dt>Best streak</dt>
          <dd>{streak.best}</dd>
        </div>
        <div>
          <dt>Days read</dt>
          <dd>{streak.total}</dd>
        </div>
        <div>
          <dt>Stories read</dt>
          <dd>{streak.stories}</dd>
        </div>
      </dl>
    </section>
  );
}
