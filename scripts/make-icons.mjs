// Generates the PWA / home-screen icons from the NEXORA logo mark (same artwork as
// src/components/shell/Logo.tsx). Run: node scripts/make-icons.mjs
import sharp from "sharp";

const defs = `
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f63e8"/><stop offset="1" stop-color="#0b1a3f"/></linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f0d79a"/><stop offset="1" stop-color="#c49a45"/></linearGradient>
  </defs>`;
const mark = `<path d="M13 34V14l22 20V14" fill="none" stroke="url(#gold)" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>`;

// "any": rounded tile, like the in-app logo.
const any = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${defs}
  <rect width="48" height="48" rx="13" fill="url(#g)"/>
  <rect x="1" y="1" width="46" height="22" rx="12" fill="white" opacity="0.16"/>${mark}</svg>`;

// "maskable" / Apple: full-bleed square; the mark is scaled into the central safe zone.
const full = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${defs}
  <rect width="48" height="48" fill="url(#g)"/>
  <g transform="translate(24 24) scale(0.72) translate(-24 -24)">${mark}</g></svg>`;

const out = [
  ["public/icons/icon-192.png", any, 192],
  ["public/icons/icon-512.png", any, 512],
  ["public/icons/icon-maskable-512.png", full, 512],
  ["public/icons/apple-touch-icon.png", full, 180],
];
for (const [file, svg, size] of out) {
  await sharp(Buffer.from(svg), { density: 72 * (size / 48) }).resize(size, size).png().toFile(file);
  console.log("✓", file);
}
