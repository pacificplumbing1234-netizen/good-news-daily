"use client";

import { Drawer } from "@base-ui/react/drawer";
import { Check, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { CATEGORIES } from "@/lib/categories";
import { GOALS, setCategoryShown, setGoal, showAllCategories, usePrefs } from "@/lib/prefs";
import { CATEGORY_IDS } from "@/lib/types";
import { CATEGORY_ICONS, categoryVars } from "./CategoryChip";

/**
 * Settings, from the Saved tab's gear: which kinds of story the feed shows,
 * and the daily goal for the streak. Everything stays on this device.
 */
export function SettingsSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const prefs = usePrefs();
  const hidden = new Set(prefs.hidden);
  const onCount = CATEGORY_IDS.length - hidden.size;

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Backdrop className="drawer-backdrop" />
        <Drawer.Viewport className="drawer-viewport">
          <Drawer.Popup className="drawer-popup settings">
            <div className="drawer-bar">
              <Drawer.Close className="icon-btn drawer-close" aria-label="Close settings">
                <X aria-hidden="true" />
              </Drawer.Close>
            </div>
            <div className="drawer-handle" aria-hidden="true" />
            <Drawer.Content>
              <Drawer.Title className="settings-title">Settings</Drawer.Title>
              <Drawer.Description className="sr-only">
                Choose the kinds of story you see and your daily goal.
              </Drawer.Description>

              <section className="settings-section" aria-labelledby="set-types">
                <div className="settings-head">
                  <h3 id="set-types">Story types</h3>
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

              <section className="settings-section" aria-labelledby="set-goal">
                <div className="settings-head">
                  <h3 id="set-goal">Daily goal</h3>
                </div>
                <p className="settings-help">Stories to read each day to keep your streak going.</p>
                <div className="goal-picker" role="radiogroup" aria-labelledby="set-goal">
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
                <Link href="/editions" onClick={() => onOpenChange(false)}>
                  <span>Earlier editions</span>
                  <ChevronRight aria-hidden="true" />
                </Link>
                <Link href="/about" onClick={() => onOpenChange(false)}>
                  <span>About Good News Daily</span>
                  <ChevronRight aria-hidden="true" />
                </Link>
              </nav>

              <p className="settings-note">
                Your settings, streak, and saved stories stay on this phone. No account, nothing
                sent to us.
              </p>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
