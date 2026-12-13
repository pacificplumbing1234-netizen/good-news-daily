"use client";

import { ArrowDown, ArrowRight, ArrowUp, Check, Share, Target } from "lucide-react";
import { getImageProps } from "next/image";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { toast } from "sonner";
import { buzz } from "@/lib/buzz";
import { GUESS_TRIES, guessPath, pick, useGuess, type Guess } from "@/lib/guess";
import { APP_NAME } from "@/lib/share";
import type { Story } from "@/lib/types";
import { categoryVars } from "./CategoryChip";
import { PHOTO_SIZES } from "./StoryCard";

const WON = ["Spot on.", "Got it in two.", "Got it in three."];

/**
 * How long the last pick has the screen to itself (its pop, the number filling
 * in, the sparks) before the choices make way for the story.
 */
const REVEAL_AFTER_MS = 850;

/** The resized photo a story's own card uses, or null (no photo, or its host is not allowed). */
function photoProps(story: Story) {
  const url = story.image.kind !== "none" ? story.image.url : undefined;
  if (!url) return null;
  try {
    return getImageProps({ src: url, alt: story.image.alt, fill: true, sizes: PHOTO_SIZES, quality: 70 }).props;
  } catch {
    return null; // host not on the allowlist (development throws)
  }
}

/**
 * The story's photo, shown once the game is over. The same fallbacks as a card:
 * the resized copy, then the publisher's file, then nothing (the summary stands
 * on its own). A tap opens the story, like the button under it.
 */
function StoryPicture({ story, onOpen }: { story: Story; onOpen: () => void }) {
  const url = story.image.kind !== "none" ? story.image.url : undefined;
  const optimized = photoProps(story);
  const [mode, setMode] = useState<"optimized" | "direct" | "none">(url ? (optimized ? "optimized" : "direct") : "none");
  const [loaded, setLoaded] = useState(false);
  // A photo that was fetched ahead of time is complete before React attaches onLoad.
  const arrived = useCallback((el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth > 0) setLoaded(true);
  }, []);
  if (mode === "none" || !url) return null;
  return (
    // The button under the story is the real control; this is the same action for a finger on the picture.
    <button type="button" className="guess-photo" tabIndex={-1} aria-hidden="true" onClick={onOpen}>
      {mode === "optimized" && optimized ? (
        // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- props come from next/image's getImageProps, alt included
        <img
          {...optimized}
          ref={arrived}
          data-loaded={loaded ? "" : undefined}
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setMode("direct")}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={arrived}
          src={url}
          alt={story.image.alt}
          decoding="async"
          referrerPolicy="no-referrer"
          data-loaded={loaded ? "" : undefined}
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setMode("none")}
        />
      )}
    </button>
  );
}

// Sparks that fly from the number when it is guessed first time. Fixed values.
const SPARKS = [
  { a: "-70deg", r: "3.25rem", s: "6px" },
  { a: "-25deg", r: "4rem", s: "5px" },
  { a: "20deg", r: "3.5rem", s: "7px" },
  { a: "65deg", r: "3rem", s: "5px" },
  { a: "115deg", r: "3.25rem", s: "6px" },
  { a: "160deg", r: "4rem", s: "5px" },
  { a: "205deg", r: "3.5rem", s: "7px" },
  { a: "250deg", r: "3rem", s: "5px" },
];

/**
 * "Today's number": one screen in the feed, a few stories in. A story's number
 * is blanked out of its headline; the reader picks it from four choices and a
 * miss says whether the answer is higher or lower. Three picks, then the
 * answer either way, and the story itself comes up in place of the choices:
 * its photo and its two-sentence summary, with the rest one tap away (Blake,
 * 2026-12-13: "the picture and summary to come up, not just read full story").
 */
