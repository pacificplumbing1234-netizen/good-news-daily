// A story as a tall picture (1080 x 1920, the size of a phone story), drawn in
// the browser on a canvas: nothing is generated on the server, so it costs
// nothing and works for any edition. Type only, no publisher photo (we do not
// have the right to redistribute their pictures). Always credits the source.

import { CATEGORIES, STAGE_LABELS } from "./categories";
import { firstSentence, formatLongDate } from "./format";
import { APP_NAME } from "./share";
import type { Story } from "./types";

const W = 1080;
const H = 1920;
const PAD = 96;
const TEXT_W = W - PAD * 2;

// Social apps lay their own controls over the top and bottom of a story.
// Text stays between these lines.
const SAFE_TOP = 300;
const SAFE_BOTTOM = 1450;

const INK = "#14110e";
const PAPER = "#f6efe4";
const PAPER_DIM = "#cdc4b5";
const PAPER_FAINT = "#958c7f";

const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export interface StoryImageInput {
  story: Story;
  /** edition date, YYYY-MM-DD */
  date: string;
  /** the site's address without the protocol, printed small at the bottom */
  host: string;
  /** SVG markup for the category icon and the app's sunrise mark (from the page's own icons) */
  categoryIcon?: string;
  appIcon?: string;
}

/** The serif the page uses (next/font gives it a generated family name). */
function serifFamily(): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--font-newsreader").trim();
  return v ? `${v}, Georgia, serif` : "Georgia, serif";
}

