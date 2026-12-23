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
import { chromium } from "./lib/navegador.mjs";
import { readFileSync } from "node:fs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const args = process.argv.slice(2);
const baseUrl = args.find((a) => a.startsWith("http")) ?? "http://127.0.0.1:4202";
const hogar = args.includes("--hogar");
const docIndex = args.indexOf("--doc");
const docPath = docIndex >= 0 ? args[docIndex + 1] : undefined;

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

const RUTAS_HOGAR = ["hogar/resumen", "hogar/plan", "hogar/reparto", "hogar/aportes", "hogar/acuerdos", "gastos/movimientos", "cuentas/resumen"];

const RUTAS_PERSONAL = [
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
if (hogar) await context.addInitScript(seed);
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
const HECHOS_HOGAR = [
  { hecho: "Presupuesto del ciclo de la casa", casillas: [
    ["hogar/plan", "PLANEADO"],
    ["hogar/plan", "PARA ESTE CICLO"],
    ["hogar/reparto", "PRESUPUESTO DEL CICLO"]
  ] },
  { hecho: "Gasto del ciclo de la casa", casillas: [
    ["hogar/resumen", "LA CASA"],
    ["hogar/plan", "VA GASTADO"],
    ["gastos/movimientos", "GASTO DEL MES (DEVENGADO)"]
  ] },
  { hecho: "Lo que ya está puesto en el ciclo", casillas: [
    ["hogar/plan", "YA ESTÁ PUESTO"],
    ["hogar/aportes", "APORTES"]
  ] }
];

const HECHOS_PERSONAL = [
  { hecho: "Ingresos del mes", casillas: [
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
    ["credito/resumen", "DEUDA EN TARJETAS · PEN"],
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

const RUTAS = hogar ? RUTAS_HOGAR : RUTAS_PERSONAL;
for (const ruta of RUTAS) {
  await page.goto(`${baseUrl}/#${ruta}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  const elegir = page.locator(".profile-hub button").filter({ hasText: hogar ? "La casa" : "" });
  if (await elegir.count() > 0) {
    await elegir.first().evaluate((n) => n.click());
    await page.waitForTimeout(450);
    await page.evaluate((h) => { window.location.hash = h; }, `#${ruta}`);
  }
  await page.waitForTimeout(900);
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
    /* Las cifras de cabecera del hogar viven en maqueta propia —`p.household-cost`,
       `span.household-paid`— y no en una casilla ni en una lista de definición,
       así que sin esto Hogar › Resumen y Hogar › Aportes no aportaban NADA que
       comparar: la sonda las daba por vigiladas sin mirarlas. El rótulo sale
       del encabezado de su sección, que es como se leen en pantalla. */
    for (const n of document.querySelectorAll(".main-content .household-cost, .main-content .household-fund-figure")) {
      const sec = n.closest(".paper-section, section");
      const rotulo = (sec?.querySelector(".section-eyebrow, .eyebrow, h2, h3")?.textContent ?? "").trim();
      if (rotulo) out.push({ rotulo, valor: (n.textContent ?? "").trim() });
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
const HECHOS = hogar ? HECHOS_HOGAR : HECHOS_PERSONAL;
for (const { hecho, casillas } of HECHOS) {
  const leidas = casillas.map(([ruta, rotulo]) => ({ ruta, rotulo, valor: valorDe.get(`${ruta}|${rotulo}`) }));
  for (const l of leidas) if (l.valor === undefined) ausentes.push({ hecho, ...l });
  const vistos = new Set(leidas.filter((l) => l.valor !== undefined).map((l) => l.valor));
  if (vistos.size > 1) contradicciones.push({ hecho, leidas: leidas.filter((l) => l.valor !== undefined) });
}

console.log(JSON.stringify({
  result: contradicciones.length || ausentes.length ? "failed" : "passed",
  perfil: hogar ? "compartido" : "personal",
  rutas: RUTAS.length,
  hechosVigilados: HECHOS.length,
  casillasLeidas: valorDe.size,
  contradicciones,
  ausentes,
  leidas: [...valorDe.entries()].map(([k, v]) => ({ donde: k, valor: v }))
}, null, 2));
if (contradicciones.length || ausentes.length) process.exitCode = 1;
