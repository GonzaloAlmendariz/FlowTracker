/* Los íconos de la app instalada (Gonzalo, 2026-09-26: «cuando la guardo en
 * mi homescreen no se ve tan bien»).
 *
 * El ícono era el monograma gris sobre fondo transparente, pegado a los
 * bordes: el iPhone lo rellenaba y lo recortaba sin aire. Aquí se dibuja el
 * mismo monograma (public/generated/ft-mark.svg, salida de identity:compile)
 * en crema sobre el degradado oliva del riel, centrado y con margen, a cada
 * tamaño por separado para que ninguno sea un reescalado borroso.
 *
 *   node scripts/app-icons.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const mark = fs.readFileSync(path.join(root, "public/generated/ft-mark.svg"), "utf8");
const inner = mark.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

// Colores de la identidad (src/generated/tokens.css): el riel y la crema del tema.
const TOP = "#56673B";
const BOTTOM = "#2D371F";
const CREAM = "#F3EBD7";
// Caja real del monograma en su viewBox de 300 (medida con getBBox).
const BOX = { x: 27.38, y: 0, w: 245.23, h: 300 };

const iconSvg = (size, markShare) => {
  const scale = (size * markShare) / BOX.h;
  const tx = size / 2 - (BOX.x + BOX.w / 2) * scale;
  const ty = size / 2 - (BOX.y + BOX.h / 2) * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stop-color="${TOP}"/><stop offset="1" stop-color="${BOTTOM}"/>
    </linearGradient>
    <radialGradient id="l" cx="0.3" cy="0.12" r="0.9">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.10"/><stop offset="0.6" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="url(#g)"/>
  <rect width="${size}" height="${size}" fill="url(#l)"/>
  <g transform="translate(${tx} ${ty}) scale(${scale})" fill="${CREAM}" fill-rule="evenodd">${inner}</g>
</svg>`;
};

// Tamaño, archivo y cuánto ocupa el monograma del alto. El «maskable» deja
// el monograma dentro de la zona segura (círculo del 80 %) de Android.
const outputs = [
  [180, "public/icons/apple-touch-icon.png", 0.56],
  [192, "public/icons/ft-192.png", 0.56],
  [512, "public/icons/ft-512.png", 0.56],
  [512, "public/icons/ft-maskable-512.png", 0.46]
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [size, file, share] of outputs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${iconSvg(size, share)}</body></html>`);
  await page.screenshot({ path: path.join(root, file), clip: { x: 0, y: 0, width: size, height: size } });
  console.log(`${file} · ${size}px`);
}
fs.writeFileSync(path.join(root, "public/icons/ft-app-icon.svg"), iconSvg(1024, 0.56));
await browser.close();
