"use client";

import { ChevronUp, Sunrise } from "lucide-react";
import { getImageProps } from "next/image";
import Link from "next/link";
import { memo, useCallback, useState } from "react";
import { firstSentence } from "@/lib/format";
import { APP_NAME, storyPath } from "@/lib/share";
import type { Story } from "@/lib/types";
import { CATEGORY_ICONS, CategoryChip, categoryVars } from "./CategoryChip";
import { LocationPin } from "./LocationPin";
import { ProgressCount } from "./ProgressCount";
import { ShareButton } from "./ShareButton";
import { StageTag } from "./StageTag";

/** The card column is at most 30rem wide; on phones the photo spans the screen. */
const PHOTO_SIZES = "(min-width: 30rem) 30rem, 100vw";

/**
 * The story photo. First choice is a resized copy from the image optimizer
 * (a 1.5 MB publisher PNG becomes roughly 80 KB). If that fails for any reason
 * (host not allowed, monthly allowance used up, publisher refuses the fetch)
 * the browser loads the publisher's file directly, and if that fails too the
 * category color panel underneath simply stays.
 */
const Photo = memo(function Photo({
  story,
  eager,
  first,
}: {
  story: Story;
  eager: boolean;
  first: boolean;
}) {
  const url = story.image.kind !== "none" ? story.image.url : undefined;
  const [mode, setMode] = useState<"optimized" | "direct" | "none">(url ? "optimized" : "none");
  // The very first photo paints as it arrives (it is the page's largest element);
  // later ones fade in over their color panel.
  const [loaded, setLoaded] = useState(first);
  const Icon = CATEGORY_ICONS[story.category];

  // An image that finished before React attached its handlers never fires onLoad.
  const settle = useCallback((el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth > 0) setLoaded(true);
  }, []);

  let optimized: ReturnType<typeof getImageProps>["props"] | null = null;
  if (url && mode === "optimized") {
    try {
      optimized = getImageProps({
        src: url,
        alt: story.image.alt,
        fill: true,
        sizes: PHOTO_SIZES,
        quality: 70,
        loading: eager ? "eager" : "lazy",
      }).props;
    } catch {
      optimized = null; // host not on the allowlist (development throws instead of returning 400)
    }
  }
  const direct = url && (mode === "direct" || (mode === "optimized" && !optimized));

  return (
    <div className="card-media">
      <div className="card-fallback">{mode === "none" && <Icon aria-hidden="true" />}</div>
      {optimized && (
        // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- props come from next/image's getImageProps, alt included
        <img
          {...optimized}
          key="optimized"
          ref={settle}
          className="card-photo"
          data-loaded={loaded ? "" : undefined}
          fetchPriority={first ? "high" : undefined}
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setMode("direct")}
        />
      )}
      {direct && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key="direct"
          ref={settle}
          src={url}
          alt={story.image.alt}
          className="card-photo"
          data-loaded={loaded ? "" : undefined}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setMode("none")}
        />
      )}
    </div>
  );
});

/**
 * Memoized: the feed re-renders whenever the reader moves to another card, and
 * without this all 30 to 50 cards would re-render each time.
 */
export const StoryCard = memo(function StoryCard({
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
  /** first card only: a line of orientation under the card */
  hint?: string;
  onOpen: (story: Story) => void;
}) {
  const headingId = `story-${story.id}`;
  const lead = index === 0;

  return (
    <article
      className={lead ? "snap card card-lead" : "snap card"}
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

      <Photo story={story} eager={eager} first={lead} />

      {/* The first card says where you are. It scrolls away with the card. */}
      {lead && (
        <header className="masthead">
          <span className="masthead-name">
            <Sunrise aria-hidden="true" />
            {APP_NAME}
          </span>
          <Link href="/about" className="masthead-link">
            About
          </Link>
        </header>
      )}

      <div className="card-top">
        <CategoryChip category={story.category} />
        <ProgressCount index={index} total={total} dateLabel={dateLabel} />
      </div>

      <div className="card-body">
        <div className="card-actions">
          {/* Same action as tapping the card, shown so the tap is discoverable.
              Keyboard and screen-reader users already have the card button. */}
          <button
            type="button"
            className="more-btn glass"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => onOpen(story)}
          >
            More
            <ChevronUp aria-hidden="true" />
          </button>
          <ShareButton
            className="icon-btn glass"
            label={`Share: ${story.headline}`}
            title={story.headline}
            path={storyPath(shareDate, story.slug)}
          />
        </div>

        <h2 id={headingId} className="card-headline">
          {story.headline}
        </h2>

        <div className="card-sub">
          {story.stage && <StageTag stage={story.stage} />}
          {/* The facts first: the opening sentence of the summary. */}
          <p className="card-lede">{firstSentence(story.summary)}</p>
        </div>

        <div className="card-foot">
          <span>via {story.source.name}</span>
          <LocationPin location={story.location} />
        </div>

        {hint && <p className="card-hint">{hint}</p>}
      </div>
    </article>
  );
});
