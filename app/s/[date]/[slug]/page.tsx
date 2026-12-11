import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { Feed } from "@/components/Feed";
import { findStory, listEditionDates, loadEdition, loadLatest } from "@/lib/edition";
import { picksFrom } from "@/lib/picks";
import { APP_NAME } from "@/lib/share";

type Params = Promise<{ date: string; slug: string }>;

/** Stories from the last 7 editions are prerendered; older links render on first visit. */
export function generateStaticParams() {
  const params: { date: string; slug: string }[] = [];
  for (const date of listEditionDates().slice(0, 7)) {
    for (const story of loadEdition(date)?.stories ?? []) {
      params.push({ date, slug: story.slug });
    }
  }
  // Cache Components needs at least one entry; this one resolves to the "not found" view.
  return params.length > 0 ? params : [{ date: "0000-00-00", slug: "none" }];
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { date, slug } = await params;
  const edition = loadEdition(date);
  const story = edition ? findStory(edition, slug) : undefined;
  if (!story) return { title: "Story not found" };
  return {
    title: story.headline,
    description: story.summary,
    openGraph: {
      type: "article",
      siteName: APP_NAME,
      title: story.headline,
      description: story.summary,
      url: `/s/${date}/${slug}`,
    },
    twitter: { card: "summary_large_image", title: story.headline, description: story.summary },
  };
}

function Missing() {
  return (
    <main className="page">
      <h1>That story has moved on.</h1>
      <p className="lede">The link may be old, or the story was removed. Today&rsquo;s edition is ready.</p>
      <p>
        <Link href="/">Read today&rsquo;s good news</Link>
      </p>
    </main>
  );
}

async function SharedStory({ params }: { params: Params }) {
  const { date, slug } = await params;
  const from = loadEdition(date);
  const story = from ? findStory(from, slug) : undefined;
  if (!from || !story) return <Missing />;

  // The shared story comes first, then "keep going" into today's edition.
  const today = loadLatest() ?? from;
  return (
    <AppShell picks={picksFrom(today)}>
      <Feed edition={today} lead={story} leadDate={date} />
    </AppShell>
  );
}

export default function StoryPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<main className="shell" aria-busy="true" />}>
      <SharedStory params={params} />
    </Suspense>
  );
}
