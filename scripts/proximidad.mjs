#!/usr/bin/env node

/* Proximidad invertida: dos piezas de UNA entrada más separadas entre sí que
 * dos entradas distintas.
 *
 * Es la ley de agrupación de Gestalt aplicada a una lista: si el hueco dentro
 * de una entrada iguala al que la separa de la siguiente, el ojo deja de ver
 * entradas y ve un bloque continuo. Gonzalo lo reportó desde su teléfono el
 * 2026-09-22 —«las fechas están muy distantes la una de la otra»— y la medida
 * le dio la razón: 12 px dentro y 17 entre, en «Fechas que vienen».
 *
 * LO QUE SE MIDE, y costó dos intentos acertar:
 *
 * - Entre HIJOS DIRECTOS de la entrada, que son sus filas de layout, NUNCA
 *   entre hojas de texto. Una etiqueta corta alineada por línea base —o un
 *   emoji— deja su caja alta en la línea, y medir desde su borde inferior
 *   inventa huecos de 30 px donde el `gap` real es 8. Así salieron dos falsos
 *   positivos (`cost-row`, `category-plan-group`) que casi se «arreglan».
 * - CONTENIDO contra contenido entre entradas: una entrada con relleno propio
 *   da cero de caja a caja y el borde queda invisible a la medición, que es
 *   justo lo que el ojo sí ve.
 * - Sólo donde la distancia es el ÚNICO agrupador: una entrada encerrada en su
 *   caja —borde por los cuatro lados o fondo propio— ya está agrupada por
 *   región común, y ahí un hueco interno grande no es un defecto.
 *
 *     node scripts/proximidad.mjs http://127.0.0.1:4202 credito/resumen [...]
 *     node scripts/proximidad.mjs http://127.0.0.1:4202 --doc /tmp/suyo.json credito/resumen
 */
import { chromium } from "./lib/navegador.mjs";
import { readFileSync } from "node:fs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const args = process.argv.slice(2);
const baseUrl = args[0]?.startsWith("http") ? args.shift() : "http://127.0.0.1:4202";
const docIndex = args.indexOf("--doc");
const docPath = docIndex >= 0 ? args.splice(docIndex, 2)[1] : undefined;
const rutas = args.length ? args : ["inicio/tarjetas", "gastos/movimientos", "cuentas/resumen", "credito/resumen", "credito/compromisos", "metas", "analisis/indicadores"];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true });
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
const hallazgos = [];

for (const ruta of rutas) {
  await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const malos = await page.evaluate(() => {
    const out = [];
    const r = (n) => n.getBoundingClientRect();
    const visible = (n) => {
      const b = r(n), cs = getComputedStyle(n);
      return b.height > 0 && b.width > 0 && cs.visibility !== "hidden" && Number(cs.opacity) > 0.05;
    };
    const cerrada = (n) => {
      const cs = getComputedStyle(n);
      const bordes = ["Top", "Right", "Bottom", "Left"].filter((lado) => parseFloat(cs[`border${lado}Width`]) > 0).length;
      const fondo = cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent";
      return bordes === 4 || fondo;
    };
    const conTexto = (n) => [...n.querySelectorAll("*")].filter((x) => visible(x) && x.children.length === 0 && (x.textContent ?? "").trim());
    for (const lista of document.querySelectorAll(".main-content *")) {
      const hijos = [...lista.children].filter(visible);
      if (hijos.length < 3) continue;
      if (!hijos.slice(1).every((h, i) => r(h).top >= r(hijos[i]).bottom - 1)) continue;
      const clases = new Set(hijos.map((h) => (h.className || h.tagName).toString()));
      if (clases.size > 1) continue;
      if (cerrada(hijos[0])) continue;
      // El hueco DENTRO: entre filas de layout, que son los hijos directos.
      const dentroDe = (n) => {
        const filas = [...n.children].filter(visible).map(r).sort((a, b) => a.top - b.top);
        let peor = 0;
        for (let i = 1; i < filas.length; i++) {
          const g = Math.round(filas[i].top - filas[i - 1].bottom);
          if (g > peor) peor = g;
        }
        return peor;
      };
      const dentro = Math.max(dentroDe(hijos[0]), dentroDe(hijos[1]));
      if (dentro <= 2) continue;
      const piezasA = conTexto(hijos[0]), piezasB = conTexto(hijos[1]);
      if (!piezasA.length || !piezasB.length) continue;
      const entre = Math.round(Math.min(...piezasB.map((x) => r(x).top)) - Math.max(...piezasA.map((x) => r(x).bottom)));
      if (entre >= 0 && dentro >= entre) {
        out.push({ clase: [...clases][0].slice(0, 50), entradas: hijos.length, dentro, entre });
      }
    }
    return out;
  });
  for (const malo of malos) hallazgos.push({ ruta, ...malo });
}

await browser.close();
console.log(JSON.stringify({ result: hallazgos.length ? "failed" : "passed", rutas: rutas.length, hallazgos }, null, 2));
if (hallazgos.length) process.exitCode = 1;