function loadSvg(markup: string, color: string): Promise<HTMLImageElement | null> {
  const svg = markup.replace(/currentColor/g, color);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

/** Greedy word wrap. Ends with an ellipsis when the text needs more than `maxLines`. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= width || !line) {
      line = next;
      continue;
    }
    lines.push(line);
    line = words[i];
    if (lines.length === maxLines) {
      line = "";
      // out of room: finish the last line with an ellipsis
      let last = lines[maxLines - 1];
      while (last && ctx.measureText(`${last}…`).width > width) last = last.replace(/\s*\S+$/, "");
      lines[maxLines - 1] = `${last.replace(/[,.;:]$/, "")}…`;
      return lines;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  // letterSpacing is newer; older browsers simply skip it
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px}px`;
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
}

export async function drawStoryImage(input: StoryImageInput): Promise<Blob> {
  const { story, date, host } = input;
  const meta = CATEGORIES[story.category];
  const serif = serifFamily();

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");

  // Make sure the serif is ready, or the first picture would fall back to Georgia.
  await Promise.all([
    document.fonts.load(`500 80px ${serif}`, story.headline),
    document.fonts.load(`500 44px ${serif}`, APP_NAME),
  ]).catch(() => undefined);

  const [catIcon, appIcon] = await Promise.all([
    input.categoryIcon ? loadSvg(input.categoryIcon, INK) : Promise.resolve(null),
    input.appIcon ? loadSvg(input.appIcon, CATEGORIES.energy.accent) : Promise.resolve(null),
  ]);

  // ---- background: warm ink with a soft glow in the category's color
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.3, 0, W * 0.5, H * 0.3, W * 0.95);
  glow.addColorStop(0, `${meta.accent}55`);
  glow.addColorStop(0.55, `${meta.accent}14`);
  glow.addColorStop(1, `${meta.accent}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const low = ctx.createRadialGradient(W * 0.15, H * 0.92, 0, W * 0.15, H * 0.92, W * 0.8);
  low.addColorStop(0, "rgba(255, 198, 77, 0.10)");
  low.addColorStop(1, "rgba(255, 198, 77, 0)");
  ctx.fillStyle = low;
  ctx.fillRect(0, 0, W, H);

  // ---- measure the text block so it can sit centered between the safe lines
  ctx.textBaseline = "alphabetic";

  let headSize = 100;
  let headLines: string[] = [];
  for (; headSize >= 64; headSize -= 4) {
    ctx.font = `500 ${headSize}px ${serif}`;
    setSpacing(ctx, -headSize * 0.015);
    headLines = wrap(ctx, story.headline, TEXT_W, 6);
    if (headLines.length <= 5 && !headLines[headLines.length - 1].endsWith("…")) break;
  }
  const headLead = Math.round(headSize * 1.1);

  ctx.font = `400 42px ${SANS}`;
  setSpacing(ctx, 0);
  const lede = firstSentence(story.summary);
  const ledeLines = wrap(ctx, lede, TEXT_W, headLines.length >= 5 ? 3 : 5);
  const ledeLead = 60;

  const CHIP_H = 80;
  const STAGE_H = 58;
  const hasStage = Boolean(story.stage);
  const blockH =
    CHIP_H +
    56 +
    headLines.length * headLead +
    36 +
    ledeLines.length * ledeLead +
    (hasStage ? 40 + STAGE_H : 0) +
    56 +
    40;
  let y = Math.max(SAFE_TOP, Math.round((SAFE_TOP + SAFE_BOTTOM) / 2 - blockH / 2));

  // ---- category chip
  ctx.font = `600 38px ${SANS}`;
  setSpacing(ctx, 0.4);
  const label = meta.label;
  const iconSize = 42;
  const chipW = Math.ceil(ctx.measureText(label).width) + 40 + (catIcon ? iconSize + 12 : 0) + 4;
  ctx.fillStyle = meta.accent;
  pill(ctx, PAD, y, chipW, CHIP_H);
  ctx.fill();
  let cx = PAD + 24;
  if (catIcon) {
    ctx.drawImage(catIcon, cx, y + (CHIP_H - iconSize) / 2, iconSize, iconSize);
    cx += iconSize + 12;
  }
  ctx.fillStyle = INK;
  ctx.fillText(label, cx, y + CHIP_H / 2 + 13);
  y += CHIP_H + 56;

  // ---- headline
  ctx.font = `500 ${headSize}px ${serif}`;
  setSpacing(ctx, -headSize * 0.015);
  ctx.fillStyle = PAPER;
  for (const line of headLines) {
    y += headLead;
    ctx.fillText(line, PAD, y - Math.round(headLead * 0.22));
  }
  y += 36;

  // ---- first sentence of the summary
  ctx.font = `400 42px ${SANS}`;
  setSpacing(ctx, 0);
  ctx.fillStyle = PAPER_DIM;
  for (const line of ledeLines) {
    y += ledeLead;
    ctx.fillText(line, PAD, y - 14);
  }

  // ---- how far along the evidence is
  if (story.stage) {
    y += 40;
    ctx.font = `500 30px ${SANS}`;
    setSpacing(ctx, 0.6);
    const stage = STAGE_LABELS[story.stage];
    const sw = Math.ceil(ctx.measureText(stage).width) + 26 + 18 + 28;
    ctx.strokeStyle = "rgba(246, 239, 228, 0.28)";
    ctx.lineWidth = 2;
    pill(ctx, PAD, y, sw, STAGE_H);
    ctx.stroke();
    ctx.fillStyle = meta.accent;
    ctx.beginPath();
    ctx.arc(PAD + 26, y + STAGE_H / 2, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PAPER_DIM;
    ctx.fillText(stage, PAD + 26 + 18, y + STAGE_H / 2 + 10);
    y += STAGE_H;
  }

  // ---- credit
  y += 56;
  ctx.font = `400 32px ${SANS}`;
  setSpacing(ctx, 0);
  ctx.fillStyle = PAPER_FAINT;
  const place = story.location.isGlobal ? "Global" : story.location.label;
  const credit = wrap(ctx, place ? `via ${story.source.name}  ·  ${place}` : `via ${story.source.name}`, TEXT_W, 1)[0];
  ctx.fillText(credit, PAD, y + 8);

  // ---- the app's mark, low but above where reply bars sit
  const markY = 1560;
  ctx.strokeStyle = "rgba(246, 239, 228, 0.14)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, markY - 64);
  ctx.lineTo(W - PAD, markY - 64);
  ctx.stroke();

  let mx = PAD;
  if (appIcon) {
    ctx.drawImage(appIcon, mx, markY - 40, 46, 46);
    mx += 46 + 16;
  }
  ctx.font = `500 46px ${serif}`;
  setSpacing(ctx, -0.3);
  ctx.fillStyle = PAPER;
  ctx.fillText(APP_NAME, mx, markY);

  ctx.font = `400 28px ${SANS}`;
  setSpacing(ctx, 0.2);
  ctx.fillStyle = PAPER_FAINT;
  ctx.fillText(`${formatLongDate(date)}  ·  ${host}`, PAD, markY + 52);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not draw the picture"))), "image/png");
  });
}
