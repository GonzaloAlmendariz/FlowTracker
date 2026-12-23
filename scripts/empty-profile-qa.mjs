#!/usr/bin/env node

/* Lo que un perfil recién creado tiene derecho a no ver.
 *
 * Dos reglas que costaron una queja suya y un día de mediciones, y que hasta hoy
 * no las sujetaba nada: quitando el padding de `.paper-section` y la raya de
 * `MoneyMetric`, las 630 pruebas y los cinco gates seguían en verde.
 *
 *   1. §V3.16 — ninguna cifra afirma un cero sobre la nada. Cuando el hecho no
 *      existe —sin cuentas, sin registros, sin un mes cerrado— la pantalla lo
 *      dice con «—», no con «S/ 0.00».
 *   2. El contenido respira. Un panel cuyo texto empieza a 1 px del borde se lee
 *      como un error, y así estaba TODA la familia `.paper-section`.
 *
 * Recorre las pestañas leyéndolas del DOM, no de una lista escrita aquí: una
 * lista se queda vieja en silencio y fue justo el agujero que dejó pasar 16
 * ceros en las pestañas anidadas.
 *
 * LO QUE ESTE GATE NO CUBRE, dicho para que su verde no prometa de más: el
 * perfil por defecto del arranque es personal, así que la familia
 * `.paper-section` —las bandas del hogar, que son donde apareció el defecto del
 * padding— no llega a pintarse y no se mide. `content-breathes` vigila los
 * paneles que sí existen ahí (5 al escribir esto, y lo dice en su evidencia).
 * Cubrir el hogar exige crear un perfil compartido desde el propio gate; queda
 * pendiente y anotado en vez de fingir que ya está.
 */

import { chromium } from "./lib/navegador.mjs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });
const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed, evidence });

const MEASURE = () => {
  const out = { zeros: [], tight: [], claims: [], measured: 0 };
  const body = document.querySelector(".page-frame-body");
  if (!body) return out;

  const zero = /S\/\s*0[.,]00/;
  // Los agregados sobre tenencias declaradas, reconocidos por su rótulo.
  const holdingsAggregate = /patrimonio neto|saldo l[ií]quido|lo que (?:tienes|dispones)|disponible real|saldo hoy|saldo proyectado|saldo inicial|saldo al cierre/i;
  body.querySelectorAll("*").forEach((el) => {
    if (el.children.length || el.closest(".sr-only")) return;
    /* La excepción que §V3.16 ya declara, y su razón: cuando el hecho EXISTE y su
     * valor es cero, el cero es cierto y se imprime. Una cuenta recién creada con
     * saldo cero tiene derecho a decirlo; la tarjeta del carrusel ES esa cuenta.
     * Se excluye la superficie del instrumento —la tarjeta del carrusel y su panel
     * de detalle, que describen esa misma cuenta—, no la ruta entera: un cero
     * falso en cualquier otro sitio de Inicio sigue saliendo. */
    /* La misma razón alcanza a TODA superficie que describe una tenencia
       declarada, no sólo a la tarjeta de Inicio: la fila de una cuenta en
       Cuentas, el desglose por liquidez y los agregados sobre esas cuentas
       —patrimonio neto, saldo líquido, lo que tienes—. Un perfil nuevo nace con
       dos cuentas sembradas: decir que su patrimonio es S/ 0.00 es CIERTO, y
       decir «—» insinuaría que no se sabe.

       Esta lista estaba corta porque hasta hoy el recorrido no llegaba más allá
       de Inicio: una pantalla en blanco en Recurrentes lo cortaba en la pestaña
       11 de 28, y el gate pasaba en verde sobre lo poco que alcanzaba a ver.

       Lo que NO entra aquí, y por eso la regla sigue teniendo dientes: el gasto
       del mes, los ingresos del mes, el presupuesto y todo lo que mide
       ACTIVIDAD. Sin movimientos esos hechos no existen y siguen debiendo «—». */
    if (el.closest(".money-card, .carousel-detail, .account-figures, .account-liquidity-item, .net-worth-figure")) return;
    if (holdingsAggregate.test((el.closest("article, dl > div, li, .guidance-item")?.innerText) || "")) return;
    const box = el.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return;
    const text = (el.textContent || "").trim();
    if (!zero.test(text)) return;
    const owner = el.closest("article, dl > div, li, .guidance-item");
    let path = [];
    for (let n = el; n && n !== body; n = n.parentElement) {
      const cls = typeof n.className === "string" ? n.className.split(" ")[0] : "";
      if (cls) path.push(cls);
    }
    out.zeros.push({ contexto: ((owner && owner.innerText) || text).replace(/\n/g, " · ").slice(0, 50), donde: path.slice(0, 4).join(" < ") });
  });

  /* §V3.16 tiene un hermano que hasta hoy no vigilaba nadie: una pantalla
     tampoco DECLARA COMPLETO lo que no existe. Medido en el libro de prueba de
     la demo, que no tiene presupuesto: #gastos/presupuesto decía «Sin
     presupuesto» en Uso y, dos líneas más abajo, «Todo asignado». El reparto
     de cero entre nada da cero, y la fila leía ese cero como un plan
     terminado. Un cero falso se caza por su cifra; éste no tiene cifra, así
     que se caza por la palabra. */
  const completeness = /^(todo asignado|todo cubierto|todo al d[ií]a|completo|nada pendiente)$/i;
  body.querySelectorAll("*").forEach((el) => {
    if (el.children.length || el.closest(".sr-only")) return;
    const box = el.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return;
    const text = (el.textContent || "").trim();
    if (!completeness.test(text)) return;
    const owner = el.closest("article, dl > div, li, section");
    out.claims.push({ dice: text, contexto: ((owner && owner.innerText) || text).replace(/\n/g, " · ").slice(0, 60) });
  });

  body.querySelectorAll(".domain-panel, .paper-section").forEach((panel) => {
    const box = panel.getBoundingClientRect();
    if (box.width < 60 || box.height < 24) return;
    // La TINTA, no la caja: el rect de un elemento incluye su propio padding, así
    // que un <p> con 20 px de interior mide 1 y parece pegado. Un Range sobre el
    // nodo de texto dice dónde empieza la letra.
    let left = Infinity;
    const walk = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walk.nextNode())) {
      if (!node.nodeValue.trim() || node.parentElement.closest(".sr-only")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      left = Math.min(left, r.left - box.left);
    }
    if (left === Infinity) return;
    out.measured = (out.measured ?? 0) + 1;
    if (left < 12) out.tight.push({ panel: panel.className.slice(0, 40), insetLeft: Math.round(left) });
  });
  return out;
};

