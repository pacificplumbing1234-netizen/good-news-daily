"use client";

import { Drawer } from "@base-ui/react/drawer";
import { Check, X } from "lucide-react";
import { useId, useState } from "react";
import { getPrefs, savePicks, type Goal } from "@/lib/prefs";
import { openProfile, useProfile } from "@/lib/profile";
import type { CategoryId } from "@/lib/types";
import { GoalPicker, TypeGrid } from "./SettingsPanel";

/**
 * "Make it yours": offered on the end screen once a reader has finished an
 * edition, so they choose their story types after seeing what the stories are
 * like. Picks are held here and saved together, so the feed behind the sheet
 * does not reshuffle while they choose.
 */
export function SetupSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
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
              {/* Mounted only while the sheet is open, so every opening starts from the saved choices. */}
              <SetupBody onClose={() => onOpenChange(false)} />
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function SetupBody({ onClose }: { onClose: () => void }) {
  const [hidden, setHidden] = useState<Set<CategoryId>>(() => new Set(getPrefs().hidden));
  const [goal, setGoal] = useState<Goal>(() => getPrefs().goal);
  const [done, setDone] = useState(false);
  const profile = useProfile();
  const typesId = useId();
  const goalId = useId();

  const toggle = (id: CategoryId, on: boolean) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (on) next.delete(id);
      else next.add(id);
      return next;
    });

  if (done) {
    return (
      <div className="setup-done">
        <span className="setup-check" aria-hidden="true">
          <Check />
        </span>
        <Drawer.Title className="settings-title">You&rsquo;re all set</Drawer.Title>
        <Drawer.Description className="setup-lede">
          Your feed shows your picks from now on. They are saved on this phone, and you can change
          them any time under Saved, then Settings.
        </Drawer.Description>
        {/* Right after the picks are made is the natural moment to offer to keep
            them safe (only when profiles are on; see lib/profile.ts). */}
        {profile.on && !profile.profile ? (
          <>
            <button
              type="button"
              className="btn btn-gold setup-save"
              onClick={() => {
                onClose();
                openProfile("picks");
              }}
            >
              Keep these safe
            </button>
            <button type="button" className="btn btn-quiet setup-save setup-second" onClick={onClose}>
              Done
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-primary setup-save" onClick={onClose}>
            Done
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      <Drawer.Title className="settings-title">Make it yours</Drawer.Title>
      <Drawer.Description className="setup-lede">
        Now that you&rsquo;ve seen a day of it, pick the stories you want more of.
      </Drawer.Description>

      <section className="settings-section" aria-labelledby={typesId}>
        <div className="settings-head">
          <h3 id={typesId}>Story types</h3>
        </div>
        <p className="settings-help">Tap to turn off anything you&rsquo;d rather skip.</p>
        <TypeGrid hidden={hidden} onToggle={toggle} />
      </section>

      <section className="settings-section" aria-labelledby={goalId}>
        <div className="settings-head">
          <h3 id={goalId}>Daily goal</h3>
        </div>
        <p className="settings-help">Stories to read each day to keep your streak going.</p>
        <GoalPicker value={goal} onChange={setGoal} labelledBy={goalId} />
      </section>

      <button
        type="button"
        className="btn btn-primary setup-save"
        onClick={() => {
          savePicks([...hidden], goal);
          setDone(true);
        }}
      >
        Save my picks
      </button>
    </>
  );
}
