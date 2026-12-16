"use client";

import { useState } from "react";

/**
 * An on and off switch. The knob stretches under the finger, squashes as it
 * slides and settles round again. `moved` keeps that for the reader's own taps:
 * a switch that is already on when the page opens just sits there.
 */
export function Switch({
  checked,
  onChange,
  labelledBy,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  labelledBy: string;
}) {
  const [moved, setMoved] = useState(false);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      className="switch"
      data-on={checked ? "" : undefined}
      data-moved={moved ? "" : undefined}
      onClick={() => {
        setMoved(true);
        onChange(!checked);
      }}
    >
      <i aria-hidden="true" />
    </button>
  );
}
