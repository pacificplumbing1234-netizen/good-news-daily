import type { Edition, Story } from "./types";

/** A few of today's stories, offered on the Saved tab while it is still sparse. */
export interface Picks {
  /** edition date the stories came from */
  date: string;
  stories: Story[];
}

/**
 * The first few stories of an edition that have a photo (the edition is
 * already ordered strongest first). More than the tab shows at once, so a
 * saved or filtered-out pick can be replaced by the next one.
 */
export function picksFrom(edition: Edition, max = 6): Picks {
  const withPhoto = edition.stories.filter((s) => s.image.kind !== "none");
  const pool = withPhoto.length >= 4 ? withPhoto : edition.stories;
  return { date: edition.date, stories: pool.slice(0, max) };
}
