"use client";

import { getImageProps } from "next/image";
import { useCallback, useState } from "react";
import { photoLoader } from "@/lib/photo";
import type { Story } from "@/lib/types";
import { PHOTO_SIZES } from "./StoryCard";

/**
 * The resized photo a story's own card uses, or null (no photo, or its host is
 * not allowed). The same sizes as the card, so it is the same file, not a second one.
 */
export function photoProps(story: Story) {
  const url = story.image.kind !== "none" ? story.image.url : undefined;
  if (!url) return null;
  try {
    return getImageProps({
      src: url,
      alt: story.image.alt,
      fill: true,
      sizes: PHOTO_SIZES,
      quality: 70,
      loader: photoLoader(url),
    }).props;
  } catch {
    return null; // host not on the allowlist (development throws)
  }
}

/**
 * A story's photo in a wide frame: the story sheet's top and the story in
 * Today's number. The same fallbacks as a card: the resized copy, then the
 * publisher's file, then nothing at all (the frame goes too, and the words
 * stand on their own). With `onOpen` the frame is also a tap target for a
 * finger; the real control is a button nearby, so it is hidden from keyboards
 * and screen readers.
 *
 * Give it a `key` of the story's id where one instance shows different stories
 * (the sheet), so a new story starts from the resized copy again.
 */
export function StoryPhoto({
  story,
  className,
  onOpen,
}: {
  story: Story;
  className: string;
  onOpen?: () => void;
}) {
  const url = story.image.kind !== "none" ? story.image.url : undefined;
  const optimized = photoProps(story);
  const [mode, setMode] = useState<"optimized" | "direct" | "none">(url ? (optimized ? "optimized" : "direct") : "none");
  const [loaded, setLoaded] = useState(false);
  // A photo that was fetched ahead of time is complete before React attaches onLoad.
  const arrived = useCallback((el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth > 0) setLoaded(true);
  }, []);
  if (mode === "none" || !url) return null;

  const img =
    mode === "optimized" && optimized ? (
      // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- props come from next/image's getImageProps, alt included
      <img
        {...optimized}
        ref={arrived}
        data-loaded={loaded ? "" : undefined}
        draggable={false}
        onLoad={() => setLoaded(true)}
        onError={() => setMode("direct")}
      />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        ref={arrived}
        src={url}
        alt={story.image.alt}
        decoding="async"
        referrerPolicy="no-referrer"
        data-loaded={loaded ? "" : undefined}
        draggable={false}
        onLoad={() => setLoaded(true)}
        onError={() => setMode("none")}
      />
    );

  return onOpen ? (
    <button type="button" className={`story-photo ${className}`} tabIndex={-1} aria-hidden="true" onClick={onOpen}>
      {img}
    </button>
  ) : (
    <div className={`story-photo ${className}`}>{img}</div>
  );
}
