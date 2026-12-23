#!/usr/bin/env node
/* Censo visual (plan 2027, fase 0): cada dirección de la app en cuatro
 * variantes —escritorio, teléfono, teléfono oscuro y escritorio oscuro— con la
 * demo completa, comparada píxel a píxel con una línea base.
 *
 *   node scripts/censo.mjs [baseUrl] --base     guarda la línea base
 *   node scripts/censo.mjs [baseUrl]            compara con la línea base
 *   CENSO_SOLO=phone,desk node scripts/censo.mjs …   sólo esas variantes
 *
 * La línea base vive en qa-censo/base (fuera de git: pesa decenas de MB y es
 * de esta máquina). Es la red para cambios que no deberían verse —partir el
 * CSS, mover código— y el registro de los que sí: el informe dice qué rutas
 * cambiaron y cuánto, y deja cada diferencia como imagen en qa-censo/diff.
 *
 * Compara en el navegador con un canvas para no sumar dependencias. */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { sembrarSesion } from "./lib/qa-session.mjs";

const args = process.argv.slice(2);
const baseUrl = args.find((arg) => !arg.startsWith("--")) ?? "http://127.0.0.1:4173";
const saveBase = args.includes("--base");
const root = path.resolve("qa-censo");
const outDir = path.join(root, saveBase ? "base" : "actual");
const diffDir = path.join(root, "diff");
fs.mkdirSync(outDir, { recursive: true });
if (!saveBase) fs.mkdirSync(diffDir, { recursive: true });

export const RUTAS = [
  "inicio/resumen",
  "movimientos/todos", "movimientos/gastos", "movimientos/ingresos", "movimientos/por-anotar",
  "plan/presupuesto", "plan/proximos", "plan/fijos", "plan/metas",
  "deudas/tarjetas", "deudas/cuotas", "deudas/prestamos",
  "cuentas/resumen", "cuentas/medios", "categorias", "analisis/resumen", "analisis/gastos", "analisis/flujo", "analisis/patrimonio", "analisis/informe",
  "settings/menu", "settings/cuenta", "settings/perfiles", "settings/iphone", "settings/moneda", "settings/avisos", "settings/apariencia", "settings/datos-respaldo"
];
const VARIANTES = {
  desk: { viewport: { width: 1440, height: 2000 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  dark: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "dark" },
  deskdark: { viewport: { width: 1440, height: 2000 }, colorScheme: "dark" }
};
const solo = process.env.CENSO_SOLO?.split(",");

const launch = async () => {
  try { return await chromium.launch(); } catch { return chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }); }
};
const browser = await launch();
const report = [];
for (const [variante, options] of Object.entries(VARIANTES)) {
  if (solo && !solo.includes(variante)) continue;
  /* La fecha y el reloj quedan fijos: la demo se arma alrededor de «hoy» y
     un día distinto movería todas las cifras. */
  const context = await browser.newContext({ ...options, deviceScaleFactor: 1, reducedMotion: "reduce", timezoneId: "America/Lima" });
  await context.clock.setFixedTime(new Date("2026-12-11T12:00:00-05:00"));
  await sembrarSesion(context);
  const page = await context.newPage();
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  for (const ruta of RUTAS) {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const file = `${variante}__${ruta.replace("/", "-")}.png`;
    await page.screenshot({ path: path.join(outDir, file), fullPage: true, animations: "disabled" });
    report.push({ variante, ruta, file });
  }
  await context.close();
}

if (saveBase) {
  console.log(JSON.stringify({ result: "base", capturas: report.length, dir: outDir }, null, 2));
  await browser.close();
  process.exit(0);
}

// Comparar: cada par se dibuja en un canvas y se cuentan los píxeles distintos.
const page = await (await browser.newContext()).newPage();
const results = [];
for (const item of report) {
  const basePath = path.join(root, "base", item.file);
  if (!fs.existsSync(basePath)) { results.push({ ...item, estado: "sin-base" }); continue; }
  const a = fs.readFileSync(basePath).toString("base64");
  const b = fs.readFileSync(path.join(outDir, item.file)).toString("base64");
  const out = await page.evaluate(async ({ a, b }) => {
    const load = (src) => new Promise((resolve) => { const img = new Image(); img.onload = () => resolve(img); img.src = `data:image/png;base64,${src}`; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    const w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
    const draw = (img) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
    const da = draw(ia), db = draw(ib);
    const diff = document.createElement("canvas"); diff.width = w; diff.height = h;
    const dx = diff.getContext("2d"); const out = dx.createImageData(w, h);
    let changed = 0;
    for (let i = 0; i < da.length; i += 4) {
      const delta = Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]);
      if (delta > 24) { changed++; out.data[i] = 220; out.data[i + 3] = 255; } else { out.data[i] = out.data[i + 1] = out.data[i + 2] = 235; out.data[i + 3] = 255; }
    }
    dx.putImageData(out, 0, 0);
    return { changed, total: w * h, sameSize: ia.width === ib.width && ia.height === ib.height, png: changed ? diff.toDataURL("image/png").split(",")[1] : null };
  }, { a, b });
  if (out.png) fs.writeFileSync(path.join(diffDir, item.file), Buffer.from(out.png, "base64"));
  /* Unas decenas de píxeles en un gráfico de 7 000 px de alto son ruido de
     dibujo (antialias de una curva), no un cambio: se reportan pero no fallan. */
  const noise = out.sameSize && out.changed / out.total < 0.00005;
  results.push({ ...item, estado: out.changed === 0 && out.sameSize ? "igual" : noise ? "ruido" : "cambió", pixeles: out.changed, porcentaje: Number(((out.changed / out.total) * 100).toFixed(3)), mismoTamano: out.sameSize });
}
await browser.close();
const changed = results.filter((r) => r.estado === "cambió" || r.estado === "sin-base");
const noise = results.filter((r) => r.estado === "ruido").map((r) => `${r.variante} ${r.ruta}: ${r.pixeles} px`);
console.log(JSON.stringify({ result: changed.length ? "changed" : "identical", capturas: results.length, ruido: noise, cambiaron: changed.map(({ file, ...rest }) => rest) }, null, 2));
process.exit(changed.length ? 1 : 0);
