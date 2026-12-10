"use client";

import { ChevronUp } from "lucide-react";
import { useState } from "react";
import { storyPath } from "@/lib/share";
import type { Story } from "@/lib/types";
import { CATEGORY_ICONS, CategoryChip, categoryVars } from "./CategoryChip";
import { LocationPin } from "./LocationPin";
import { ProgressCount } from "./ProgressCount";
import { ShareButton } from "./ShareButton";
import { StageTag } from "./StageTag";

export function StoryCard({
  story,
  index,
  total,
  dateLabel,
  shareDate,
  eager,
  hint,
  onOpen,
}: {
  story: Story;
  index: number;
  total: number;
  dateLabel: string;
  /** edition date this story belongs to (for its share link) */
  shareDate: string;
  /** load the photo now instead of lazily (the current card and the next two) */
  eager: boolean;
  /** first card only: a line of guidance under the card */
  hint?: string;
  onOpen: (story: Story) => void;
}) {
  const [broken, setBroken] = useState(false);
  const Icon = CATEGORY_ICONS[story.category];
  const hasPhoto = story.image.kind !== "none" && Boolean(story.image.url) && !broken;
  const headingId = `story-${story.id}`;

  return (
    <article
      className="snap card"
      data-snap={index}
      data-story={story.id}
      aria-labelledby={headingId}
      style={categoryVars(story.category)}
    >
      <button
        type="button"
        className="card-hit"
        aria-label={`Read the summary: ${story.headline}`}
        onClick={() => onOpen(story)}
      />

      <div className="card-media">
        {hasPhoto ? (
          // Plain <img>: publisher images are hotlinked, not run through an optimizer.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={story.image.url}
            alt={story.image.alt}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setBroken(true)}
          />
        ) : (
          <div className="card-fallback">
            <Icon aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="card-top">
        <CategoryChip category={story.category} />
        <ProgressCount index={index} total={total} dateLabel={dateLabel} />
      </div>

      <div className="card-body">
        <ShareButton
          className="icon-btn glass card-share"
          label={`Share: ${story.headline}`}
          title={story.headline}
          path={storyPath(shareDate, story.slug)}
        />

        <h2 id={headingId} className="card-headline">
          {story.headline}
        </h2>

        {(story.stage || story.whyItMatters) && (
          <div className="card-sub">
            {story.stage && <StageTag stage={story.stage} />}
            {story.whyItMatters && <p className="card-why">{story.whyItMatters}</p>}
          </div>
        )}

        <div className="card-foot">
          <span>via {story.source.name}</span>
          <LocationPin location={story.location} />
        </div>

        {hint && (
          <p className="card-hint">
            <ChevronUp aria-hidden="true" />
            {hint}
          </p>
        )}
      </div>
    </article>
  );
}
