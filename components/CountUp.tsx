"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * A number that counts up from zero when its moment comes (a recap screen
 * coming on, the end screen being reached, a sheet opening). Used only for
 * rare, earned moments: a number someone reads every day should just be there.
 *
 * The real number is in the page from the start, for screen readers and for
 * anyone who asks for less motion (they see it at once).
 */
export function CountUp({
  to,
  active = true,
  delay = 380,
}: {
  to: number;
  /** false until the moment comes; the number shows in full while waiting */
  active?: boolean;
  /** milliseconds to wait before counting, so it can follow other things arriving */
  delay?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  // Before paint, so the full number never flashes ahead of the count.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!active || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.textContent = String(to);
      return;
    }
    // Bigger numbers take a little longer, within a second and a half.
    const length = Math.min(1500, 700 + to * 12);
    const from = performance.now() + delay;
    let frame = 0;
    el.textContent = "0";
    const tick = (now: number) => {
      const p = Math.max(0, Math.min(1, (now - from) / length));
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 3)))); // ease-out
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, active, delay]);

  return (
    <>
      <span ref={ref} aria-hidden="true">
        {to}
      </span>
      <span className="sr-only">{to}</span>
    </>
  );
}
