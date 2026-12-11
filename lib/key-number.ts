// The one number a share picture can lead with. Newer editions carry it from
// the card writer (story.keyNumber). For older ones, and when the writer found
// none, this reads a number straight out of our own headline, where it is safe:
// the headline is already checked against the source text.

import type { Story } from "./types";

export interface KeyNumber {
  /** as a poster prints it: "90%", "15 million", "912 miles" */
  value: string;
  /** what goes under it. From the writer: a short phrase. From a headline: the headline. */
  label: string;
  /** true when the label is the full headline (so the picture should not repeat it) */
  fromHeadline: boolean;
}

const NUM = String.raw`\d[\d,]*(?:\.\d+)?`;
const UNITS =
  "hours?|minutes?|seconds?|days?|weeks?|months?|years?|miles?|km|kilometers?|acres?|hectares?|" +
  "trees?|people|children|kids|students|schools?|homes?|countries|species|lives|" +
  "gigawatts?|megawatts?|GW|MW|GWh|MWh|tons?|tonnes?|votes|patients|families";

// Most striking first. Each returns the text to print.
const PATTERNS: RegExp[] = [
  new RegExp(String.raw`\$?${NUM}\s?%`), // 90%
  new RegExp(String.raw`\$?${NUM}\s(?:million|billion|trillion)`, "i"), // 15 million
  new RegExp(String.raw`${NUM}\sto\s(?:about\s|nearly\s)?${NUM}`, "i"), // 3,400 to 30,000
  new RegExp(String.raw`${NUM}\s(?:${UNITS})\b`, "i"), // 912 miles
  /\$\d[\d,]*(?:\.\d+)?/, // $20,000
  /\b\d{1,3}(?:,\d{3})+\b/, // 193,664
];

/** A year on its own is not a striking number. */
const isYear = (s: string) => /^(19|20)\d{2}$/.test(s.replace(/\D/g, "")) && !/[%$,]/.test(s) && !/[a-z]/i.test(s);

export function keyNumberFromHeadline(headline: string): KeyNumber | null {
  for (const re of PATTERNS) {
    const m = headline.match(re);
    if (!m) continue;
    const value = m[0].replace(/\s+/g, " ").trim();
    if (isYear(value)) continue;
    // "since 2000", "in 2026": a unit pattern can still catch a year
    if (/^(19|20)\d{2}\s/.test(value) && !/,/.test(value)) continue;
    return { value, label: headline, fromHeadline: true };
  }
  return null;
}

export function keyNumberOf(story: Pick<Story, "headline" | "keyNumber">): KeyNumber | null {
  if (story.keyNumber?.value && story.keyNumber.label) {
    return { value: story.keyNumber.value, label: story.keyNumber.label, fromHeadline: false };
  }
  return keyNumberFromHeadline(story.headline);
}
