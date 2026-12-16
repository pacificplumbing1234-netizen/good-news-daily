"use client";

import { ArrowUpRight, Sunrise } from "lucide-react";
import { getImageProps } from "next/image";
import { isStock, photoLoader } from "@/lib/photo";
import Link from "next/link";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { toast } from "sonner";
import { buzz } from "@/lib/buzz";
import { STAGE_LABELS } from "@/lib/categories";
import { firstSentence, formatPublishedShort } from "@/lib/format";
import { isSaved, toggleSaved } from "@/lib/saved";
import { APP_NAME } from "@/lib/share";
import type { Story } from "@/lib/types";
import { useTabs } from "./AppShell";
import { CATEGORY_ICONS, CategoryChip, categoryVars } from "./CategoryChip";
import { LocationPin } from "./LocationPin";
import { MasterVote } from "./MasterVote";
import { StockCredit } from "./StockCredit";
import { ThemeButton } from "./Theme";
import { ProgressCount } from "./ProgressCount";
import { LiquidHeart } from "./LiquidHeart";
import { SaveButton } from "./SaveButton";
import { ShareStory } from "./ShareStory";
import { StageTag } from "./StageTag";

/**
 * A second tap this soon after the first, and this close to it, is a double
 * tap: it saves the story. A lone tap opens the card once this has passed.
 */
const DOUBLE_TAP_MS = 240;
const DOUBLE_TAP_PX = 48;

type Burst = { key: number; x: number; y: number; tilt: number };

/**
 * The card column is at most 30rem wide; on phones the photo spans the screen.
 * Today's number shows its story's photo with the same sizes, so it is the same
 * resized file as the story's own card uses, not a second one.
 */
export const PHOTO_SIZES = "(min-width: 30rem) 30rem, 100vw";

/**
 * The resized photo a card will ask for on this screen (the same address the
 * browser picks from the card's own list), or null when the story has no photo
 * or its host is not allowed. Used to save the day's photos ahead of time for
 * readers on the home-screen app (see the offline worker, public/sw.js).
 */
export function photoUrl(story: Story): string | null {
  const url = story.image.kind !== "none" ? story.image.url : undefined;
  if (!url) return null;
  try {
    const { srcSet } = getImageProps({
      src: url,
      alt: "",
      fill: true,
      sizes: PHOTO_SIZES,
      quality: 70,
      loader: photoLoader(url),
    }).props;
    const choices = (srcSet ?? "")
      .split(",")
      .map((part) => {
        const [address, width] = part.trim().split(/\s+/);
        return { address, width: parseInt(width ?? "", 10) };
      })
      .filter((c) => c.address && c.width > 0)
      .sort((a, b) => a.width - b.width);
    // The card is as wide as the screen, up to 30rem, times the screen's density.
    const need = Math.min(window.innerWidth, 480) * (window.devicePixelRatio || 1);
    const pick = choices.find((c) => c.width >= need) ?? choices[choices.length - 1];
    return pick ? new URL(pick.address, window.location.origin).href : null;
  } catch {
    return null;
  }
}

type Fit = "contain" | "cover";

/**
 * A card's photo frame is tall. A tall (portrait) photo fills it. Anything
 * squarer or wider is shown whole, over a blurred copy of itself, instead of
 * having its sides cropped away.
 */
