import masters from "@/data/masters.json";
import { readVotes, storeReady, updateVotes } from "@/lib/server/votes-store";
import { cleanVote, masterCode } from "@/lib/votes";

/**
 * The master profile's one door (lib/votes.ts says how a phone becomes the
 * master). Every request carries the phone's key; the key's code must be in
 * data/masters.json for anything but "status".
 *
 *   status   is this phone approved? (answers for any key)
 *   list     the votes so far
 *   vote     add or change the vote on one story
 *   unvote   take a vote back
 */
const APPROVED = new Set<string>((masters as { codes?: string[] }).codes ?? []);
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const key = typeof body?.key === "string" ? body.key : "";
  if (key.length < 32 || key.length > 128) return json({ error: "bad-key" }, 400);
  const code = await masterCode(key);
  const approved = APPROVED.has(code);
  const action = body?.action;

  if (action === "status") return json({ approved, code, storage: storeReady() || process.env.NODE_ENV !== "production" });
  if (!approved) return json({ error: "not-master" }, 403);
  if (!storeReady() && process.env.NODE_ENV === "production") return json({ error: "storage" }, 503);

  try {
    if (action === "list") {
      const { file } = await readVotes();
      return json({ votes: Object.values(file.votes) });
    }
    if (action === "vote") {
      const vote = cleanVote(body?.vote);
      if (!vote) return json({ error: "bad-vote" }, 400);
      await updateVotes((file) => {
        file.votes[vote.id] = vote;
      });
      return json({ ok: true });
    }
    if (action === "unvote") {
      const id = typeof body?.id === "string" ? body.id.slice(0, 40) : "";
      if (!id) return json({ error: "bad-id" }, 400);
      await updateVotes((file) => {
        delete file.votes[id];
      });
      return json({ ok: true });
    }
  } catch {
    return json({ error: "storage" }, 503);
  }
  return json({ error: "bad-action" }, 400);
}
