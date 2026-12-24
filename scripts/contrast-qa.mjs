#!/usr/bin/env node

/* Contraste de texto sobre el fondo que de verdad tiene detrás.
 *
 * Nace de un fallo real: «adelantó S/ 63.00» se pintaba a 2.41 : 1 y los cinco
 * gates estaban en verde. Ninguno mira el contraste calculado del texto pintado,
 * así que una cifra ilegible pasaba sin que nada chistara.
 *
 * Los dos errores que hacen inútil a un medidor casero, y que este evita:
 *
 *   1. `getComputedStyle().color` no siempre devuelve `rgb(...)`. Un color que
 *      pasó por `color-mix()` vuelve como `color(srgb 0.80 0.63 0.58)`, con
 *      canales de 0 a 1. Leerlos como 0-255 hunde la luminancia y multiplica por
 *      diez el recuento de fallos: 155 donde había 15.
 *   2. Un fondo semitransparente NO es el color de fondo. El chip de categoría
 *      tiene el suyo al 16 %: tomarlo como opaco da 1.01 cuando su texto real se
 *      lee a 6.56. Hay que COMPONER cada capa translúcida sobre la de abajo
 *      hasta llegar a una opaca, que es lo que el ojo ve.
 *
 * Mide sobre la demo completa y sobre un perfil compartido con datos, porque el
 * texto que falla suele ser el que sólo aparece cuando hay algo que decir.
 */

import { chromium } from "./lib/navegador.mjs";
import { fijarFecha, sembrarSesion } from "./lib/qa-session.mjs";
import { contraLineaBase } from "./lib/linea-base.mjs";

const baseUrl = process.argv[2] || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });

const MEASURE = () => {
  /* Canales 0-1, venga como venga el color. */
  const channels = (css) => {
    const srgb = css.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?/);
    if (srgb) return { rgb: [Number(srgb[1]), Number(srgb[2]), Number(srgb[3])], a: srgb[4] == null ? 1 : Number(srgb[4]) };
    const n = css.match(/[\d.]+/g);
    if (!n) return null;
    return { rgb: n.slice(0, 3).map((v) => Number(v) / 255), a: n[3] == null ? 1 : Number(n[3]) };
  };

  /* El fondo que el ojo ve: cada capa translúcida compuesta sobre la de abajo. */
  const effectiveBackground = (el) => {
    const stack = [];
    for (let node = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== "none") return null; // un degradado no tiene UN color
      const bg = channels(style.backgroundColor);
      if (!bg || bg.a === 0) continue;
      stack.push(bg);
      if (bg.a === 1) break;
    }
    if (!stack.length || stack[stack.length - 1].a !== 1) return null; // nunca llegó a opaco
    let base = stack.pop();
    while (stack.length) {
      const over = stack.pop();
      base = { rgb: base.rgb.map((c, i) => over.rgb[i] * over.a + c * (1 - over.a)), a: 1 };
    }
    return base;
  };

  const luminance = ({ rgb }) => {
    const f = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  };

  const isPictographic = (text) => /^[\p{Extended_Pictographic}️‍\s]+$/u.test(text);

  const failures = [];
  let measured = 0;
  let skipped = 0;
  document.querySelectorAll(".page-frame-body *, .sidebar *").forEach((el) => {
    if (el.children.length || el.closest(".sr-only")) return;
    /* `aria-hidden` no es texto para nadie: es decoración, y WCAG 1.4.3 exime el
     * texto puramente decorativo. El punto de color que marca un grupo y las
     * etiquetas de eje que ya viven en la tabla accesible del gráfico entran
     * aquí — contarlos era inventar fallos que nadie sufre. */
    if (el.closest('[aria-hidden="true"]')) return;
    const text = (el.textContent || "").trim();
    if (!text || isPictographic(text)) return;
    const box = el.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return;
    const style = getComputedStyle(el);
    if (style.visibility === "hidden" || style.opacity === "0") return;

    const fgRaw = channels(style.color);
    const bg = effectiveBackground(el);
    if (!fgRaw || !bg) { skipped += 1; return; }
    // Un texto translúcido también se compone sobre su fondo.
    const fg = fgRaw.a === 1 ? fgRaw : { rgb: fgRaw.rgb.map((c, i) => c * fgRaw.a + bg.rgb[i] * (1 - fgRaw.a)), a: 1 };

    measured += 1;
    const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
    const ratio = (hi + 0.05) / (lo + 0.05);
    const px = parseFloat(style.fontSize);
    const weight = Number(style.fontWeight) || 400;
    const required = px >= 18.66 || (px >= 14 && weight >= 700) ? 3 : 4.5;
    if (ratio < required) {
      failures.push({
        text: text.slice(0, 32),
        selector: (el.className || el.tagName).toString().slice(0, 40),
        ratio: Number(ratio.toFixed(2)),
        required,
        px
      });
    }
  });
  return { measured, skipped, failures };
};

