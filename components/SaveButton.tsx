"use client";

import { Heart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { buzz } from "@/lib/buzz";
import { toggleSaved, useIsSaved } from "@/lib/saved";
import type { Story } from "@/lib/types";

/** Heart: keeps a story on the reader's own page (on this device only). */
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
  const router = useRouter();
  // Pops only when the reader saves, not when an already-saved heart first appears.
  const [pop, setPop] = useState(false);

  return (
    <button
      type="button"
      className={className ? `save-btn ${className}` : "save-btn"}
      aria-pressed={saved}
      aria-label={saved ? `Saved: ${story.headline}. Tap to remove from your page` : `Save to your page: ${story.headline}`}
      data-saved={saved ? "" : undefined}
      data-pop={pop ? "" : undefined}
      onAnimationEnd={() => setPop(false)}
      onClick={(e) => {
        e.stopPropagation();
        const now = toggleSaved(story, date);
        setPop(now);
        if (now) {
          buzz(8);
          toast("Saved to your page", {
            id: "saved",
            action: { label: "View", onClick: () => router.push("/me") },
          });
        } else {
          toast("Removed from your page", { id: "saved" });
        }
      }}
    >
      <Heart aria-hidden="true" />
      {showLabel && <span aria-hidden="true">{saved ? "Saved" : "Save"}</span>}
    </button>
  );
}
