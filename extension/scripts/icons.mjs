// Generate extension icons from assets/icon.svg → public/icon/{16,32,48,96,128}.png
import sharp from 'sharp';
import { mkdirSync, readFileSync } from 'node:fs';

const svg = readFileSync(new URL('../assets/icon.svg', import.meta.url));
mkdirSync(new URL('../public/icon/', import.meta.url), { recursive: true });
for (const size of [16, 32, 48, 96, 128]) {
  await sharp(svg, { density: 384 }).resize(size, size).png().toFile(new URL(`../public/icon/${size}.png`, import.meta.url).pathname);
  console.log(`icon ${size}px`);
}
