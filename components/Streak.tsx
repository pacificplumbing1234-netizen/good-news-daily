"use client";

import { useId } from "react";

// One flame for the whole app. Every place a flame appears draws these two shapes,
// so the tab bar, the hero, the week's circles, the recap and the milestones match.
const FLAME = "M12 1.75c.62 3.18 2.45 5 4.2 6.84C17.93 10.42 19.25 12.4 19.25 15.1a7.25 7.25 0 1 1-14.5 0c0-2.4 1.04-4.15 2.5-5.6.3 1.56 1.14 2.7 2.38 3.32C9.3 9.36 10.36 5.12 12 1.75z";
const FLAME_CORE =
  "M12.1 12.1c.32 1.56 1.25 2.5 2.08 3.43.63.72 1.07 1.46 1.07 2.5a3.25 3.25 0 1 1-6.5 0c0-1.26.63-2.2 1.48-2.94.2.74.62 1.26 1.25 1.57-.2-1.66.1-3.32.62-4.56z";

/**
 * The streak flame: warm orange to gold with a pale core when lit, a quiet
 * single-color shape when today is not counted yet. Colors come from the
 * palette (app/globals.css), set as styles because an SVG attribute cannot read one.
 */
export function FlameIcon({ lit, className }: { lit: boolean; className?: string }) {
  // usable inside url(#...): React's ids contain punctuation
  const id = `flame${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} data-lit={lit ? "" : undefined}>
      <defs>
        <linearGradient id={`${id}-o`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--color-flame-hi)" }} />
          <stop offset="1" style={{ stopColor: "var(--color-flame-deep)" }} />
        </linearGradient>
        <linearGradient id={`${id}-i`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6d6" />
          <stop offset="1" style={{ stopColor: "var(--color-sun)" }} />
        </linearGradient>
      </defs>
      <path fill={lit ? `url(#${id}-o)` : "currentColor"} d={FLAME} />
      <path fill={lit ? `url(#${id}-i)` : "var(--flame-core, rgb(var(--rgb-ink) / 0.55))"} d={FLAME_CORE} />
    </svg>
  );
}

/**
 * The same flame in one color, for a coin or a chip that cannot take the gradient.
 * Solid: the core is cut out, so the surface underneath shows through it.
 * Line: the outline alone, drawn like the Lucide icons it sits beside (the milestones).
 */
export function FlameMark({ line = false, className }: { line?: boolean; className?: string }) {
  return line ? (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
    >
      <path d={FLAME} />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor" fillRule="evenodd" stroke="none">
      <path d={FLAME + FLAME_CORE} />
    </svg>
  );
}

/** For lists of icons that expect a component with no props. */
export function FlameLine() {
  return <FlameMark line />;
}
