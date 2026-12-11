import type { Metadata } from "next";
import { YourPage } from "@/components/YourPage";

export const metadata: Metadata = {
  title: "Your page",
  description: "Your reading streak and saved stories, kept on your own device.",
  robots: { index: false }, // the same empty shell for everyone; the content lives on each device
};

export default function Me() {
  return <YourPage />;
}
