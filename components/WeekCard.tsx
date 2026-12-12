"use client";

import { Play, Snowflake } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useJournal } from "@/lib/journal";
import {
  PLAY_RECAP_EVENT,
  markRecapSeen,
  recapNow,
  takePlayRequest,
  useRecapSeen,
} from "@/lib/recap";
import { useSavedStories } from "@/lib/saved";
import { useStreak } from "@/lib/streak";
import { RecapPlayer } from "./Recap";
import { FlameMark } from "./Streak";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Two things on the Streak tab, one under the other.
 *
 * The days: one card that shows either this week as seven flames or this
 * month as a calendar, with a Week / Month switch. Until 2026-12-12 the week
 * and the month were two cards showing the same days twice; Blake asked for
 * them to be tied together.
 *
 * The recap: its own bright-edged button, always there, so the feature is
 * easy to find and plainly named. From Sunday it plays last week's recap
 * (glowing until it has been watched); before a first finished week exists it
 * plays a sneak peek of the week so far.
 */
export function WeekCard({
  month,
  monthName,
  monthDays,
}: {
  /** this month's calendar grid (built by the Streak tab, which knows the streak) */
  month: ReactNode;
  /** "December" */
  monthName: string;
  /** days read this month */
  monthDays: number;
}) {
  const [view, setView] = useState<"week" | "month">("week");
  const journal = useJournal();
  const streak = useStreak();
  const saved = useSavedStories();
  const seen = useRecapSeen();
  // Which recap the player shows. It stays set while the player closes.
  const [which, setWhich] = useState<"ready" | "soFar">("ready");
  // Arriving from the "your week is ready" toast opens the player at once.
  const [open, setOpen] = useState(() => takePlayRequest());

  const now = useMemo(
    () => (journal && streak && saved && seen !== null ? recapNow(journal, streak, saved, seen) : null),
    [journal, streak, saved, seen],
  );

  // The same toast, tapped while this tab is already showing.
  useEffect(() => {
    const onAsk = () => {
      takePlayRequest();
      setWhich("ready");
      setOpen(true);
    };
    window.addEventListener(PLAY_RECAP_EVENT, onAsk);
    return () => window.removeEventListener(PLAY_RECAP_EVENT, onAsk);
  }, []);

  const recap = now ? (which === "ready" ? now.ready : now.soFar) : null;
  const readyWeek = now?.ready?.start;

  // Watched: the card and the tab's dot calm down.
  useEffect(() => {
    if (open && which === "ready" && readyWeek) markRecapSeen(readyWeek);
  }, [open, which, readyWeek]);

  if (!now) return null;
  const { ready, fresh, soFar } = now;

  const play = (next: "ready" | "soFar") => {
    setWhich(next);
    setOpen(true);
  };

  const daysRead = soFar.days.filter((d) => d.read).length;

  return (
    <>
      <section className="days-card" aria-labelledby="days-title">
        <div className="days-head">
          <div className="week-card-text">
            <strong id="days-title">{view === "week" ? "Your week so far" : `Your ${monthName} so far`}</strong>
            <span>
              {view === "month"
                ? `${plural(monthDays, "day", "days")} read`
                : soFar.stories > 0
                  ? `${plural(soFar.stories, "story", "stories")}${
                      soFar.countries.length >= 2 ? ` from ${soFar.countries.length} countries` : ""
                    }`
                  : "A flame for every day you read."}
            </span>
          </div>
          <div className="seg" role="radiogroup" aria-label="Show the week or the month">
            {(["week", "month"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={view === v}
                data-on={view === v ? "" : undefined}
                onClick={() => setView(v)}
              >
                {v === "week" ? "Week" : "Month"}
              </button>
            ))}
          </div>
        </div>
        {view === "week" ? (
          <div className="week-dots" role="img" aria-label={`Read on ${daysRead} of 7 days this week`}>
            {soFar.days.map((d) => (
              <span
                key={d.day}
                aria-hidden="true"
                data-read={d.read ? "" : undefined}
                data-frozen={d.frozen ? "" : undefined}
                data-today={d.isToday ? "" : undefined}
              >
                <b>{d.read ? <FlameMark /> : d.frozen ? <Snowflake /> : null}</b>
                {d.letter}
              </span>
            ))}
          </div>
        ) : (
          month
        )}
      </section>

      {/* The recap. Named for what it is, with a play button, in every state. */}
      {ready ? (
        <button
          type="button"
          className="week-card"
          data-fresh={fresh ? "" : undefined}
          aria-haspopup="dialog"
          onClick={() => play("ready")}
        >
          <span className="week-card-text">
            {fresh && <span className="week-new">New</span>}
            <strong>Your week in good news</strong>
            <span>
              {fresh ? `${ready.label} · ${plural(ready.stories, "story", "stories")}` : `${ready.label} · Watch again`}
            </span>
          </span>
          <span className="week-play" aria-hidden="true">
            <Play />
          </span>
        </button>
      ) : soFar.stories > 0 ? (
        <button type="button" className="week-card" aria-haspopup="dialog" onClick={() => play("soFar")}>
          <span className="week-card-text">
            <strong>Your weekly recap</strong>
            <span>A sneak peek of this week so far</span>
          </span>
          <span className="week-play" aria-hidden="true">
            <Play />
          </span>
        </button>
      ) : (
        <div className="week-card week-card-quiet">
          <span className="week-card-text">
            <strong>Your weekly recap</strong>
            <span>Your first one arrives on Sunday.</span>
          </span>
        </div>
      )}

      <RecapPlayer recap={recap} open={open} onOpenChange={setOpen} />
    </>
  );
}
