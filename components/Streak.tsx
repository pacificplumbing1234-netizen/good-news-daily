"use client";

import Link from "next/link";
import { useId, type CSSProperties } from "react";
import { DAILY_GOAL, lastSevenDays, useGoalProgress, useStreak, type Streak } from "@/lib/streak";

/**
 * The streak flame: warm orange to gold with a pale core when lit, a quiet
 * outline-weight shape when today is not counted yet.
 */
export function FlameIcon({ lit, className }: { lit: boolean; className?: string }) {
  // usable inside url(#...): React's ids contain punctuation
  const id = `flame${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
      data-lit={lit ? "" : undefined}
    >
      <defs>
        <linearGradient id={`${id}-o`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd25e" />
          <stop offset="1" stopColor="#ff6a2b" />
        </linearGradient>
        <linearGradient id={`${id}-i`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6d6" />
          <stop offset="1" stopColor="#ffc64d" />
        </linearGradient>
      </defs>
      <path
        className="flame-outer"
        fill={lit ? `url(#${id}-o)` : "currentColor"}
        d="M12 1.75c.62 3.18 2.45 5 4.2 6.84C17.93 10.42 19.25 12.4 19.25 15.1a7.25 7.25 0 1 1-14.5 0c0-2.4 1.04-4.15 2.5-5.6.3 1.56 1.14 2.7 2.38 3.32C9.3 9.36 10.36 5.12 12 1.75z"
      />
      <path
        className="flame-inner"
        fill={lit ? `url(#${id}-i)` : "var(--flame-core, rgb(20 17 14 / 0.55))"}
        d="M12.1 12.1c.32 1.56 1.25 2.5 2.08 3.43.63.72 1.07 1.46 1.07 2.5a3.25 3.25 0 1 1-6.5 0c0-1.26.63-2.2 1.48-2.94.2.74.62 1.26 1.25 1.57-.2-1.66.1-3.32.62-4.56z"
      />
    </svg>
  );
}

/**
 * Seven circles, oldest on the left: filled for a counted day, ringed for today.
 * `celebrate` animates today's circle filling in.
 */
export function WeekRow({
  streak,
  celebrate = false,
  className,
}: {
  streak: Streak;
  celebrate?: boolean;
  className?: string;
}) {
  const week = lastSevenDays(streak);
  // role="list" on divs: the page styles give real lists numbered bullets.
  return (
    <div role="list" className={className ? `week ${className}` : "week"} aria-label="The last seven days">
      {week.map((d, i) => (
        <div
          role="listitem"
          key={d.day}
          data-done={d.done ? "" : undefined}
          data-today={d.isToday ? "" : undefined}
          data-celebrate={celebrate && d.isToday ? "" : undefined}
          style={{ "--i": i } as CSSProperties}
        >
          <span className="week-dot" aria-hidden="true">
            {d.done && (
              <svg viewBox="0 0 16 16">
                <path d="M4 8.4 6.8 11 12 5.4" />
              </svg>
            )}
          </span>
          <span className="week-letter" aria-hidden="true">
            {d.letter}
          </span>
          <span className="sr-only">
            {d.isToday ? "Today" : d.day}: {d.done ? "read" : "not read"}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * The flame and day count at the top of each card. A ring around the flame
 * fills as today's stories are read; at the goal the flame lights up.
 * Taps through to the reader's own page.
 */
export function StreakPill() {
  const streak = useStreak();
  const progress = useGoalProgress();
  if (!streak) return null; // the server cannot see this device's streak

  const p = streak.doneToday ? 1 : progress;
  const label = streak.doneToday
    ? `${streak.current} day streak, today counted. Open your page.`
    : streak.current > 0
      ? `${streak.current} day streak. Read ${DAILY_GOAL} stories today to keep it. Open your page.`
      : `No streak yet. Read ${DAILY_GOAL} stories to start one. Open your page.`;

  return (
    <Link
      href="/me"
      className="streak-pill glass"
      data-lit={streak.doneToday ? "" : undefined}
      aria-label={label}
      style={{ "--p": p } as CSSProperties}
    >
      <span className="streak-ring" aria-hidden="true">
        <FlameIcon lit={streak.doneToday} className="streak-flame" />
      </span>
      <span className="streak-num" aria-hidden="true">
        {streak.current}
      </span>
    </Link>
  );
}
