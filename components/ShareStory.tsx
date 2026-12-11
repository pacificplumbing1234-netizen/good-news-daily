"use client";

import { Drawer } from "@base-ui/react/drawer";
import { Download, Image as ImageIcon, Link2, Share, Sunrise, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { shareLink, storyPath } from "@/lib/share";
import { drawStoryImage } from "@/lib/story-image";
import type { Story } from "@/lib/types";
import { CATEGORY_ICONS, categoryVars } from "./CategoryChip";

type Picture = { file: File; url: string };

/**
 * Share button for one story. Opens a sheet with the story drawn as a tall
 * picture, ready to post, plus the plain link. The picture is drawn as soon as
 * the sheet opens, so it is ready before the reader taps (phones only allow
 * sharing straight from a tap).
 */
export function ShareStory({
  story,
  date,
  className,
  label,
  showLabel = false,
}: {
  story: Story;
  /** edition date the story came from */
  date: string;
  className?: string;
  label?: string;
  /** the word "Share" beside the icon */
  showLabel?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [failed, setFailed] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);
  const iconsRef = useRef<HTMLDivElement>(null);
  const path = storyPath(date, story.slug);
  const Icon = CATEGORY_ICONS[story.category];

  // Draw the picture when the sheet opens; drop it when the sheet has closed.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const icons = iconsRef.current?.querySelectorAll("svg");
    drawStoryImage({
      story,
      date,
      host: window.location.host,
      categoryIcon: icons?.[0]?.outerHTML,
      appIcon: icons?.[1]?.outerHTML,
    })
      .then((blob) => {
        if (cancelled) return;
        const file = new File([blob], `good-news-${story.slug}.png`, { type: "image/png" });
        setCanShareFiles(typeof navigator.canShare === "function" && navigator.canShare({ files: [file] }));
        setPicture({ file, url: URL.createObjectURL(blob) });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, story, date]);

  const reset = useCallback(() => {
    setPicture((p) => {
      if (p) URL.revokeObjectURL(p.url);
      return null;
    });
    setFailed(false);
  }, []);

  const sharePicture = async () => {
    if (!picture) return;
    const url = new URL(path, window.location.origin).toString();
    try {
      // Called straight from the tap, with the file already made.
      await navigator.share({ files: [picture.file], title: story.headline, text: `${story.headline}\n${url}` });
      setOpen(false);
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return; // closed the share sheet
      toast("Could not share the picture", { description: "Try Share link instead." });
    }
  };

  const savePicture = () => {
    if (!picture) return;
    const a = document.createElement("a");
    a.href = picture.url;
    a.download = picture.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast("Picture saved");
  };

  return (
    <Drawer.Root
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) reset();
      }}
    >
      <Drawer.Trigger
        className={className}
        aria-label={label ?? `Share: ${story.headline}`}
        onClick={(e) => e.stopPropagation()}
      >
        <Share aria-hidden="true" />
        {showLabel && <span aria-hidden="true">Share</span>}
      </Drawer.Trigger>
      {/* The icons the picture borrows, drawn by the page's own icon set. Rendered
          beside the button (not in the sheet) so they exist the moment it opens. */}
      {open && (
        <div ref={iconsRef} hidden>
          <Icon />
          <Sunrise />
        </div>
      )}
      <Drawer.Portal>
        <Drawer.Backdrop className="drawer-backdrop" />
        <Drawer.Viewport className="drawer-viewport">
          <Drawer.Popup className="drawer-popup share-popup" style={categoryVars(story.category)}>
            <div className="drawer-bar">
              <Drawer.Close className="icon-btn drawer-close" aria-label="Close">
                <X aria-hidden="true" />
              </Drawer.Close>
            </div>
            <div className="drawer-handle" aria-hidden="true" />
            <Drawer.Content className="share-content">
              <Drawer.Title className="share-title">Share this story</Drawer.Title>
              <Drawer.Description className="sr-only">
                A picture of the story to post, or a link to it.
              </Drawer.Description>

              <div className="share-preview" data-ready={picture ? "" : undefined}>
                {picture ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a local blob, nothing to optimize
                  <img
                    src={picture.url}
                    alt={`Picture of the story: ${story.headline}, via ${story.source.name}`}
                    draggable={false}
                  />
                ) : failed ? (
                  <p className="share-failed">This phone could not draw the picture. The link still works.</p>
                ) : (
                  <span className="share-loading" aria-label="Making the picture" role="status" />
                )}
              </div>

              <div className="share-actions">
                {canShareFiles || !picture ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!picture}
                    onClick={() => void sharePicture()}
                  >
                    <ImageIcon aria-hidden="true" />
                    <span>Share picture</span>
                  </button>
                ) : (
                  <button type="button" className="btn btn-primary" onClick={savePicture}>
                    <Download aria-hidden="true" />
                    <span>Save picture</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => void shareLink({ title: story.headline, path })}
                >
                  <Link2 aria-hidden="true" />
                  <span>Share link</span>
                </button>
              </div>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
