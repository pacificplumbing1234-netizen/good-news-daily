"use client";

import { Play, Snowflake } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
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
 * "Your week in good news" on the Streak tab. From Sunday it offers last
 * week's recap (bright until it has been watched). Before a first finished
 * week exists it shows the week in progress as seven days of flames, with a
 * sneak peek.
 *
 * It was cut to a single text row on 2026-12-12 and put back the same day:
 * Blake missed the icons and the character. What stayed out is the sentence
 * saying when the recap arrives.
 */
export function WeekCard() {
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

  return (
    <>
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
      ) : (
        <section className="week-card week-card-soon" aria-labelledby="week-title">
          <div className="week-card-text">
            <strong id="week-title">{soFar.stories > 0 ? "Your week so far" : "Your week in good news"}</strong>
            <span>
              {soFar.stories > 0
                ? `${plural(soFar.stories, "story", "stories")}${
                    soFar.countries.length >= 2 ? ` from ${soFar.countries.length} countries` : ""
                  }`
                : "Your first recap arrives on Sunday."}
            </span>
          </div>
          <div className="week-dots" aria-hidden="true">
            {soFar.days.map((d) => (
              <span
                key={d.day}
                data-read={d.read ? "" : undefined}
                data-frozen={d.frozen ? "" : undefined}
                data-today={d.isToday ? "" : undefined}
              >
                <b>{d.read ? <FlameMark /> : d.frozen ? <Snowflake /> : null}</b>
                {d.letter}
              </span>
            ))}
          </div>
          {soFar.stories > 0 && (
            <div className="week-foot">
              <button
                type="button"
                className="btn btn-quiet btn-small"
                aria-haspopup="dialog"
                onClick={() => play("soFar")}
              >
                <Play aria-hidden="true" />
                Sneak peek
              </button>
            </div>
          )}
        </section>
      )}

      <RecapPlayer recap={recap} open={open} onOpenChange={setOpen} />
    </>
  );
}
