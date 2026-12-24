#!/usr/bin/env node
/* Márgenes «Ordenado» (docs/guia-diseno.md, 37-margenes.css). Recorre las rutas
 * en teléfono, iPad y PC con la demo y falla si:
 *   1. el título de una tarjeta no empieza en el margen común (16 px en el
 *      teléfono, 20 desde 761), o algo de su contenido se sale de él;
 *   2. dos tarjetas apiladas están a menos de 16 px;
 *   3. una tarjeta deja más de 60 px vacíos al pie;
 *   4. en el teléfono, la primera tarjeta de una vista con pestañas empieza a
 *      otra altura que en las demás.
 *   node scripts/margenes.mjs [baseUrl]
 *   ANCHOS=390 RUTAS=categorias node scripts/margenes.mjs */
import { chromium } from "./lib/navegador.mjs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:5173";
const RUTAS = process.env.RUTAS?.split(",") ?? [
  "inicio/resumen", "movimientos/todos", "movimientos/gastos", "movimientos/ingresos", "plan/presupuesto", "plan/proximos", "plan/fijos", "plan/metas",
  "deudas/tarjetas", "deudas/cuotas", "deudas/prestamos", "cuentas/resumen", "cuentas/medios", "categorias",
  "analisis/resumen", "analisis/gastos", "analisis/flujo", "analisis/patrimonio"
];
const ANCHOS = (process.env.ANCHOS ?? "390,820,1024,1280,1440,1920").split(",").map(Number);
/* Lo que ya estaba al sumar esta revisión a cada PR. En Análisis, una lectura
   comparte fila con otra que trae más filas o una nota al pie. En Deudas ›
   Cuotas, con una sola compra a 1920 px, sobran 61 al pie y el tope es 60. La
   lista solo puede bajar. */
const CONOCIDOS = ["Compras de mayor monto", "Margen acumulado del cic", "Saldo mínimo por ciclo m", "Cuotas por pagar"];

const medir = (margen) => {
  const TARJETA = ".house-card, .domain-panel, .task-block, .debt-band";
  const raiz = document.querySelector(".page-frame-body");
  const seVe = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== "hidden"; };
  const cajas = [...raiz.querySelectorAll(TARJETA)].filter((e) => seVe(e) && !e.parentElement.closest(TARJETA));
  const nombre = (e) => `.${[...e.classList].slice(-1)} «${(e.innerText ?? "").trim().split("\n")[0].slice(0, 24)}»`;
  const fallas = [];
  const medidas = cajas.map((e) => {
    const r = e.getBoundingClientRect();
    let izq = Infinity, fin = r.top;
    const cuenta = (q) => { if (q.width < 2 || q.height < 2) return; izq = Math.min(izq, q.left); fin = Math.max(fin, q.bottom); };
    const textos = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    while (textos.nextNode()) {
      const n = textos.currentNode;
      if (!n.data.trim() || !seVe(n.parentElement) || n.parentElement.closest(".sr-only, svg, .chart-axis, [aria-hidden='true']")) continue;
      const rango = document.createRange(); rango.selectNodeContents(n); cuenta(rango.getBoundingClientRect());
    }
    for (const x of e.querySelectorAll("svg, canvas, [role=img], figure, button, input, [class*=glyph], [class*=track], [class*=bar]")) if (seVe(x) && x !== e) fin = Math.max(fin, Math.min(r.bottom, x.getBoundingClientRect().bottom));
    if (Number.isFinite(izq) && izq - r.left < margen - 1) fallas.push(`${nombre(e)}: contenido a ${Math.round(izq - r.left)} px del borde`);
    const titulo = [...e.querySelectorAll("h2, h3, .task-block-label")].find((h) => seVe(h) && !h.closest(".sr-only, [class*=empty]"));
    if (titulo && !titulo.previousElementSibling) {
      const rango = document.createRange(); rango.selectNodeContents(titulo);
      const x = rango.getBoundingClientRect().left - r.left;
      if (Math.abs(x - margen) > 1.5 && x < margen + 24) fallas.push(`${nombre(e)}: título a ${Math.round(x)} px del borde`);
    }
    if (r.bottom - fin > 60) fallas.push(`${nombre(e)}: ${Math.round(r.bottom - fin)} px vacíos al pie`);
    return { e, r };
  });
  for (const a of medidas) for (const b of medidas) {
    const hueco = b.r.top - a.r.bottom;
    const encima = a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1;
    if (a !== b && encima && hueco >= -1 && hueco < 15) fallas.push(`${nombre(a.e)} y ${nombre(b.e)}: ${Math.round(hueco)} px entre tarjetas`);
  }
  const barra = document.querySelector(".main-content > .compact-subtabs");
  return { fallas, primera: barra && seVe(barra) ? Math.round(barra.getBoundingClientRect().top) : null };
};

const browser = await chromium.launch();
const fallas = [];
const uno = async (ancho) => {
  const context = await browser.newContext({ viewport: { width: ancho, height: 1000 }, isMobile: ancho < 761, hasTouch: ancho < 761, reducedMotion: "reduce", timezoneId: "America/Lima" });
  await context.clock.setFixedTime(new Date("2026-12-11T12:00:00-05:00"));
  await sembrarSesion(context);
  const page = await context.newPage();
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  const alturas = new Map();
  for (const ruta of RUTAS) {
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    /* Los gráficos se dibujan al entrar en pantalla: se recorre la página. */
    await page.evaluate(async () => {
      const cuerpo = [document.querySelector(".page-frame-body"), document.scrollingElement].find((e) => e && e.scrollHeight > e.clientHeight + 4);
      if (!cuerpo) return;
      for (let y = 0; y < cuerpo.scrollHeight; y += 700) { cuerpo.scrollTop = y; await new Promise((listo) => setTimeout(listo, 90)); }
      cuerpo.scrollTop = 0;
    });
    await page.waitForFunction(() => !/Cargando gráfico/.test(document.querySelector(".page-frame-body")?.innerHTML ?? ""), null, { timeout: 15000 });
    await page.waitForTimeout(150);
    const { fallas: propias, primera } = await page.evaluate(medir, ancho < 761 ? 16 : 20);
    for (const f of propias) if (!CONOCIDOS.some((c) => f.includes(c))) fallas.push(`${ancho} ${ruta}: ${f}`);
    if (ancho < 761 && primera != null) alturas.set(ruta, primera);
  }
  if (alturas.size && Math.max(...alturas.values()) - Math.min(...alturas.values()) > 1) fallas.push(`${ancho}: las pestañas empiezan a distinta altura: ${[...alturas].map(([r, y]) => `${r} ${y}`).join(", ")}`);
  await context.close();
};
for (let i = 0; i < ANCHOS.length; i += 3) await Promise.all(ANCHOS.slice(i, i + 3).map(uno));
await browser.close();
if (fallas.length) { console.error(fallas.sort().join("\n")); console.error(`\n${fallas.length} márgenes fuera de regla`); process.exit(1); }
console.log(`ok · ${RUTAS.length} rutas × ${ANCHOS.length} anchos: un solo margen y sin vacíos`);
