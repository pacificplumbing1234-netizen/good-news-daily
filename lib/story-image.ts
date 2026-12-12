// Share pictures (1080 x 1920, the size of a phone story), drawn in the browser
// on a canvas: nothing is generated on the server, so it costs nothing and
// works for any edition. Type only, no publisher photo (we do not have the
// right to redistribute their pictures). A story picture always credits its
// source.
//
// Three kinds:
//   "number"   a big figure on the category's color, for stories that have one
//   "headline" the headline and first sentence on dark, for any story
//   streak     the reader's day count (drawStreakImage)
//   recap      the reader's week in numbers (drawRecapImage)
//
// Instagram and others lay their own controls over the top and bottom of a
// story, and the reader adds a link sticker by hand, so text stays in the
// middle and a band above the app's mark is left empty for the sticker.

import { CATEGORIES, STAGE_LABELS } from "./categories";
import { firstSentence, formatLongDate } from "./format";
import type { KeyNumber } from "./key-number";
import { APP_NAME } from "./share";
import type { Story } from "./types";

const W = 1080;
const H = 1920;
const PAD = 96;
const TEXT_W = W - PAD * 2;

const SAFE_TOP = 300;
/** Text ends by here; from here to the mark is free for a link sticker. */
const TEXT_BOTTOM = 1300;
const MARK_Y = 1560;

const INK = "#14110e";
const PAPER = "#f6efe4";
const PAPER_DIM = "#cdc4b5";
const PAPER_FAINT = "#958c7f";

const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export type StoryImageStyle = "number" | "headline";

export interface StoryImageInput {
  story: Story;
  style: StoryImageStyle;
  /** required for the "number" style */
  keyNumber?: KeyNumber | null;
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

function loadSvg(markup: string | undefined, color: string): Promise<HTMLImageElement | null> {
  if (!markup) return Promise.resolve(null);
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

function newCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.textBaseline = "alphabetic";
  return { canvas, ctx };
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not draw the picture"))), "image/png");
  });
}

/** Largest size (stepping down) at which `text` fits `maxLines` lines of `width`. */
function fitLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: (size: number) => string,
  sizes: { from: number; to: number; step: number },
  width: number,
  maxLines: number,
  tracking = 0,
): { size: number; lines: string[] } {
  let size = sizes.from;
  let lines: string[] = [];
  for (; size >= sizes.to; size -= sizes.step) {
    ctx.font = font(size);
    setSpacing(ctx, size * tracking);
    lines = wrap(ctx, text, width, maxLines + 1);
    if (lines.length <= maxLines && !lines[lines.length - 1].endsWith("…")) return { size, lines };
  }
  size = sizes.to;
  ctx.font = font(size);
  setSpacing(ctx, size * tracking);
  return { size, lines: wrap(ctx, text, width, maxLines) };
}

/** The app's mark and address, low on the picture but above where reply bars sit. */
function drawMark(
  ctx: CanvasRenderingContext2D,
  o: { serif: string; icon: HTMLImageElement | null; line: string; name: string; rule: string; sub: string; small: string },
) {
  ctx.strokeStyle = o.rule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, MARK_Y - 64);
  ctx.lineTo(W - PAD, MARK_Y - 64);
  ctx.stroke();

  let mx = PAD;
  if (o.icon) {
    ctx.drawImage(o.icon, mx, MARK_Y - 40, 46, 46);
    mx += 46 + 16;
  }
  ctx.font = `500 46px ${o.serif}`;
  setSpacing(ctx, -0.3);
  ctx.fillStyle = o.name;
  ctx.fillText(APP_NAME, mx, MARK_Y);

  ctx.font = `400 28px ${SANS}`;
  setSpacing(ctx, 0.2);
  ctx.fillStyle = o.small;
  ctx.fillText(o.line, PAD, MARK_Y + 52);
}

/**
 * The app's name inside the picture's text block: at the right of its first
 * row, or centered. The mark at the bottom alone is easy to trim off before a
 * picture is reposted; this one cannot go without cutting into the story.
 */
