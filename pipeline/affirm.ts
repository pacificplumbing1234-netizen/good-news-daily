import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { callStructured, cleanCopy, describeError, loadPrompt } from "./llm";

const AffirmSchema = z.object({ affirmation: z.string() });

export function fallbackAffirmation(seed: string): string {
  const lines = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "pipeline", "fallback-affirmations.json"), "utf8"),
  ) as string[];
  // Stable per date, so re-running a day does not change the line.
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return lines[h % lines.length];
}

const WORN_ENDINGS =
  /good things are still happening|progress is real|still counts?|pay(s|ing) off|quiet sign|adds up/i;

function acceptable(s: string): boolean {
  const count = s.trim().split(/\s+/).length;
  return count >= 5 && count <= 18 && !/[!\u2014\u2015]/.test(s) && !WORN_ENDINGS.test(s);
}

export async function affirm(
  headlines: string[],
  date: string,
  log: (msg: string) => void,
  /** closing lines from the last few editions, newest first */
  recent: string[] = [],
): Promise<{ affirmation: string; source: "model" | "fallback" }> {
  const recentBlock = recent.length
    ? `\n\nLines from recent days (do not reuse their shape, opening word, or ending):\n${recent.map((r) => `- ${r}`).join("\n")}`
    : "";
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const result = await callStructured({
        system: loadPrompt("affirm"),
        user: `Today's headlines:\n${headlines.map((h) => `- ${h}`).join("\n")}${recentBlock}`,
        schema: AffirmSchema,
        maxTokens: 2000,
      });
      const text = cleanCopy(result.affirmation).replace(/^["']|["']$/g, "");
      if (acceptable(text)) return { affirmation: text, source: "model" };
      log(`affirmation attempt ${attempt} broke a rule: "${text}"`);
    }
  } catch (err) {
    log(`affirmation call failed, using a fallback line: ${describeError(err)}`);
  }
  return { affirmation: fallbackAffirmation(date), source: "fallback" };
}
