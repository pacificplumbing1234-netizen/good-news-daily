"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRef, type CSSProperties } from "react";
import { CATEGORIES } from "@/lib/categories";
import { DAILY_GOAL, milestoneTitle, useStreak, type DayResult } from "@/lib/streak";
import type { CategoryId } from "@/lib/types";
import { FlameIcon, WeekRow } from "./Streak";

// Sparks that burst out of the flame. Fixed values so nothing is random.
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

/**
 * The moment the day's streak is earned: the flame lights, the number rolls
 * over, today's circle fills. One button to get back to reading.
 */
export function StreakCelebration({
  result,
  open,
  onClose,
}: {
  result: DayResult | null;
  open: boolean;
  onClose: () => void;
}) {
  const streak = useStreak();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const n = result?.current ?? 0;

  const title = result?.first ? "Your streak has started!" : (milestoneTitle(n) ?? `${n} day streak!`);
  const sub = result?.first
    ? `Read ${DAILY_GOAL} stories a day to keep it going. See you tomorrow.`
    : result && result.previous === 0
      ? "A fresh start. Come back tomorrow to make it 2."
      : `Come back tomorrow to make it ${n + 1}.`;

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="celebrate-backdrop" />
        <Dialog.Viewport className="celebrate-viewport">
          <Dialog.Popup className="celebrate" initialFocus={buttonRef}>
            <div className="celebrate-glow" aria-hidden="true" />

            <div className="celebrate-flame" aria-hidden="true">
              <div className="celebrate-sparks">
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
              <FlameIcon lit className="celebrate-flame-icon" />
            </div>

            {/* The old number rolls up and away as the new one arrives. */}
            <div className="celebrate-number" aria-hidden="true">
              {result && result.previous !== n && <span className="celebrate-old">{result.previous}</span>}
              <span className="celebrate-new">{n}</span>
            </div>
            <p className="celebrate-unit" aria-hidden="true">
              day streak
            </p>

            <Dialog.Title className="celebrate-title">{title}</Dialog.Title>
            <Dialog.Description className="celebrate-sub">{sub}</Dialog.Description>

            {streak && <WeekRow streak={streak} celebrate className="celebrate-week" />}

            <Dialog.Close ref={buttonRef} className="btn btn-primary celebrate-btn">
              Keep reading
            </Dialog.Close>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
