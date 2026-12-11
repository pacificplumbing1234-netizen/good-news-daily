"use client";

import { Drawer } from "@base-ui/react/drawer";
import { Check, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Story } from "@/lib/types";
import { CATEGORY_ICONS, categoryVars } from "./CategoryChip";

export interface ListRow {
  /** position in the feed (what to jump to) */
  slot: number;
  /** story number, counting from 0 */
  n: number;
  story: Story;
  /** heading the row sits under: "Today", or the date of an earlier edition */
  group: string;
}

/**
 * Every story in the feed as a list of headlines, opened from the "6 / 32"
 * counter on a card. Read ones are dimmed and ticked, the one on screen is
 * marked, and a tap jumps straight to a story.
 */
export function TodayList({
  open,
  onOpenChange,
  title,
  rows,
  current,
  seen,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  rows: ListRow[];
  /** feed position of the card on screen, or -1 */
  current: number;
  /** ids of the stories already read */
  seen: ReadonlySet<string>;
  onPick: (slot: number) => void;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Backdrop className="drawer-backdrop" />
        <Drawer.Viewport className="drawer-viewport">
          <Drawer.Popup className="drawer-popup settings">
            <div className="drawer-bar">
              <Drawer.Close className="icon-btn drawer-close" aria-label="Close">
                <X aria-hidden="true" />
              </Drawer.Close>
            </div>
            <div className="drawer-handle" aria-hidden="true" />
            <Drawer.Content>
              <ListBody title={title} rows={rows} current={current} seen={seen} onPick={onPick} />
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function ListBody({
  title,
  rows,
  current,
  seen,
  onPick,
}: {
  title: string;
  rows: ListRow[];
  current: number;
  seen: ReadonlySet<string>;
  onPick: (slot: number) => void;
}) {
  // Open with the story on screen in the middle of the list, not at story 1.
  const here = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const row = here.current;
    const sheet = row?.closest<HTMLElement>(".drawer-popup");
    if (!row || !sheet) return;
    const offset = row.getBoundingClientRect().top - sheet.getBoundingClientRect().top + sheet.scrollTop;
    sheet.scrollTop = Math.max(0, offset - (sheet.clientHeight - row.offsetHeight) / 2);
  }, []);

  const read = rows.filter((r) => seen.has(r.story.id)).length;
  const groups: { label: string; rows: ListRow[] }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.label === row.group) last.rows.push(row);
    else groups.push({ label: row.group, rows: [row] });
  }

  return (
    <>
      <Drawer.Title className="settings-title">{title}</Drawer.Title>
      <Drawer.Description className="list-sub">
        {read} of {rows.length} read. Tap any story to jump to it.
      </Drawer.Description>

      {groups.map((group, g) => (
        <section key={`${group.label}-${g}`} aria-label={group.label}>
          {groups.length > 1 && <h3 className="list-group">{group.label}</h3>}
          <ol className="list">
            {group.rows.map((row) => {
              const Icon = CATEGORY_ICONS[row.story.category];
              const isHere = row.slot === current;
              const isRead = seen.has(row.story.id);
              return (
                <li key={row.story.id} ref={isHere ? here : undefined}>
                  <button
                    type="button"
                    className="list-row"
                    style={categoryVars(row.story.category)}
                    data-here={isHere ? "" : undefined}
                    data-read={isRead ? "" : undefined}
                    aria-current={isHere ? "true" : undefined}
                    onClick={() => onPick(row.slot)}
                  >
                    <span className="list-n" aria-hidden="true">
                      {row.n + 1}
                    </span>
                    <span className="list-icon" aria-hidden="true">
                      <Icon />
                    </span>
                    <span className="list-headline">
                      <span className="sr-only">Story {row.n + 1}: </span>
                      {row.story.headline}
                    </span>
                    {isHere ? (
                      <span className="list-here">Here</span>
                    ) : isRead ? (
                      <span className="list-check">
                        <Check aria-hidden="true" />
                        <span className="sr-only">Read</span>
                      </span>
                    ) : (
                      <span className="list-check" aria-hidden="true" />
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </>
  );
}
