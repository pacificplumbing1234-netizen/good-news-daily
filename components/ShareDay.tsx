"use client";

import { Drawer } from "@base-ui/react/drawer";
import { Copy, MessageCircle, Share, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { smsHref } from "@/lib/share";

/**
 * "Share my day": shows the few lines that will be sent, as they will look in
 * a chat, then hands them to the phone's share sheet. Text only, so it works
 * in any app and needs no picture.
 */
export function ShareDay({
  text,
  open,
  onOpenChange,
}: {
  /** the message, built when the sheet opens (lib/day-share.ts) */
  text: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Backdrop className="drawer-backdrop" />
        <Drawer.Viewport className="drawer-viewport">
          <Drawer.Popup className="drawer-popup share-popup">
            <div className="drawer-bar">
              <Drawer.Close className="icon-btn drawer-close" aria-label="Close">
                <X aria-hidden="true" />
              </Drawer.Close>
            </div>
            <div className="drawer-handle" aria-hidden="true" />
            <Drawer.Content className="share-content">
              <ShareDayBody text={text} onDone={() => onOpenChange(false)} />
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function ShareDayBody({ text, onDone }: { text: string; onDone: () => void }) {
  // Known only in the browser; this body mounts when the sheet opens.
  const [canShare] = useState(() => typeof navigator.share === "function");
  const [sms] = useState(() => smsHref(text));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied", { description: "Paste it into any message." });
      onDone();
    } catch {
      toast("Could not copy it");
    }
  };

  const share = async () => {
    try {
      // The address is inside the text: some apps drop the text when a separate link is given.
      await navigator.share({ text });
      onDone();
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return; // closed the share sheet
      void copy();
    }
  };

  return (
    <>
      <Drawer.Title className="share-title">Share my day</Drawer.Title>
      <Drawer.Description className="day-lede">
        This is what gets sent. No story is given away.
      </Drawer.Description>

      {/* Drawn as a chat bubble, because a chat is where it is going. */}
      <p className="day-bubble">{text}</p>

      <div className="share-actions">
        {canShare ? (
          <button type="button" className="btn btn-primary" onClick={() => void share()}>
            <Share aria-hidden="true" />
            <span>Share</span>
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => void copy()}>
            <Copy aria-hidden="true" />
            <span>Copy</span>
          </button>
        )}
        {(sms || canShare) && (
          <div className="share-row">
            {sms && (
              <a className="btn btn-quiet" href={sms}>
                <MessageCircle aria-hidden="true" />
                <span>Text it</span>
              </a>
            )}
            {canShare && (
              <button type="button" className="btn btn-quiet" onClick={() => void copy()}>
                <Copy aria-hidden="true" />
                <span>Copy</span>
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
