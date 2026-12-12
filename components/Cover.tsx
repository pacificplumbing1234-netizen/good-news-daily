"use client";

import { ChevronDown, ChevronUp, Sunrise } from "lucide-react";
import { useCallback, useEffect, useRef, type PointerEvent, type WheelEvent } from "react";
import { APP_NAME } from "@/lib/share";

const LEAVE_MS = 440;
/** A swipe this far up, or a quick flick, lifts the cover away. */
const SWIPE_PX = 70;
const FLICK_PX_PER_MS = 0.35;

/**
 * The welcome tile: what a visitor sees first on the home page, before they
 * have read anything today. Name, one line on what this is, a fresh line on
 * what is in today's edition, and what to do next. It sits over the feed like a curtain and lifts away on a swipe up, a
 * scroll, a tap on the cue, or a key, leaving the first story underneath.
 *
 * Readers who already started today's edition never see it: a line of CSS
 * keyed to the edition date hides it before the first paint (the page-head
 * script in lib/prefs-script.ts marks the page), and the feed removes it.
 */
export function Cover({
  date,
  dateLabel,
  total,
  hello,
  enabled,
  onDone,
}: {
  /** edition date, YYYY-MM-DD */
  date: string;
  /** "Friday, December 11" */
  dateLabel: string;
  total: number;
  /** the day's opening line, naming two or three of its stories (not every edition has one) */
  hello?: string;
  /** false while another tab covers the feed, so keys are left alone */
  enabled: boolean;
  onDone: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number; at: number; dy: number } | null>(null);
  const leaving = useRef(false);

  const leave = useCallback(() => {
    const el = ref.current;
    if (!el || leaving.current) return;
    leaving.current = true;
    el.style.transition = "";
    el.style.transform = "";
    el.setAttribute("data-leaving", "");
    window.setTimeout(onDone, LEAVE_MS);
  }, [onDone]);

  // Computer keyboards: the keys that would move to the next story lift the cover.
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      const onControl = t?.tagName === "BUTTON" || t?.tagName === "A";
      if (e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && !onControl)) {
        e.preventDefault();
        leave();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, leave]);

  // Fingers: the cover follows the swipe, then lifts away or settles back.
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" || leaving.current) return;
    drag.current = { id: e.pointerId, y: e.clientY, at: performance.now(), dy: 0 };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = ref.current;
    if (!d || !el || d.id !== e.pointerId || leaving.current) return;
    const raw = e.clientY - d.y;
    // Pulling down meets resistance instead of a hard stop.
    d.dy = raw > 0 ? raw * 0.18 : raw;
    if (Math.abs(raw) > 4) {
      try {
        el.setPointerCapture(e.pointerId); // keep the swipe even if the finger leaves the tile
      } catch {
        // the pointer is already gone: the move still applies
      }
      el.style.transition = "none";
      el.style.transform = `translateY(${d.dy}px)`;
    }
  };

  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = ref.current;
    if (!d || !el || d.id !== e.pointerId) return;
    drag.current = null;
    if (leaving.current) return;
    const speed = -d.dy / Math.max(1, performance.now() - d.at);
    if (d.dy < -SWIPE_PX || (d.dy < -12 && speed > FLICK_PX_PER_MS)) {
      leave();
    } else {
      el.style.transition = "";
      el.style.transform = "";
    }
  };

  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && e.deltaY > 8) leave();
  };

  return (
    <div
      ref={ref}
      className="cover"
      role="region"
      aria-label={`Welcome to ${APP_NAME}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onWheel={onWheel}
    >
      {/* Hidden before the first paint for readers who already started this edition. */}
      <style>{`html[data-read="${date}"] .cover{display:none}`}</style>

      <div className="cover-body">
        <Sunrise className="cover-mark" aria-hidden="true" />
        <h2>{APP_NAME}</h2>
        <p className="cover-line">Positive stories from around the world, fresh every morning.</p>
        {/* The slogan says what this is. The day's line says why to look today:
            specific things, never adjectives (pipeline/hello.ts). */}
        {hello ? (
          <div className="cover-today">
            <p className="cover-today-label">
              Today <span>· {dateLabel}</span>
            </p>
            <p className="cover-today-line">{hello}</p>
            <p className="cover-meta">{total} stories</p>
          </div>
        ) : (
          <p className="cover-meta">
            {dateLabel} · {total} stories
          </p>
        )}
      </div>

      <button type="button" className="cover-cue" onClick={leave}>
        <span className="cue-touch">
          <ChevronUp aria-hidden="true" />
          Swipe up to start
        </span>
        <span className="cue-desk">
          Scroll or click to start
          <ChevronDown aria-hidden="true" />
        </span>
      </button>
    </div>
  );
}
