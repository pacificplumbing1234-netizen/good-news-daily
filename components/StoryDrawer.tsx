"use client";

import { Drawer } from "@base-ui/react/drawer";
import { ArrowUpRight, X } from "lucide-react";
import { STAGE_HINTS, STAGE_LABELS } from "@/lib/categories";
import { formatPublished } from "@/lib/format";
import type { Story } from "@/lib/types";
import { CategoryChip, categoryVars } from "./CategoryChip";
import { SaveButton } from "./SaveButton";
import { ShareStory } from "./ShareStory";

/**
 * Bottom sheet with the two-sentence summary and the link out. One instance
 * serves the whole feed; `story` stays set while the sheet animates closed.
 */
export function StoryDrawer({
  story,
  shareDate,
  open,
  onOpenChange,
}: {
  story: Story | null;
  shareDate: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  // A publisher's own photo credit, without its "Photo:" prefix.
  const photoCredit =
    story?.image.kind === "publisher" && story.image.credit
      ? story.image.credit.replace(/^Photo:\s*/, "").trim()
      : "";

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Backdrop className="drawer-backdrop" />
        <Drawer.Viewport className="drawer-viewport">
          <Drawer.Popup
            className="drawer-popup"
            style={story ? categoryVars(story.category) : undefined}
          >
            {/* Swiping down and tapping outside also close it, but neither is visible. */}
            <div className="drawer-bar">
              <Drawer.Close className="icon-btn drawer-close" aria-label="Close">
                <X aria-hidden="true" />
              </Drawer.Close>
            </div>
            <div className="drawer-handle" aria-hidden="true" />
            {story && (
              <Drawer.Content>
                <CategoryChip category={story.category} />

                <Drawer.Title className="drawer-title mt-3.5">{story.headline}</Drawer.Title>
                <Drawer.Description className="drawer-summary">{story.summary}</Drawer.Description>

                {story.whyItMatters && (
                  <div className="drawer-why">
                    <h3>Why it matters</h3>
                    <p>{story.whyItMatters}</p>
                  </div>
                )}

                <dl className="facts">
                  {story.stage && (
                    <>
                      <dt>Stage</dt>
                      <dd>
                        <strong className="font-semibold text-paper">{STAGE_LABELS[story.stage]}.</strong>{" "}
                        {STAGE_HINTS[story.stage]}
                      </dd>
                    </>
                  )}
                  {(story.location.isGlobal || story.location.label) && (
                    <>
                      <dt>Where</dt>
                      <dd>{story.location.isGlobal ? "Global" : story.location.label}</dd>
                    </>
                  )}
                  <dt>Published</dt>
                  <dd>{formatPublished(story.publishedAt)}</dd>
                  {/* The publisher's photo is nearly always the source's own, so both credits share a row. */}
                  <dt>Source</dt>
                  <dd>
                    <a href={story.source.url} target="_blank" rel="noopener noreferrer">
                      {story.source.name}
                    </a>
                    {photoCredit &&
                      (photoCredit.toLowerCase() === story.source.name.toLowerCase() ? (
                        <span className="facts-aside"> (story and photo)</span>
                      ) : (
                        <span className="facts-aside"> · Photo: {photoCredit}</span>
                      ))}
                  </dd>
                  {story.image.kind === "pexels" && story.image.credit && (
                    <>
                      <dt>Photo</dt>
                      <dd>
                        {/* Pexels asks for a link to the photographer and to Pexels. */}
                        <a
                          href={story.image.photographerUrl ?? story.image.creditUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {story.image.credit.replace(/^Photo by\s*/, "").replace(/\s+on Pexels$/, "")}
                        </a>{" "}
                        on{" "}
                        <a
                          href={story.image.creditUrl ?? "https://www.pexels.com"}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Pexels
                        </a>{" "}
                        (stock photo, not from the story)
                      </dd>
                    </>
                  )}
                </dl>

                {/* Stays at the bottom of the sheet while the details scroll, so the
                    way to the original is always one tap away, even on a small phone. */}
                <div className="drawer-cta">
                  <a
                    className="btn btn-primary"
                    href={story.source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>Read the full story at {story.source.name}</span>
                    <ArrowUpRight aria-hidden="true" />
                  </a>
                </div>
                <div className="drawer-actions">
                  <div className="drawer-actions-row">
                    <SaveButton story={story} date={shareDate} className="btn btn-quiet" showLabel />
                    <ShareStory
                      story={story}
                      date={shareDate}
                      className="btn btn-quiet"
                      label="Share this story"
                      showLabel
                    />
                  </div>
                </div>

                {/* Plain disclosure where people read, not only on About. */}
                <p className="drawer-note">
                  Headline and summary written by AI from {story.source.name}&rsquo;s feed, so they
                  can make mistakes. The original story has the full details.
                </p>
              </Drawer.Content>
            )}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
