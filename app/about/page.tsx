import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL, REPO_URL } from "@/lib/site";
import { APP_NAME } from "@/lib/share";
import { SOURCES } from "@/pipeline/sources";

export const metadata: Metadata = {
  title: "About",
  description: "What Good News Daily is, the bar every story has to clear, privacy, and our sources.",
};

export default function About() {
  // One row per publisher (several have more than one feed).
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
        and the planet, with a little wonder. About thirty stories a day, one per swipe, and then it ends.
      </p>
      <p>
        It is not a replacement for the news. It sits alongside it, as a reminder that a great deal
        is quietly getting better while the headlines are busy elsewhere. Missed a day?{" "}
        <Link href="/editions">Earlier editions</Link> are kept, and every past story can be
        searched.
      </p>

      <h2>The bar every story has to clear</h2>
      <ol>
        <li>
          <strong>Progress and wonder.</strong> Life getting better for people, animals, and the
          planet, plus the discoveries, records, and inventions that make the world feel bigger.
          The test is simple: would you be glad you read it, and might you tell a friend?
        </li>
        <li>
          <strong>Big enough to matter.</strong> A story should reach many people, a whole species
          or place, or change what we know. One person&rsquo;s good deed is lovely, and it is not
          what this feed is for.
        </li>
        <li>
          <strong>Honest about how far along it is.</strong> Every card shows the stage of the
          evidence (early research, clinical trial, approved, happening now, or milestone). Early
          findings are welcome when they are striking, and they are labeled as early. A mouse study
          says &ldquo;in mice.&rdquo; Nothing is called a cure unless a treatment is approved and
          curative.
        </li>
        <li>
          <strong>No filler.</strong> No celebrity news, sales pitches, advice lists, or politics,
          and no story that starts with something sad to get to something nice.
        </li>
        <li>
          <strong>Short.</strong> A headline of twelve words or fewer and two sentences on the
          card. Open a story and there are about three more, when we have enough to write them
          honestly. Some stories have fewer.
        </li>
        <li>
          <strong>Finite.</strong> When you reach the end, you are caught up. There is no infinite
          feed.
        </li>
      </ol>

      <h2>How it is made</h2>
      <p>
        Through the day a small program reads the public news feeds of the publishers listed at the
        bottom of this page. Each morning an AI editor (Claude, from Anthropic) picks the stories
        that clear the bar, no more than two on any one subject, and writes a short headline and
        summary in our own words. A good story that does not fit one morning may run within the
        next few days.
      </p>
      <p>
        Stories are found only in those feeds. For a story we are about to run, the editor may
        also read that story&rsquo;s own page, once, to get the facts right and the summary
        fuller. It does this only where the publisher&rsquo;s site allows automated readers, it
        leaves alone any site that asks AI systems to stay away, and it never goes around a
        paywall or a block. Nothing from the page is kept or shown. We never copy articles: the
        summary is a few sentences of our own, checked so that it does not repeat the
        publisher&rsquo;s wording. Every card credits its source and links to the original story,
        which is where the real reporting lives.
      </p>
      <p>
        Summaries are written by software and can be wrong. If something looks off, the original
        story is one tap away, and we would like to hear about it.
      </p>

      <h2>Privacy</h2>
      <p>
        No accounts, no login, no cookies, and no ads. Your reading progress, your streak, the stories you save, and the tally behind your weekly recap (how many stories of each kind
        you read, which countries they came from, and at what hour) are kept only in your own
        browser. We never receive them, and clearing your browser&rsquo;s data clears them too.
        A morning reminder, if you set one, lives in your own calendar; we keep no record of it.
        Your browser also keeps a copy of the day&rsquo;s edition so it opens without a connection.
        Searching past stories happens in your browser too: what you type is never sent to us.
      </p>
      <p>
        We count page visits with a cookie-free counter (Vercel Web Analytics), so we can tell
        whether anyone is reading and whether people come back. It records things like which page
        was opened and the kind of device. For visits to the front page your browser adds one
        word, worked out on your own device: new, returning, or daily reader. That word is all we
        learn. There is no name, no ID, and nothing that could single you out, and the counter
        does not follow you across sites.
      </p>
      <p>
        Publishers&rsquo; photos are resized by our host for speed. When a resized copy is not
        available, your browser loads the photo straight from the publisher, the same as visiting
        any web page that shows their pictures. Stock photos load straight from Unsplash or
        Pexels, as they ask.
      </p>

      <h2>Photos</h2>
      <p>
        When a publisher provides a photo with its story, the card shows that photo, credited to
        them. When there is none, or it is too small to look right, we may use a stock photo from{" "}
        <a href="https://unsplash.com/?utm_source=good_news_daily&utm_medium=referral">Unsplash</a> or{" "}
        <a href="https://www.pexels.com">Pexels</a>, credited to the photographer and marked as a
        stock photo, not from the story. A story with no photo at all does not run.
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
          . Publishers who would like their feed removed, or their pages left unread, can use the
          same link.
        </p>
      )}

      <h2>Sources</h2>
      <p>The {sources.length} publishers whose public feeds we read.</p>
      <ul className="source-grid">
        {sources.map((s) => (
          <li key={s.name}>
            <a href={s.homepage} target="_blank" rel="noopener noreferrer">
              {s.name}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