function drawBrandTag(
  ctx: CanvasRenderingContext2D,
  o: { serif: string; icon: HTMLImageElement | null; y: number; h: number; color: string; align: "right" | "center"; clearLeft?: number },
) {
  const iconSize = 40;
  ctx.font = `500 40px ${o.serif}`;
  setSpacing(ctx, -0.3);
  const textW = Math.ceil(ctx.measureText(APP_NAME).width);
  const total = textW + (o.icon ? iconSize + 12 : 0);
  const x = o.align === "right" ? W - PAD - total : Math.round((W - total) / 2);
  // No room beside a long first label: leave it out instead of crowding it.
  if (o.clearLeft !== undefined && x < o.clearLeft + 32) return;
  const before = ctx.textAlign;
  ctx.textAlign = "left";
  if (o.icon) ctx.drawImage(o.icon, x, o.y + (o.h - iconSize) / 2, iconSize, iconSize);
  ctx.fillStyle = o.color;
  ctx.fillText(APP_NAME, x + (o.icon ? iconSize + 12 : 0), o.y + o.h / 2 + 14);
  ctx.textAlign = before;
}

async function ready(serif: string, sample: string) {
  // Make sure the serif is loaded, or the first picture would fall back to Georgia.
  await Promise.all([
    document.fonts.load(`500 80px ${serif}`, sample),
    document.fonts.load(`500 44px ${serif}`, APP_NAME),
  ]).catch(() => undefined);
}

export async function drawStoryImage(input: StoryImageInput): Promise<Blob> {
  return input.style === "number" && input.keyNumber ? drawNumber(input, input.keyNumber) : drawHeadline(input);
}

// ---------------------------------------------------------------- headline

async function drawHeadline(input: StoryImageInput): Promise<Blob> {
  const { story, date, host } = input;
  const meta = CATEGORIES[story.category];
  const serif = serifFamily();
  const { canvas, ctx } = newCanvas();
  await ready(serif, story.headline);

  const [catIcon, appIcon] = await Promise.all([
    loadSvg(input.categoryIcon, INK),
    loadSvg(input.appIcon, CATEGORIES.energy.accent),
  ]);

  // background: warm ink with a soft glow in the category's color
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

  // measure the text block so it can sit centered in the text area
  const head = fitLines(ctx, story.headline, (s) => `500 ${s}px ${serif}`, { from: 100, to: 64, step: 4 }, TEXT_W, 5, -0.015);
  const headLead = Math.round(head.size * 1.1);

  ctx.font = `400 42px ${SANS}`;
  setSpacing(ctx, 0);
  const ledeLines = wrap(ctx, firstSentence(story.summary), TEXT_W, head.lines.length >= 5 ? 3 : 4);
  const ledeLead = 60;

  const CHIP_H = 80;
  const STAGE_H = 58;
  const blockH =
    CHIP_H + 56 + head.lines.length * headLead + 36 + ledeLines.length * ledeLead + (story.stage ? 40 + STAGE_H : 0) + 56 + 40;
  let y = Math.max(SAFE_TOP, Math.round((SAFE_TOP + TEXT_BOTTOM) / 2 - blockH / 2));

  // category chip
  ctx.font = `600 38px ${SANS}`;
  setSpacing(ctx, 0.4);
  const iconSize = 42;
  const chipW = Math.ceil(ctx.measureText(meta.label).width) + 40 + (catIcon ? iconSize + 12 : 0) + 4;
  ctx.fillStyle = meta.accent;
  pill(ctx, PAD, y, chipW, CHIP_H);
  ctx.fill();
  let cx = PAD + 24;
  if (catIcon) {
    ctx.drawImage(catIcon, cx, y + (CHIP_H - iconSize) / 2, iconSize, iconSize);
    cx += iconSize + 12;
  }
  ctx.fillStyle = INK;
  ctx.fillText(meta.label, cx, y + CHIP_H / 2 + 13);
  drawBrandTag(ctx, { serif, icon: appIcon, y, h: CHIP_H, color: "rgba(246, 239, 228, 0.9)", align: "right", clearLeft: PAD + chipW });
  y += CHIP_H + 56;

  // headline
  ctx.font = `500 ${head.size}px ${serif}`;
  setSpacing(ctx, -head.size * 0.015);
  ctx.fillStyle = PAPER;
  for (const line of head.lines) {
    y += headLead;
    ctx.fillText(line, PAD, y - Math.round(headLead * 0.22));
  }
  y += 36;

  // first sentence of the summary
  ctx.font = `400 42px ${SANS}`;
  setSpacing(ctx, 0);
  ctx.fillStyle = PAPER_DIM;
  for (const line of ledeLines) {
    y += ledeLead;
    ctx.fillText(line, PAD, y - 14);
  }

  // how far along the evidence is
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

  // credit
  y += 56;
  ctx.font = `400 32px ${SANS}`;
  setSpacing(ctx, 0);
  ctx.fillStyle = PAPER_FAINT;
  const place = story.location.isGlobal ? "Global" : story.location.label;
  ctx.fillText(wrap(ctx, place ? `via ${story.source.name}  ·  ${place}` : `via ${story.source.name}`, TEXT_W, 1)[0], PAD, y + 8);

  drawMark(ctx, {
    serif,
    icon: appIcon,
    line: `${formatLongDate(date)}  ·  ${host}`,
    name: PAPER,
    rule: "rgba(246, 239, 228, 0.14)",
    sub: PAPER_DIM,
    small: PAPER_FAINT,
  });
  return toBlob(canvas);
}

