#!/usr/bin/env node

/* La misma pregunta, contestada dos veces: ¿dice lo mismo?
 *
 * El defecto que más veces ha salido en este barrido no es una cifra mal
 * calculada: son DOS superficies que calculan el mismo hecho y se separan.
 * Pasó con la cobertura, con las franjas de tarjeta, con el plan de la casa
 * frente a sus vencimientos, con el ritmo de una meta.
 *
 * Esto recoge cada casilla con rótulo y cifra de todas las subpestañas y
 * agrupa por rótulo: si el mismo rótulo da dos importes distintos en dos
 * pantallas, sale aquí. No decide quién tiene razón —eso es de quien lo
 * lee— pero nadie más lo está mirando.
 *
 *     node scripts/consistencia.mjs http://127.0.0.1:4202 --doc /tmp/suyo.json
 */
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const args = process.argv.slice(2);
const baseUrl = args.find((a) => a.startsWith("http")) ?? "http://127.0.0.1:4202";
const docIndex = args.indexOf("--doc");
const docPath = docIndex >= 0 ? args[docIndex + 1] : undefined;

const RUTAS = [
  "inicio/tarjetas", "inicio/calendario",
  "ingresos/movimientos", "gastos/movimientos", "gastos/presupuesto",
  "cuentas/resumen", "credito/resumen", "credito/compromisos", "metas",
  "analisis/indicadores", "analisis/tendencias", "analisis/ingresos",
  "analisis/patrones-gasto", "analisis/actividad-compras", "analisis/credito-metas",
  "analisis/plan", "analisis/reportes"
];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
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
/* LOS HECHOS QUE SE CUENTAN DOS VECES, nombrados a mano.
 *
 * Casar por rótulo no sirve y medirlo lo demostró: cada pantalla llama al
 * mismo hecho de otra manera —«INGRESOS», «INGRESO DEL MES», «INGRESOS DEL
 * MES»— así que un barrido automático encontraba UNA sola comparación en
 * diecisiete rutas, y su cero no significaba nada.
 *
 * Esta lista es conocimiento, no automatismo: dice qué pregunta contesta cada
 * casilla. Añadir una pantalla que conteste una de ellas es añadirla aquí. */
const HECHOS = [
  { hecho: "Ingreso del mes", casillas: [
    ["inicio/calendario", "INGRESOS"],
    ["ingresos/movimientos", "INGRESO DEL MES"],
    ["analisis/ingresos", "INGRESOS DEL MES"]
  ] },
  { hecho: "Gasto devengado del mes", casillas: [
    ["gastos/movimientos", "GASTO DEL MES (DEVENGADO)"],
    ["gastos/presupuesto", "GASTADO"],
    ["analisis/indicadores", "DEVENGADO VS. CAJA PEN"],
    ["analisis/reportes", "GASTOS"]
  ] },
  { hecho: "Deuda total en soles", casillas: [
    ["credito/resumen", "DEUDA TOTAL · PEN"],
    ["analisis/credito-metas", "DEUDA REGISTRADA"]
  ] },
  { hecho: "Saldo líquido de hoy", casillas: [
    ["analisis/indicadores", "SALDO LÍQUIDO"],
    ["analisis/indicadores", "SALDO HOY"]
  ] }
];

const porRotulo = new Map();
const valorDe = new Map(); // "ruta|RÓTULO" -> importe

const listas = new Set();

for (const ruta of RUTAS) {
  await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  await page.evaluate(async () => {
    const m = document.querySelector(".main-content") ?? document.scrollingElement;
    for (let y = 0; y < m.scrollHeight; y += 700) { m.scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 110)); }
    m.scrollTo({ top: 0, behavior: "instant" });
  });
  await page.waitForTimeout(300);
  const casillas = await page.evaluate(() => {
    const out = [];
    /* Las casillas con rótulo encima del número. */
    for (const tile of document.querySelectorAll(".main-content .kpi-tile, .main-content .metric")) {
      const lineas = tile.innerText.split("\n").map((t) => t.trim()).filter(Boolean);
      if (lineas.length >= 2) out.push({ rotulo: lineas[0], valor: lineas[1] });
    }
    /* Y las listas de definición, que es como se escriben casi todas las
       cifras de los paneles: `dt` el rótulo, `dd` el importe. Sin esto la
       red recogía diecinueve cifras en diecisiete rutas —demasiado poco
       para presumir de consistencia— y el cero no valía nada. */
    for (const dl of document.querySelectorAll(".main-content dl")) {
      const dts = [...dl.querySelectorAll("dt")];
      for (const dt of dts) {
        const dd = dt.parentElement?.querySelector("dd") ?? dt.nextElementSibling;
        if (!dd || dd.tagName !== "DD") continue;
        const valor = (dd.firstChild?.textContent ?? dd.textContent ?? "").trim().split("\n")[0].trim();
        out.push({ rotulo: (dt.textContent ?? "").trim(), valor });
      }
    }
    return out;
  });
  /* Un rótulo que aparece VARIAS VECES en la misma pantalla es una lista
     —«Deuda» y «Línea» una vez por tarjeta—, no una afirmación repetida. Sus
     cifras distintas son correctas, y contarlas daba dos falsos positivos. */
  const vecesEnLaRuta = new Map();
  for (const { rotulo } of casillas) {
    const clave = rotulo.toLocaleUpperCase("es-PE").replace(/\s+/g, " ").trim();
    vecesEnLaRuta.set(clave, (vecesEnLaRuta.get(clave) ?? 0) + 1);
  }
  for (const { rotulo, valor } of casillas) {
    // Sólo importes: un conteo o un texto puede diferir por buenas razones.
    if (!/^(?:S\/|USD|\$)\s?-?[\d,.]+$/.test(valor)) continue;
    const clave = rotulo.toLocaleUpperCase("es-PE").replace(/\s+/g, " ").trim();
    if ((vecesEnLaRuta.get(clave) ?? 0) > 1) { listas.add(clave); valorDe.set(`${ruta}|${clave}`, valor); continue; }
    valorDe.set(`${ruta}|${clave}`, valor);
    if (!porRotulo.has(clave)) porRotulo.set(clave, new Map());
    const vistos = porRotulo.get(clave);
    if (!vistos.has(valor)) vistos.set(valor, []);
    vistos.get(valor).push(ruta);
  }
}

await browser.close();

/* Cada hecho, contestado por sus casillas: si dos dan importes distintos, la
   app se está contradiciendo. Y si una casilla NO APARECE, el hecho deja de
   estar vigilado sin que nadie se entere: eso también se dice. */
const contradicciones = [];
const ausentes = [];
for (const { hecho, casillas } of HECHOS) {
  const leidas = casillas.map(([ruta, rotulo]) => ({ ruta, rotulo, valor: valorDe.get(`${ruta}|${rotulo}`) }));
  for (const l of leidas) if (l.valor === undefined) ausentes.push({ hecho, ...l });
  const vistos = new Set(leidas.filter((l) => l.valor !== undefined).map((l) => l.valor));
  if (vistos.size > 1) contradicciones.push({ hecho, leidas: leidas.filter((l) => l.valor !== undefined) });
}

console.log(JSON.stringify({
  result: contradicciones.length || ausentes.length ? "failed" : "passed",
  rutas: RUTAS.length,
  hechosVigilados: HECHOS.length,
  casillasLeidas: valorDe.size,
  contradicciones,
  ausentes
}, null, 2));
if (contradicciones.length || ausentes.length) process.exitCode = 1;
