import {
  BookOpen,
  Brain,
  Droplets,
  FlaskConical,
  HandHeart,
  HeartPulse,
  Leaf,
  PawPrint,
  Sun,
  TrendingUp,
  Users,
  Venus,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties } from "react";
import { CATEGORIES } from "@/lib/categories";
import type { CategoryId } from "@/lib/types";

export const CATEGORY_ICONS: Record<CategoryId, LucideIcon> = {
  health: HeartPulse,
  science: FlaskConical,
  planet: Leaf,
  energy: Sun,
  progress: TrendingUp,
  community: Users,
  wellbeing: Brain,
  kindness: HandHeart,
  animals: PawPrint,
  learning: BookOpen,
  women: Venus,
  poverty: Droplets,
};

/** CSS custom properties that tint a subtree in a category's color. */
export function categoryVars(category: CategoryId): CSSProperties {
  const meta = CATEGORIES[category];
  return { "--accent": meta.accent, "--deep": meta.deep } as CSSProperties;
}

export function CategoryChip({ category }: { category: CategoryId }) {
  const Icon = CATEGORY_ICONS[category];
  return (
    <span className="chip" style={categoryVars(category)}>
      <Icon aria-hidden="true" />
      {CATEGORIES[category].label}
    </span>
  );
}