// ------------------------------------------------------------------ number

async function drawNumber(input: StoryImageInput, key: KeyNumber): Promise<Blob> {
  const { story, date, host } = input;
  const meta = CATEGORIES[story.category];
  const serif = serifFamily();
  const { canvas, ctx } = newCanvas();
  await ready(serif, `${key.value} ${key.label}`);

  // Dark type on the category's bright color.
  const SOFT = "rgba(20, 17, 14, 0.72)";
  const [catIcon, appIcon] = await Promise.all([loadSvg(input.categoryIcon, meta.accent), loadSvg(input.appIcon, INK)]);

  ctx.fillStyle = meta.accent;
  ctx.fillRect(0, 0, W, H);
  // a little light from above, a little weight below, so the flat color has depth
  const light = ctx.createRadialGradient(W * 0.3, H * 0.12, 0, W * 0.3, H * 0.12, W * 1.1);
  light.addColorStop(0, "rgba(255, 255, 255, 0.26)");
  light.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, W, H);
  const weight = ctx.createLinearGradient(0, H * 0.55, 0, H);
  weight.addColorStop(0, "rgba(20, 17, 14, 0)");
  weight.addColorStop(1, "rgba(20, 17, 14, 0.14)");
  ctx.fillStyle = weight;
  ctx.fillRect(0, 0, W, H);

  // the number: as large as one line allows
  let numSize = 380;
  for (; numSize > 150; numSize -= 10) {
    ctx.font = `500 ${numSize}px ${serif}`;
    setSpacing(ctx, -numSize * 0.035);
    if (ctx.measureText(key.value).width <= TEXT_W) break;
  }
  const numLead = Math.round(numSize * 0.92);

  // what it counts (the writer's phrase, or our headline for older editions)
  const label = fitLines(ctx, key.label, (s) => `500 ${s}px ${serif}`, { from: 84, to: 56, step: 4 }, TEXT_W, 5, -0.012);
  const labelLead = Math.round(label.size * 1.12);

  const CHIP_H = 80;
  const blockH = CHIP_H + 40 + numLead + 28 + label.lines.length * labelLead + 48 + 40;
  let y = Math.max(SAFE_TOP, Math.round((SAFE_TOP + TEXT_BOTTOM) / 2 - blockH / 2));

  // category chip, dark on the color
  ctx.font = `600 38px ${SANS}`;
  setSpacing(ctx, 0.4);
  const iconSize = 42;
  const chipW = Math.ceil(ctx.measureText(meta.label).width) + 40 + (catIcon ? iconSize + 12 : 0) + 4;
  ctx.fillStyle = INK;
  pill(ctx, PAD, y, chipW, CHIP_H);
  ctx.fill();
  let cx = PAD + 24;
  if (catIcon) {
    ctx.drawImage(catIcon, cx, y + (CHIP_H - iconSize) / 2, iconSize, iconSize);
    cx += iconSize + 12;
  }
  ctx.fillStyle = meta.accent;
  ctx.fillText(meta.label, cx, y + CHIP_H / 2 + 13);
  drawBrandTag(ctx, { serif, icon: appIcon, y, h: CHIP_H, color: INK, align: "right", clearLeft: PAD + chipW });
  y += CHIP_H + 40;

  // number
  ctx.font = `500 ${numSize}px ${serif}`;
  setSpacing(ctx, -numSize * 0.035);
  ctx.fillStyle = INK;
  y += numLead;
  ctx.fillText(key.value, PAD - numSize * 0.03, y - Math.round(numSize * 0.1));
  y += 28;

  // label
  ctx.font = `500 ${label.size}px ${serif}`;
  setSpacing(ctx, -label.size * 0.012);
  ctx.fillStyle = INK;
  for (const line of label.lines) {
    y += labelLead;
    ctx.fillText(line, PAD, y - Math.round(labelLead * 0.24));
  }

  // stage and credit on one line
  y += 48;
  ctx.font = `400 32px ${SANS}`;
  setSpacing(ctx, 0);
  ctx.fillStyle = SOFT;
  const credit = story.stage ? `${STAGE_LABELS[story.stage]}  ·  via ${story.source.name}` : `via ${story.source.name}`;
  ctx.fillText(wrap(ctx, credit, TEXT_W, 1)[0], PAD, y + 8);

  drawMark(ctx, {
    serif,
    icon: appIcon,
    line: `${formatLongDate(date)}  ·  ${host}`,
    name: INK,
    rule: "rgba(20, 17, 14, 0.28)",
    sub: SOFT,
    small: SOFT,
  });
  return toBlob(canvas);
}

