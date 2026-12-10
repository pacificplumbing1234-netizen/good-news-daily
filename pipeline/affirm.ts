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

function acceptable(s: string): boolean {
  const count = s.trim().split(/\s+/).length;
  return count >= 5 && count <= 18 && !/[!—―]/.test(s);
}

export async function affirm(
  headlines: string[],
  date: string,
  log: (msg: string) => void,
): Promise<{ affirmation: string; source: "model" | "fallback" }> {
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const result = await callStructured({
        system: loadPrompt("affirm"),
        user: `Today's headlines:\n${headlines.map((h) => `- ${h}`).join("\n")}`,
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
