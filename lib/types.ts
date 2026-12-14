// Shared between the pipeline (writes editions) and the site (reads them).

export const CATEGORY_IDS = [
  "health",
  "science",
  "planet",
  "energy",
  "progress",
  "community",
  "wellbeing",
  "kindness",
  // Added 2026-12-10 to widen what a day can draw on. Editions from before
  // then have no count for these two, which readers of `counts` must allow.
  "animals",
  "learning",
  // Added later the same day at Blake's request.
  "women",
  "poverty",
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

export const STAGES = [
  "early-research",
  "clinical-trial",
  "approved",
  "happening-now",
  "milestone",
] as const;

export type Stage = (typeof STAGES)[number];

export interface StoryImage {
  url?: string;
  /** pexels and unsplash are stock photos, not from the story, and say so */
  kind: "publisher" | "pexels" | "unsplash" | "none";
  /** "Photo: Mongabay", "Photo by Jane Doe on Pexels" or "... on Unsplash" */
  credit?: string;
  /** Where the credit links: the article (publisher) or the photo page (stock). */
  creditUrl?: string;
  /** Stock only: the photographer's profile, linked alongside Pexels or Unsplash. */
  photographerUrl?: string;
  /** Pixel size of the source file, when the pipeline could read it. */
  width?: number;
  height?: number;
  alt: string;
}

export interface Story {
  /** 12-char hash of the canonical URL */
  id: string;
  /** kebab-case headline, max 60 chars */
  slug: string;
  category: CategoryId;
  /** max 12 words, our words */
  headline: string;
  /** 2 sentences, max 45 words, our words. The preview on the card. */
  summary: string;
  /**
   * The rest of the summary: 1 to 4 more sentences that carry on from `summary`,
   * shown when the card is opened. Written only when the publisher's feed text
   * had the facts for them, so many stories have fewer than four and some have
   * none. Editions from before 2026-12-13 have none unless they were extended.
   */
  more?: string;
  /**
   * Words a reader might type to find this story again (lowercase): the subject,
   * the thing, the place, who did it. Never shown; the search page reads them.
   */
  keywords?: string[];
  /** max 15 words */
  whyItMatters?: string;
  /**
   * The story's most striking number, for the "big number" share picture:
   * value as a poster would print it ("90%", "15 million"), label finishing the
   * thought ("of Alzheimer's plaques cleared in mice"). Editions from before
   * 2026-12-12 have none; lib/key-number.ts reads one from the headline instead.
   */
  keyNumber?: { value: string; label: string };
  stage?: Stage;
  location: { label: string | null; countryCode?: string; isGlobal: boolean };
  source: { name: string; url: string };
  /** ISO timestamp */
  publishedAt: string;
  image: StoryImage;
  score: number;
}

export interface Edition {
  /** YYYY-MM-DD in America/Los_Angeles */
  date: string;
  generatedAt: string;
  stories: Story[];
  affirmation: string;
  /**
   * A one-sentence opening line naming two or three of the day's stories
   * (pipeline/hello.ts). Written only for the 2026-12-11 and 2026-12-12
   * editions: the welcome tile showed it for a day and was then slimmed down.
   * Nothing displays it now.
   */
  hello?: string;
  /**
   * How many stories the edition had when it first went out, on a day when more
   * were added later (the pipeline's top-up). The first `firstCount` stories are
   * the morning's, in their original order. "Today's number" is made from those
   * only, so the puzzle does not change under a reader who already played.
   */
  firstCount?: number;
  counts: Record<CategoryId, number>;
}
