#!/usr/bin/env node

/* El recorrido: cada subpestaña, de arriba abajo, con datos de verdad.
 *
 * Gonzalo, 2026-09-22: «ve subtab por subtab y comprueba que se ven bien en
 * todo el scroll, que los gráficos se ven bien, que la información es
 * consistente, tanto en el perfil personal como en el compartido».
 *
 * No sustituye a los gates: ellos comprueban afirmaciones concretas, esto
 * BARRE. Lo que busca en cada pantalla, mirando el alto completo y no sólo lo
 * que entra en el visor:
 *
 * - errores de ejecución y de consola;
 * - gráficos que ocupan sitio y no pintan nada (un `svg` sin trazos);
 * - texto roto que se escapó a la pantalla: `undefined`, `null`, `NaN`,
 *   `[object Object]`, `Invalid Date`;
 * - desbordes: algo que se sale de su contenedor o de la ventana a lo ancho;
 * - paneles vacíos sin explicación, que es un vacío que no dice por qué.
 *
 *     node scripts/recorrido.mjs http://127.0.0.1:4202 --doc /tmp/suyo.json
 *     node scripts/recorrido.mjs http://127.0.0.1:4202 --hogar
 */
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const args = process.argv.slice(2);
const baseUrl = args.find((a) => a.startsWith("http")) ?? "http://127.0.0.1:4202";
const docIndex = args.indexOf("--doc");
const docPath = docIndex >= 0 ? args[docIndex + 1] : undefined;
const anchos = args.includes("--escritorio") ? [{ width: 1280, height: 900, movil: false }] : [{ width: 402, height: 874, movil: true }];

const RUTAS_PERSONAL = [
  "inicio/tarjetas", "inicio/calendario",
  "ingresos/movimientos", "ingresos/recurrentes",
  "gastos/movimientos", "gastos/categorias", "gastos/presupuesto", "gastos/recurrentes",
  "cuentas/resumen", "cuentas/movimientos", "cuentas/medios",
  "credito/resumen", "credito/compromisos", "credito/prestamos",
  "metas",
  "analisis/indicadores", "analisis/tendencias", "analisis/ingresos", "analisis/patrones-gasto",
  "analisis/actividad-compras", "analisis/ritmo-fechas", "analisis/credito-metas",
  "analisis/plan", "analisis/reportes",
  "settings/cuenta", "settings/apariencia", "settings/perfiles", "settings/datos-respaldo"
];

const ROTO = /\b(undefined|null|NaN|\[object Object\]|Invalid Date)\b/;

const browser = await chromium.launch();
const informe = [];

for (const visor of anchos) {
  const context = await browser.newContext({ viewport: { width: visor.width, height: visor.height }, isMobile: visor.movil, hasTouch: visor.movil });
  await sembrarSesion(context);
  if (docPath) {
    const doc = JSON.parse(readFileSync(docPath, "utf8"));
    await context.addInitScript((d) => {
      const t = Date.now();
      localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: d.profileId,
        profiles: [{ id: d.profileId, name: "Perfil", kind: "personal", currency: "PEN", locale: "es-PE", createdAt: t, updatedAt: t }] }));
      localStorage.setItem(`flowtracker.v3.profile.${d.profileId}`, JSON.stringify(d));
    }, doc);
  }
  const page = await context.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e.message).slice(0, 160)));
  page.on("console", (m) => { if (m.type() === "error") errores.push("consola: " + m.text().slice(0, 160)); });

  for (const ruta of RUTAS_PERSONAL) {
    errores.length = 0;
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1100);
    // Recorrer el alto completo: lo de abajo sólo se monta al llegar.
    await page.evaluate(async () => {
      const paso = Math.round(window.innerHeight * 0.8);
      const cuerpo = document.querySelector(".main-content") ?? document.scrollingElement;
      for (let y = 0; y < cuerpo.scrollHeight; y += paso) {
        cuerpo.scrollTo({ top: y, behavior: "instant" });
        await new Promise((r) => setTimeout(r, 120));
      }
      cuerpo.scrollTo({ top: 0, behavior: "instant" });
    });
    await page.waitForTimeout(400);

    const hallazgos = await page.evaluate((patron) => {
      const roto = new RegExp(patron);
      const r = (n) => n.getBoundingClientRect();
      const main = document.querySelector(".main-content");
      const out = { graficosVacios: [], textoRoto: [], desbordes: [], vaciosMudos: [] };
      for (const svg of document.querySelectorAll(".main-content svg")) {
        const caja = r(svg);
        if (caja.width < 40 || caja.height < 40) continue;
        const trazos = svg.querySelectorAll("path, rect, circle, line, polyline, polygon");
        const conForma = [...trazos].filter((t) => {
          const b = t.getBoundingClientRect();
          return b.width > 1 && b.height > 1;
        });
        if (conForma.length === 0) out.graficosVacios.push(String(svg.parentElement?.className ?? "").slice(0, 40));
      }
      for (const n of document.querySelectorAll(".main-content *")) {
        if (n.children.length) continue;
        const t = (n.textContent ?? "").trim();
        if (t && roto.test(t)) out.textoRoto.push(t.slice(0, 60));
      }
      const anchoVentana = window.innerWidth;
      for (const n of document.querySelectorAll(".main-content *")) {
        const caja = r(n);
        if (caja.width < 4 || caja.height < 4) continue;
        if (caja.right > anchoVentana + 1.5) out.desbordes.push({ clase: String(n.className).slice(0, 40), der: Math.round(caja.right), ventana: anchoVentana });
      }
      for (const vacio of document.querySelectorAll(".main-content .panel-empty")) {
        const texto = (vacio.textContent ?? "").trim();
        if (texto.length < 12) out.vaciosMudos.push(texto.slice(0, 40));
      }
      out.alto = Math.round(main?.scrollHeight ?? 0);
      return out;
    }, ROTO.source);

    const malo = errores.length || hallazgos.graficosVacios.length || hallazgos.textoRoto.length
      || hallazgos.desbordes.length || hallazgos.vaciosMudos.length;
    if (malo) informe.push({ ruta, ancho: visor.width, errores: [...new Set(errores)].slice(0, 3), ...hallazgos });
  }
  await context.close();
}

await browser.close();
console.log(JSON.stringify({ result: informe.length ? "failed" : "passed", rutas: RUTAS_PERSONAL.length, informe }, null, 2));
if (informe.length) process.exitCode = 1;
