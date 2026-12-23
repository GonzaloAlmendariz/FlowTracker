/* Los íconos de la app instalada (Gonzalo, 2026-09-26: «cuando la guardo en
 * mi homescreen no se ve tan bien»).
 *
 * El ícono era el monograma gris sobre fondo transparente, pegado a los
 * bordes: el iPhone lo rellenaba y lo recortaba sin aire. Aquí se dibuja el
 * mismo monograma (public/generated/ft-mark.svg, salida de identity:compile)
 * en crema sobre el degradado oliva del riel, centrado y con margen, a cada
 * tamaño por separado para que ninguno sea un reescalado borroso.
 *
 * El ícono del Mac (electron/assets) es el mismo dibujo en la forma del Mac:
 * el cuadrado redondeado de 824 en un lienzo de 1024, con su sombra, porque
 * el Dock no recorta el ícono como el iPhone. Antes quedaba el gris de julio.
 *
 *   node scripts/app-icons.mjs
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "./lib/navegador.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const mark = fs.readFileSync(path.join(root, "public/generated/ft-mark.svg"), "utf8");
const inner = mark.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

// Colores de la identidad (src/generated/tokens.css): el riel y la crema del tema.
const TOP = "#56673B";
const BOTTOM = "#2D371F";
const CREAM = "#F3EBD7";
// Caja real del monograma en su viewBox de 300 (medida con getBBox).
const BOX = { x: 27.38, y: 0, w: 245.23, h: 300 };

const markGroup = (size, height) => {
  const scale = height / BOX.h;
  const tx = size / 2 - (BOX.x + BOX.w / 2) * scale;
  const ty = size / 2 - (BOX.y + BOX.h / 2) * scale;
  return `<g transform="translate(${tx} ${ty}) scale(${scale})" fill="${CREAM}" fill-rule="evenodd">${inner}</g>`;
};

const gradients = `<linearGradient id="g" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stop-color="${TOP}"/><stop offset="1" stop-color="${BOTTOM}"/>
    </linearGradient>
    <radialGradient id="l" cx="0.3" cy="0.12" r="0.9">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.10"/><stop offset="0.6" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>`;

// La plantilla de íconos del Mac: placa de 824/1024, radio 185.4/1024.
const macIconSvg = (size) => {
  const k = size / 1024;
  const plate = `x="${100 * k}" y="${100 * k}" width="${824 * k}" height="${824 * k}" rx="${185.4 * k}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    ${gradients}
    <filter id="s" x="-10%" y="-10%" width="120%" height="125%">
      <feDropShadow dx="0" dy="${10 * k}" stdDeviation="${10 * k}" flood-color="#000000" flood-opacity="0.28"/>
    </filter>
  </defs>
  <rect ${plate} fill="url(#g)" filter="url(#s)"/>
  <rect ${plate} fill="url(#l)"/>
  ${markGroup(size, 824 * k * 0.56)}
</svg>`;
};

const iconSvg = (size, markShare) => {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    ${gradients}
  </defs>
  <rect width="${size}" height="${size}" fill="url(#g)"/>
  <rect width="${size}" height="${size}" fill="url(#l)"/>
  ${markGroup(size, size * markShare)}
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

/* La casa del correo de invitación: el mismo dibujo que la entrada (el ícono
   `house` de lucide sobre grafito). Va como imagen porque un correo no pinta
   SVG, a tres veces los 56 px con que se muestra. */
await page.setViewportSize({ width: 168, height: 168 });
await page.setContent(`<html><body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" width="168" height="168" viewBox="0 0 56 56">
  <rect width="56" height="56" rx="16" fill="#1C1C1A"/>
  <g transform="translate(15 15) scale(1.0833)" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></g>
</svg></body></html>`);
await page.screenshot({ path: path.join(root, "public/icons/correo-casa.png"), omitBackground: true, clip: { x: 0, y: 0, width: 168, height: 168 } });

// El .icns del Mac: cada tamaño del iconset dibujado aparte, fondo transparente.
const render = async (size, file) => {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${macIconSvg(size)}</body></html>`);
  await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
};
const iconset = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ft-icon-")), "FlowTracker.iconset");
fs.mkdirSync(iconset);
for (const base of [16, 32, 128, 256, 512]) {
  await render(base, path.join(iconset, `icon_${base}x${base}.png`));
  await render(base * 2, path.join(iconset, `icon_${base}x${base}@2x.png`));
}
await render(1024, path.join(root, "electron/assets/FlowTracker-1024.png"));
execFileSync("iconutil", ["-c", "icns", iconset, "-o", path.join(root, "electron/assets/FlowTracker.icns")]);
console.log("electron/assets/FlowTracker.icns · 16–1024px");
await browser.close();