const seed = () => {
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const d = (day) => `${month}-${String(day).padStart(2, "0")}`;
  const profile = (id, name, kind, linked) => ({ id, name, kind, currency: "PEN", locale: "es-PE", linkedProfileIds: linked, createdAt: now, updatedAt: now });
  const blank = (id) => ({ profileId: id, movements: [], accounts: [], creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [], recurringRules: [], preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now }, meta: { updatedAt: now, schemaVersion: 3 } });
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "casa",
    profiles: [profile("yo", "Gonzalo", "personal"), profile("rocco", "Rocco", "personal"), profile("casa", "La casa", "shared", ["yo", "rocco"])] }));
  localStorage.setItem("flowtracker.v3.profile.rocco", JSON.stringify(blank("rocco")));
  localStorage.setItem("flowtracker.v3.profile.yo", JSON.stringify({ ...blank("yo"),
    accounts: [{ id: "bcp", name: "Cuenta sueldo", bankName: "BCP", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 320000, openingAsOf: d(1), colorRole: "income", iconKey: "bank", updatedAt: now }],
    incomeSources: [{ id: "sueldo", name: "Sueldo", updatedAt: now }],
    categories: [{ id: "c-comida", name: "Comida", kind: "expense", colorRole: "food", iconKey: "food", updatedAt: now }],
    /* Su tarjeta, porque la lavadora de la casa la paga con ella: sin una
       tarjeta en su libro el selector de cuotas no aparece y el check 8b no
       tiene qué medir. */
    creditCards: [{ id: "visa", name: "Visa", currency: "PEN", creditLimitMinor: 800000, closingDay: 20, dueDay: 5,
      /* Y unas cuotas que YA venían con ella, que es como entró el caso real:
         cuando empezó a registrar, la compra ya estaba hecha. */
      openingDebtMinor: 183705, openingAsOf: d(1),
      openingInstallments: [{ id: "oi-refri", label: "Refrigeradora", currency: "PEN", amountMinor: 61235, count: 3, startMonth: month }],
      colorRole: "other", iconKey: "card", updatedAt: now }],
    movements: [{ kind: "income", id: "i1", amountMinor: 450000, date: d(1), accountId: "bcp", sourceId: "sueldo", createdAt: now, updatedAt: now }] }));
  localStorage.setItem("flowtracker.v3.profile.casa", JSON.stringify({ ...blank("casa"),
    accounts: [
      { id: "comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: d(1), colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo", "rocco"], updatedAt: now },
      { id: "caja", name: "Caja de la casa", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: d(1), colorRole: "other", iconKey: "cash", holderProfileIds: ["yo", "rocco"], updatedAt: now }
    ],
    // Con sus macrogrupos propios, como nace una casa desde F1. Sin ellos todas
    // las categorías caían al cajón «Otros» y el check del diálogo no medía nada.
    categoryGroups: [
      { id: "hg-vivienda", name: "Vivienda y servicios", colorRole: "housing", emoji: "\u{1F3E0}", sortOrder: 0, updatedAt: now },
      { id: "hg-alimentacion", name: "Alimentación", colorRole: "food", emoji: "\u{1F37D}", sortOrder: 1, updatedAt: now },
      { id: "hg-aseo", name: "Aseo y limpieza", colorRole: "services", emoji: "\u{1F9F9}", sortOrder: 2, updatedAt: now },
      { id: "hg-antonia", name: "Antonia", colorRole: "other", emoji: "\u{1F408}", sortOrder: 3, updatedAt: now }
    ],
    categories: [
      { groupId: "hg-vivienda", id: "h-alq", name: "Alquiler", kind: "expense", colorRole: "housing", iconKey: "housing", emoji: "\u{1F3E0}", updatedAt: now },
      { groupId: "hg-antonia", id: "h-ant", name: "Antonia", kind: "expense", colorRole: "other", iconKey: "other", emoji: "\u{1F408}", updatedAt: now },
      { groupId: "hg-alimentacion", id: "h-com", name: "Comida", kind: "expense", colorRole: "food", iconKey: "food", emoji: "\u{1F37D}", updatedAt: now },
      { groupId: "hg-aseo", id: "h-lim", name: "Limpieza", kind: "expense", colorRole: "services", iconKey: "services", emoji: "\u{1F9F9}", updatedAt: now }
    ],
    recurringRules: [
      { id: "r-alq", label: "Alquiler", type: "expense", amountMinor: 150000, cadence: "monthly", dueDay: 4, categoryId: "h-alq", accountId: "comun", paymentMethod: "debit", behavior: "fixed", startDate: d(1), updatedAt: now },
      { id: "r-luz", label: "Luz", type: "expense", amountMinor: 12000, cadence: "monthly", dueDay: 20, categoryId: "h-lim", accountId: "comun", paymentMethod: "debit", behavior: "fixed", startDate: d(1), updatedAt: now }
    ],
    preferences: { motion: true, compact: false, startDayOfMonth: 1, householdSplitRule: [{ profileId: "rocco", capMinor: 50000 }], updatedAt: now },
    movements: [
      { kind: "expense", id: "g1", amountMinor: 150000, date: d(4), paymentMethod: "debit", behavior: "fixed", accountId: "comun", categoryId: "h-alq", description: "Alquiler", createdAt: now, updatedAt: now },
      { kind: "expense", id: "g2", amountMinor: 8900, date: d(8), paymentMethod: "debit", behavior: "flexible", accountId: "caja", categoryId: "h-ant", description: "Comida de Antonia", paidBy: "yo", linkId: "L1", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "g2b", amountMinor: 8900, date: d(8), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, linkId: "L1", createdAt: now, updatedAt: now },
      { kind: "expense", id: "g3", amountMinor: 24500, date: d(12), paymentMethod: "debit", behavior: "flexible", accountId: "caja", categoryId: "h-com", description: "Mercado", paidBy: "yo", linkId: "L2", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "g3b", amountMinor: 24500, date: d(12), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, linkId: "L2", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "a1", amountMinor: 50000, date: d(3), from: { kind: "account", id: "rocco", profileId: "rocco" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now },
      { kind: "transfer", id: "a2", amountMinor: 120000, date: d(3), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now }
    ] }));
};

