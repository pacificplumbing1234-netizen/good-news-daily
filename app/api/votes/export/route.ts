import { createRemoteJWKSet, jwtVerify } from "jose";
import { REPO } from "@/lib/site";
import { readVotes, storeReady } from "@/lib/server/votes-store";
import { VOTES_AUDIENCE } from "@/lib/votes";

/**
 * The owner's votes, for the pipeline and the timer (both run in GitHub
 * Actions). No password is stored anywhere: the caller shows a short-lived
 * token that GitHub signs for a workflow of this repository, and this checks
 * GitHub's signature, the audience and the repository.
 */
const ISSUER = "https://token.actions.githubusercontent.com";
const JWKS = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`));
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!token) return json({ error: "no-token" }, 401);
  try {
    const { payload } = await jwtVerify(token, JWKS, { issuer: ISSUER, audience: VOTES_AUDIENCE });
    if (payload.repository !== REPO) return json({ error: "wrong-repository" }, 403);
  } catch {
    return json({ error: "bad-token" }, 401);
  }
  if (!storeReady()) return json({ error: "storage" }, 503);
  try {
    const { file } = await readVotes();
    return json({ votes: Object.values(file.votes), updatedAt: file.updatedAt });
  } catch {
    return json({ error: "storage" }, 503);
  }
}
