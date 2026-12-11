import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Feed } from "@/components/Feed";
import { loadLatest } from "@/lib/edition";
import { picksFrom } from "@/lib/picks";
import { APP_NAME } from "@/lib/share";

export default function Home() {
  const edition = loadLatest();

  if (!edition || edition.stories.length === 0) {
    return (
      <main className="page">
        <h1>{APP_NAME}</h1>
        <p className="lede">The first edition is on its way. Check back in the morning.</p>
        <p>
          <Link href="/about">What this is</Link>
        </p>
      </main>
    );
  }

  return (
    <AppShell picks={picksFrom(edition)}>
      <Feed edition={edition} />
    </AppShell>
  );
}
