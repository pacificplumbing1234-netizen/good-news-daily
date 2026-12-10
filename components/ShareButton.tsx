"use client";

import { Share } from "lucide-react";
import type { ReactNode } from "react";
import { shareLink } from "@/lib/share";

export function ShareButton({
  title,
  text,
  path,
  label,
  className,
  children,
}: {
  title: string;
  text?: string;
  path: string;
  /** accessible name, for icon-only buttons */
  label: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={className}
      aria-label={children ? undefined : label}
      onClick={() => void shareLink({ title, text, path })}
    >
      <Share aria-hidden="true" />
      {children}
    </button>
  );
}