function fitFor(width: number | undefined, height: number | undefined, fallback: Fit): Fit {
  if (!width || !height) return fallback;
  return width / height <= 0.8 ? "cover" : "contain";
}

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
  // Publisher photos are nearly always wide; stock photos are requested tall.
  const [fit, setFit] = useState<Fit>(() =>
    fitFor(story.image.width, story.image.height, isStock(story.image) ? "cover" : "contain"),
  );
  const Icon = CATEGORY_ICONS[story.category];

  // Called when the photo is in: reveal it, and correct the fit from its real shape.
  const arrived = useCallback((el: HTMLImageElement | null) => {
    if (!el?.complete || el.naturalWidth === 0) return;
    setLoaded(true);
    setFit((current) => fitFor(el.naturalWidth, el.naturalHeight, current));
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
        loader: photoLoader(url),
      }).props;
    } catch {
      optimized = null; // host not on the allowlist (development throws instead of returning 400)
    }
  }
  const direct = url && (mode === "direct" || (mode === "optimized" && !optimized));
  const shown = loaded ? "" : undefined;

  return (
    <div className="card-media" data-fit={mode === "none" ? undefined : fit}>
      <div className="card-fallback">{mode === "none" && <Icon aria-hidden="true" />}</div>

      {optimized && (
        <>
          {/* The same file, blurred and dimmed, fills the frame behind a whole photo. */}
          {fit === "contain" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              {...optimized}
              key="optimized-backdrop"
              alt=""
              aria-hidden="true"
              className="card-photo card-photo-backdrop"
              data-loaded={shown}
              draggable={false}
            />
          )}
          {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- props come from next/image's getImageProps, alt included */}
          <img
            {...optimized}
            key="optimized"
            ref={arrived}
            className="card-photo"
            data-loaded={shown}
            fetchPriority={first ? "high" : undefined}
            draggable={false}
            onLoad={(e) => arrived(e.currentTarget)}
            onError={() => setMode("direct")}
          />
        </>
      )}

      {direct && (
        <>
          {fit === "contain" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key="direct-backdrop"
              src={url}
              alt=""
              aria-hidden="true"
              className="card-photo card-photo-backdrop"
              data-loaded={shown}
              loading={eager ? "eager" : "lazy"}
              decoding="async"
              referrerPolicy="no-referrer"
              draggable={false}
            />
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key="direct"
            ref={arrived}
            src={url}
            alt={story.image.alt}
            className="card-photo"
            data-loaded={shown}
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={false}
            onLoad={(e) => arrived(e.currentTarget)}
            onError={() => setMode("none")}
          />
        </>
      )}
    </div>
  );
});

/** A pull down on the open card's handle this far closes it. */
const PULL_TO_CLOSE_PX = 28;
/** Where a wide photo sits in its tall frame (object-position in globals.css). */
const PHOTO_SITS_AT = 0.4;
/**
 * A wide photo grows to fill the strip, but only this far: past it too much of
 * the picture is lost, and the blurred bands above and below are the better look.
 */
const MAX_ZOOM = 1.3;

/**
 * What the card shows before it is opened. A story with a longer summary shows
 * its two opening sentences; one that only has those two shows the first, so
 * that opening the card always gives the reader something more.
 */
function previewOf(story: Story): string {
  return story.more ? story.summary : firstSentence(story.summary);
}

/**
 * The opened card: the photo stays as a strip along the top and this panel
 * comes up over the rest, with the whole summary and the way to the source.
 * Built the first time a card is opened, never for cards that are only passed.
 */
function OpenPanel({
  story,
  shareDate,
  open,
  id,
  panelRef,
  onClose,
}: {
  story: Story;
  shareDate: string;
  open: boolean;
  id: string;
  panelRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
}) {
  const pullFrom = useRef<number | null>(null);
  const onPull = (e: PointerEvent<HTMLButtonElement>) => {
    if (pullFrom.current !== null && e.clientY - pullFrom.current > PULL_TO_CLOSE_PX) {
      pullFrom.current = null;
      onClose();
    }
  };
  // A publisher's own photo credit, when it is someone other than the source.
  const photoCredit =
    story.image.kind === "publisher" && story.image.credit
      ? story.image.credit.replace(/^Photo:\s*/, "").trim()
      : "";
  const otherPhoto = photoCredit && photoCredit.toLowerCase() !== story.source.name.toLowerCase();
  const place = story.location.isGlobal ? "Global" : story.location.label;
  const published = formatPublishedShort(story.publishedAt);

  return (
    <div ref={panelRef} id={id} className="card-open" role="group" aria-label="The whole summary" inert={!open}>
      <button
        type="button"
        className="open-handle"
        aria-label="Close the summary"
        onClick={onClose}
        onPointerDown={(e) => {
          pullFrom.current = e.clientY;
        }}
        onPointerMove={onPull}
        onPointerUp={() => {
          pullFrom.current = null;
        }}
        onPointerCancel={() => {
          pullFrom.current = null;
        }}
      >
        <span aria-hidden="true" />
      </button>

      <div className="open-scroll">
        {/* The article is already named by its headline; this copy is for the eye. */}
        <p className="open-headline" aria-hidden="true">
          {story.headline}
        </p>
        {/* The owner's vote, under the headline so it is in view the moment the card opens.
            Only on the master phone (components/MasterVote.tsx). */}
        <MasterVote story={story} date={shareDate} />
        <p className="open-text">{story.summary}</p>
        {story.more && <p className="open-text">{story.more}</p>}
        {/* A short story keeps its one line on why it matters; a long one has said it. */}
        {!story.more && story.whyItMatters && (
          <p className="open-why">
            <strong>Why it matters</strong>
            {story.whyItMatters}
          </p>
        )}
        <p className="open-meta">
          <a href={story.source.url} target="_blank" rel="noopener noreferrer">
            {story.source.name}
          </a>
          {published && <span>{published}</span>}
          {story.stage && <span>{STAGE_LABELS[story.stage]}</span>}
          {place && <span>{place}</span>}
          {otherPhoto && <span>Photo: {photoCredit}</span>}
          {isStock(story.image) && story.image.credit && (
            <span>
              Stock photo by <StockCredit image={story.image} />, not from the story
            </span>
          )}
        </p>
      </div>

      <div className="open-actions">
        <a className="btn btn-primary" href={story.source.url} target="_blank" rel="noopener noreferrer">
          <span>Read the full story</span>
          <ArrowUpRight aria-hidden="true" />
        </a>
        <SaveButton story={story} date={shareDate} className="icon-btn open-icon" />
        <ShareStory story={story} date={shareDate} className="icon-btn open-icon" />
      </div>
    </div>
  );
}