export function GuessCard({
  guess,
  date,
  dateLabel,
  snap,
  reached,
  read,
  onOpen,
}: {
  guess: Guess;
  /** edition date, YYYY-MM-DD: one play per edition */
  date: string;
  /** "Fri, Dec 11", for the share text */
  dateLabel: string;
  /** position in the feed */
  snap: number;
  /** the reader has arrived at this screen at least once */
  reached: boolean;
  /** the story comes before this screen in this reader's feed, so they may know the answer */
  read: boolean;
  onOpen: (story: Story) => void;
}) {
  const state = useGuess(date);
  const play = state?.play;
  // The pick just made, for its one-time shake or pop (not replayed on return).
  const [just, setJust] = useState<number | null>(null);

  const answer = guess.answer;
  const picks = play?.picks ?? [];
  const done = play?.done ?? false;
  const won = play?.won ?? false;
  const left = GUESS_TRIES - picks.length;
  const lastMiss = [...picks].reverse().find((p) => p !== answer);

  // The story takes the choices' place once the game is over: at once for a
  // reader coming back to a finished game, after a beat when it has just ended.
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!done || just === null || revealed) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setRevealed(true), reduce ? 0 : REVEAL_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [done, just, revealed]);
  const showStory = done && (just === null || revealed);

  // Fetch the photo while the reader is still guessing, so it is there the
  // moment the story comes up. (It is the file the story's own card uses.)
  useEffect(() => {
    if (!reached) return;
    const props = photoProps(guess.story);
    if (!props) return;
    const img = new Image();
    if (props.sizes) img.sizes = props.sizes;
    if (props.srcSet) img.srcset = props.srcSet;
    img.src = props.src;
  }, [reached, guess.story]);

  // Every choice a miss has ruled out: the miss itself and everything on its far side.
  const ruledOut = (i: number) => picks.some((p) => p !== answer && (p < answer ? i <= p : i >= p));

  const choose = (i: number) => {
    if (!play || done || ruledOut(i)) return;
    const next = pick(date, i, answer);
    setJust(i);
    if (next.won) buzz([10, 60, 24]);
    else buzz(14);
  };

  const share = async () => {
    if (!play) return;
    const path = guessPath(play, answer);
    // The puzzle goes along, still blank, so the friend can have a go too.
    const text = [
      `${APP_NAME} · ${dateLabel}`,
      won ? `🎯 Today's number: got it in ${picks.length} ${path}` : `🎯 Today's number ${path}`,
      `"${guess.before}___${guess.after}"`,
      `Your guess? ${window.location.origin}`,
    ].join("\n");
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied", { description: "Paste it into any message." });
    } catch {
      toast("Could not copy it");
    }
  };

  let hint: string;
  if (!play || picks.length === 0) {
    hint = read ? "Did you catch it? Three tries." : "Three tries. A miss tells you higher or lower.";
  } else if (lastMiss !== undefined) {
    hint = `${lastMiss < answer ? "Higher" : "Lower"} than ${guess.choices[lastMiss]}. ${left} ${left === 1 ? "try" : "tries"} left.`;
  } else {
    hint = "";
  }

  return (
    <section
      className="snap guess"
      data-snap={snap}
      data-game=""
      data-active={reached ? "" : undefined}
      data-done={done ? "" : undefined}
      data-story={showStory ? "" : undefined}
      aria-labelledby="guess-title"
      style={categoryVars(guess.story.category)}
    >
      <span className="guess-orb guess-orb-a" aria-hidden="true" />
      <span className="guess-orb guess-orb-b" aria-hidden="true" />

      <div className="guess-inner">
        <h2 id="guess-title" className="guess-kicker" style={{ "--i": 0 } as CSSProperties}>
          <Target aria-hidden="true" />
          Today&rsquo;s number
        </h2>

        <p className="guess-line" style={{ "--i": 1 } as CSSProperties}>
          {guess.before}
          <span className="guess-blank" data-filled={done ? "" : undefined} data-just={done && just !== null ? "" : undefined}>
            {done ? guess.choices[answer] : <span aria-label="blank">?</span>}
            {/* First try, just now: the one moment in the game that earns a little fuss. */}
            {won && picks.length === 1 && just !== null && (
              <span className="guess-sparks" aria-hidden="true">
                {SPARKS.map((s, i) => (
                  <i key={s.a} style={{ "--a": s.a, "--r": s.r, "--s": s.s, "--i": i } as CSSProperties} />
                ))}
              </span>
            )}
          </span>
          {guess.after}
        </p>

        {showStory ? (
          <div className="guess-story" style={{ "--i": 0 } as CSSProperties}>
            <StoryPicture story={guess.story} onOpen={() => onOpen(guess.story)} />
            <div className="guess-story-text">
              <p>{guess.story.summary}</p>
              <small>From {guess.story.source.name}</small>
            </div>
          </div>
        ) : (
        <div
          className="guess-choices"
          role="group"
          aria-label="Pick the number"
          data-leaving={done ? "" : undefined}
          style={{ "--i": 2 } as CSSProperties}
        >
          {guess.choices.map((choice, i) => {
            const picked = picks.includes(i);
            const right = picked && i === answer;
            // Out of tries: the answer is shown among the choices too.
            const shown = done && !picked && i === answer;
            const out = !right && !shown && (ruledOut(i) || done);
            return (
              <button
                key={choice}
                type="button"
                className="guess-choice"
                data-state={right ? "right" : shown ? "answer" : picked ? "miss" : out ? "out" : undefined}
                data-just={just === i ? "" : undefined}
                disabled={!play || done || out || picked}
                onClick={() => choose(i)}
                onAnimationEnd={() => setJust((j) => (j === i && !done ? null : j))}
              >
                <span>{choice}</span>
                {right && <Check aria-hidden="true" />}
                {picked && !right && (i < answer ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />)}
                {picked && !right && <span className="sr-only">{i < answer ? ", too low" : ", too high"}</span>}
              </button>
            );
          })}
        </div>
        )}

        <div className="guess-foot" style={{ "--i": 3 } as CSSProperties}>
          {!done ? (
            <>
              <span className="guess-tries" aria-hidden="true">
                {Array.from({ length: GUESS_TRIES }, (_, i) => (
                  <i key={i} data-used={i < picks.length ? "" : undefined} />
                ))}
              </span>
              <p className="guess-hint" aria-live="polite">
                {hint}
              </p>
            </>
          ) : (
            <div className="guess-result" aria-live="polite">
              <p className="guess-verdict">
                {won ? WON[picks.length - 1] : `It was ${guess.choices[answer]}.`}
                {state && state.played >= 3 && (
                  <small>
                    {state.won} of {state.played} so far
                  </small>
                )}
              </p>
              {showStory && (
                <div className="guess-actions">
                  <button type="button" className="btn btn-primary btn-small" onClick={() => onOpen(guess.story)}>
                    <span>Read more</span>
                    <ArrowRight aria-hidden="true" />
                  </button>
                  <button type="button" className="btn btn-quiet btn-small" onClick={() => void share()}>
                    <Share aria-hidden="true" />
                    <span>Share</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
