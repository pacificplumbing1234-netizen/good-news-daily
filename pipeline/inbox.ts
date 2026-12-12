import path from "node:path";
import type { RawItem } from "./normalize";
import { readJson, writeJson } from "./store";

/**
 * Feed items gathered between editions.
 *
 * A feed only lists its newest few dozen items. The busy ones (Phys.org,
 * Medical Xpress, Interesting Engineering) turn their whole list over in a few
 * hours on a weekday, so one look a day at 3am Pacific only ever saw what was
 * published overnight. `npm run pipeline -- --collect` looks every few hours
 * (started by .github/workflows/timer.yml), calls no model, and adds what is new
 * to this file. The morning run reads it alongside its own fresh look.
 *
 * The file is not in git: a commit every few hours would redeploy the site each
 * time. In GitHub Actions it travels between runs in the Actions cache (see
 * collect.yml and daily.yml). If the cache is ever empty the morning run simply
 * works from its own look, as it did before 2026-12-12.
 */
export const INBOX_FILE = path.join(process.cwd(), ".inbox", "inbox.json");

export function loadInbox(): RawItem[] {
  const f = readJson<{ items?: RawItem[] }>(INBOX_FILE, {});
  return Array.isArray(f.items) ? f.items.filter((i) => i && typeof i.id === "string" && typeof i.url === "string") : [];
}

export function saveInbox(items: RawItem[]): void {
  writeJson(INBOX_FILE, { savedAt: new Date().toISOString(), items });
}

/** Fresh items first; inbox items the fresh look no longer lists are added after. */
export function mergeInbox(fresh: RawItem[], inbox: RawItem[]): { items: RawItem[]; added: number } {
  const have = new Set(fresh.map((i) => i.id));
  const items = [...fresh];
  let added = 0;
  for (const item of inbox) {
    if (have.has(item.id)) continue;
    have.add(item.id);
    items.push(item);
    added++;
  }
  return { items, added };
}
