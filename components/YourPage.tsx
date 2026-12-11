"use client";

import { ArrowLeft, ArrowRight, BookOpen, Flame, Heart, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { toast } from "sonner";
import { CATEGORIES } from "@/lib/categories";
import { formatEditionDate } from "@/lib/format";
import { removeSaved, restoreSaved, useSavedStories, type SavedStory } from "@/lib/saved";
import { storyPath } from "@/lib/share";
import { DAILY_GOAL, useStreak, type Streak } from "@/lib/streak";
import { categoryVars } from "./CategoryChip";
import { FlameIcon, WeekRow } from "./Streak";

interface Badge {
  key: string;
  icon: LucideIcon;
  /** the badge's color when earned */
  color: string;
  title: string;
  have: number;
  need: number;
}

function badges(streak: Streak, saved: number): Badge[] {
  const flame = "#ff8a3d";
  const book = CATEGORIES.science.accent;
  const heart = "#ff6b8b";
  return [
    { key: "s3", icon: Flame, color: flame, title: "3 day streak", have: streak.best, need: 3 },
    { key: "s7", icon: Flame, color: flame, title: "One week", have: streak.best, need: 7 },
    { key: "s30", icon: Flame, color: flame, title: "One month", have: streak.best, need: 30 },
    { key: "s100", icon: Flame, color: flame, title: "100 days", have: streak.best, need: 100 },
    { key: "r10", icon: BookOpen, color: book, title: "10 stories", have: streak.stories, need: 10 },
    { key: "r100", icon: BookOpen, color: book, title: "100 stories", have: streak.stories, need: 100 },
    { key: "r500", icon: BookOpen, color: book, title: "500 stories", have: streak.stories, need: 500 },
    { key: "h1", icon: Heart, color: heart, title: "First save", have: saved, need: 1 },
  ];
}

function StreakHero({ streak }: { streak: Streak }) {
  const n = streak.current;
  const status = streak.doneToday
    ? `Today counts. See you tomorrow for day ${n + 1}.`
    : n > 0
      ? `Read ${DAILY_GOAL} stories today to make it ${n + 1}.`
      : streak.total > 0
        ? `Read ${DAILY_GOAL} stories today to start a new streak.`
        : `Read ${DAILY_GOAL} stories to start your first streak.`;

  return (
    <section className="me-hero" data-lit={streak.doneToday ? "" : undefined} aria-label="Your streak">
      <div className="me-hero-top">
        <FlameIcon lit={streak.doneToday} className="me-flame" />
        <div>
          <p className="me-streak-num">{n}</p>
          <p className="me-streak-unit">day streak</p>
        </div>
      </div>
      <WeekRow streak={streak} className="me-week" />
      <p className="me-status">{status}</p>
      {!streak.doneToday && (
        <Link href="/" className="btn btn-primary btn-small me-cta">
          <span>Read today&rsquo;s stories</span>
          <ArrowRight aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}

function SavedItem({ story, index }: { story: SavedStory; index: number }) {
  const meta = CATEGORIES[story.category];
  return (
    <li className="saved-item" style={categoryVars(story.category)}>
      <Link href={storyPath(story.date, story.slug)} className="saved-link">
        <span className="saved-cat">{meta.label}</span>
        <span className="saved-headline">{story.headline}</span>
        <span className="saved-meta">
          via {story.source.name} · {formatEditionDate(story.date)}
        </span>
      </Link>
      <button
        type="button"
        className="save-btn saved-remove"
        data-saved=""
        aria-label={`Remove from your page: ${story.headline}`}
        onClick={() => {
          removeSaved(story.id);
          toast("Removed from your page", {
            id: "saved",
            action: { label: "Undo", onClick: () => restoreSaved(story, index) },
          });
        }}
      >
        <Heart aria-hidden="true" />
      </button>
    </li>
  );
}

/** The reader's own page: streak, milestones, and saved stories. All of it lives on this device. */
export function YourPage() {
  const streak = useStreak();
  const saved = useSavedStories();

  return (
    <main className="page me">
      <Link href="/" className="back-link">
        <ArrowLeft aria-hidden="true" />
        Today&rsquo;s edition
      </Link>

      <h1>Your page</h1>
      <p className="lede">Your streak and saved stories, kept on this phone. No account needed.</p>

      {!streak || !saved ? (
        // This device's data is only readable in the browser; the server sends an empty shell.
        <div className="me-loading" aria-busy="true" />
      ) : (
        <>
          <StreakHero streak={streak} />

          <dl className="me-stats">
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
            <div>
              <dt>Saved</dt>
              <dd>{saved.length}</dd>
            </div>
          </dl>

          <h2>Milestones</h2>
          <ul className="me-badges">
            {badges(streak, saved.length).map((b) => {
              const earned = b.have >= b.need;
              const Icon = b.icon;
              return (
                <li
                  key={b.key}
                  data-earned={earned ? "" : undefined}
                  style={{ "--badge": b.color } as CSSProperties}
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

          <h2>
            Saved stories{saved.length > 0 && <span className="me-count"> {saved.length}</span>}
          </h2>
          {saved.length === 0 ? (
            <p className="me-empty">
              <Heart aria-hidden="true" />
              Tap the heart on any story to keep it here.
            </p>
          ) : (
            <ul className="saved-list">
              {saved.map((s, i) => (
                <SavedItem key={s.id} story={s} index={i} />
              ))}
            </ul>
          )}

          <p className="me-note">
            Everything on this page lives in this browser only. Nothing is sent to us, and clearing
            your browser&rsquo;s data clears it too.
          </p>
        </>
      )}
    </main>
  );
}
