import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL, REPO_URL } from "@/lib/site";
import { APP_NAME } from "@/lib/share";
import { SOURCES } from "@/pipeline/sources";

export const metadata: Metadata = {
  title: "About",
  description: "What Good News Daily is, the bar every story has to clear, our sources, and privacy.",
};

export default function About() {
  // One row per publisher (ScienceDaily has several feeds).
  const sources = [...new Map(SOURCES.filter((s) => s.enabled).map((s) => [s.name, s])).values()].sort(
    (a, b) => a.name.localeCompare(b.name),
  );

  return (
    <main className="page">
      <Link href="/" className="back-link">
        <ArrowLeft aria-hidden="true" />
        Today&rsquo;s edition
      </Link>

      <h1>A doom scroll, but good.</h1>
      <p className="lede">
        {APP_NAME} is a short daily feed of genuinely good news: real progress for people, animals,
        and the planet. Thirty to fifty stories each morning, one per swipe, and then it ends.
      </p>
      <p>
        It is not a replacement for the news. It sits alongside it, as a reminder that a great deal
        is quietly getting better while the headlines are busy elsewhere.
      </p>

      <h2>The bar every story has to clear</h2>
      <ol>
        <li>
          <strong>Real progress.</strong> A concrete improvement that has happened or been
          demonstrated. Not &ldquo;could,&rdquo; &ldquo;might,&rdquo; or &ldquo;aims to.&rdquo;
        </li>
        <li>
          <strong>No hype.</strong> Every card shows how far along the evidence is (early research,
          clinical trial, approved, happening now, or milestone). A mouse study says &ldquo;in
          mice.&rdquo; Nothing is called a cure unless a treatment is approved and curative.
        </li>
        <li>
          <strong>Better, not just new.</strong> A new gadget, AI model, or funding round is not good
          news. The test is whether life got better for real people or the planet.
        </li>
        <li>
          <strong>Short.</strong> A headline of twelve words or fewer and a two-sentence summary.
        </li>
        <li>
          <strong>Finite.</strong> When you reach the end, you are caught up. There is no infinite
          feed.
        </li>
      </ol>

      <h2>How it is made</h2>
      <p>
        Each morning a small program reads the public news feeds of the publishers below. An AI
        editor (Claude, from Anthropic) picks the stories that clear the bar and writes a short
        headline and summary in our own words, using only the description each publisher puts in
        its feed. We never copy full articles and never go around a paywall. Every card credits its
        source and links to the original story, which is where the real reporting lives.
      </p>
      <p>
        Summaries are written by software and can be wrong. If something looks off, the original
        story is one tap away, and we would like to hear about it.
      </p>

      <h2>Sources</h2>
      <ul className="source-list">
        {sources.map((s) => (
          <li key={s.name}>
            <a href={s.homepage} target="_blank" rel="noopener noreferrer">
              {s.name}
            </a>
          </li>
        ))}
      </ul>

      <h2>Photos</h2>
      <p>
        When a publisher provides a photo with its story, the card shows that photo, loaded
        directly from the publisher and credited to them. When there is none, we may use a stock
        photo from <a href="https://www.pexels.com">Pexels</a>, credited to the photographer and
        marked as a stock photo. Otherwise the card uses a simple color panel.
      </p>

      <h2>Privacy</h2>
      <p>
        No accounts, no login, no cookies, no ads, and no tracking of individuals. Nothing personal
        is collected. Your reading progress is kept only in your own browser so the app can remember
        where you left off, and it never leaves your device.
      </p>
      <p>
        Photos load from publishers and from Pexels, so those sites see an ordinary image request
        from your browser, the same as visiting any web page that shows their pictures.
      </p>

      <h2>Contact</h2>
      {CONTACT_EMAIL ? (
        <p>
          Spotted a mistake, or a story that should not be here? Write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      ) : (
        <p>
          Spotted a mistake, or a story that should not be here?{" "}
          <a href={`${REPO_URL}/issues`} target="_blank" rel="noopener noreferrer">
            Tell us on GitHub
          </a>
          . Publishers who would like their feed removed can use the same link.
        </p>
      )}
    </main>
  );
}
