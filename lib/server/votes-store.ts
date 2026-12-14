import fs from "node:fs";
import path from "node:path";
import { BlobPreconditionFailedError, get, put } from "@vercel/blob";
import type { VotesFile } from "../votes";

// Server only. The owner's votes live in one small private file in the
// project's Vercel Blob store (created 2026-12-14 at Blake's yes; free on the
// Hobby plan, which includes 1 GB, 10,000 reads and 2,000 writes a month).
// A vote is one read and one write; the pipeline and the timer read it.
// Without the store (local development) a file in .cache stands in.

const PATHNAME = "feedback/votes.json";
const DEV_FILE = path.join(process.cwd(), ".cache", "votes-dev.json");
const empty = (): VotesFile => ({ votes: {}, updatedAt: "" });

/** The store is connected to the project (Vercel adds these when it is). */
export function storeReady(): boolean {
  return Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
}

const devFileInUse = () => !storeReady() && process.env.NODE_ENV !== "production";

function parse(text: string): VotesFile {
  try {
    const f = JSON.parse(text) as Partial<VotesFile>;
    return { votes: f.votes && typeof f.votes === "object" ? f.votes : {}, updatedAt: f.updatedAt ?? "" };
  } catch {
    return empty();
  }
}

export async function readVotes(): Promise<{ file: VotesFile; etag?: string }> {
  if (devFileInUse()) {
    try {
      return { file: parse(fs.readFileSync(DEV_FILE, "utf8")) };
    } catch {
      return { file: empty() };
    }
  }
  const result = await get(PATHNAME, { access: "private", useCache: false });
  if (!result || result.statusCode !== 200) return { file: empty() };
  return { file: parse(await new Response(result.stream).text()), etag: result.blob.etag };
}

/**
 * Change the votes and write them back. If another write landed in between
 * (the file's tag changed), read again and redo the change, up to three times.
 */
export async function updateVotes(change: (file: VotesFile) => void): Promise<VotesFile> {
  for (let attempt = 1; ; attempt++) {
    const { file, etag } = await readVotes();
    change(file);
    file.updatedAt = new Date().toISOString();
    const body = JSON.stringify(file);
    if (devFileInUse()) {
      fs.mkdirSync(path.dirname(DEV_FILE), { recursive: true });
      fs.writeFileSync(DEV_FILE, body);
      return file;
    }
    try {
      await put(PATHNAME, body, {
        access: "private",
        contentType: "application/json",
        addRandomSuffix: false,
        allowOverwrite: true,
        ...(etag ? { ifMatch: etag } : {}),
      });
      return file;
    } catch (err) {
      if (err instanceof BlobPreconditionFailedError && attempt < 3) continue;
      throw err;
    }
  }
}
