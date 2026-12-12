"use client";

import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import {
  dueClock,
  latestEditionDate,
  nextEditionAt,
  openLatestEdition,
  untilLabel,
  useMinute,
} from "@/lib/next-edition";

/**
 * The end screen's line about tomorrow: a countdown to the next edition on the
 * reader's own clock, so "come back tomorrow" has a time to it. Once the hour
 * has passed it looks for the new edition and offers it the moment it is out.
 */
export function NextEdition({
  editionDate,
  active,
  lead,
}: {
  /** the edition on screen, YYYY-MM-DD */
  editionDate: string;
  /** the reader is on this end screen */
  active: boolean;
  /** said first when there is nothing more to offer today */
  lead?: string;
}) {
  const minute = useMinute();
  const due = nextEditionAt(editionDate);
  const left = minute === null ? null : due - minute * 60_000;
  const overdue = left !== null && left <= 0;
  const [fresh, setFresh] = useState(false);

  // Past the hour: ask whether the new edition is out, now and every few minutes.
  useEffect(() => {
    if (!active || !overdue || fresh) return;
    let cancelled = false;
    const look = () => {
      if (document.visibilityState !== "visible") return;
      void latestEditionDate().then((date) => {
        if (!cancelled && date !== null && date > editionDate) setFresh(true);
      });
    };
    look();
    const timer = window.setInterval(look, 3 * 60_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [active, overdue, fresh, editionDate]);

  if (fresh) {
    return (
      <div className="end-fresh">
        <p className="end-next">Today&rsquo;s edition is here.</p>
        <button type="button" className="btn btn-primary btn-small" onClick={openLatestEdition}>
          <span>Read today&rsquo;s stories</span>
          <ArrowRight aria-hidden="true" />
        </button>
      </div>
    );
  }

  // Before the page knows the time (the server never does): the plain promise.
  if (left === null) {
    return <p className="end-next">{lead ? `${lead} ` : ""}New stories tomorrow morning.</p>;
  }

  if (overdue) {
    return <p className="end-next">{lead ? `${lead} ` : ""}Today&rsquo;s stories are on their way.</p>;
  }

  return (
    <>
      <p className="end-next">
        {lead ? `${lead} ` : ""}New stories in{" "}
        {/* role="timer": screen readers read it when asked, not every minute. */}
        <strong className="end-count-down" role="timer">
          {untilLabel(left)}
        </strong>
      </p>
      <p className="end-small">A fresh edition every day at {dueClock(due)}.</p>
    </>
  );
}
