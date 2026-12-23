#!/usr/bin/env node
/* Capturas del material de vidrio (plan 2027, fase 2): cada ruta del censo en
 * teléfono y escritorio, claro y oscuro, con material=vidrio. Sin línea base:
 * sirven para mirar, no para comparar.
 *   node scripts/vidrio-capturas.mjs [baseUrl] [outDir]
 *   CENSO_SOLO=phone RUTAS=inicio/resumen,plan/metas node scripts/vidrio-capturas.mjs … */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { sembrarSesion } from "./lib/qa-session.mjs";

const [baseUrl = "http://127.0.0.1:5173", out = "qa-vidrio"] = process.argv.slice(2);
const RUTAS = process.env.RUTAS?.split(",") ?? [
  "inicio/resumen", "inicio/gasto", "inicio/ingreso", "inicio/calendario",
  "movimientos/todos", "movimientos/gastos", "movimientos/ingresos", "movimientos/por-anotar",
  "plan/presupuesto", "plan/proximos", "plan/fijos", "plan/metas",
  "deudas/tarjetas", "deudas/cuotas", "deudas/prestamos", "deudas/evolucion",
  "cuentas/resumen", "cuentas/medios", "categorias", "analisis",
  "settings/menu", "settings/cuenta", "settings/perfiles", "settings/iphone", "settings/moneda", "settings/avisos", "settings/apariencia", "settings/datos-respaldo"
];
const VARIANTES = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  dark: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "dark" },
  desk: { viewport: { width: 1440, height: 900 } },
  deskdark: { viewport: { width: 1440, height: 900 }, colorScheme: "dark" }
};
const solo = process.env.CENSO_SOLO?.split(",");
const full = process.env.FULL === "1";
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
for (const [variante, options] of Object.entries(VARIANTES)) {
  if (solo && !solo.includes(variante)) continue;
  const context = await browser.newContext({ ...options, deviceScaleFactor: 1, reducedMotion: "reduce", timezoneId: "America/Lima" });
  await context.clock.setFixedTime(new Date("2026-12-11T12:00:00-05:00"));
  await sembrarSesion(context);
  await context.addInitScript(() => { try { localStorage.setItem("flowtracker.material", "vidrio"); } catch {} });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error("pageerror", variante, e.message));
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  for (const ruta of RUTAS) {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(out, `${variante}__${ruta.replace("/", "-")}.png`), fullPage: full, animations: "disabled" });
  }
  await context.close();
}
await browser.close();
console.log("ok", out);
