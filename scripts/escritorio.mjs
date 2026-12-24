#!/usr/bin/env node
/* Puerta de escritorio (plan 2027, fase 3): cada ruta a 1280, 1440 y 1920,
 * en el material publicado y en vidrio. Falla si algo se sale por el costado,
 * si un panel queda más angosto que su contenido (texto recortado) o si una
 * vista de trabajo vuelve a ser una columna de 720 centrada.
 *   node scripts/escritorio.mjs [baseUrl] [outDir]
 *   ANCHOS=1440 MATERIALES=vidrio RUTAS=plan/presupuesto node scripts/escritorio.mjs */
import { chromium } from "./lib/navegador.mjs";
import fs from "node:fs";
import path from "node:path";
import { sembrarSesion } from "./lib/qa-session.mjs";

const [baseUrl = "http://127.0.0.1:5173", out = "qa-escritorio"] = process.argv.slice(2);
const RUTAS = process.env.RUTAS?.split(",") ?? [
  "inicio/resumen",
  "movimientos/todos", "movimientos/gastos", "movimientos/ingresos", "movimientos/reembolsos", "movimientos/por-anotar",
  "plan/presupuesto", "plan/proximos", "plan/fijos", "plan/metas",
  "deudas/tarjetas", "deudas/cuotas", "deudas/prestamos",
  "cuentas/resumen", "cuentas/medios", "categorias", "analisis/resumen", "analisis/gastos", "analisis/patrimonio", "analisis/informe",
  "settings/menu", "settings/cuenta", "settings/perfiles", "settings/iphone", "settings/moneda", "settings/avisos", "settings/apariencia", "settings/datos-respaldo"
];
const ANCHOS = (process.env.ANCHOS ?? "1280,1440,1920").split(",").map(Number);
const MATERIALES = (process.env.MATERIALES ?? "actual,vidrio").split(",");
/* Vistas de trabajo: en escritorio ancho no pueden quedar en 720 centradas. */
const DE_TRABAJO = { "plan/presupuesto": ".personal-plan", categorias: ".category-board", "movimientos/todos": ".movements-view" };

fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const fallas = [];
for (const material of MATERIALES) {
  for (const ancho of ANCHOS) {
    const context = await browser.newContext({ viewport: { width: ancho, height: 1000 }, deviceScaleFactor: 1, reducedMotion: "reduce", timezoneId: "America/Lima" });
    await context.clock.setFixedTime(new Date("2026-12-11T12:00:00-05:00"));
    await sembrarSesion(context);
    await context.addInitScript((m) => { try { if (m !== "actual") localStorage.setItem("flowtracker.material", m); } catch {} }, material);
    const page = await context.newPage();
    page.on("pageerror", (e) => fallas.push(`${material} ${ancho} pageerror ${e.message}`));
    await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Cargar demo completa/ }).click();
    await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
    await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
    for (const ruta of RUTAS) {
      await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(300);
      const hallazgos = await page.evaluate((trabajo) => {
        const found = [];
        const vw = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth > vw + 1) found.push(`la página se desborda: ${document.documentElement.scrollWidth} > ${vw}`);
        const main = document.querySelector(".main-content");
        if (main && main.scrollWidth > main.clientWidth + 1) found.push(`el contenido se desborda: ${main.scrollWidth} > ${main.clientWidth}`);
        for (const panel of document.querySelectorAll(".main-content :is(section, .domain-panel, .house-card)")) {
          const r = panel.getBoundingClientRect();
          if (r.width === 0 || getComputedStyle(panel).overflowX !== "visible") continue;
          if (panel.scrollWidth > panel.clientWidth + 2) found.push(`panel recortado: .${[...panel.classList].join(".")} (${panel.scrollWidth} > ${panel.clientWidth})`);
        }
        if (trabajo && vw >= 1280) {
          const el = document.querySelector(trabajo);
          if (el && el.getBoundingClientRect().width <= 740) found.push(`${trabajo} sigue en una columna angosta (${Math.round(el.getBoundingClientRect().width)} px)`);
        }
        return found.slice(0, 8);
      }, DE_TRABAJO[ruta] ?? null);
      for (const h of hallazgos) fallas.push(`${material} ${ancho} ${ruta}: ${h}`);
      await page.screenshot({ path: path.join(out, `${material}-${ancho}__${ruta.replace("/", "-")}.png`), animations: "disabled" });
    }
    await context.close();
  }
}
await browser.close();
if (fallas.length) { console.error(fallas.join("\n")); console.error(`\n${fallas.length} hallazgos · capturas en ${out}`); process.exit(1); }
console.log(`ok · ${RUTAS.length} rutas × ${ANCHOS.length} anchos × ${MATERIALES.length} materiales · capturas en ${out}`);
