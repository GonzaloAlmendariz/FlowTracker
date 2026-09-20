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

import { chromium } from "@playwright/test";

const baseUrl = process.argv[2] || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });
const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed, evidence });

const MEASURE = () => {
  const out = { zeros: [], tight: [], measured: 0 };
  const body = document.querySelector(".page-frame-body");
  if (!body) return out;

  const zero = /S\/\s*0[.,]00/;
  body.querySelectorAll("*").forEach((el) => {
    if (el.children.length || el.closest(".sr-only")) return;
    /* La excepción que §V3.16 ya declara, y su razón: cuando el hecho EXISTE y su
     * valor es cero, el cero es cierto y se imprime. Una cuenta recién creada con
     * saldo cero tiene derecho a decirlo; la tarjeta del carrusel ES esa cuenta.
     * Se excluye la superficie del instrumento —la tarjeta del carrusel y su panel
     * de detalle, que describen esa misma cuenta—, no la ruta entera: un cero
     * falso en cualquier otro sitio de Inicio sigue saliendo. */
    if (el.closest(".money-card, .carousel-detail")) return;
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
const page = await context.newPage();
await page.goto(`${baseUrl}/#inicio`, { waitUntil: "networkidle" });
// Un perfil recién creado es el estado por defecto del arranque: sin demo cargada
// no hay un solo movimiento, que es exactamente el caso bajo prueba.

const zeros = [];
const tight = [];
const visited = [];
let panelsMeasured = 0;
const routes = await page.evaluate(() => [...document.querySelectorAll('nav a[href^="#"]')]
  .map((a) => a.getAttribute("href").replace("#", "").split("/")[0])
  .filter((value, index, all) => value && all.indexOf(value) === index));

for (const route of routes) {
  await page.evaluate((hash) => { window.location.hash = `#${hash}`; }, route);
  await page.waitForTimeout(600);
  const tabs = await page.evaluate(() => [...new Set([...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent.trim()))]);
  const visit = async (label) => {
    const found = await page.evaluate(MEASURE);
    visited.push(label);
    found.zeros.forEach((z) => zeros.push({ route: label, ...z }));
    found.tight.forEach((t) => tight.push({ route: label, ...t }));
    panelsMeasured += found.measured ?? 0;
  };
  if (!tabs.length) { await visit(route); continue; }
  for (const tab of tabs) {
    await page.evaluate((name) => {
      const button = [...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.trim() === name);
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
record("content-breathes", tight.length === 0 && panelsMeasured > 0,
  tight.length ? tight.slice(0, 12) : { panelesMedidos: panelsMeasured, pestañas: visited.length });
record("swept-something", visited.length >= 8, { visited: visited.length, routes: routes.length });

const report = { result: checks.every((c) => c.passed) ? "passed" : "failed", tabsVisited: visited, checks };
console.log(JSON.stringify(report, null, 2));
if (report.result !== "passed") process.exitCode = 1;
