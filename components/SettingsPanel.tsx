"use client";

import { Check, ChevronRight, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { CATEGORIES } from "@/lib/categories";
import { openHabit } from "@/lib/habit";
import {
  GOALS,
  TEXT_SIZES,
  THEMES,
  setCategoryShown,
  setGameShown,
  setGoal,
  setTextSize,
  showAllCategories,
  usePrefs,
  type Goal,
} from "@/lib/prefs";
import { chooseTheme } from "@/lib/theme";
import { CATEGORY_IDS, type CategoryId } from "@/lib/types";
import { CATEGORY_ICONS, categoryVars } from "./CategoryChip";
import { ProfileSettings } from "./Profile";

/** The twelve story types as on/off chips. At least one always stays on. */
export function TypeGrid({
  hidden,
  onToggle,
}: {
  hidden: ReadonlySet<string>;
  onToggle: (id: CategoryId, on: boolean) => void;
}) {
  const onCount = CATEGORY_IDS.length - hidden.size;
  return (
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
            onClick={() => onToggle(id, !on)}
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
  );
}

/** Light, Steady or Deep: stories a day for the streak. */
export function GoalPicker({
  value,
  onChange,
  labelledBy,
}: {
  value: Goal;
  onChange: (goal: Goal) => void;
  labelledBy: string;
}) {
  return (
    <div className="goal-picker" role="radiogroup" aria-labelledby={labelledBy}>
      {GOALS.map((g) => (
        <button
          key={g.value}
          type="button"
          role="radio"
          aria-checked={value === g.value}
          className="goal-option"
          data-on={value === g.value ? "" : undefined}
          onClick={() => onChange(g.value)}
        >
          <strong>{g.value}</strong>
          <span>{g.label}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * The settings themselves: which kinds of story the feed shows, the daily goal
 * for the streak, and the way to earlier editions and the About page. Shown
 * inline on the Saved tab and inside the sheet the Streak tab opens. Changes
 * apply at once.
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
  const hidden = new Set<string>(prefs.hidden);
  const typesId = useId();
  const goalId = useId();
  const textId = useId();
  const gameId = useId();
  const lookId = useId();

  return (
    <>
      <ProfileSettings />

      <section className="settings-section" aria-labelledby={lookId}>
        <div className="settings-head">
          <Heading id={lookId}>Appearance</Heading>
        </div>
        <div className="goal-picker" role="radiogroup" aria-labelledby={lookId}>
          {THEMES.map((t) => (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={prefs.theme === t.value}
              className="goal-option look-option"
              data-on={prefs.theme === t.value ? "" : undefined}
              onClick={(e) => chooseTheme(t.value, e.currentTarget)}
            >
              <i className="look-icon" data-look={t.value} aria-hidden="true">
                {t.value !== "dark" && <Sun />}
                {t.value !== "light" && <Moon />}
              </i>
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="settings-section" aria-labelledby={typesId}>
        <div className="settings-head">
          <Heading id={typesId}>Story types</Heading>
          {hidden.size > 0 && (
            <button type="button" className="settings-link" onClick={showAllCategories}>
              Show all
            </button>
          )}
        </div>
        <TypeGrid hidden={hidden} onToggle={setCategoryShown} />
      </section>

      <section className="settings-section" aria-labelledby={goalId}>
        <div className="settings-head">
          <Heading id={goalId}>Daily goal</Heading>
        </div>
        <p className="settings-help">Stories a day to keep your streak.</p>
        <GoalPicker value={prefs.goal} onChange={setGoal} labelledBy={goalId} />
      </section>

      <section className="settings-section" aria-labelledby={textId}>
        <div className="settings-head">
          <Heading id={textId}>Text size</Heading>
        </div>
        <div className="goal-picker text-picker" role="radiogroup" aria-labelledby={textId}>
          {TEXT_SIZES.map((t) => (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={prefs.text === t.value}
              className="goal-option text-option"
              data-on={prefs.text === t.value ? "" : undefined}
              data-size={t.value}
              onClick={() => setTextSize(t.value)}
            >
              <strong aria-hidden="true">Aa</strong>
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="settings-section" aria-labelledby={gameId}>
        <div className="settings-head">
          <Heading id={gameId}>Today&rsquo;s number</Heading>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.game}
            aria-labelledby={gameId}
            className="switch"
            data-on={prefs.game ? "" : undefined}
            onClick={() => setGameShown(!prefs.game)}
          >
            <i aria-hidden="true" />
          </button>
        </div>
        <p className="settings-help">A guessing game in each day&rsquo;s stories.</p>
      </section>

      <nav className="settings-links" aria-label="More">
        <button type="button" aria-haspopup="dialog" onClick={openHabit}>
          <span>Home screen and morning reminder</span>
          <ChevronRight aria-hidden="true" />
        </button>
        <Link href="/editions" onClick={onNavigate}>
          <span>Search past stories</span>
          <ChevronRight aria-hidden="true" />
        </Link>
        <Link href="/about" onClick={onNavigate}>
          <span>About Good News Daily</span>
          <ChevronRight aria-hidden="true" />
        </Link>
      </nav>

      <p className="settings-note">
        Everything stays on this phone. No account. We only count visits, never who you are.
      </p>
    </>
  );
}
