import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { Feed } from "@/components/Feed";
import { listEditionDates, loadEdition, loadLatest } from "@/lib/edition";
import { formatLongDate } from "@/lib/format";
import { picksFrom } from "@/lib/picks";

type Params = Promise<{ date: string }>;

/** Every saved edition is prerendered; there are only a few hundred a year. */
export function generateStaticParams() {
  const dates = listEditionDates();
  // Cache Components needs at least one entry; this one resolves to the "not found" view.
  return dates.length > 0 ? dates.map((date) => ({ date })) : [{ date: "0000-00-00" }];
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { date } = await params;
  const edition = loadEdition(date);
  if (!edition) return { title: "Edition not found" };
  return {
    title: formatLongDate(date),
    description: `${edition.stories.length} good news stories from ${formatLongDate(date)}.`,
  };
}

async function PastEdition({ params }: { params: Params }) {
  const { date } = await params;
  const edition = loadEdition(date);
  if (!edition || edition.stories.length === 0) {
    return (
      <main className="page">
        <h1>No edition for that day.</h1>
        <p>
          <Link href="/editions">See the earlier editions</Link>
        </p>
      </main>
    );
  }
  return (
    <AppShell picks={picksFrom(loadLatest() ?? edition)}>
      <Feed edition={edition} archive />
    </AppShell>
  );
}

export default function EditionPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<main className="shell" aria-busy="true" />}>
      <PastEdition params={params} />
    </Suspense>
  );
}
