// One-off: renders the app icon PNGs and app/icon.svg from one drawing.
// Run with: node scripts/make-icons.mjs
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";

// A jar with a heart inside. Full-bleed square (no rounded corners): the OS applies its own mask.
const art = (scale = 1, rounded = false) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#150e1a"${rounded ? ' rx="112"' : ""}/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <rect x="176" y="92" width="160" height="40" rx="20" fill="#f8ede6"/>
    <path d="M168 150h176c36 26 56 62 56 104v102a72 72 0 0 1-72 72H184a72 72 0 0 1-72-72V254c0-42 20-78 56-104z" fill="none" stroke="#f8ede6" stroke-width="26" stroke-linejoin="round"/>
    <path d="M256 366s-66-40-66-88a36 36 0 0 1 66-20 36 36 0 0 1 66 20c0 48-66 88-66 88z" fill="#ff7d8c"/>
  </g>
</svg>`;

mkdirSync("public/icons", { recursive: true });
const render = (svg, size, file) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toFile(file);

await render(art(1), 192, "public/icons/icon-192.png");
await render(art(1), 512, "public/icons/icon-512.png");
// Maskable icons keep the drawing inside the central safe zone.
await render(art(0.74), 512, "public/icons/maskable-512.png");
await render(art(0.9), 180, "app/apple-icon.png");
writeFileSync("app/icon.svg", art(1, true).trim() + "\n");
console.log("icons written");
