#!/usr/bin/env node
/* Regla de Gonzalo: las tarjetas de una misma fila miden lo mismo.
 * Recorre las rutas en PC e iPad y falla si dos tarjetas que comparten fila
 * (hermanas o de columnas vecinas) empiezan o terminan a distinta altura.
 *   node scripts/filas-parejas.mjs [baseUrl]
 *   ANCHOS=1024 RUTAS=categorias node scripts/filas-parejas.mjs */
import { chromium } from "./lib/navegador.mjs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:5173";
const RUTAS = process.env.RUTAS?.split(",") ?? [
  "inicio/resumen", "movimientos/todos", "plan/presupuesto", "plan/proximos", "plan/fijos", "plan/metas",
  "deudas/tarjetas", "deudas/cuotas", "deudas/prestamos", "cuentas/resumen", "cuentas/medios", "categorias",
  "analisis/resumen", "analisis/gastos", "analisis/ingresos", "analisis/flujo", "analisis/presupuesto", "analisis/patrimonio", "analisis/deudas", "analisis/metas", "analisis/fechas",
  "settings/cuenta", "settings/perfiles", "settings/iphone", "settings/moneda", "settings/avisos", "settings/apariencia", "settings/datos-respaldo"
];
const ANCHOS = (process.env.ANCHOS ?? "820,1024,1180,1280,1366,1440,1920,2560").split(",").map(Number);

const medir = () => {
  const TARJETA = ".house-card, .domain-panel, .paper-section, .task-block, .debt-band, .por-resolver, .goal-summary-item";
  const raiz = document.querySelector(".page-frame-body");
  const cajas = [...raiz.querySelectorAll(TARJETA)]
    /* La lista de Ajustes es navegación, como la barra lateral: no es una
       tarjeta que acompañe a la de al lado. */
    .filter((e) => !e.matches(".ajustes-grupo") && !e.parentElement.closest(TARJETA) && e.getBoundingClientRect().width > 0)
    .map((e) => { const r = e.getBoundingClientRect(); return { n: `.${[...e.classList].slice(-1)} «${(e.innerText ?? "").trim().split("\n")[0].slice(0, 24)}»`, x: r.left, d: r.right, y: r.top, b: r.bottom }; });
  const fallas = [];
  for (const [i, a] of cajas.entries()) for (const c of cajas.slice(i + 1)) {
    const alLado = a.d <= c.x + 1 || c.d <= a.x + 1;
    if (!alLado || Math.abs(a.y - c.y) > 60) continue;
    /* Una columna puede apilar varias tarjetas junto a una sola: vale si la
       última de la pila termina donde termina la otra. */
    const fin = (t, otra) => Math.max(...cajas.filter((k) => Math.abs(k.x - t.x) < 2 && Math.abs(k.d - t.d) < 2 && k.y >= t.y - 1 && k.y < otra.b - 1).map((k) => k.b));
    const ba = fin(a, c), bc = fin(c, a);
    if (Math.abs(a.y - c.y) > 1.5) fallas.push(`${a.n} y ${c.n} empiezan a ${Math.round(Math.abs(a.y - c.y))} px`);
    if (Math.abs(ba - bc) > 1.5) fallas.push(`${a.n} y ${c.n} terminan a ${Math.round(Math.abs(ba - bc))} px`);
  }
  return fallas;
};

const browser = await chromium.launch();
const fallas = [];
const uno = async (ancho) => {
  const context = await browser.newContext({ viewport: { width: ancho, height: 1000 }, reducedMotion: "reduce", timezoneId: "America/Lima" });
  await context.clock.setFixedTime(new Date("2026-12-22T12:00:00-05:00"));
  await sembrarSesion(context);
  const page = await context.newPage();
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  for (const ruta of RUTAS) {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    for (const f of await page.evaluate(medir)) fallas.push(`${ancho} ${ruta}: ${f}`);
  }
  await context.close();
};
for (let i = 0; i < ANCHOS.length; i += 4) await Promise.all(ANCHOS.slice(i, i + 4).map(uno));
await browser.close();
if (fallas.length) { console.error(fallas.sort().join("\n")); console.error(`\n${fallas.length} filas disparejas`); process.exit(1); }
console.log(`ok · ${RUTAS.length} rutas × ${ANCHOS.length} anchos: cada fila con su mismo alto`);