const sweep = async (page, label) => {
  const out = [];
  const tops = await page.evaluate(() => [...document.querySelectorAll('nav a[href^="#"]')]
    .map((a) => a.getAttribute("href").replace("#", "").split("/")[0])
    .filter((v, i, all) => v && all.indexOf(v) === i));
  for (const top of tops) {
    await page.evaluate((hash) => { window.location.hash = `#${hash}`; }, top);
    await page.waitForTimeout(700);
    const tabs = await page.evaluate(() => [...new Set([...document.querySelectorAll('[role="tab"], .ajustes a')].map((t) => t.textContent.trim()))]);
    if (!tabs.length) {
      out.push({ route: `${label}:${top}`, ...(await page.evaluate(MEASURE)) });
      continue;
    }
    for (const tab of tabs) {
      await page.evaluate((name) => {
        const button = [...document.querySelectorAll('[role="tab"], .ajustes a')].find((t) => t.textContent.trim() === name);
        if (button) button.click();
      }, tab);
      await page.waitForTimeout(600);
      out.push({ route: `${label}:${top} › ${tab}`, ...(await page.evaluate(MEASURE)) });
    }
  }
  return out;
};

const context = await browser.newContext({ viewport: { width: 1440, height: 932 } });
await fijarFecha(context);
await sembrarSesion(context);
const page = await context.newPage();
await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Cargar demo completa/ }).click();
await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
await page.goto(`${baseUrl}/#inicio`, { waitUntil: "networkidle" });
const pages = await sweep(page, "demo");

