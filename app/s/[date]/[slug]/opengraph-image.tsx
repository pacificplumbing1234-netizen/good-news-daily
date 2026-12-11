import { ImageResponse } from "next/og";
import { CATEGORIES, STAGE_LABELS } from "@/lib/categories";
import { findStory, loadEdition } from "@/lib/edition";
import { formatEditionDate } from "@/lib/format";
import { keyNumberOf } from "@/lib/key-number";
import { APP_NAME } from "@/lib/share";

export const alt = "A good news story from Good News Daily";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#14110e";
const PAPER = "#f6efe4";
const DIM = "#cdc4b5";

/**
 * Preview picture for a shared story (what a friend sees in a text or a post).
 * It matches the share pictures: a big number on the category's color when the
 * story has one, otherwise the headline on dark.
 */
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
  const dateLabel = /^\d{4}-\d{2}-\d{2}$/.test(date) && edition ? formatEditionDate(date) : "";
  const key = story ? keyNumberOf(story) : null;

  if (story && key) {
    const numberSize = key.value.length > 12 ? 130 : key.value.length > 8 ? 170 : 220;
    const labelSize = key.label.length > 70 ? 44 : key.label.length > 46 ? 50 : 58;
    const soft = "rgba(20, 17, 14, 0.72)";
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "56px 72px",
            backgroundColor: category.accent,
            backgroundImage: "radial-gradient(900px 520px at 20% 0%, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 70%)",
            color: INK,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                padding: "12px 26px",
                borderRadius: 999,
                backgroundColor: INK,
                color: category.accent,
                fontSize: 30,
                fontWeight: 700,
              }}
            >
              {category.label}
            </div>
            <div style={{ display: "flex", fontSize: 28, color: soft }}>{dateLabel}</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div
              style={{
                display: "flex",
                fontSize: numberSize,
                lineHeight: 1,
                letterSpacing: "-0.04em",
                fontWeight: 700,
              }}
            >
              {key.value}
            </div>
            <div
              style={{
                display: "flex",
                marginTop: 14,
                fontSize: labelSize,
                lineHeight: 1.1,
                letterSpacing: "-0.015em",
                fontWeight: 600,
              }}
            >
              {key.label}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 28 }}>
            <div style={{ display: "flex", color: soft }}>
              {story.stage ? `${STAGE_LABELS[story.stage]}  ·  ` : ""}via {story.source.name}
            </div>
            <div style={{ display: "flex", fontWeight: 700 }}>{APP_NAME}</div>
          </div>
        </div>
      ),
      size,
    );
  }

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
          <div style={{ display: "flex", fontSize: 28, color: DIM }}>{dateLabel}</div>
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
