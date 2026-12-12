"use client";

import { Plus, Share } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { CATEGORIES } from "@/lib/categories";
import { habitLater, openHabit } from "@/lib/habit";
import { openProfile, profileLater, useProfile } from "@/lib/profile";
import { APP_NAME, APP_TAGLINE } from "@/lib/share";
import type { CategoryId } from "@/lib/types";
import { CountUp } from "./CountUp";
import { NextEdition } from "./NextEdition";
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
  editionDate,
  onRestart,
  onShareDay,
  more = 0,
  onMore,
  below = false,
  setup = "hidden",
  onSetup,
  habit = false,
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
  /** the edition on screen, YYYY-MM-DD (the countdown to the next one starts from it) */
  editionDate: string;
  onRestart: () => void;
  /** "Share my day": the reader's day as a few lines of text. Without it, a plain share of the site. */
  onShareDay?: () => void;
  /** unread stories that "Want more" would add (0 hides the button) */
  more?: number;
  onMore?: () => void;
  /** more stories were added after this screen; it stays where it is */
  below?: boolean;
  /** "offer": story types not chosen yet. "done": chosen, and still one tap away. */
  setup?: "offer" | "done" | "hidden";
  onSetup?: () => void;
  /** offer "Make it a morning habit" (home screen and reminder). Shown after the setup offer, never beside it. */
  habit?: boolean;
}) {
  // Profiles, when they are on: offered here after a day's reading, once the
  // story types are chosen (Blake: "natural place to do account sign up").
  const profile = useProfile();
  const askProfile = profile.invite && mode !== "archive" && order === 0;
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
            {numbers.map((item, n) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd>
                  {/* Counted up once, on arrival: the day's small payoff. */}
                  <CountUp to={item.value} active={active} delay={320 + n * 140} />
                </dd>
              </div>
            ))}
          </dl>
        )}

        <div style={step()}>
          {below ? (
            <p className="end-next">More good news is just below.</p>
          ) : mode === "archive" ? (
            <p className="end-next">Today has its own good news.</p>
          ) : (
            // A countdown on the reader's own clock, then the new edition the moment it is out.
            <NextEdition
              editionDate={editionDate}
              active={active}
              lead={mode === "today" && more === 0 ? "That’s all for today." : undefined}
            />
          )}
          {minutes >= 1 && mode !== "archive" && (
            <p className="end-small">
              {minutes} {minutes === 1 ? "minute" : "minutes"} well spent.
            </p>
          )}
        </div>

        {/* After a day of stories, not before: the moment to choose what they want more of. */}
        {/* It stays once the picks are made. A free profile to keep them safe will
            be offered here when accounts exist (paused until the site has its own address). */}
        {/* One offer at a time: story types first, then the morning habit (home
            screen and reminder), and after those the quiet note about the picks. */}
        {setup === "offer" && onSetup ? (
          <div className="end-setup" style={step()}>
            <h3>Make it yours</h3>
            <p>Pick the kinds of stories you want more of.</p>
            <button type="button" className="btn btn-gold btn-small" onClick={onSetup}>
              Pick my story types
            </button>
          </div>
        ) : askProfile ? (
          <div className="end-setup" style={step()}>
            <h3>Keep what you have built</h3>
            <p>A free profile saves your streak, saved stories and picks. No password.</p>
            <div className="end-setup-row">
              <button
                type="button"
                className="btn btn-gold btn-small"
                aria-haspopup="dialog"
                onClick={() => openProfile("streak")}
              >
                Create my profile
              </button>
              <button type="button" className="text-link" onClick={profileLater}>
                Not now
              </button>
            </div>
          </div>
        ) : habit ? (
          <div className="end-setup" style={step()}>
            <h3>Make it a morning habit</h3>
            <p>Put Good News on your home screen and get a nudge each morning.</p>
            <div className="end-setup-row">
              <button type="button" className="btn btn-gold btn-small" aria-haspopup="dialog" onClick={openHabit}>
                Set it up
              </button>
              <button type="button" className="text-link" onClick={habitLater}>
                Not now
              </button>
            </div>
          </div>
        ) : setup === "done" && onSetup ? (
          <div className="end-setup" data-done="" style={step()}>
            <h3>Your picks are saved</h3>
            <p>
              {profile.profile
                ? "Safe with your profile, on every device."
                : profile.on
                  ? "On this phone for now. A free profile keeps them safe everywhere."
                  : "On this phone for now. Profiles that keep them safe everywhere are coming soon."}
            </p>
            <div className="end-setup-row">
              {profile.on && !profile.profile && (
                <button
                  type="button"
                  className="btn btn-quiet btn-small"
                  aria-haspopup="dialog"
                  onClick={() => openProfile("picks")}
                >
                  Create my profile
                </button>
              )}
              <button
                type="button"
                className={profile.on && !profile.profile ? "text-link" : "btn btn-quiet btn-small"}
                onClick={onSetup}
              >
                Change my picks
              </button>
            </div>
          </div>
        ) : null}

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
          {onShareDay ? (
            <button type="button" className="btn btn-quiet btn-small" aria-haspopup="dialog" onClick={onShareDay}>
              <Share aria-hidden="true" />
              <span>Share my day</span>
            </button>
          ) : (
            <ShareButton
              className="btn btn-quiet btn-small"
              label={`Share ${APP_NAME}`}
              title={APP_NAME}
              text={APP_TAGLINE}
              path="/"
            >
              <span>Share</span>
            </ShareButton>
          )}
        </div>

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