const context = await browser.newContext({ viewport: { width: 1440, height: 932 } });
await sembrarSesion(context);
const page = await context.newPage();
/* Una pantalla en blanco no se ve desde aquí: la app cae al selector de espacio y
   el recorrido sigue como si nada. Pasó, y durante semanas: `#ingresos/recurrentes`
   reventaba, el barrido se cortaba en la pestaña 11 de 28 y este gate daba verde
   sobre las cinco sextas partes que nunca llegó a mirar. */
const runtimeErrors = [];
page.on("pageerror", (error) => runtimeErrors.push(error.message));
await page.goto(`${baseUrl}/#inicio`, { waitUntil: "networkidle" });
// Un perfil recién creado es el estado por defecto del arranque: sin demo cargada
// no hay un solo movimiento, que es exactamente el caso bajo prueba.

const zeros = [];
const tight = [];
const claims = [];
const visited = [];
let expectedTabs = 0;
let panelsMeasured = 0;
const routes = await page.evaluate(() => [...document.querySelectorAll('nav a[href^="#"]')]
  .map((a) => a.getAttribute("href").replace("#", "").split("/")[0])
  .filter((value, index, all) => value && all.indexOf(value) === index));

for (const route of routes) {
  await page.evaluate((hash) => { window.location.hash = `#${hash}`; }, route);
  await page.waitForTimeout(600);
  const tabs = await page.evaluate(() => [...new Set([...document.querySelectorAll('[role="tab"], .ajustes a')].map((t) => t.textContent.trim()))]);
  const visit = async (label) => {
    const found = await page.evaluate(MEASURE);
    visited.push(label);
    found.zeros.forEach((z) => zeros.push({ route: label, ...z }));
    found.tight.forEach((t) => tight.push({ route: label, ...t }));
    (found.claims ?? []).forEach((c) => claims.push({ route: label, ...c }));
    panelsMeasured += found.measured ?? 0;
  };
  expectedTabs += Math.max(tabs.length, 1);
  if (!tabs.length) { await visit(route); continue; }
  for (const tab of tabs) {
    await page.evaluate((name) => {
      const button = [...document.querySelectorAll('[role="tab"], .ajustes a')].find((t) => t.textContent.trim() === name);
      if (button) button.click();
    }, tab);
    await page.waitForTimeout(500);
    await visit(`${route} › ${tab}`);
  }
}

await context.close();
await browser.close();

record("no-zero-claimed-over-nothing", zeros.length === 0,
  zeros.length ? zeros.slice(0, 12) : `Ninguna cifra afirma un cero en ${visited.length} pestañas de un perfil vacío.`);
/* Un verde sobre cero paneles no es un verde: se cuenta cuántos se midieron de
 * verdad, porque la familia `.paper-section` sólo aparece donde hay hogar y sin
 * este recuento la regla podía estar aprobando el vacío. */
record("no-completeness-claimed-over-nothing", claims.length === 0,
  claims.length ? claims.slice(0, 12) : `Ninguna pantalla declara algo completo en ${visited.length} pestañas de un perfil vacío.`);
record("content-breathes", tight.length === 0 && panelsMeasured > 0,
  tight.length ? tight.slice(0, 12) : { panelesMedidos: panelsMeasured, pestañas: visited.length });
/* «Al menos ocho» era una vara que un recorrido roto superaba sin esfuerzo. Lo
   que hay que exigir es que se visite TODO lo que el propio DOM ofrece, y que
   nada haya reventado por el camino. */
record("swept-everything-offered", visited.length === expectedTabs && expectedTabs >= 20,
  { visited: visited.length, esperadas: expectedTabs, routes: routes.length });
record("no-runtime-errors", runtimeErrors.length === 0, runtimeErrors.slice(0, 5));

const report = { result: checks.every((c) => c.passed) ? "passed" : "failed", tabsVisited: visited, checks };
console.log(JSON.stringify(report, null, 2));
if (report.result !== "passed") process.exitCode = 1;
