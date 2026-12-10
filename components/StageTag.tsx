import { STAGE_LABELS } from "@/lib/categories";
import type { Stage } from "@/lib/types";

/** Evidence stage. Every card that has one shows it, so a mouse study never reads as a cure. */
export function StageTag({ stage }: { stage: Stage }) {
  return <span className="stage">{STAGE_LABELS[stage]}</span>;
}
