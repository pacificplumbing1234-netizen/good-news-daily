"use client";

import { Drawer } from "@base-ui/react/drawer";
import { Check, ChevronRight, Target, X } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { usePrefs } from "@/lib/prefs";
import { useStreak } from "@/lib/streak";
import { CountUp } from "./CountUp";
import {
  HEAD_START_MAX,
  OPEN_YEAR_EVENT,
  PLANS,
  paceLine,
  paceShort,
  planNumbers,
  pledge,
  removePledge,
  suggestedPlan,
  takeOpenYearRequest,
  useYearGoal,
  yearProgress,
  type PlanId,
  type YearProgress,
} from "@/lib/year-goal";

/**
 * The yearly goal on the Streak tab: one slim line under the streak (the tab
 * is full enough), which opens a sheet to choose a goal or see how the year
 * is going. Days, not stories; ranges, not single numbers; and never a word
 * about being behind (see lib/year-goal.ts for why).
 */
export function YearGoal() {
  const goal = useYearGoal();
  const streak = useStreak();
  // Arriving from the New Year invitation opens the sheet at once.
  const [open, setOpen] = useState(() => takeOpenYearRequest());

  useEffect(() => {
    const onAsk = () => {
      takeOpenYearRequest();
      setOpen(true);
    };
    window.addEventListener(OPEN_YEAR_EVENT, onAsk);
    return () => window.removeEventListener(OPEN_YEAR_EVENT, onAsk);
  }, []);

  if (!goal || !streak) return null;
  const progress = goal.pledge ? yearProgress(goal.pledge, streak.days, streak.today) : null;
  const short = progress ? paceShort(progress) : "";

  return (
    <>
      <button type="button" className="year-row" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="year-row-icon" aria-hidden="true">
          <Target />
        </span>
        <span className="year-row-text">
          {progress ? (
            <>
              <strong>
                {progress.pace === "before"
                  ? `${goal.year} goal: ${progress.pledge.low} days`
                  : `${goal.year}: ${progress.done} of ${progress.pledge.low} days`}
              </strong>
              {short && <span>{short}</span>}
            </>
          ) : (
            <>
              <strong>Set a {goal.year} goal</strong>
              <span>How often do you want good news in your year?</span>
            </>
          )}
        </span>
        <ChevronRight aria-hidden="true" />
        {progress && progress.pace !== "before" && (
          <span className="year-row-bar" aria-hidden="true">
            <i style={{ "--w": `${progress.fraction * 100}%` } as CSSProperties} />
          </span>
        )}
      </button>

      <Drawer.Root open={open} onOpenChange={setOpen}>
        <Drawer.Portal>
          <Drawer.Backdrop className="drawer-backdrop" />
          <Drawer.Viewport className="drawer-viewport">
            <Drawer.Popup className="drawer-popup settings">
              <div className="drawer-bar">
                <Drawer.Close className="icon-btn drawer-close" aria-label="Close">
                  <X aria-hidden="true" />
                </Drawer.Close>
              </div>
              <div className="drawer-handle" aria-hidden="true" />
              <Drawer.Content>
                <YearBody
                  year={goal.year}
                  progress={progress}
                  days={streak.days}
                  today={streak.today}
                  onClose={() => setOpen(false)}
                />
              </Drawer.Content>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}

function YearBody({
  year,
  progress,
  days,
  today,
  onClose,
}: {
  year: number;
  progress: YearProgress | null;
  days: ReadonlySet<string>;
  today: string;
  onClose: () => void;
}) {
  const prefs = usePrefs();
  const [choosing, setChoosing] = useState(progress === null);
  const [plan, setPlan] = useState<PlanId>(() => progress?.pledge.plan ?? suggestedPlan(days, today));

  if (choosing || !progress) {
    const numbers = planNumbers(plan, year, today);
    const ahead = today < `${year}-01-01`;
    const partYear = !ahead && planNumbers("most", year, today).low !== PLANS[1].low;
    return (
      <>
        <Drawer.Title className="settings-title">Your {year} goal</Drawer.Title>
        <Drawer.Description className="setup-lede">
          How often do you want good news in your year? Pick what fits. You can change it any time.
        </Drawer.Description>

        <div className="plans" role="radiogroup" aria-label={`${year} goal`}>
          {PLANS.map((p) => {
            const n = planNumbers(p.id, year, today);
            const on = plan === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                className="plan"
                data-on={on ? "" : undefined}
                onClick={() => setPlan(p.id)}
              >
                <span className="plan-text">
                  <strong>{p.label}</strong>
                  <span>
                    {n.low} to {n.high} days
                  </span>
                </span>
                <span className="plan-check" aria-hidden="true">
                  {on && <Check />}
                </span>
              </button>
            );
          })}
        </div>

        <p className="plan-note">
          The first number is your goal and the second a stretch. At {prefs.goal} stories a day, {numbers.low}{" "}
          days is about {(numbers.low * prefs.goal).toLocaleString("en-US")} good stories.
          {ahead && ` It starts January 1, and days you read before then count as a head start, up to ${HEAD_START_MAX}.`}
          {partYear && ` These are sized for the rest of ${year}.`}
        </p>

        <button
          type="button"
          className="btn btn-primary setup-save"
          onClick={() => {
            pledge(plan, year, today);
            setChoosing(false);
          }}
        >
          {progress ? "Save my goal" : "Set my goal"}
        </button>
      </>
    );
  }

  const p = progress.pledge;
  const before = progress.pace === "before";
  // Early on, what is done is the encouraging number; near the end, what is left.
  const closing = !before && progress.pace !== "reached" && progress.fraction >= 0.8;
  const big = before ? progress.startsIn : closing ? p.low - progress.done : progress.done;
  const unit = before
    ? `${progress.startsIn === 1 ? "day" : "days"} until it starts`
    : closing
      ? `${p.low - progress.done === 1 ? "day" : "days"} to go`
      : `good-news ${progress.done === 1 ? "day" : "days"} so far`;

  return (
    <div className="year-view">
      <Drawer.Title className="settings-title">Your {p.year} goal</Drawer.Title>
      <Drawer.Description className="setup-lede">
        {p.low} to {p.high} days of good news. {PLANS.find((x) => x.id === p.plan)?.label}.
      </Drawer.Description>

      <div className="year-big" data-reached={progress.pace === "reached" ? "" : undefined}>
        <strong>
          <CountUp to={big} delay={420} />
        </strong>
        <span>{unit}</span>
      </div>

      {before ? (
        <div className="year-head" role="img" aria-label={`Head start: ${progress.headStart} of ${HEAD_START_MAX} days`}>
          {Array.from({ length: HEAD_START_MAX }, (_, i) => (
            <i key={i} data-on={i < progress.headStart ? "" : undefined} style={{ "--i": i } as CSSProperties} />
          ))}
        </div>
      ) : (
        <div className="year-bar" role="img" aria-label={`${progress.done} of ${p.low} days`}>
          <i style={{ "--f": Math.max(0.03, progress.fraction) } as CSSProperties} />
        </div>
      )}
      {!before && (
        <p className="year-ends">
          <span>{progress.done} done</span>
          <span>
            Goal {p.low} · Stretch {p.high}
          </span>
        </p>
      )}

      <p className="year-pace">{paceLine(progress)}</p>

      <div className="year-actions">
        <button
          type="button"
          className={progress.pace === "far" ? "btn btn-primary btn-small" : "btn btn-quiet btn-small"}
          onClick={() => setChoosing(true)}
        >
          {progress.pace === "far" ? "Pick a goal that fits" : "Change my goal"}
        </button>
        <button
          type="button"
          className="text-link"
          onClick={() => {
            removePledge(p.year);
            onClose();
          }}
        >
          Remove my goal
        </button>
      </div>
    </div>
  );
}
