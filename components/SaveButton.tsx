"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { buzz } from "@/lib/buzz";
import { SAVED_EVENT, getSaved, restoreSaved, toggleSaved, useIsSaved } from "@/lib/saved";
import type { Story } from "@/lib/types";
import { useTabs } from "./AppShell";
import { LiquidHeart } from "./LiquidHeart";

/**
 * Heart: keeps a story in the Saved tab (on this device only). It fills like a
 * glass when the story is saved and drains when it is taken back out.
 */
export function SaveButton({
  story,
  date,
  className,
  showLabel = false,
}: {
  story: Story;
  /** edition date the story came from */
  date: string;
  className?: string;
  /** "Save" / "Saved" beside the heart */
  showLabel?: boolean;
}) {
  const saved = useIsSaved(story.id);
  const tabs = useTabs();
  // Pops only when the reader saves (here, or by double-tapping the card), not
  // when an already-saved heart first appears.
  const [pop, setPop] = useState(false);
  // The liquid moves only once this heart has been used. Without it every saved
  // heart on the page would fill itself up as the page opens.
  const [live, setLive] = useState(false);
  useEffect(() => {
    const onSaved = (e: Event) => {
      if ((e as CustomEvent<string>).detail === story.id) {
        setPop(true);
        setLive(true);
      }
    };
    window.addEventListener(SAVED_EVENT, onSaved);
    return () => window.removeEventListener(SAVED_EVENT, onSaved);
  }, [story.id]);

  return (
    <button
      type="button"
      className={className ? `save-btn ${className}` : "save-btn"}
      aria-pressed={saved}
      aria-label={saved ? `Saved: ${story.headline}. Tap to remove` : `Save: ${story.headline}`}
      data-saved={saved ? "" : undefined}
      data-pop={pop ? "" : undefined}
      data-live={live ? "" : undefined}
      onAnimationEnd={(e) => {
        if (e.animationName === "heart-pop") setPop(false); // the wave inside ends too
      }}
      onClick={(e) => {
        e.stopPropagation();
        const before = getSaved();
        const index = before.findIndex((x) => x.story.id === story.id);
        const now = toggleSaved(story, date);
        if (now) {
          buzz(8);
          toast("Saved", {
            id: "saved",
            action:
              tabs && tabs.tab !== "saved"
                ? { label: "View", onClick: () => tabs.setTab("saved") }
                : undefined,
          });
        } else {
          setPop(false);
          setLive(true);
          const entry = before[index];
          toast("Removed from Saved", {
            id: "saved",
            action: entry ? { label: "Undo", onClick: () => restoreSaved(entry, index) } : undefined,
          });
        }
      }}
    >
      <LiquidHeart />
      {showLabel && <span aria-hidden="true">{saved ? "Saved" : "Save"}</span>}
    </button>
  );
}