/**
 * Memoized: the feed re-renders whenever the reader moves to another card, and
 * without this every card would re-render each time.
 */
export const StoryCard = memo(function StoryCard({
  story,
  index,
  snap,
  total,
  dateLabel,
  shareDate,
  eager,
  live,
  hint,
  open = false,
  onOpen,
  onList,
}: {
  story: Story;
  /** which story this is, counting from 0 (shown as "3 / 32") */
  index: number;
  /** position in the feed, which also holds end screens; defaults to `index` */
  snap?: number;
  total: number;
  /** shown on the counter when the story is not simply today's */
  dateLabel?: string;
  /** edition date this story belongs to (for its share link) */
  shareDate: string;
  /** load the photo now instead of lazily (the current card and the next two) */
  eager: boolean;
  /**
   * Build the whole card. Cards far below the reader start as a light shell
   * (button, color panel, headline) so the page opens quickly; the shell still
   * gives keyboard and screen-reader users every headline.
   */
  live: boolean;
  /** first card only: a line of orientation under the card */
  hint?: string;
  /** the card is opened: the whole summary shows in place, under a strip of the photo */
  open?: boolean;
  /** open this card, or close it if it is the open one */
  onOpen: (story: Story) => void;
  /** the "6 / 32" counter was tapped: show the list of stories */
  onList?: () => void;
}) {
  const headingId = `story-${story.id}`;
  const panelId = `open-${story.id}`;
  const lead = index === 0;
  const tabs = useTabs();
  const cardRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // The panel is built the first time the card is opened and then kept, so it
  // can slide away again.
  const [built, setBuilt] = useState(open);
  if (open && !built) setBuilt(true);
  const shown = open && live;

  // Opening leaves a strip of the photo above the panel. The photo is moved
  // (never re-laid out) so that its middle sits in the strip, and a wide photo
  // is enlarged just enough to fill it. Worked out here because it depends on
  // the photo's real shape and the size of this screen.
  useLayoutEffect(() => {
    if (!shown) return;
    const place = () => {
      const card = cardRef.current;
      const panel = panelRef.current;
      const media = card?.querySelector<HTMLElement>(".card-media");
      if (!card || !panel || !media) return;
      const frameW = media.clientWidth;
      const frameH = media.clientHeight;
      const strip = panel.offsetTop;
      if (frameW === 0 || frameH === 0 || strip === 0) return;
      const under = card.querySelector<HTMLElement>(".masthead")?.offsetHeight ?? 0; // first card only
      const img = media.querySelector<HTMLImageElement>(".card-photo:not(.card-photo-backdrop)");
      let middle = frameH / 2;
      let zoom = 1;
      if (img && img.naturalWidth > 0 && media.dataset.fit === "contain") {
        const shape = img.naturalWidth / img.naturalHeight;
        const h = Math.min(frameH, frameW / shape);
        const w = h * shape;
        middle = PHOTO_SITS_AT * (frameH - h) + h / 2;
        zoom = Math.min(MAX_ZOOM, Math.max(1, frameW / w, (strip - under) / h));
      }
      card.style.setProperty("--open-shift", `${Math.round((under + strip) / 2 - middle)}px`);
      card.style.setProperty("--open-zoom", zoom.toFixed(3));
      card.style.setProperty("--open-origin", `${Math.round(middle)}px`);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [shown]);

  // One tap opens the card; two quick taps save the story and a heart
  // bursts where the finger landed (it never unsaves, as on Instagram).
  const openTimer = useRef<number | undefined>(undefined);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  const burstKey = useRef(0);
  const [bursts, setBursts] = useState<Burst[]>([]);
  useEffect(() => () => window.clearTimeout(openTimer.current), []);

  const onTap = (e: MouseEvent<HTMLButtonElement>) => {
    // Keyboards and screen readers (no pointer position): open at once.
    if (e.detail === 0) return onOpen(story);
    const prev = lastTap.current;
    lastTap.current = { at: e.timeStamp, x: e.clientX, y: e.clientY };
    const double =
      prev !== null &&
      e.timeStamp - prev.at < DOUBLE_TAP_MS &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < DOUBLE_TAP_PX;
    window.clearTimeout(openTimer.current);
    if (!double) {
      openTimer.current = window.setTimeout(() => onOpen(story), DOUBLE_TAP_MS);
      return;
    }
    const box = e.currentTarget.getBoundingClientRect();
    burstKey.current += 1;
    const burst: Burst = {
      key: burstKey.current,
      x: e.clientX - box.left,
      y: e.clientY - box.top,
      tilt: Math.round(Math.random() * 36 - 18),
    };
    setBursts((list) => [...list.slice(-3), burst]);
    if (isSaved(story.id)) return;
    toggleSaved(story, shareDate);
    buzz(8);
    toast("Saved", {
      id: "saved",
      action:
        tabs && tabs.tab !== "saved" ? { label: "View", onClick: () => tabs.setTab("saved") } : undefined,
    });
  };

  return (
    <article
      ref={cardRef}
      className={lead ? "snap card card-lead" : "snap card"}
      data-snap={snap ?? index}
      data-story={story.id}
      data-open={shown ? "" : undefined}
      aria-labelledby={headingId}
      style={categoryVars(story.category)}
    >
      <button
        type="button"
        className="card-hit"
        aria-label={`${shown ? "Close the summary" : "Read the summary"}: ${story.headline}`}
        aria-expanded={shown}
        aria-controls={built ? panelId : undefined}
        onClick={onTap}
      />

      {bursts.map((b) => (
        <span
          key={b.key}
          className="heart-burst"
          aria-hidden="true"
          style={{ left: b.x, top: b.y, "--tilt": `${b.tilt}deg` } as CSSProperties}
          onAnimationEnd={(e) => {
            // The liquid inside finishes first; the heart goes when its own flight ends.
            if (e.target === e.currentTarget) setBursts((list) => list.filter((x) => x.key !== b.key));
          }}
        >
          <LiquidHeart />
        </span>
      ))}

      {live ? (
        <Photo story={story} eager={eager} first={lead} />
      ) : (
        <div className="card-media">
          <div className="card-fallback" />
        </div>
      )}

      {/* The first card says where you are. It scrolls away with the card. */}
      {lead && (
        <header className="masthead">
          <span className="masthead-name">
            <Sunrise aria-hidden="true" />
            {APP_NAME}
          </span>
          <span className="masthead-side">
            <ThemeButton />
            <Link href="/about" className="masthead-link">
              About
            </Link>
          </span>
        </header>
      )}

      {live && (
        <div className="card-top">
          <CategoryChip category={story.category} />
          <ProgressCount index={index} total={total} dateLabel={dateLabel} onOpen={onList} />
        </div>
      )}

      {/* The card's face. It steps back while the card is open. */}
      <div className="card-body" inert={shown}>
        <h2 id={headingId} className="card-headline">
          {story.headline}
        </h2>

        {live && (
          <>
            <div className="card-sub">
              {story.stage && <StageTag stage={story.stage} />}
              {/* The facts first: the opening of the summary. */}
              <p className="card-lede" data-long={story.more ? "" : undefined}>
                {previewOf(story)}
              </p>
            </div>

            {/* Credit on the left; Read more, Save and Share on the right, low on the card. */}
            <div className="card-foot">
              <div className="card-credit">
                <span>via {story.source.name}</span>
                <LocationPin location={story.location} />
              </div>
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
                  Read more
                </button>
                <SaveButton story={story} date={shareDate} className="icon-btn glass" />
                <ShareStory story={story} date={shareDate} className="icon-btn glass" />
              </div>
            </div>
          </>
        )}

        {hint && <p className="card-hint">{hint}</p>}
      </div>

      {built && live && (
        <OpenPanel
          story={story}
          shareDate={shareDate}
          open={shown}
          id={panelId}
          panelRef={panelRef}
          onClose={() => onOpen(story)}
        />
      )}
    </article>
  );
});
