"use client";

import { Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { formatEditionDate } from "@/lib/format";
import { prepareIndex, searchStories, suggestions, type SearchEntry } from "@/lib/search";
import type { Story } from "@/lib/types";
import { categoryVars } from "./CategoryChip";
import { StoryDrawer } from "./StoryDrawer";

/**
 * Search across every story we have run. The reader types a word; stories
 * whose headline, place, source or (unseen) keywords match are listed, newest
 * of the best first, and a tap opens the whole story in the usual sheet.
 *
 * Everything happens on the device: one small list is fetched when the page
 * opens (/search.json), and what is typed never leaves the phone.
 *
 * `children` is what the page shows while the box is empty (the list of days).
 */
export function SearchStories({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState("");
  // null while loading; an empty list if it could not be fetched
  const [entries, setEntries] = useState<SearchEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/search.json")
      .then((r) => (r.ok ? (r.json() as Promise<{ stories?: SearchEntry[] }>) : Promise.reject(new Error("bad"))))
      .then((data) => {
        if (!cancelled) setEntries(Array.isArray(data.stories) ? data.stories : []);
      })
      .catch(() => {
        if (cancelled) return;
        setEntries([]);
        setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const index = useMemo(() => (entries ? prepareIndex(entries) : null), [entries]);
  const tries = useMemo(() => (entries ? suggestions(entries) : []), [entries]);
  const typed = query.trim();
  const results = useMemo(() => (index && typed.length >= 2 ? searchStories(index, typed) : []), [index, typed]);
  const searching = typed.length >= 2;

  // A result opens the whole story. The list only carries headlines, so the
  // story's edition is fetched the first time one of its stories is opened.
  const days = useRef(new Map<string, Promise<Story[]>>());
  const [opening, setOpening] = useState<string | null>(null);
  const [trouble, setTrouble] = useState(false);
  const [current, setCurrent] = useState<{ story: Story; date: string } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const open = (entry: SearchEntry) => {
    setTrouble(false);
    setOpening(entry.i);
    let day = days.current.get(entry.d);
    if (!day) {
      day = fetch(`/editions/${entry.d}/stories.json`)
        .then((r) => (r.ok ? (r.json() as Promise<{ stories?: Story[] }>) : Promise.reject(new Error("bad"))))
        .then((data) => data.stories ?? []);
      days.current.set(entry.d, day);
    }
    day
      .then((stories) => {
        const story = stories.find((s) => s.id === entry.i);
        if (!story) throw new Error("gone");
        setCurrent({ story, date: entry.d });
        setDrawerOpen(true);
      })
      .catch(() => {
        days.current.delete(entry.d); // try again on the next tap
        setTrouble(true);
      })
      .finally(() => setOpening((id) => (id === entry.i ? null : id)));
  };

  return (
    <>
      <form
        className="search-box"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          inputRef.current?.blur(); // puts the phone's keyboard away
        }}
      >
        <Search aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-label="Search past stories"
          placeholder="Search past stories"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="search-clear"
            aria-label="Clear the search"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
          >
            <X aria-hidden="true" />
          </button>
        )}
      </form>

      {!searching && tries.length > 0 && (
        <div className="search-tries">
          <span>Try</span>
          {tries.map((t) => (
            <button key={t} type="button" onClick={() => setQuery(t)}>
              {t}
            </button>
          ))}
        </div>
      )}

      {/* The way to /master from a home-screen app, which has no address bar. Typing
          the word shows it; the page is no use to anyone whose phone is not approved. */}
      {typed.toLowerCase() === "master" && (
        <a className="btn btn-quiet btn-small search-master" href="/master">
          <span>Open the master profile</span>
        </a>
      )}

      {/* Screen readers hear the count change; the list itself is not re-read. */}
      <p className="search-count" role="status">
        {!searching
          ? ""
          : index === null
            ? "Looking…"
            : failed
              ? "The list of past stories did not load. Check your connection and open this page again."
              : results.length === 0
                ? `Nothing for “${typed}” yet. Try one word: an animal, a place, a subject.`
                : `${results.length}${results.length === 80 ? "+" : ""} ${results.length === 1 ? "story" : "stories"}`}
      </p>
      {trouble && (
        <p className="search-count" role="alert">
          That story did not open. Check your connection and tap it again.
        </p>
      )}

      {searching && results.length > 0 && (
        <ul className="search-results">
          {results.map((r) => (
            <li key={r.i}>
              <button
                type="button"
                style={categoryVars(r.c)}
                aria-haspopup="dialog"
                aria-busy={opening === r.i}
                data-busy={opening === r.i ? "" : undefined}
                onClick={() => open(r)}
              >
                <span className="search-headline">{r.h}</span>
                <span className="search-meta">
                  <i aria-hidden="true" />
                  {formatEditionDate(r.d)} · {r.n}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!searching && children}

      <StoryDrawer
        story={current?.story ?? null}
        shareDate={current?.date ?? ""}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </>
  );
}
