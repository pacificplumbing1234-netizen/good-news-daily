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

/**
 * Hand a picture to the phone's share sheet, with the site's address copied
 * for pasting (a link sticker, say). Browsers that cannot share files save
 * the picture instead.
 */
export async function sharePicture(file: File, text: string): Promise<void> {
  const home = window.location.origin;
  const canShare = typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  if (!canShare) {
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    toast("Picture saved");
    return;
  }
  void navigator.clipboard?.writeText(home).catch(() => undefined);
  try {
    await navigator.share({ files: [file], title: APP_NAME, text: `${text}\n${home}` });
  } catch (err) {
    if ((err as DOMException)?.name === "AbortError") return; // closed the sheet
    toast("Could not share the picture");
  }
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
