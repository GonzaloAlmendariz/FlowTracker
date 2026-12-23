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
import { chromium } from "./lib/navegador.mjs";
import { readFileSync } from "node:fs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const args = process.argv.slice(2);
const baseUrl = args.find((a) => a.startsWith("http")) ?? "http://127.0.0.1:4202";
const hogar = args.includes("--hogar");
/* El tema oscuro no es el claro con otros colores: resuelve contrastes,
   sombras y bordes por su cuenta, y TODOS los gates corren en claro. */
const oscuro = args.includes("--oscuro");
const docIndex = args.indexOf("--doc");
const docPath = docIndex >= 0 ? args[docIndex + 1] : undefined;
const anchos = args.includes("--escritorio") ? [{ width: 1280, height: 900, movil: false }] : [{ width: 402, height: 874, movil: true }];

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

/* Un perfil compartido NO tiene todos los destinos: pedir uno que no existe
   deja la app donde estaba, y el recorrido mediría la pantalla anterior. */
const RUTAS_HOGAR = [
  "hogar/resumen", "hogar/plan", "hogar/reparto", "hogar/aportes", "hogar/acuerdos",
  "gastos/movimientos", "gastos/categorias", "gastos/presupuesto",
  "cuentas/resumen", "cuentas/movimientos",
  "analisis/indicadores", "analisis/tendencias", "analisis/patrones-gasto", "analisis/reportes",
  "settings/perfiles", "settings/apariencia"
];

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
  "settings/cuenta", "settings/perfiles", "settings/iphone", "settings/moneda", "settings/avisos", "settings/apariencia", "settings/datos-respaldo"
];

const ROTO = /\b(undefined|null|NaN|\[object Object\]|Invalid Date)\b/;

const browser = await chromium.launch();
const informe = [];
const medidas = [];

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
  if (hogar) await context.addInitScript(seed);
  const page = await context.newPage();
  if (oscuro) await page.addInitScript(() => {
    try { const r = JSON.parse(localStorage.getItem("flowtracker.v3.registry") || "null");
      if (r) { const k = `flowtracker.v3.profile.${r.activeProfileId}`;
        const d = JSON.parse(localStorage.getItem(k) || "null");
        if (d) { d.preferences = { ...d.preferences, theme: "dark" }; localStorage.setItem(k, JSON.stringify(d)); } } } catch {}
  });
  const errores = [];
  page.on("pageerror", (e) => errores.push(String(e.message).slice(0, 160)));
  page.on("console", (m) => { if (m.type() === "error") errores.push("consola: " + m.text().slice(0, 160)); });

  const rutas = hogar ? RUTAS_HOGAR : RUTAS_PERSONAL;
  for (const ruta of rutas) {
    errores.length = 0;
    await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    /* Con varios perfiles la app pregunta cuál antes de enseñar nada, y sin
       contestar el recorrido mediría la pantalla de elegir perfil. */
    const elegir = page.locator(".profile-hub button").filter({ hasText: hogar ? "La casa" : "" });
    if (await elegir.count() > 0) {
      await elegir.first().evaluate((n) => n.click());
      await page.waitForTimeout(500);
      await page.evaluate((h) => { window.location.hash = h; }, `#${ruta}`);
    }
    if (oscuro) await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
    await page.waitForTimeout(900);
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
      /* Lo que vive dentro de una tira que se desliza a lo ancho NO desborda:
         ahí el desbordamiento ES el gesto —la barra de subpestañas se arrastra
         a propósito—. Sin esta salvedad, trece de veintiocho rutas salían
         marcadas por sus propias subpestañas. */
      const enTiraDeslizante = (n) => {
        for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) {
          const cs = getComputedStyle(p);
          if (/auto|scroll/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 1) return true;
        }
        return false;
      };
      for (const n of document.querySelectorAll(".main-content *")) {
        const caja = r(n);
        if (caja.width < 4 || caja.height < 4) continue;
        if (caja.right <= anchoVentana + 1.5) continue;
        if (enTiraDeslizante(n)) continue;
        out.desbordes.push({ clase: String(n.className).slice(0, 40), der: Math.round(caja.right), ventana: anchoVentana });
      }
      for (const vacio of document.querySelectorAll(".main-content .panel-empty")) {
        const texto = (vacio.textContent ?? "").trim();
        if (texto.length < 12) out.vaciosMudos.push(texto.slice(0, 40));
      }
      out.alto = Math.round(main?.scrollHeight ?? 0);
      out.piezas = [...(main?.querySelectorAll("*") ?? [])].filter((n) => !n.children.length && (n.textContent ?? "").trim()).length;
      out.graficos = main?.querySelectorAll("svg").length ?? 0;
      return out;
    }, ROTO.source);

    const malo = errores.length || hallazgos.graficosVacios.length || hallazgos.textoRoto.length
      || hallazgos.desbordes.length || hallazgos.vaciosMudos.length;
    if (malo) informe.push({ ruta, ancho: visor.width, errores: [...new Set(errores)].slice(0, 3), ...hallazgos });
    /* Una ruta limpia porque no se pintó NADA no está revisada. Se anota lo
       que se midió —alto y piezas con texto— para que «sin hallazgos» se
       pueda distinguir de «sin contenido». */
    /* Y que la ruta se haya APLICADO. En un perfil compartido no todos los
       destinos existen, y al pedir uno que no está la app se queda donde
       estaba: el recorrido medía la pantalla anterior y la daba por limpia.
       Se vio porque `inicio/tarjetas` dio cifras idénticas a la ruta previa. */
    const hashReal = await page.evaluate(() => window.location.hash.replace(/^#/, ""));
    medidas.push({ ruta, hashReal, aplicada: hashReal.startsWith(ruta.split("/")[0]),
      alto: hallazgos.alto, piezas: hallazgos.piezas, graficos: hallazgos.graficos });
  }
  await context.close();
}

await browser.close();
/* Una ruta que no pintó nada no se puede dar por revisada: se declara vacía. */
const vacias = medidas.filter((m) => m.piezas < 8);
const noAplicadas = medidas.filter((m) => !m.aplicada);
console.log(JSON.stringify({
  result: informe.length || vacias.length || noAplicadas.length ? "failed" : "passed",
  perfil: hogar ? "compartido" : "personal",
  tema: oscuro ? "oscuro" : "claro",
  rutas: medidas.length, vacias, noAplicadas, informe, medidas
}, null, 2));
if (informe.length || vacias.length || noAplicadas.length) process.exitCode = 1;
