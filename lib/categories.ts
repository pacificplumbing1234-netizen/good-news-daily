import type { CategoryId, Stage } from "./types";

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  /** Bright accent. Dark ink text on it and the accent itself on the ink background both pass WCAG AA. */
  accent: string;
  /** Deeper tone of the same hue, for gradients behind light text. */
  deep: string;
  blurb: string;
}

// Accents are tuned as a set: similar lightness so no category shouts, hues
// spread so neighbors in the feed read as different at a glance.
export const CATEGORIES: Record<CategoryId, CategoryMeta> = {
  health: {
    id: "health",
    label: "Health",
    accent: "#ff8f78",
    deep: "#7a2a1c",
    blurb: "Treatments, trials, approvals, public health wins, disease declines",
  },
  science: {
    id: "science",
    label: "Discovery",
    accent: "#b9a2ff",
    deep: "#3f2b86",
    blurb: "Research findings, space, new tools and knowledge",
  },
  planet: {
    id: "planet",
    label: "Planet",
    accent: "#7fd88f",
    deep: "#1d5a2c",
    blurb: "Species recovery, restoration, protected areas, cleaner rivers and air",
  },
  energy: {
    id: "energy",
    label: "Clean Energy",
    accent: "#ffc64d",
    deep: "#7a5200",
    blurb: "Renewables deployed, records, climate solutions at scale",
  },
  progress: {
    id: "progress",
    label: "Human Progress",
    accent: "#82b8ff",
    deep: "#1d4480",
    blurb: "Education, poverty, rights, access, safety",
  },
  community: {
    id: "community",
    label: "Community",
    accent: "#ffa257",
    deep: "#7c3d0a",
    blurb: "Cities and neighborhoods solving problems, local wins",
  },
  wellbeing: {
    id: "wellbeing",
    label: "Wellbeing",
    accent: "#62d6c6",
    deep: "#0f5a50",
    blurb: "Mental health advances with evidence, happiness and connection research",
  },
  kindness: {
    id: "kindness",
    label: "Kindness",
    accent: "#ff9ec4",
    deep: "#80254c",
    blurb: "People doing good with real impact",
  },
  animals: {
    id: "animals",
    label: "Animals",
    accent: "#bfe06b",
    deep: "#44590f",
    blurb: "Species coming back, animal welfare wins, rescues and sanctuaries at scale",
  },
  women: {
    id: "women",
    label: "Women & Girls",
    accent: "#f0d48a",
    deep: "#66500f",
    blurb: "Girls in school, safer births, women's rights, work, and safety",
  },
  poverty: {
    id: "poverty",
    label: "Out of Poverty",
    accent: "#74d4f7",
    deep: "#0e4d63",
    blurb: "Clean water, food, power, homes, and income reaching the people who lacked them",
  },
  learning: {
    id: "learning",
    label: "Learning & Culture",
    accent: "#e6a1f2",
    deep: "#6a2a78",
    blurb: "Schools and literacy, libraries, languages and heritage saved, culture opened up",
  },
};

export const STAGE_LABELS: Record<Stage, string> = {
  "early-research": "Early research",
  "clinical-trial": "Clinical trial",
  approved: "Approved",
  "happening-now": "Happening now",
  milestone: "Milestone",
};

export const STAGE_HINTS: Record<Stage, string> = {
  "early-research": "Lab, cell, or animal study. Promising, not yet proven in people.",
  "clinical-trial": "Being tested in people.",
  approved: "Cleared by regulators or formally adopted.",
  "happening-now": "Deployed, in effect, or observed in the real world.",
  milestone: "A record, a recovery, or a first.",
};
