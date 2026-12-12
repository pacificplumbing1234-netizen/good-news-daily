import { listEditionDates, loadEdition } from "@/lib/edition";

/**
 * One edition's stories as data, for the search page: a result opens the whole
 * story in a sheet, and the search list itself only carries headlines. Built
 * once per deploy for every saved edition.
 */
export function generateStaticParams() {
  const dates = listEditionDates();
  // Cache Components needs at least one entry; this one answers "not found".
  return dates.length > 0 ? dates.map((date) => ({ date })) : [{ date: "0000-00-00" }];
}

export async function GET(_request: Request, { params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  const edition = loadEdition(date);
  if (!edition) return Response.json({ date, stories: [] }, { status: 404 });
  return Response.json({ date: edition.date, stories: edition.stories });
}
