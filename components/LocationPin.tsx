import { Globe, MapPin } from "lucide-react";
import type { Story } from "@/lib/types";

export function LocationPin({ location }: { location: Story["location"] }) {
  if (!location.isGlobal && !location.label) return null;
  const Icon = location.isGlobal ? Globe : MapPin;
  return (
    <span className="pin">
      <Icon aria-hidden="true" />
      <span>{location.isGlobal ? "Global" : location.label}</span>
    </span>
  );
}
