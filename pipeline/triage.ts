import pLimit from "p-limit";
import { z } from "zod";
import { CATEGORY_IDS, type CategoryId } from "../lib/types";
import { callStructured, cleanCopy, describeError, isAuthError, loadPrompt } from "./llm";
import type { RawItem } from "./normalize";

export const TRIAGE_BATCH = 25;

const TriageSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      keep: z.boolean(),
      score: z.number(),
      category: z.enum(CATEGORY_IDS),
      reason: z.string(),
    }),
  ),
});

export interface Triaged {
  item: RawItem;
  keep: boolean;
  score: number;
  category: CategoryId;
  reason: string;
}

export interface TriageCounts {
  input: number;
  batches: number;
  failedBatches: number;
  skippedItems: number;
  triaged: number;
  kept: number;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function triageBatch(system: string, batch: RawItem[]): Promise<Triaged[]> {
  const payload = batch.map((i) => ({
    id: i.id,
    source: i.sourceName,
    title: i.title,
    description: i.description,
  }));
  const result = await callStructured({
    system,
    user: `Evaluate these ${batch.length} items.\n\n${JSON.stringify(payload, null, 1)}`,
    schema: TriageSchema,
    maxTokens: 16000,
  });

  const byId = new Map(batch.map((i) => [i.id, i]));
  const out: Triaged[] = [];
  const answered = new Set<string>();
  for (const r of result.items) {
    const item = byId.get(r.id);
    if (!item || answered.has(r.id)) continue; // ignore invented or repeated ids
    answered.add(r.id);
    const score = Math.max(0, Math.min(10, Math.round(r.score)));
    out.push({
      item,
      keep: r.keep && score >= 6,
      score,
      category: r.category,
      reason: cleanCopy(r.reason).split(/\s+/).slice(0, 10).join(" "),
    });
  }
  if (out.length < batch.length * 0.8) {
    throw new Error(`only ${out.length} of ${batch.length} items answered`);
  }
  return out;
}

export async function triage(
  items: RawItem[],
  log: (msg: string) => void,
  /** added to the instructions: the owner's votes (pipeline/feedback.ts) */
  extra = "",
): Promise<{ results: Triaged[]; counts: TriageCounts }> {
  const system = loadPrompt("triage") + extra;
  const batches = chunk(items, TRIAGE_BATCH);
  const limit = pLimit(4);
  const counts: TriageCounts = {
    input: items.length,
    batches: batches.length,
    failedBatches: 0,
    skippedItems: 0,
    triaged: 0,
    kept: 0,
  };

  const settled = await Promise.all(
    batches.map((batch, index) =>
      limit(async () => {
        // Retry a failed batch once, then skip it and log.
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            return await triageBatch(system, batch);
          } catch (err) {
            if (isAuthError(err)) throw err; // no point retrying 40 batches without a key
            log(`triage batch ${index + 1}/${batches.length} attempt ${attempt} failed: ${describeError(err)}`);
          }
        }
        counts.failedBatches++;
        counts.skippedItems += batch.length;
        return [] as Triaged[];
      }),
    ),
  );

  const results = settled.flat();
  counts.triaged = results.length;
  counts.kept = results.filter((r) => r.keep).length;
  return { results, counts };
}
