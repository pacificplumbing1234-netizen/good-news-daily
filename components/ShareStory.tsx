"use client";

import { Drawer } from "@base-ui/react/drawer";
import { Download, Image as ImageIcon, Link2, MessageCircle, Share, Sunrise, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { keyNumberOf } from "@/lib/key-number";
import { copyLink, smsHref, storyPath } from "@/lib/share";
import { drawStoryImage, type StoryImageStyle } from "@/lib/story-image";
import type { Story } from "@/lib/types";
import { CATEGORY_ICONS, categoryVars } from "./CategoryChip";

type Picture = { file: File; url: string };

const STYLE_LABELS: Record<StoryImageStyle, string> = { number: "Big number", headline: "Headline" };

/**
 * Share button for one story. Opens a sheet with the story drawn as a tall
 * picture, ready to post: a "big number" style when the story has a striking
 * figure, and a headline style for every story. The pictures are drawn as soon
 * as the sheet opens, so they are ready before the reader taps (phones only
 * allow sharing straight from a tap).
 *
 * Instagram cannot take a link from a website, only the picture. So sharing
 * also copies the story's link, and a line under the buttons says how to add
 * it as a link sticker.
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
  const keyNumber = useMemo(() => keyNumberOf(story), [story]);
  const styles = useMemo<StoryImageStyle[]>(() => (keyNumber ? ["number", "headline"] : ["headline"]), [keyNumber]);

  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<StoryImageStyle>(styles[0]);
  const [pictures, setPictures] = useState<Partial<Record<StoryImageStyle, Picture>>>({});
  const [failed, setFailed] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);
  const [sms, setSms] = useState<string | null>(null);
  const iconsRef = useRef<HTMLDivElement>(null);
  const path = storyPath(date, story.slug);
  const Icon = CATEGORY_ICONS[story.category];
  const picture = pictures[style];

  // Draw every style when the sheet opens; drop them when it has closed.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const icons = iconsRef.current?.querySelectorAll("svg");
    const url = new URL(path, window.location.origin).toString();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- phone-only link, known only in the browser
    setSms(smsHref(`${story.headline} ${url}`));

    (async () => {
      for (const s of styles) {
        try {
          const blob = await drawStoryImage({
            story,
            style: s,
            keyNumber,
            date,
            host: window.location.host,
            categoryIcon: icons?.[0]?.outerHTML,
            appIcon: icons?.[1]?.outerHTML,
          });
          if (cancelled) return;
          const file = new File([blob], `good-news-${story.slug}-${s}.png`, { type: "image/png" });
          setCanShareFiles(typeof navigator.canShare === "function" && navigator.canShare({ files: [file] }));
          setPictures((p) => ({ ...p, [s]: { file, url: URL.createObjectURL(blob) } }));
        } catch {
          if (!cancelled) setFailed(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, story, date, path, styles, keyNumber]);

  const reset = useCallback(() => {
    setPictures((p) => {
      Object.values(p).forEach((pic) => pic && URL.revokeObjectURL(pic.url));
      return {};
    });
    setFailed(false);
    setStyle(styles[0]);
  }, [styles]);

  const sharePicture = async () => {
    if (!picture) return;
    const url = new URL(path, window.location.origin).toString();
    // Started in the same tap as the share, with the file already made. The link
    // goes to the clipboard for apps that take only the picture (Instagram).
    void navigator.clipboard?.writeText(url).catch(() => undefined);
    try {
      await navigator.share({ files: [picture.file], title: story.headline, text: `${story.headline}\n${url}` });
      setOpen(false);
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return; // closed the share sheet
      toast("Could not share the picture", { description: "Try Copy link instead." });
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

              {styles.length > 1 && (
                <div className="share-styles" role="radiogroup" aria-label="Picture style">
                  {styles.map((s) => (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={style === s}
                      data-on={style === s ? "" : undefined}
                      onClick={() => setStyle(s)}
                    >
                      {STYLE_LABELS[s]}
                    </button>
                  ))}
                </div>
              )}

              <div className="share-preview" data-style={style} data-ready={picture ? "" : undefined}>
                {picture ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a local blob, nothing to optimize
                  <img
                    key={style}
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
                <div className="share-row">
                  {sms && (
                    <a className="btn btn-quiet" href={sms}>
                      <MessageCircle aria-hidden="true" />
                      <span>Text it</span>
                    </a>
                  )}
                  <button type="button" className="btn btn-quiet" onClick={() => void copyLink(path)}>
                    <Link2 aria-hidden="true" />
                    <span>Copy link</span>
                  </button>
                </div>
              </div>

              {canShareFiles && (
                <p className="share-tip">
                  Posting to Instagram? The link is copied when you share. In your story, add a Link
                  sticker and paste it.
                </p>
              )}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
