"use client";

import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { CATEGORIES } from "@/lib/categories";
import { GOALS, setCategoryShown, setGoal, showAllCategories, usePrefs } from "@/lib/prefs";
import { CATEGORY_IDS } from "@/lib/types";
import { CATEGORY_ICONS, categoryVars } from "./CategoryChip";

/**
 * The settings themselves: which kinds of story the feed shows, the daily goal
 * for the streak, and the way to earlier editions and the About page. Shown
 * inline on the Saved tab and inside the sheet the Streak tab opens.
 */
export function SettingsPanel({
  heading: Heading = "h3",
  onNavigate,
}: {
  /** level of the section headings, to fit under whatever titles the panel */
  heading?: "h2" | "h3";
  /** called when a link leaves the page (the sheet closes itself) */
  onNavigate?: () => void;
}) {
  const prefs = usePrefs();
  const hidden = new Set(prefs.hidden);
  const onCount = CATEGORY_IDS.length - hidden.size;
  const typesId = useId();
  const goalId = useId();

  return (
    <>
      <section className="settings-section" aria-labelledby={typesId}>
        <div className="settings-head">
          <Heading id={typesId}>Story types</Heading>
          {hidden.size > 0 && (
            <button type="button" className="settings-link" onClick={showAllCategories}>
              Show all
            </button>
          )}
        </div>
        <p className="settings-help">
          Turn off anything you&rsquo;d rather skip. Your feed shows the rest.
        </p>
        <div className="type-grid">
          {CATEGORY_IDS.map((id) => {
            const on = !hidden.has(id);
            const Icon = CATEGORY_ICONS[id];
            const last = on && onCount === 1;
            return (
              <button
                key={id}
                type="button"
                className="type-toggle"
                style={categoryVars(id)}
                aria-pressed={on}
                data-on={on ? "" : undefined}
                disabled={last}
                title={last ? "At least one type stays on" : undefined}
                onClick={() => setCategoryShown(id, !on)}
              >
                <span className="type-icon" aria-hidden="true">
                  <Icon />
                </span>
                <span className="type-label">{CATEGORIES[id].label}</span>
                <span className="type-check" aria-hidden="true">
                  {on && <Check />}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="settings-section" aria-labelledby={goalId}>
        <div className="settings-head">
          <Heading id={goalId}>Daily goal</Heading>
        </div>
        <p className="settings-help">Stories to read each day to keep your streak going.</p>
        <div className="goal-picker" role="radiogroup" aria-labelledby={goalId}>
          {GOALS.map((g) => (
            <button
              key={g.value}
              type="button"
              role="radio"
              aria-checked={prefs.goal === g.value}
              className="goal-option"
              data-on={prefs.goal === g.value ? "" : undefined}
              onClick={() => setGoal(g.value)}
            >
              <strong>{g.value}</strong>
              <span>{g.label}</span>
            </button>
          ))}
        </div>
      </section>

      <nav className="settings-links" aria-label="More">
        <Link href="/editions" onClick={onNavigate}>
          <span>Earlier editions</span>
          <ChevronRight aria-hidden="true" />
        </Link>
        <Link href="/about" onClick={onNavigate}>
          <span>About Good News Daily</span>
          <ChevronRight aria-hidden="true" />
        </Link>
      </nav>

      <p className="settings-note">
        Your settings, streak, and saved stories stay on this phone. No account, nothing sent to
        us.
      </p>
    </>
  );
}
