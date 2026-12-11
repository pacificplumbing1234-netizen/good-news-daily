"use client";

import { Heart, Settings } from "lucide-react";
import { getImageProps } from "next/image";
import { useState } from "react";
import { CATEGORIES } from "@/lib/categories";
import { useSavedStories, type SavedEntry } from "@/lib/saved";
import type { Story } from "@/lib/types";
import { CATEGORY_ICONS, categoryVars } from "./CategoryChip";
import { SettingsSheet } from "./SettingsSheet";
import { StoryDrawer } from "./StoryDrawer";

/** Half the column on phones, a fixed size on wider screens. */
const THUMB_SIZES = "(min-width: 30rem) 15rem, 50vw";

/**
 * A saved story's photo: a resized copy first, then the publisher's file,
 * then the category color with its icon (the same fallbacks as the cards).
 */
function Thumb({ story }: { story: Story }) {
  const url = story.image.kind !== "none" ? story.image.url : undefined;
  const [mode, setMode] = useState<"optimized" | "direct" | "none">(url ? "optimized" : "none");
  const [loaded, setLoaded] = useState(false);
  const Icon = CATEGORY_ICONS[story.category];

  let optimized: ReturnType<typeof getImageProps>["props"] | null = null;
  if (url && mode === "optimized") {
    try {
      optimized = getImageProps({ src: url, alt: "", fill: true, sizes: THUMB_SIZES, quality: 70 }).props;
    } catch {
      optimized = null; // host not on the allowlist
    }
  }
  const direct = url && (mode === "direct" || (mode === "optimized" && !optimized));

  return (
    <span className="tile-media" aria-hidden="true">
      <span className="tile-fallback">
        <Icon />
      </span>
      {optimized && (
        // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- props from getImageProps; decorative
        <img
          {...optimized}
          loading="lazy"
          draggable={false}
          data-loaded={loaded ? "" : undefined}
          onLoad={() => setLoaded(true)}
          onError={() => setMode("direct")}
        />
      )}
      {direct && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          data-loaded={loaded ? "" : undefined}
          onLoad={() => setLoaded(true)}
          onError={() => setMode("none")}
        />
      )}
    </span>
  );
}

/**
 * The Saved tab: saved stories as a grid of tiles, newest first, like a
 * profile page without the profile. The gear opens Settings.
 */
export function SavedTab() {
  const saved = useSavedStories();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [current, setCurrent] = useState<SavedEntry | null>(null);

  const open = (entry: SavedEntry) => {
    setCurrent(entry);
    setDrawerOpen(true);
  };

  return (
    <section className="tab-page" aria-labelledby="saved-title">
      <header className="tab-head">
        <h1 id="saved-title">Saved</h1>
        <button
          type="button"
          className="icon-btn tab-gear"
          aria-label="Settings"
          onClick={() => setSettingsOpen(true)}
        >
          <Settings aria-hidden="true" />
        </button>
      </header>

      {saved === null ? (
        <div className="tab-loading" aria-busy="true" />
      ) : saved.length === 0 ? (
        <div className="saved-empty">
          <span className="saved-empty-icon" aria-hidden="true">
            <Heart />
          </span>
          <h2>Nothing saved yet</h2>
          <p>Tap the heart on any story and it will wait for you here.</p>
        </div>
      ) : (
        <>
          <p className="tab-sub">
            {saved.length} {saved.length === 1 ? "story" : "stories"}, kept on this phone
          </p>
          <ul className="tile-grid">
            {saved.map((entry) => (
              <li key={entry.story.id}>
                <button
                  type="button"
                  className="tile"
                  style={categoryVars(entry.story.category)}
                  aria-label={`${entry.story.headline}. ${CATEGORIES[entry.story.category].label}, via ${entry.story.source.name}`}
                  onClick={() => open(entry)}
                >
                  <Thumb story={entry.story} />
                  <span className="tile-shade" aria-hidden="true" />
                  <span className="tile-text" aria-hidden="true">
                    <span className="tile-cat">{CATEGORIES[entry.story.category].label}</span>
                    <span className="tile-headline">{entry.story.headline}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <StoryDrawer
        story={current?.story ?? null}
        shareDate={current?.date ?? ""}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
      <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} />
    </section>
  );
}
