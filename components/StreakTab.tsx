"use client";

import { BookOpen, Heart, Send, Snowflake, Target, type LucideIcon } from "lucide-react";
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
import { SettingsSheet } from "./SettingsSheet";
import { ShareStreak } from "./ShareStreak";
import { KeepSafeRow, StreakKept } from "./Profile";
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
  const ice = "var(--color-ice)";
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
    { key: "i1", icon: Send, color: ice, title: "First invite", have: streak.invited, need: 1 },
    { key: "i5", icon: Send, color: ice, title: "5 invites", have: streak.invited, need: 5 },
    { key: "g10", icon: Target, color: game, title: "10 numbers guessed", have: wins, need: 10 },
  ];
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const INVITE_TEXT = "Positive stories from around the world, fresh every morning. I think you'd like it.";

/**
 * Out of freezes: send the app to two friends and one is earned on the spot.
 * A send counts when the phone's share sheet completes (or, without one, when
 * the invitation is copied). Nothing checks who received it.
 */
function FreezeInvite({ sent, invited, full }: { sent: number; invited: number; full: boolean }) {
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
        {full
          ? invited > 0
            ? `${plural(invited, "friend", "friends")} invited`
            : "Know someone who would like it?"
          : `${sent} of ${INVITES_PER_FREEZE} sent toward a freeze`}
      </span>
    </div>
  );
}

/**
 * The Streak tab: the day count, the weekly recap, today's goal, streak
 * freezes, this month's calendar, totals and milestones. The first visit after earning the day plays a small
 * celebration (the flame lights, the number rolls over).
 */
export function StreakTab() {
  const streak = useStreak();
  const celebratedDay = useCelebratedDay();
  const progress = useGoalProgress();
  const prefs = usePrefs();
  const saved = useSavedStories();
  const wins = useGuessWins();
  const [settingsOpen, setSettingsOpen] = useState(false);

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
  }, [badgesShown, loaded]);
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

  let title: string;
  let sub: string;
  if (streak.repair && !celebrate) {
    title = `Save your ${streak.repair.days} day streak`;
    sub = `You missed a day. ${friends} today and it comes back.`;
  } else if (celebrate) {
    title = milestoneTitle(n) ?? `Day ${n} done!`;
    sub = `Come back tomorrow to make it ${n + 1}.`;
  } else if (streak.doneToday) {
    title = "Today’s done.";
    sub = `Come back tomorrow to make it ${n + 1}.`;
  } else if (n > 0) {
    title = "Keep it going";
    sub = `Read ${plural(left, "more story", "more stories")} today to make it ${n + 1}.`;
  } else if (streak.total > 0) {
    title = "Start a new streak";
    sub = `Read ${plural(goal, "story", "stories")} today to light the flame.`;
  } else {
    title = "Start your streak";
    sub = `Read ${plural(goal, "story", "stories")} in a day to light the flame.`;
  }

  const cal = monthCalendar(streak);
  const monthDays = cal.weeks.flat().filter((d) => d?.done).length;

  // Streak freezes: how many are ready, and how to earn the next.
  const next = streak.nextFreezeIn;
  const earn = next === null ? "" : `Read ${plural(next, "more day", "more days")} to earn ${streak.freezes > 0 ? "another" : "one"}.`;
  const freezeLine = streak.repair
    ? `${friends} today to bring back your ${streak.repair.days} day streak.`
    : streak.freezes > 0
      ? `${streak.freezes} ready. Miss a day and your streak stays safe.${earn ? ` ${earn}` : ""}`
      : `None left. ${friends} to get one now, or ${earn.charAt(0).toLowerCase()}${earn.slice(1)}`;

  return (
    <section className="tab-page" aria-labelledby="streak-title">
      <header className="tab-head">
        <h1 id="streak-title">Streak</h1>
      </header>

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
        <h2 className="streak-hero-title">{title}</h2>
        <p className="streak-hero-sub">{sub}</p>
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

      {/* The long view, kept to one line: the yearly goal (lib/year-goal.ts). */}
      <YearGoal />

      <WeekCard />

      <div className="goal-card">
        <div className="goal-row">
          <span>Today</span>
          <span>
            {streak.doneToday ? "Goal reached" : `${seen} of ${plural(goal, "story", "stories")}`}
          </span>
        </div>
        <div
          className="goal-bar"
          role="progressbar"
          aria-label="Today's goal"
          aria-valuemin={0}
          aria-valuemax={goal}
          aria-valuenow={seen}
        >
          <i style={{ "--w": `${goal > 0 ? (seen / goal) * 100 : 0}%` } as CSSProperties} />
        </div>
        <button type="button" className="settings-link goal-change" onClick={() => setSettingsOpen(true)}>
          Daily goal: {plural(prefs.goal, "story", "stories")}. Change
        </button>
      </div>

      <div className="freeze-card" data-empty={streak.freezes === 0 ? "" : undefined}>
        <div className="freeze-row">
          <span className="freeze-icon" aria-hidden="true">
            <Snowflake />
          </span>
          <div className="freeze-text">
            <h2>Streak freeze</h2>
            <p>{freezeLine}</p>
          </div>
          <span className="freeze-pips" role="img" aria-label={`${streak.freezes} of ${MAX_FREEZES} ready`}>
            {Array.from({ length: MAX_FREEZES }, (_, i) => (
              <i key={i} data-on={i < streak.freezes ? "" : undefined} />
            ))}
          </span>
        </div>
        {/* Always there: sending the app on is how it grows. Two sends earn a
            freeze while there is room for one; every send counts toward a badge. */}
        <FreezeInvite sent={streak.invites} invited={streak.invited} full={streak.freezes >= MAX_FREEZES} />
      </div>

      <section className="cal" aria-labelledby="cal-title">
        <div className="cal-head">
          <h2 id="cal-title">{cal.title}</h2>
          {monthDays > 0 && (
            <span>
              {monthDays} {monthDays === 1 ? "day" : "days"} read
            </span>
          )}
        </div>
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

      <h2 className="tab-section-title">Milestones</h2>
      <ul className="badges" ref={badgesRef}>
        {badges(streak, saved?.length ?? 0, wins).map((b) => {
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

      <StreakKept />

      <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} />
    </section>
  );
}
