import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MasterProfile } from "@/components/MasterProfile";

export const metadata: Metadata = {
  title: "Master profile",
  // The owner's page: kept out of search engines, and linked from nowhere.
  robots: { index: false, follow: false },
};

export default function Master() {
  return (
    <main className="page">
      <Link href="/" className="back-link">
        <ArrowLeft aria-hidden="true" />
        Today&rsquo;s edition
      </Link>
      <MasterProfile />
    </main>
  );
}
