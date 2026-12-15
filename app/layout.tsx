import type { Metadata, Viewport } from "next";
import { Newsreader } from "next/font/google";
import { Toaster } from "sonner";
import { Offline } from "@/components/Offline";
import { ThemeWatcher } from "@/components/Theme";
import { VisitCounts } from "@/components/VisitCounts";
import { PREFS_HEAD_SCRIPT } from "@/lib/prefs-script";
import { APP_NAME, APP_TAGLINE } from "@/lib/share";
import { siteUrl } from "@/lib/site";
import "./globals.css";

// Editorial serif for headlines and the closing line. UI text uses the system font.
// One file only (no italic): the second file cost 129 KB for a single sentence.
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal"],
  axes: ["opsz"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: APP_NAME, template: `%s | ${APP_NAME}` },
  description: `${APP_TAGLINE} Thirty or more real stories of progress and wonder each day, then it ends.`,
  applicationName: APP_NAME,
  appleWebApp: { capable: true, title: "Good News", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    title: APP_NAME,
    description: APP_TAGLINE,
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // paint under the notch; content pads itself with env(safe-area-inset-*)
  interactiveWidget: "resizes-content",
  // No themeColor here: the head script writes it, to match the reader's light or dark.
  colorScheme: "dark light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the head script below may mark <html> before React loads.
    <html lang="en" className={newsreader.variable} suppressHydrationWarning>
      <head>
        {/* Runs as the page is read, before anything paints. */}
        <script id="gnd-prefs" dangerouslySetInnerHTML={{ __html: PREFS_HEAD_SCRIPT }} />
      </head>
      <body>
        {children}
        <ThemeWatcher />
        {/* Cookie-free visit counts (Vercel Web Analytics). No cookies, no ids; home-page
            visits carry one word: new, returning or daily. See components/VisitCounts.tsx. */}
        <VisitCounts />
        {/* Offline reading: keeps the day's edition on the phone (public/sw.js). */}
        <Offline />
        <Toaster
          theme="dark"
          position="top-center"
          offset={{ top: "calc(env(safe-area-inset-top, 0px) + 3.25rem)" }}
          mobileOffset={{ top: "calc(env(safe-area-inset-top, 0px) + 3.25rem)" }}
          toastOptions={{
            duration: 2200,
            style: {
              background: "#2a241d",
              color: "#f6efe4",
              border: "1px solid rgb(246 239 228 / 0.14)",
              borderRadius: "999px",
              justifyContent: "center",
              width: "fit-content",
              marginInline: "auto",
              padding: "0.7rem 1.1rem",
            },
          }}
        />
      </body>
    </html>
  );
}
