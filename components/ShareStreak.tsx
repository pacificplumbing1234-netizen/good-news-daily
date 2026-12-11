"use client";

import { Share, Sunrise } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { APP_NAME } from "@/lib/share";
import { drawStreakImage } from "@/lib/story-image";

type Picture = { file: File; url: string };

/**
 * "Share my streak": a tall picture with the flame and the day count. Drawn as
 * soon as the Streak tab shows, so the tap can share at once.
 */
export function ShareStreak({ days }: { days: number }) {
  const iconRef = useRef<HTMLDivElement>(null);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [canShareFiles, setCanShareFiles] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let made: string | undefined;
    drawStreakImage({
      days,
      line: days === 1 ? "Day one of good news every morning" : `${days} mornings of good news in a row`,
      host: window.location.host,
      appIcon: iconRef.current?.querySelector("svg")?.outerHTML,
    })
      .then((blob) => {
        if (cancelled) return;
        const file = new File([blob], `good-news-${days}-day-streak.png`, { type: "image/png" });
        made = URL.createObjectURL(blob);
        setCanShareFiles(typeof navigator.canShare === "function" && navigator.canShare({ files: [file] }));
        setPicture({ file, url: made });
      })
      .catch(() => undefined); // no picture: the button stays hidden
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [days]);

  const share = async () => {
    if (!picture) return;
    const home = window.location.origin;
    if (!canShareFiles) {
      const a = document.createElement("a");
      a.href = picture.url;
      a.download = picture.file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast("Picture saved");
      return;
    }
    void navigator.clipboard?.writeText(home).catch(() => undefined);
    try {
      await navigator.share({
        files: [picture.file],
        title: APP_NAME,
        text: `${days} day streak on ${APP_NAME}\n${home}`,
      });
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return;
      toast("Could not share the picture");
    }
  };

  return (
    <>
      <div ref={iconRef} hidden>
        <Sunrise />
      </div>
      {picture && (
        <button type="button" className="btn btn-quiet btn-small share-streak" onClick={() => void share()}>
          <Share aria-hidden="true" />
          <span>Share my streak</span>
        </button>
      )}
    </>
  );
}
