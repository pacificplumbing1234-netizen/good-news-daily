import { USER_AGENT } from "./sources";

/**
 * Photo quality bar. A card is a tall, full-screen frame on a phone that is up
 * to 1200 pixels wide, so a 420x240 thumbnail turns to mush and a very wide
 * banner loses most of itself to the crop. Anything that fails here is skipped
 * in favor of the next image source, and finally the designed color panel.
 */
// 600, not 640 (2026-12-14): News-Medical, a busy health source, serves 620x480
// og:images, and a story with no photo no longer runs at all.
export const MIN_PHOTO_WIDTH = 600;
export const MIN_PHOTO_HEIGHT = 360;
export const MAX_PHOTO_ASPECT = 2.4; // width / height

export interface Dimensions {
  width: number;
  height: number;
}

/** Reads pixel dimensions from the first bytes of a PNG, JPEG, GIF, WebP, or AVIF file. */
export function imageDimensions(buf: Buffer): Dimensions | null {
  // PNG: signature, then the IHDR chunk
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47 && buf.toString("latin1", 12, 16) === "IHDR") {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // GIF
  if (buf.length >= 10 && buf.toString("latin1", 0, 3) === "GIF") {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  // WebP (three encodings)
  if (buf.length >= 30 && buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") {
    const kind = buf.toString("latin1", 12, 16);
    if (kind === "VP8X") return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    if (kind === "VP8 ") return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    if (kind === "VP8L") {
      const bits = buf.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
  }
  // JPEG: walk the segments to the start-of-frame marker
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = buf[i + 1];
      if (marker === 0xff) {
        i++; // padding
        continue;
      }
      const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isFrame) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2; // markers without a length
        continue;
      }
      i += 2 + buf.readUInt16BE(i + 2);
    }
    return null; // frame header is past the bytes we read (huge metadata block)
  }
  // AVIF / HEIF: the "ispe" box carries the size
  if (buf.length >= 12 && buf.toString("latin1", 4, 8) === "ftyp") {
    const ispe = buf.indexOf("ispe", 0, "latin1");
    if (ispe > 0 && ispe + 16 <= buf.length) {
      return { width: buf.readUInt32BE(ispe + 8), height: buf.readUInt32BE(ispe + 12) };
    }
  }
  return null;
}

export type PhotoVerdict =
  | { ok: true; size: Dimensions | null }
  | { ok: false; reason: string; size: Dimensions | null };

export function judgePhoto(size: Dimensions | null): PhotoVerdict {
  // Unknown size (unreadable header, blocked range request): give it the benefit
  // of the doubt. The card still falls back to its color panel if it fails to load.
  if (!size || size.width <= 0 || size.height <= 0) return { ok: true, size: null };
  if (size.width < MIN_PHOTO_WIDTH || size.height < MIN_PHOTO_HEIGHT) {
    return { ok: false, reason: `too small (${size.width}x${size.height})`, size };
  }
  if (size.width / size.height > MAX_PHOTO_ASPECT) {
    return { ok: false, reason: `too wide (${size.width}x${size.height})`, size };
  }
  return { ok: true, size };
}

/** One small request: the first 96 KB of the image is enough to read its size. */
export async function probePhoto(url: string): Promise<PhotoVerdict> {
  const MAX = 96 * 1024;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "image/*,*/*;q=0.5", Range: `bytes=0-${MAX - 1}` },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      await res.body?.cancel().catch(() => {});
      // A dead link is not a usable photo; anything else unclear passes.
      return res.status === 404 || res.status === 410
        ? { ok: false, reason: `missing (HTTP ${res.status})`, size: null }
        : { ok: true, size: null };
    }
    const type = res.headers.get("content-type") ?? "";
    if (type && !type.startsWith("image/") && !type.startsWith("application/octet-stream")) {
      await res.body.cancel().catch(() => {});
      return { ok: false, reason: `not an image (${type.split(";")[0]})`, size: null };
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < MAX) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
    await reader.cancel().catch(() => {});
    return judgePhoto(imageDimensions(Buffer.concat(chunks)));
  } catch {
    return { ok: true, size: null };
  } finally {
    clearTimeout(timer);
  }
}
