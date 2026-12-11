import { toast } from "sonner";

export const APP_NAME = "Good News Daily";
export const APP_TAGLINE = "A short daily feed of genuinely good news.";

export function storyPath(date: string, slug: string): string {
  return `/s/${date}/${slug}`;
}

/**
 * Web Share sheet where the browser has one, otherwise copy the link and say so.
 * Returns quietly when the person closes the share sheet.
 */
export async function shareLink(opts: { title: string; text?: string; path: string }): Promise<void> {
  const url = new URL(opts.path, window.location.origin).toString();
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title: opts.title, text: opts.text, url });
      return;
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return; // closed the sheet
      // fall through to copy
    }
  }
  await copyLink(opts.path);
}

/** Copy a page's full address and say so. */
export async function copyLink(path: string): Promise<void> {
  const url = new URL(path, window.location.origin).toString();
  try {
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  } catch {
    toast("Could not copy the link", { description: url });
  }
}

/**
 * A link that opens the phone's Messages app with the text filled in, or null
 * on computers (where "sms:" usually goes nowhere). iPhones and Android phones
 * disagree on the separator before "body".
 */
export function smsHref(body: string): string | null {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  if (!ios && !android) return null;
  return `sms:${ios ? "&" : "?"}body=${encodeURIComponent(body)}`;
}