// ------------------------------------------------------------------ streak

// The flame from components/Streak.tsx, in its 24-unit box.
const FLAME_OUTER =
  "M12 1.75c.62 3.18 2.45 5 4.2 6.84C17.93 10.42 19.25 12.4 19.25 15.1a7.25 7.25 0 1 1-14.5 0c0-2.4 1.04-4.15 2.5-5.6.3 1.56 1.14 2.7 2.38 3.32C9.3 9.36 10.36 5.12 12 1.75z";
const FLAME_INNER =
  "M12.1 12.1c.32 1.56 1.25 2.5 2.08 3.43.63.72 1.07 1.46 1.07 2.5a3.25 3.25 0 1 1-6.5 0c0-1.26.63-2.2 1.48-2.94.2.74.62 1.26 1.25 1.57-.2-1.66.1-3.32.62-4.56z";

export async function drawStreakImage(input: { days: number; line: string; host: string; appIcon?: string }): Promise<Blob> {
  const serif = serifFamily();
  const { canvas, ctx } = newCanvas();
  await ready(serif, `${input.days} ${input.line}`);
  const appIcon = await loadSvg(input.appIcon, CATEGORIES.energy.accent);

  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 640, 0, W / 2, 640, 760);
  glow.addColorStop(0, "rgba(255, 154, 60, 0.42)");
  glow.addColorStop(0.5, "rgba(255, 154, 60, 0.12)");
  glow.addColorStop(1, "rgba(255, 154, 60, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  drawBrandTag(ctx, { serif, icon: appIcon, y: 262, h: 60, color: "rgba(246, 239, 228, 0.9)", align: "center" });

  // flame, 336px tall, centered
  const scale = 14;
  const fx = W / 2 - 12 * scale;
  const fy = 360;
  ctx.save();
  ctx.translate(fx, fy);
  ctx.scale(scale, scale);
  const outer = ctx.createLinearGradient(0, 1.75, 0, 22.35);
  outer.addColorStop(0, "#ffd25e");
  outer.addColorStop(1, "#ff6a2b");
  ctx.fillStyle = outer;
  ctx.fill(new Path2D(FLAME_OUTER));
  const inner = ctx.createLinearGradient(0, 12.1, 0, 21.3);
  inner.addColorStop(0, "#fff6d6");
  inner.addColorStop(1, "#ffc64d");
  ctx.fillStyle = inner;
  ctx.fill(new Path2D(FLAME_INNER));
  ctx.restore();

  // the count
  const text = String(input.days);
  ctx.textAlign = "center";
  let numSize = 380;
  for (; numSize > 200; numSize -= 10) {
    ctx.font = `500 ${numSize}px ${serif}`;
    setSpacing(ctx, -numSize * 0.03);
    if (ctx.measureText(text).width <= TEXT_W) break;
  }
  const numBase = 1060;
  const num = ctx.createLinearGradient(0, numBase - numSize * 0.72, 0, numBase);
  num.addColorStop(0, "#ffd25e");
  num.addColorStop(1, "#ff7a2f");
  ctx.fillStyle = num;
  ctx.fillText(text, W / 2, numBase);

  ctx.font = `700 40px ${SANS}`;
  setSpacing(ctx, 6);
  ctx.fillStyle = "#ffb86b";
  ctx.fillText("DAY STREAK", W / 2 + 3, numBase + 84);

  const line = fitLines(ctx, input.line, (s) => `500 ${s}px ${serif}`, { from: 64, to: 48, step: 4 }, TEXT_W, 2, -0.012);
  ctx.font = `500 ${line.size}px ${serif}`;
  setSpacing(ctx, -line.size * 0.012);
  ctx.fillStyle = PAPER;
  let y = numBase + 84 + 60;
  for (const l of line.lines) {
    y += Math.round(line.size * 1.15);
    ctx.fillText(l, W / 2, y);
  }
  ctx.textAlign = "left";

  drawMark(ctx, {
    serif,
    icon: appIcon,
    line: `Good news, every morning  ·  ${input.host}`,
    name: PAPER,
    rule: "rgba(246, 239, 228, 0.14)",
    sub: PAPER_DIM,
    small: PAPER_FAINT,
  });
  return toBlob(canvas);
}

