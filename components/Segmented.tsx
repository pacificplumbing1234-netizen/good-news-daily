import type { CSSProperties } from "react";

/**
 * Two or three choices in a pill, one of them lit: Week / Month on the Streak
 * tab, the picture style in the share sheet. The light glides to the choice
 * that was tapped.
 *
 * The lit look is a second copy of the words, dark on cream, cut down to the
 * chosen one. Moving the cut moves the light and recolors each letter exactly
 * as it passes, which two fading colors cannot do.
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** what is being chosen, for screen readers */
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  const at = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const share = 100 / options.length;
  return (
    <div
      className={className ? `seg ${className}` : "seg"}
      role="radiogroup"
      aria-label={label}
      style={
        {
          "--seg-left": `${at * share}%`,
          "--seg-right": `${(options.length - 1 - at) * share}%`,
        } as CSSProperties
      }
    >
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
      <span className="seg-lit" aria-hidden="true">
        {options.map((o) => (
          <span key={o.value}>{o.label}</span>
        ))}
      </span>
    </div>
  );
}
