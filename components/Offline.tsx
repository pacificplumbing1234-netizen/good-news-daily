"use client";

import { useEffect } from "react";
import { toast } from "sonner";

/**
 * Turns on offline reading (public/sw.js) and says so, quietly, when the
 * connection drops. The worker runs only on the built site: while developing
 * it would serve old code, so any worker left on this address is removed.
 */
export function Offline() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV !== "production") {
      void navigator.serviceWorker.getRegistrations().then((all) => all.forEach((r) => void r.unregister()));
      if ("caches" in window) {
        void caches.keys().then((names) => names.filter((n) => n.startsWith("gnd-")).forEach((n) => void caches.delete(n)));
      }
      return;
    }

    // After the page has loaded, so it never competes with the first paint.
    const start = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then(() => navigator.serviceWorker.ready)
        .then((registration) => {
          // Tell the worker what this page used, so it can keep a copy for next time.
          const urls = performance
            .getEntriesByType("resource")
            .map((entry) => entry.name)
            .filter((name) => name.startsWith(`${window.location.origin}/_next/`));
          registration.active?.postMessage({ type: "warm", page: window.location.pathname, urls });
        })
        .catch(() => undefined); // private browsing, or blocked: the site works as before
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });

    // Opened from the home screen: ask the phone to keep the saved edition
    // even when it is short of space.
    const standalone =
      (navigator as Navigator & { standalone?: boolean }).standalone === true ||
      window.matchMedia("(display-mode: standalone)").matches;
    if (standalone) void navigator.storage?.persist?.().catch(() => false);

    // Plain words, and what still works (not just "offline").
    const lost = () =>
      toast("No connection", {
        id: "net",
        duration: 6000,
        description: "Stories you have already opened still work.",
      });
    const back = () => toast("Back online", { id: "net", duration: 2500 });
    window.addEventListener("offline", lost);
    window.addEventListener("online", back);
    if (!navigator.onLine) lost();
    return () => {
      window.removeEventListener("load", start);
      window.removeEventListener("offline", lost);
      window.removeEventListener("online", back);
    };
  }, []);

  return null;
}