/* Y EL MISMO BARRIDO EN OSCURO. El tema oscuro no es el claro con otros
   colores: resuelve sus contrastes por su cuenta, y este gate —como todos los
   demás— sólo miraba el claro. Un texto que en papel llega a 4.6 puede
   quedarse en 3.9 sobre el lienzo oscuro sin que nada lo diga.
   Se reusa la misma pestaña con la demo ya cargada: recargarla costaría otro
   minuto y no cambia lo que se mide. */
await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
await page.waitForTimeout(300);
const pagesOscuro = await sweep(page, "oscuro");
await context.close();

/* Y LA CASA, en sus dos temas. El barrido anterior usa el perfil personal de
   la demo, así que las cinco pestañas del hogar —y sus cifras, que son las que
   Gonzalo y Rocco miran juntos— no se medían NUNCA, ni en claro. */
const casa = await browser.newContext({ viewport: { width: 1440, height: 932 } });
await fijarFecha(casa);
await sembrarSesion(casa);
await casa.addInitScript(seed);
const paginaCasa = await casa.newPage();
await paginaCasa.goto(`${baseUrl}/#hogar/resumen`, { waitUntil: "networkidle" });
await paginaCasa.waitForTimeout(600);
const abrir = paginaCasa.locator(".profile-hub button").filter({ hasText: "La casa" });
if (await abrir.count() > 0) {
  await abrir.first().evaluate((n) => n.click());
  await paginaCasa.waitForTimeout(500);
  await paginaCasa.evaluate(() => { window.location.hash = "#hogar/resumen"; });
}
await paginaCasa.waitForTimeout(900);
const pagesCasa = await sweep(paginaCasa, "casa");
await paginaCasa.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
await paginaCasa.waitForTimeout(300);
const pagesCasaOscuro = await sweep(paginaCasa, "casa-oscuro");
await casa.close();
await browser.close();

const todas = [...pages, ...pagesOscuro, ...pagesCasa, ...pagesCasaOscuro];
const failures = todas.flatMap((p) => p.failures.map((f) => ({ route: p.route, ...f })));
const unique = [...new Map(failures.map((f) => [`${f.route.split(":")[0]}|${f.selector}|${f.ratio}|${f.text}`, f])).values()];
const measured = todas.reduce((sum, p) => sum + p.measured, 0);
const skipped = todas.reduce((sum, p) => sum + p.skipped, 0);

/* Lo que ya fallaba vive en lineas-base/contraste.json; lo nuevo no pasa. */
const nuevos = contraLineaBase("contraste", unique.map((f) => `${f.route} ${f.selector}`));

const report = {
  result: nuevos.length === 0 ? "passed" : "failed",
  nuevos,
  standard: "WCAG 2.1 AA — 4.5:1, o 3:1 para texto grande (≥18.66px, o ≥14px en 700)",
  routesVisited: todas.length,
  temas: ["claro", "oscuro"],
  perfiles: ["personal", "compartido"],
  textNodesMeasured: measured,
  // Un nodo se salta cuando su fondo es un degradado o nunca llega a una capa
  // opaca: ahí no hay UN color contra el que medir, y afirmar un número sería
  // inventarlo. Se cuentan para que el silencio no se lea como aprobación.
  textNodesSkipped: skipped,
  failures: unique.sort((a, b) => a.ratio - b.ratio)
};
console.log(JSON.stringify(report, null, 2));
if (report.result !== "passed") process.exitCode = 1;
