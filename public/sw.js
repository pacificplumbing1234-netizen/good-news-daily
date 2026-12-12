// Good News Daily: offline reading and quick opening.
//
// What this worker does, and the one thing it must never do:
//
//   Pages         Network first. The copy that comes back is kept, and is used
//                 only when the network fails or takes too long. A saved page
//                 is never preferred over a fresh one, so a new edition cannot
//                 be hidden by an old copy. (If an old copy is ever shown, the
//                 page itself checks /edition.json and moves to the new one;
//                 see lib/next-edition.ts.)
//   Code, fonts   Saved copy first. Their names change whenever they change.
//   Photos        Saved copy first, for photos resized by our own image
//                 service. Photos loaded straight from a publisher are left to
//                 the browser (a worker cannot see into another site's
//                 response, and browsers charge megabytes of storage for each
//                 one kept).
//   The rest      Straight to the network: /edition.json (must be fresh),
//                 the calendar file, visit counts, and the app's own data
//                 requests between pages.
//
// To switch this off for everyone: replace the file with a worker whose
// "activate" deletes the caches and calls self.registration.unregister().
// Browsers re-check this file on every visit (it is served with no-cache).

const VERSION = "v1";
const PAGES = `gnd-pages-${VERSION}`;
const STATIC = `gnd-static-${VERSION}`;
const IMAGES = `gnd-images-${VERSION}`;
const KEEP = [PAGES, STATIC, IMAGES];

const MAX_PAGES = 30;
const MAX_STATIC = 180;
const MAX_IMAGES = 120;
/**
 * How long a page may take before a saved copy is shown instead (when there
 * is one). Three seconds is the usual figure for this pattern: without a limit
 * a reader on a weak signal waits for the network to give up.
 */
const PAGE_WAIT_MS = 3000;

// Not used on purpose: "navigation preload", which would save a fraction of a
// second on each page load. It has a history of blank pages in iPhone
// home-screen apps, and nothing here could be tested on an iPhone.

const OFFLINE_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#14110e"><title>Good News Daily</title>
<style>html,body{height:100%;margin:0;background:#14110e;color:#f6efe4;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:2rem;text-align:center;box-sizing:border-box}
h1{font:500 1.75rem/1.15 ui-serif,"New York",Georgia,serif;margin:0 0 .75rem;letter-spacing:-.01em}
p{margin:0 0 1.5rem;max-width:22rem;line-height:1.5;color:#cdc4b5}
button{min-height:3rem;padding:0 1.5rem;border:0;border-radius:999px;background:#f6efe4;color:#14110e;font:600 1rem system-ui,sans-serif}</style></head>
<body><main><h1>No connection right now</h1>
<p>Open Good News Daily once with a connection and the day's stories are kept on this phone for times like this.</p>
<button onclick="location.reload()">Try again</button>
<p style="margin-top:1.25rem"><a href="/" style="color:#ffc64d">Today's stories</a></p></main></body></html>`;

self.addEventListener("install", () => {
  // A new version takes over at once, so a faulty one can always be replaced.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith("gnd-") && !KEEP.includes(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

/** Keep the newest `max` entries (a cache lists its entries oldest first). */
async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function keep(name, key, response, max) {
  try {
    const cache = await caches.open(name);
    await cache.put(key, response);
    await trim(cache, max);
  } catch {
    // storage full or blocked: carry on without a saved copy
  }
}

/** Only complete answers from our own site are worth keeping. */
const good = (res) => res && res.ok && res.type === "basic" && !res.redirected;

async function page(event) {
  const url = new URL(event.request.url);
  // One saved copy per page, whatever follows the question mark (?tab=saved).
  const key = url.origin + url.pathname;
  const cache = await caches.open(PAGES);
  // Only this page's own copy will do: another page's copy under this address
  // would start up wrong. With none, the reader gets a plain "no connection" page.
  const saved = await cache.match(key);

  const network = fetch(event.request).then((res) => {
    if (good(res)) event.waitUntil(keep(PAGES, key, res.clone(), MAX_PAGES));
    return res;
  });

  if (!saved) {
    try {
      return await network;
    } catch {
      return new Response(OFFLINE_PAGE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
  }

  // With a saved copy in hand, the network gets a few seconds; then the copy.
  let timer;
  const patience = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), PAGE_WAIT_MS);
  });
  try {
    const first = await Promise.race([network, patience]);
    if (first) return first;
    event.waitUntil(network.catch(() => undefined)); // let the slow answer finish and be kept
    return saved;
  } catch {
    return saved;
  } finally {
    clearTimeout(timer);
  }
}

// The image service answers differently by "Accept" (so its answers carry
// "Vary: Accept"). One phone always asks the same way, so a saved copy is
// right whatever the header says; without this, saved photos are never found.
const ANY = { ignoreVary: true };

async function savedFirst(request, name, max, options = ANY) {
  const cache = await caches.open(name);
  const hit = await cache.match(request, options);
  if (hit) return hit;
  const res = await fetch(request);
  if (good(res)) keep(name, request, res.clone(), max);
  return res;
}

async function freshFirst(request, name, max) {
  try {
    const res = await fetch(request);
    if (good(res)) keep(name, request, res.clone(), max);
    return res;
  } catch (err) {
    const hit = await (await caches.open(name)).match(request);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(page(event));
  } else if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    // Matched by path alone: a host may add a deployment id after the name.
    event.respondWith(savedFirst(request, STATIC, MAX_STATIC, { ignoreVary: true, ignoreSearch: true }));
  } else if (url.pathname === "/_next/image") {
    event.respondWith(savedFirst(request, IMAGES, MAX_IMAGES));
  } else if (url.pathname === "/more.json") {
    event.respondWith(freshFirst(request, PAGES, MAX_PAGES));
  }
  // Anything else goes to the network untouched.
});

const IMAGE_ACCEPT = "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8";

// The page that installs this worker loaded before the worker was in charge,
// so nothing it used was saved. It sends the list here, and the next launch
// works with no signal.
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "warm" || !Array.isArray(data.urls)) return;
  event.waitUntil(
    (async () => {
      const mine = (u) => typeof u === "string" && u.startsWith(self.location.origin + "/_next/");
      // One at a time, so saving for later never competes with what is on screen.
      for (const u of data.urls.filter(mine).slice(0, 160)) {
        const name = new URL(u).pathname === "/_next/image" ? IMAGES : STATIC;
        const cache = await caches.open(name);
        if (await cache.match(u, ANY)) continue;
        try {
          // Ask for photos the way a page does. A plain request would make the
          // image service produce (and bill) a second, heavier format.
          const res = await fetch(u, name === IMAGES ? { headers: { Accept: IMAGE_ACCEPT } } : undefined);
          if (good(res)) await cache.put(u, res);
        } catch {
          // offline already, or gone: skip it
        }
      }
      if (typeof data.page === "string" && data.page.startsWith("/")) {
        try {
          const res = await fetch(data.page);
          if (good(res)) await keep(PAGES, self.location.origin + data.page, res, MAX_PAGES);
        } catch {
          // no copy this time
        }
      }
    })(),
  );
});
