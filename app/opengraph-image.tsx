import { ImageResponse } from "next/og";
import { CATEGORIES } from "@/lib/categories";
import { APP_NAME } from "@/lib/share";
import { CATEGORY_IDS } from "@/lib/types";

export const alt = "Good News Daily: a short daily feed of genuinely good news";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#14110e";
const PAPER = "#f6efe4";

/** Site-wide preview image for links to the home page. */
export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px",
          backgroundColor: INK,
          backgroundImage: `radial-gradient(900px 560px at 50% 0%, #7a5200 0%, ${INK} 68%)`,
          color: PAPER,
        }}
      >
        <div style={{ display: "flex" }}>
          {CATEGORY_IDS.map((id) => (
            <div
              key={id}
              style={{
                display: "flex",
                width: 28,
                height: 28,
                borderRadius: 999,
                marginRight: 16,
                backgroundColor: CATEGORIES[id].accent,
              }}
            />
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              fontSize: 124,
              fontWeight: 700,
              lineHeight: 1,
              letterSpacing: "-0.03em",
            }}
          >
            {APP_NAME}
          </div>
          <div style={{ display: "flex", marginTop: 28, fontSize: 42, color: "#cdc4b5" }}>
            Real progress from around the world. A few minutes, then it ends.
          </div>
        </div>
      </div>
    ),
    size,
  );
}
