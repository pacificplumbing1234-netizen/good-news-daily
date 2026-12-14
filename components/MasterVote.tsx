"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { castVote, takeBackVote, useIsMaster, useMasterVotes } from "@/lib/master";
import type { Story } from "@/lib/types";
import { DOWN_REASONS, type DownReason } from "@/lib/votes";

/**
 * The owner's two buttons on an opened story: more like this, or should not
 * run. Rendered only on the master phone (useIsMaster); for everyone else this
 * is nothing at all, whatever link they came in by.
 */
export function MasterVote({ story, date }: { story: Story; date: string }) {
  const isMaster = useIsMaster();
  const votes = useMasterVotes();
  const current = votes[story.id];
  const [editing, setEditing] = useState(false);
  const [reasons, setReasons] = useState<DownReason[]>([]);
  const [note, setNote] = useState("");
  const [remove, setRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!isMaster) return null;

  const done = (sent: boolean, what: string) =>
    toast(what, { id: "master-vote", description: sent ? undefined : "Saved on this phone for now. It will send by itself." });

  const up = async () => {
    if (busy) return;
    setEditing(false);
    setBusy(true);
    if (current?.vote === "up") {
      await takeBackVote(story.id);
      toast("Vote taken back", { id: "master-vote" });
    } else {
      done(await castVote(story, date, { vote: "up" }), "More like this, noted");
    }
    setBusy(false);
  };

  const openDown = () => {
    setReasons(current?.vote === "down" ? current.reasons : []);
    setNote(current?.vote === "down" ? (current.note ?? "") : "");
    setRemove(current?.vote === "down" ? current.remove === true : false);
    setEditing((e) => !e);
  };

  const saveDown = async () => {
    if (busy) return;
    setBusy(true);
    const sent = await castVote(story, date, { vote: "down", reasons, note, remove });
    done(sent, remove ? "Noted, and it comes out of the edition within about 20 minutes" : "Noted. The picker will learn from it");
    setEditing(false);
    setBusy(false);
  };

  const toggle = (r: DownReason) => setReasons((list) => (list.includes(r) ? list.filter((x) => x !== r) : [...list, r]));

  return (
    <div className="master-vote">
      <p className="master-label">Only you see this</p>
      <div className="master-buttons">
        <button type="button" aria-pressed={current?.vote === "up"} disabled={busy} onClick={() => void up()}>
          <ThumbsUp aria-hidden="true" />
          More like this
        </button>
        <button
          type="button"
          aria-pressed={current?.vote === "down"}
          aria-expanded={editing}
          disabled={busy}
          onClick={openDown}
        >
          <ThumbsDown aria-hidden="true" />
          Shouldn&rsquo;t run
        </button>
      </div>

      {editing && (
        <div className="master-why">
          <p>Why? Pick any that fit.</p>
          <div className="master-chips">
            {(Object.keys(DOWN_REASONS) as DownReason[]).map((r) => (
              <button key={r} type="button" aria-pressed={reasons.includes(r)} onClick={() => toggle(r)}>
                {DOWN_REASONS[r]}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={note}
            maxLength={280}
            placeholder="A few words (optional)"
            aria-label="A few words about this story (optional)"
            onChange={(e) => setNote(e.target.value)}
          />
          <label className="master-remove">
            <input type="checkbox" checked={remove} onChange={(e) => setRemove(e.target.checked)} />
            <span>Take it out of the edition for everyone</span>
          </label>
          <div className="master-save">
            <button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={() => void saveDown()}>
              <span>Save</span>
            </button>
            {current?.vote === "down" && (
              <button
                type="button"
                className="btn btn-quiet btn-small"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await takeBackVote(story.id);
                  toast("Vote taken back", { id: "master-vote" });
                  setEditing(false);
                  setBusy(false);
                }}
              >
                <span>Take back</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
