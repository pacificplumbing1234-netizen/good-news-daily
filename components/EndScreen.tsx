"use client";

import { Plus, SquarePlus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { CATEGORIES } from "@/lib/categories";
import { getFlag, setFlag } from "@/lib/progress";
import { APP_NAME, APP_TAGLINE } from "@/lib/share";
import type { CategoryId } from "@/lib/types";
import { ShareButton } from "./ShareButton";

// Fixed values (no randomness) so the server and the browser render the same thing.
const MOTES: { x: string; s: string; c: CategoryId; d: string; delay: string; dx: string }[] = [
  { x: "12%", s: "6px", c: "energy", d: "2600ms", delay: "120ms", dx: "14px" },
  { x: "24%", s: "4px", c: "health", d: "3100ms", delay: "420ms", dx: "-10px" },
  { x: "36%", s: "7px", c: "wellbeing", d: "2800ms", delay: "40ms", dx: "8px" },
  { x: "47%", s: "5px", c: "kindness", d: "3300ms", delay: "640ms", dx: "-16px" },
  { x: "58%", s: "6px", c: "planet", d: "2700ms", delay: "260ms", dx: "12px" },
  { x: "69%", s: "4px", c: "progress", d: "3000ms", delay: "520ms", dx: "-8px" },
  { x: "80%", s: "7px", c: "community", d: "2900ms", delay: "180ms", dx: "10px" },
  { x: "90%", s: "5px", c: "science", d: "3200ms", delay: "760ms", dx: "-12px" },
];

function isIosSafariTab(): boolean {
  const ua = navigator.userAgent;
  const iOS = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA/.test(ua);
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches;
  return iOS && safari && !standalone;
}

export interface EditionNumber {
  /** what is being counted, lowercase: "good things", "countries" */
  label: string;
  value: number;
}

export function EndScreen({
  index,
  order = 0,
  active,
  minutes,
  affirmation,
  numbers,
  mode,
  dateLabel,
  onRestart,
  more = 0,
  onMore,
  below = false,
  setup = "hidden",
  onSetup,
}: {
  /** position in the feed (its scroll-snap slot) */
  index: number;
  /** 0 for the end of today's stories, 1 for the end after the first "Want more", and so on */
  order?: number;
  /** true once the reader has reached this screen */
  active: boolean;
  minutes: number;
  affirmation: string;
  /** "today in numbers": up to three plain facts about the edition */
  numbers: EditionNumber[];
  /** today's edition, an edition that is a day or more old, or one opened from the archive */
  mode: "today" | "late" | "archive";
  dateLabel: string;
  onRestart: () => void;
  /** unread stories that "Want more" would add (0 hides the button) */
  more?: number;
  onMore?: () => void;
  /** more stories were added after this screen; it stays where it is */
  below?: boolean;
  /** "offer": story types not chosen yet. "done": chosen, and still one tap away. */
  setup?: "offer" | "done" | "hidden";
  onSetup?: () => void;
}) {
  const [showTip, setShowTip] = useState(false);

  // One-time "Add to Home Screen" tip, only in an iOS Safari tab.
  useEffect(() => {
    if (!active || mode === "archive" || getFlag("a2hs-tip")) return;
    if (isIosSafariTab()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser-only state after reaching the end
      setShowTip(true);
      setFlag("a2hs-tip");
    }
  }, [active, mode]);

  let i = 0;
  const step = () => ({ "--i": i++ }) as CSSProperties;

  return (
    <section
      className="snap end"
      data-snap={index}
      data-end={order}
      data-active={active ? "" : undefined}
      aria-labelledby={`end-title-${order}`}
    >
      <div className="end-glow" aria-hidden="true" />
      <div className="motes" aria-hidden="true">
        {MOTES.map((m) => (
          <i
            key={m.x}
            style={
              {
                "--x": m.x,
                "--s": m.s,
                "--c": CATEGORIES[m.c].accent,
                "--d": m.d,
                "--delay": m.delay,
                "--dx": m.dx,
              } as CSSProperties
            }
          />
        ))}
      </div>

      <div className="end-inner">
        <h2 id={`end-title-${order}`} className="end-title" style={step()}>
          {mode === "archive" ? `That was ${dateLabel}` : "You’re all caught up"}
        </h2>

        {/* The day's affirmation (lib/affirmations.ts) is the moment the feed has been building to. */}
        <p className="end-affirm" style={step()}>
          {affirmation}
        </p>

        {numbers.length > 0 && (
          <dl className="end-numbers" style={step()} aria-label="This edition in numbers">
            {numbers.map((item) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        )}

        <div style={step()}>
          <p className="end-next">
            {below
              ? "More good news is just below."
              : mode === "archive"
                ? "Today has its own good news."
                : mode === "late"
                  ? "Today’s stories are on their way."
                  : more > 0
                    ? "New stories tomorrow morning."
                    : "That’s all for today. Come back tomorrow morning for more."}
          </p>
          {minutes >= 1 && mode !== "archive" && (
            <p className="end-small">
              {minutes} {minutes === 1 ? "minute" : "minutes"} well spent.
            </p>
          )}
        </div>

        {/* After a day of stories, not before: the moment to choose what they want more of. */}
        {/* It stays once the picks are made. A free profile to keep them safe will
            be offered here when accounts exist (paused until the site has its own address). */}
        {setup !== "hidden" && onSetup && (
          <div className="end-setup" data-done={setup === "done" ? "" : undefined} style={step()}>
            {setup === "offer" ? (
              <>
                <h3>Make it yours</h3>
                <p>Pick the kinds of stories you want more of.</p>
                <button type="button" className="btn btn-gold btn-small" onClick={onSetup}>
                  Pick my story types
                </button>
              </>
            ) : (
              <>
                <h3>Your picks are saved</h3>
                <p>On this phone for now. Profiles that keep them safe everywhere are coming soon.</p>
                <button type="button" className="btn btn-quiet btn-small" onClick={onSetup}>
                  Change my picks
                </button>
              </>
            )}
          </div>
        )}

        <div className="end-actions" style={step()}>
          {more > 0 && onMore && (
            <button type="button" className="btn btn-primary btn-small" onClick={onMore}>
              <Plus aria-hidden="true" />
              <span>
                Want more? {more} more {more === 1 ? "story" : "stories"}
              </span>
            </button>
          )}
          {mode === "archive" && (
            <Link className="btn btn-primary btn-small" href="/">
              Read today&rsquo;s edition
            </Link>
          )}
          <ShareButton
            className="btn btn-quiet btn-small"
            label={`Share ${APP_NAME}`}
            title={APP_NAME}
            text={APP_TAGLINE}
            path="/"
          >
            <span>Share</span>
          </ShareButton>
        </div>

        {showTip && (
          <div className="end-tip" style={step()}>
            <SquarePlus aria-hidden="true" />
            <span>
              Add to Home Screen for a daily dose: tap Share in Safari, then &ldquo;Add to Home
              Screen&rdquo;.
            </span>
            <button type="button" aria-label="Dismiss tip" onClick={() => setShowTip(false)}>
              <X aria-hidden="true" />
            </button>
          </div>
        )}

        <nav className="end-links" style={step()} aria-label="More">
          <button type="button" className="text-link" onClick={onRestart}>
            Back to the top
          </button>
          <Link className="text-link" href="/editions">
            Earlier editions
          </Link>
          <Link className="text-link" href="/about">
            About
          </Link>
        </nav>
      </div>
    </section>
  );
}
