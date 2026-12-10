// One-off: renders the app icon PNGs from the same drawing as app/icon.svg.
// Run with: node scripts/make-icons.mjs
import sharp from "sharp";
import { mkdirSync } from "node:fs";

// Full-bleed square (no rounded corners): the OS applies its own mask.
const art = (scale = 1) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#14110e"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <g stroke="#ffc64d" stroke-width="24" stroke-linecap="round">
      <line x1="256" y1="92" x2="256" y2="140"/>
      <line x1="126" y1="146" x2="160" y2="180"/>
      <line x1="386" y1="146" x2="352" y2="180"/>
    </g>
    <path d="M146 322a110 110 0 0 1 220 0z" fill="#ffc64d"/>
    <rect x="96" y="346" width="320" height="24" rx="12" fill="#f6efe4"/>
    <rect x="164" y="400" width="184" height="24" rx="12" fill="#f6efe4" opacity=".45"/>
  </g>
</svg>`;

mkdirSync("public/icons", { recursive: true });
const render = (svg, size, file) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toFile(file);

await render(art(1), 192, "public/icons/icon-192.png");
await render(art(1), 512, "public/icons/icon-512.png");
// Maskable icons keep the drawing inside the central safe zone.
await render(art(0.78), 512, "public/icons/maskable-512.png");
await render(art(0.92), 180, "app/apple-icon.png");
console.log("icons written");
