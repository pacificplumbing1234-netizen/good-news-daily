import { ImageResponse } from "next/og";
import { CATEGORIES } from "@/lib/categories";
import { findStory, loadEdition } from "@/lib/edition";
import { formatEditionDate } from "@/lib/format";
import { APP_NAME } from "@/lib/share";

export const alt = "A good news story from Good News Daily";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#14110e";
const PAPER = "#f6efe4";
const DIM = "#cdc4b5";

/** Preview image for a shared story: category color, headline, location, app name. */
export default async function Image({
  params,
}: {
  params: Promise<{ date: string; slug: string }>;
}) {
  const { date, slug } = await params;
  const edition = loadEdition(date);
  const story = edition ? findStory(edition, slug) : undefined;

  const category = story ? CATEGORIES[story.category] : CATEGORIES.energy;
  const headline = story?.headline ?? "Good news, every morning";
  const place = story?.location.isGlobal ? "Global" : story?.location.label;
  const fontSize = headline.length > 70 ? 62 : headline.length > 46 ? 72 : 84;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          backgroundColor: INK,
          backgroundImage: `radial-gradient(900px 520px at 12% 0%, ${category.deep} 0%, ${INK} 70%)`,
          color: PAPER,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "12px 26px",
              borderRadius: 999,
              backgroundColor: category.accent,
              color: INK,
              fontSize: 30,
              fontWeight: 700,
            }}
          >
            {category.label}
          </div>
          <div style={{ display: "flex", fontSize: 28, color: DIM }}>
            {/^\d{4}-\d{2}-\d{2}$/.test(date) && edition ? formatEditionDate(date) : ""}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            fontSize,
            lineHeight: 1.08,
            letterSpacing: "-0.02em",
            fontWeight: 600,
          }}
        >
          {headline}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 30,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", color: DIM }}>
            {place ? (
              <div
                style={{
                  display: "flex",
                  width: 16,
                  height: 16,
                  borderRadius: 999,
                  marginRight: 16,
                  backgroundColor: category.accent,
                }}
              />
            ) : null}
            {place ?? ""}
          </div>
          <div style={{ display: "flex", alignItems: "center", fontWeight: 700 }}>
            <div
              style={{
                display: "flex",
                width: 22,
                height: 22,
                borderRadius: 999,
                marginRight: 14,
                backgroundColor: "#ffc64d",
              }}
            />
            {APP_NAME}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
