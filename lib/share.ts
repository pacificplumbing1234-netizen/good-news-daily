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
  try {
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  } catch {
    toast("Could not copy the link", { description: url });
  }
}
