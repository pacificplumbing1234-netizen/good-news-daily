import type { Story } from "./types";

/** One earlier edition, as served by /more.json (newest first). */
export interface MoreEdition {
  date: string;
  stories: Story[];
}

/** A story added by "Want more", with the edition it came from (for its link and date). */
export interface MoreStory {
  story: Story;
  date: string;
}

/** Stories added per tap of "Want more". */
export const MORE_SIZE = 20;
