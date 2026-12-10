# Good News Daily

A short daily feed of genuinely good news: 30 to 50 real stories of progress each morning, one full-screen card per swipe, and then it ends.

- **How it works:** a scheduled GitHub Action reads public RSS feeds, an AI editor (Claude Haiku) picks stories that clear the editorial bar and writes a short summary, and the result is committed as one JSON file per day. The Next.js site is rebuilt from that file.
- **Privacy:** no accounts, no cookies, no tracking. Reading progress stays in the reader's browser.
- **Sources:** every card credits and links its original publisher. The list is in [`pipeline/sources.ts`](pipeline/sources.ts) and on the About page.

Publishers: if you would like your feed removed, please open an issue.

See [PLAN.md](PLAN.md) for the full design and [CLAUDE.md](CLAUDE.md) for commands.
