import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SearchStories } from "@/components/SearchStories";
import { listEditions } from "@/lib/edition";
import { formatLongDate } from "@/lib/format";

export const metadata: Metadata = {
  title: "Past stories",
  description: "Search every story Good News Daily has run, or open an earlier day.",
};

export default function Editions() {
  const editions = listEditions();
  // The newest edition is the home page; everything after it is "earlier".
  const [latest, ...earlier] = editions;

  return (
    <main className="page">
      <Link href="/" className="back-link">
        <ArrowLeft aria-hidden="true" />
        Today&rsquo;s edition
      </Link>

      <h1>Past stories</h1>
      <p className="lede">Search every story we have run, or open a day.</p>

      {/* The days show while the search box is empty. */}
      <SearchStories>
        <h2>By day</h2>
        {earlier.length === 0 ? (
          <p>
            Nothing here yet. {latest ? "The first edition is today’s." : ""} Come back tomorrow and
            today&rsquo;s will be waiting.
          </p>
        ) : (
          <ul className="edition-list">
            {earlier.map((e) => (
              <li key={e.date}>
                <Link href={`/editions/${e.date}`}>
                  <span className="edition-date">{formatLongDate(e.date)}</span>
                  <small>{e.count} stories</small>
                </Link>
                <p>{e.opener}</p>
              </li>
            ))}
          </ul>
        )}
      </SearchStories>
    </main>
  );
}
