"use client";

import { ChevronRight, Heart, Search } from "lucide-react";
import Link from "next/link";
import { getImageProps } from "next/image";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { CATEGORIES } from "@/lib/categories";
import { photoLoader } from "@/lib/photo";
import { usePrefs } from "@/lib/prefs";
import { refreshSaved, useSavedStories } from "@/lib/saved";
import { CATEGORY_IDS, type Story } from "@/lib/types";
import { useTabs } from "./AppShell";
import { CATEGORY_ICONS, categoryVars } from "./CategoryChip";
import { ProfileHeader } from "./Profile";
import { SettingsPanel } from "./SettingsPanel";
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
      optimized = getImageProps({
        src: url,
        alt: "",
        fill: true,
        sizes: THUMB_SIZES,
        quality: 70,
        loader: photoLoader(url),
      }).props;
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

type View = "saved" | "settings";

const VIEWS: { id: View; label: string }[] = [
  { id: "saved", label: "Saved" },
  { id: "settings", label: "Settings" },
];

/** A story as a photo tile: category and headline over the picture. */
function Tile({ story, onOpen }: { story: Story; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="tile"
      style={categoryVars(story.category)}
      aria-label={`${story.headline}. ${CATEGORIES[story.category].label}, via ${story.source.name}`}
      onClick={onOpen}
    >
      <Thumb story={story} />
      <span className="tile-shade" aria-hidden="true" />
      <span className="tile-text" aria-hidden="true">
        <span className="tile-cat">{CATEGORIES[story.category].label}</span>
        <span className="tile-headline">{story.headline}</span>
      </span>
    </button>
  );
}

/**
 * The reader's settings at a glance, on the Saved view: which story types are
 * on (a lit circle each) and the daily goal. Tapping it opens the Settings view.
 */
function FeedCard({ onChange }: { onChange: () => void }) {
  const prefs = usePrefs();
  const hidden = new Set<string>(prefs.hidden);
  const total = CATEGORY_IDS.length;
  const on = total - hidden.size;
  const types = on === total ? `All ${total} story types` : `${on} of ${total} story types`;

  return (
    <button
      type="button"
      className="feed-card"
      aria-label={`Your feed: ${types}, goal ${prefs.goal} stories a day. Change in Settings`}
      onClick={onChange}
    >
      <span className="feed-card-head" aria-hidden="true">
        <span>Your feed</span>
        <span className="feed-card-change">
          Change
          <ChevronRight />
        </span>
      </span>
      <span className="feed-dots" aria-hidden="true">
        {CATEGORY_IDS.map((id) => {
          const Icon = CATEGORY_ICONS[id];
          return (
            <span
              key={id}
              className="feed-dot"
              style={categoryVars(id)}
              data-on={hidden.has(id) ? undefined : ""}
            >
              <Icon />
            </span>
          );
        })}
      </span>
      <span className="feed-card-sum" aria-hidden="true">
        {types} · Goal: {prefs.goal} a day
      </span>
    </button>
  );
}

/**
 * The Saved tab, in two views named side by side at the top. Saved: the
 * reader's settings at a glance, then their stories as a grid of tiles, two to
 * a row, newest first, like a profile page without the profile. Settings: story types, daily goal, earlier
 * editions and About, right on the page.
 */
export function SavedTab() {
  const saved = useSavedStories();
  const tabs = useTabs();
  const [view, setView] = useState<View>("saved");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [current, setCurrent] = useState<{ story: Story; date: string } | null>(null);
  const tabRefs = useRef<Partial<Record<View, HTMLButtonElement | null>>>({});
  const lineRef = useRef<HTMLSpanElement>(null);

  // One line under both words, cut to the width of the chosen one, so it glides
  // across when the view changes. The words' widths are measured (they differ,
  // and change when the font arrives). It is placed without gliding the first time.
  useLayoutEffect(() => {
    const line = lineRef.current;
    const word = tabRefs.current[view];
    if (!line || !word) return;
    const place = () => {
      const left = word.offsetLeft;
      const right = line.offsetWidth - left - word.offsetWidth;
      line.style.clipPath = `inset(0 ${right}px 0 ${left}px round 2px)`;
    };
    place();
    const ready = requestAnimationFrame(() => line.setAttribute("data-ready", ""));
    const watch = new ResizeObserver(place);
    watch.observe(word);
    watch.observe(line);
    return () => {
      cancelAnimationFrame(ready);
      watch.disconnect();
    };
  }, [view]);

  // Saved copies gain what their editions have gained since (a longer summary).
  useEffect(() => {
    void refreshSaved();
  }, []);

  const open = (story: Story, date: string) => {
    setCurrent({ story, date });
    setDrawerOpen(true);
  };

  // Left and right arrows move between the two views, as tabs do.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next: View = view === "saved" ? "settings" : "saved";
    setView(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <section className="tab-page" aria-labelledby="saved-title">
      <header className="tab-head">
        <h1 id="saved-title" className="sr-only">
          Saved stories and settings
        </h1>
        <div className="view-tabs" role="tablist" aria-labelledby="saved-title" onKeyDown={onKeyDown}>
          {VIEWS.map((v) => (
            <button
              key={v.id}
              ref={(el) => {
                tabRefs.current[v.id] = el;
              }}
              type="button"
              role="tab"
              id={`view-tab-${v.id}`}
              aria-selected={view === v.id}
              aria-controls={`view-panel-${v.id}`}
              tabIndex={view === v.id ? 0 : -1}
              data-on={view === v.id ? "" : undefined}
              onClick={() => setView(v.id)}
            >
              {v.label}
            </button>
          ))}
          <span ref={lineRef} className="view-line" aria-hidden="true" />
        </div>
        {/* Every past story, searchable (app/editions/page.tsx). */}
        <Link href="/editions" className="icon-btn head-search" aria-label="Search past stories">
          <Search aria-hidden="true" />
        </Link>
      </header>

      {/* A welcome by name, or one short invitation (only when profiles are on). */}
      {view === "saved" && <ProfileHeader saved={saved?.length ?? 0} />}

      <div
        key={view}
        className="view-panel"
        role="tabpanel"
        id={`view-panel-${view}`}
        aria-labelledby={`view-tab-${view}`}
      >
        {view === "settings" ? (
          <SettingsPanel heading="h2" />
        ) : saved === null ? (
          <div className="tab-loading" aria-busy="true" />
        ) : saved.length === 0 ? (
          <>
            <FeedCard onChange={() => setView("settings")} />
            <div className="saved-empty">
              <span className="saved-empty-icon" aria-hidden="true">
                <Heart />
              </span>
              <h2>Nothing saved yet</h2>
              <p>Tap the heart on any story, or double-tap the story itself, and it will wait for you here.</p>
              {tabs && (
                <button type="button" className="btn btn-quiet btn-small" onClick={() => tabs.setTab("stories")}>
                  Read today&rsquo;s stories
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <FeedCard onChange={() => setView("settings")} />
            <p className="tab-sub tab-sub-gap">
              {saved.length} {saved.length === 1 ? "story" : "stories"}, kept on this phone
            </p>
            <ul className="tile-grid">
              {saved.map((entry) => (
                <li key={entry.story.id}>
                  <Tile story={entry.story} onOpen={() => open(entry.story, entry.date)} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <StoryDrawer
        story={current?.story ?? null}
        shareDate={current?.date ?? ""}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </section>
  );
}