// ------------------------------------------------------------------- recap

/** "My week in good news": the reader's type for the week and up to four numbers. */
export async function drawRecapImage(input: {
  /** "Dec 6 to Dec 12" */
  range: string;
  /** "The Naturalist", or a plain line when the week has no type */
  title: string;
  stats: { value: string; label: string }[];
  accent: string;
  host: string;
  appIcon?: string;
}): Promise<Blob> {
  const serif = serifFamily();
  const { canvas, ctx } = newCanvas();
  await ready(serif, `${input.title} ${input.stats.map((s) => s.value).join(" ")}`);
  const appIcon = await loadSvg(input.appIcon, CATEGORIES.energy.accent);

  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.2, 380, 0, W * 0.2, 380, 1100);
  glow.addColorStop(0, `${input.accent}66`);
  glow.addColorStop(0.55, `${input.accent}1c`);
  glow.addColorStop(1, `${input.accent}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // First row: whose week this is, with the app's name beside it (inside the
  // text block, so it survives cropping).
  ctx.font = `700 36px ${SANS}`;
  setSpacing(ctx, 6);
  ctx.fillStyle = input.accent;
  ctx.fillText("MY WEEK", PAD, SAFE_TOP + 40);
  drawBrandTag(ctx, { serif, icon: appIcon, y: SAFE_TOP - 4, h: 60, color: "rgba(246, 239, 228, 0.9)", align: "right", clearLeft: PAD + 220 });
  ctx.font = `400 36px ${SANS}`;
  setSpacing(ctx, 0.2);
  ctx.fillStyle = PAPER_DIM;
  ctx.fillText(input.range, PAD, SAFE_TOP + 100);

  const title = fitLines(ctx, input.title, (s) => `500 ${s}px ${serif}`, { from: 168, to: 104, step: 8 }, TEXT_W, 2, -0.02);
  ctx.font = `500 ${title.size}px ${serif}`;
  setSpacing(ctx, -title.size * 0.02);
  ctx.fillStyle = PAPER;
  let y = SAFE_TOP + 150;
  for (const l of title.lines) {
    y += Math.round(title.size * 1.02);
    ctx.fillText(l, PAD, y);
  }

  // Up to four numbers, two to a row, ending at TEXT_BOTTOM.
  const rows = Math.ceil(input.stats.length / 2);
  const rowH = 232;
  const top = Math.max(y + 110, TEXT_BOTTOM - rows * rowH + 40);
  input.stats.forEach((stat, i) => {
    const x = PAD + (i % 2) * (TEXT_W / 2 + 12);
    const base = top + Math.floor(i / 2) * rowH + 118;
    let size = 132;
    for (; size > 72; size -= 6) {
      ctx.font = `500 ${size}px ${serif}`;
      setSpacing(ctx, -size * 0.03);
      if (ctx.measureText(stat.value).width <= TEXT_W / 2 - 36) break;
    }
    ctx.fillStyle = input.accent;
    ctx.fillText(stat.value, x, base);
    ctx.font = `600 34px ${SANS}`;
    setSpacing(ctx, 0.2);
    ctx.fillStyle = PAPER_DIM;
    ctx.fillText(stat.label, x + 2, base + 54);
  });

  drawMark(ctx, {
    serif,
    icon: appIcon,
    line: `Good news, every morning  ·  ${input.host}`,
    name: PAPER,
    rule: "rgba(246, 239, 228, 0.14)",
    sub: PAPER_DIM,
    small: PAPER_FAINT,
  });
  return toBlob(canvas);
}
