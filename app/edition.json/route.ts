import { loadLatest } from "@/lib/edition";

/**
 * The date of the newest edition, and nothing else. Built once per deploy. An
 * open page asks for it to learn that a newer edition is out (lib/next-edition.ts),
 * which matters most for a home-screen app that wakes up showing yesterday.
 */
export function GET() {
  return Response.json({ date: loadLatest()?.date ?? null });
}
