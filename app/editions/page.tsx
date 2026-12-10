import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { listEditions } from "@/lib/edition";
import { formatLongDate } from "@/lib/format";

export const metadata: Metadata = {
  title: "Earlier editions",
  description: "Every past edition of Good News Daily, newest first.",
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

      <h1>Earlier editions</h1>
      <p className="lede">Missed a day? Each morning&rsquo;s good news is kept here.</p>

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
    </main>
  );
}
