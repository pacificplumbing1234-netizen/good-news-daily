import { useId } from "react";

// Lucide's heart, drawn here rather than imported because the liquid is cut to
// its shape (components elsewhere still use Lucide's own <Heart />).
const HEART =
  "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5";

// The liquid: a wavy top (one wave is 16 wide) and a body deep enough to fill
// the heart. Wider than the heart on both sides, so it can drift as it rises.
const LIQUID = "M-16 0q4-4 8 0t8 0t8 0t8 0t8 0t8 0V28H-16Z";

/**
 * A heart that fills from the bottom, like a glass. The stylesheet decides how
 * full it is and how it gets there ("the liquid heart" in app/globals.css):
 * `.liquid-level` goes up and down, `.liquid-wave` drifts sideways.
 */
export function LiquidHeart() {
  // Only word characters: the id is used inside url(#...).
  const clip = `heart-${useId().replace(/\W/g, "")}`;
  return (
    <svg
      className="liquid-heart"
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <clipPath id={clip}>
        <path d={HEART} />
      </clipPath>
      <g clipPath={`url(#${clip})`} stroke="none">
        <g className="liquid-level">
          <path className="liquid-wave" d={LIQUID} />
        </g>
      </g>
      <path d={HEART} />
    </svg>
  );
}
