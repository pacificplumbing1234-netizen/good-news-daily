"use client";

import { Copy, Download, ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { formatEditionDate } from "@/lib/format";
import {
  becomeMaster,
  checkMaster,
  forgetMaster,
  pullVotes,
  sendWaiting,
  takeBackVote,
  useMaster,
  useMasterVotes,
  votesCsv,
} from "@/lib/master";
import { DOWN_REASONS } from "@/lib/votes";

/**
 * /master: turn this phone into the master, then see and manage the votes.
 * Not linked from anywhere in the app. Anyone who finds the page can make a
 * key, but a key does nothing until its code is added to data/masters.json.
 */
export function MasterProfile() {
  const master = useMaster();
  const votes = useMasterVotes();
  const [checking, setChecking] = useState(false);
  const [synced, setSynced] = useState<"idle" | "ok" | "offline">("idle");

  // On opening: ask whether this phone is approved, send anything waiting, and
  // bring the list in line with the server.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const m = await checkMaster();
      if (cancelled || !m?.approved) return;
      await sendWaiting();
      const ok = await pullVotes();
      if (!cancelled) setSynced(ok ? "ok" : "offline");
    })();
    return () => {
      cancelled = true;
    };
  }, [master?.approved]);

  const list = useMemo(() => Object.values(votes).sort((a, b) => b.at.localeCompare(a.at)), [votes]);
  const ups = list.filter((v) => v.vote === "up").length;
  const downs = list.length - ups;
  const removed = list.filter((v) => v.remove).length;

  if (!master) {
    return (
      <section className="master-page">
        <h1>Master profile</h1>
        <p className="lede">
          For the owner of Good News Daily. Make this phone the master and every story you open gets two buttons
          that only you can see: more like this, and shouldn&rsquo;t run. Your votes teach the story picker.
        </p>
        <button type="button" className="btn btn-primary" onClick={() => void becomeMaster()}>
          <span>Make this phone the master</span>
        </button>
      </section>
    );
  }

  if (!master.approved) {
    return (
      <section className="master-page">
        <h1>Almost there</h1>
        <p className="lede">Send this code to Claude in your chat. Once it is added, this page turns into your master profile.</p>
        <p className="master-code" aria-label={`Your code: ${master.code.split("").join(" ")}`}>
          {master.code}
        </p>
        <div className="master-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(master.code);
                toast("Code copied");
              } catch {
                toast("Could not copy it. Press and hold the code to copy it instead.");
              }
            }}
          >
            <Copy aria-hidden="true" />
            <span>Copy code</span>
          </button>
          <button
            type="button"
            className="btn btn-quiet"
            disabled={checking}
            onClick={async () => {
              setChecking(true);
              const m = await checkMaster();
              setChecking(false);
              toast(m?.approved ? "This phone is now the master" : "Not added yet. Try again in a minute.");
            }}
          >
            <span>{checking ? "Checking…" : "Check now"}</span>
          </button>
        </div>
        <p className="master-small">
          The code is not a password: it only names this phone. The key that proves it never leaves this phone
          except to our own server.
        </p>
      </section>
    );
  }

  return (
    <section className="master-page">
      <h1>Master profile</h1>
      <p className="lede">This phone is the master. Open any story: the two buttons are right under its headline.</p>
      <p className="master-tally">
        <span>
          <ThumbsUp aria-hidden="true" /> {ups} more like this
        </span>
        <span>
          <ThumbsDown aria-hidden="true" /> {downs} shouldn&rsquo;t run
        </span>
        {removed > 0 && <span>{removed} taken out</span>}
      </p>
      {master.storage === false && (
        <p className="master-small">
          The votes storage is not connected yet. Votes wait on this phone and send by themselves once it is.
        </p>
      )}
      {synced === "offline" && <p className="master-small">Offline. Showing the votes on this phone.</p>}

      <h2>Your votes</h2>
      {list.length === 0 ? (
        <p>None yet. Open a story and tap one of the two buttons.</p>
      ) : (
        <ul className="master-list">
          {list.map((v) => (
            <li key={v.id}>
              <span className="master-list-vote" data-vote={v.vote} aria-label={v.vote === "up" ? "More like this" : "Should not run"}>
                {v.vote === "up" ? <ThumbsUp aria-hidden="true" /> : <ThumbsDown aria-hidden="true" />}
              </span>
              <span className="master-list-text">
                <a href={v.url} target="_blank" rel="noopener noreferrer">
                  {v.headline}
                </a>
                <small>
                  {[
                    v.date ? formatEditionDate(v.date) : "",
                    v.source,
                    v.reasons.map((r) => DOWN_REASONS[r]).join(", "),
                    v.remove ? "taken out" : "",
                    v.sent ? "" : "waiting to send",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                {v.note && <small className="master-note">&ldquo;{v.note}&rdquo;</small>}
              </span>
              <button
                type="button"
                className="master-undo"
                onClick={async () => {
                  await takeBackVote(v.id);
                  toast("Vote taken back");
                }}
              >
                Undo
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="master-actions">
        <button
          type="button"
          className="btn btn-quiet"
          disabled={list.length === 0}
          onClick={() => {
            const blob = new Blob([votesCsv(list)], { type: "text/csv" });
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = `good-news-daily-votes-${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          }}
        >
          <Download aria-hidden="true" />
          <span>Download as a spreadsheet</span>
        </button>
      </div>

      <p className="master-small">
        The picker reads these votes every morning: as examples of what to choose and what to skip, and a source
        with many &ldquo;shouldn&rsquo;t run&rdquo; votes is marked down. &ldquo;Taken out&rdquo; stories leave the
        edition for everyone within about 20 minutes.
      </p>
      <p className="master-small">
        The app on your home screen counts as a separate phone. To use it there too, open it, tap the magnifier on the Saved tab,
        search for &ldquo;master&rdquo; and send the code it gives you.
      </p>
      <button
        type="button"
        className="master-forget"
        onClick={() => {
          if (window.confirm("Turn off the master profile on this phone? Your votes stay saved on the server.")) forgetMaster();
        }}
      >
        Turn off on this phone
      </button>
    </section>
  );
}
