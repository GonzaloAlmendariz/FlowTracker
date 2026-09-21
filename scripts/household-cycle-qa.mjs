#!/usr/bin/env node

/* El ciclo de la casa no empieza el 1.
 *
 * Gonzalo lo dijo así: «al inicio de nuestro ciclo de pagos (no siempre es el
 * inicio del mes, puede ser un 26)». El modelo ya lo soportaba —`startDayOfMonth`
 * es por perfil y `financialMonthRange` lo respeta— pero el selector de abonos
 * que se escribió el 2026-09-19 mezclaba mes calendario con mes financiero:
 * buscaba lo llegado con el mes de la FECHA de vencimiento. Con inicio el 26, un
 * abono del día 30 se buscaba en una ventana cerrada el 25, así que la casa
 * decía «no llegó» para siempre.
 *
 * Semilla propia y no la de `household-qa.mjs`: sus fechas son del mes en curso
 * y con inicio el 26 la mitad caería en el ciclo anterior, rompiendo sus checks
 * por una razón que no es un defecto.
 *
 *     node scripts/household-cycle-qa.mjs http://127.0.0.1:4174
 */
import { chromium } from "@playwright/test";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
const CYCLE_START = 26;
const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed: Boolean(passed), evidence });

const seed = () => {
  const now = Date.now();
  const hoy = new Date();
  const iso = (d) => d.toISOString().slice(0, 10);
  // Anclado al ciclo vigente, no al mes: el día 26 del mes en curso si ya pasó,
  // y si no el del anterior. Así la semilla vale cualquier día que se corra.
  const abre = new Date(hoy); abre.setDate(26);
  if (hoy.getDate() < 26) abre.setMonth(abre.getMonth() - 1);
  const masDias = (base, n) => { const d = new Date(base); d.setDate(d.getDate() + n); return iso(d); };
  const profile = (id, name, kind, linked) => ({ id, name, kind, currency: "PEN", locale: "es-PE", linkedProfileIds: linked, createdAt: now, updatedAt: now });
  const blank = (id, startDay) => ({
    profileId: id, movements: [], accounts: [], creditCards: [], loans: [], paymentInstruments: [],
    savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [],
    recurringRules: [], preferences: { motion: true, compact: false, startDayOfMonth: startDay, updatedAt: now },
    meta: { updatedAt: now, schemaVersion: 3 }
  });
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({
    schemaVersion: 3, activeProfileId: "casa",
    profiles: [profile("yo", "Gonzalo", "personal"), profile("renzo", "Renzo", "personal"), profile("casa", "La casa", "shared", ["yo", "renzo"])]
  }));
  localStorage.setItem("flowtracker.v3.profile.yo", JSON.stringify(blank("yo", 1)));
  localStorage.setItem("flowtracker.v3.profile.renzo", JSON.stringify(blank("renzo", 1)));
  localStorage.setItem("flowtracker.v3.profile.casa", JSON.stringify({
    ...blank("casa", 26),
    accounts: [{ id: "comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: iso(abre), colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo", "renzo"], updatedAt: now }],
    categories: [{ id: "h-alq", name: "Alquiler", kind: "expense", colorRole: "housing", iconKey: "housing", updatedAt: now }],
    preferences: { motion: true, compact: false, startDayOfMonth: 26, updatedAt: now,
      householdSplitRule: [{ profileId: "renzo", capMinor: 50000, contributionDay: 30 }] },
    movements: [
      // Dos hechos a caballo del borde: uno el día 2 del ciclo y otro pasado el 30.
      { kind: "expense", id: "g1", amountMinor: 150000, date: masDias(abre, 2), paymentMethod: "debit", paymentMedium: "debit", accountId: "comun", categoryId: "h-alq", description: "Alquiler", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "a1", amountMinor: 50000, date: masDias(abre, 5), from: { kind: "account", id: "renzo", profileId: "renzo" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now },
      /* Un gasto de la común FUERA del plan y sin `paidBy`. Es el caso corriente
         —la casa paga lo suyo— y es el que separa las dos lecturas: el plan sube
         a 1.745 mientras la posición acumulada sigue midiendo otra cosa. Sin él
         las dos pestañas coincidían por casualidad y el mutante del check 5
         sobrevivía. */
      { kind: "expense", id: "g2", amountMinor: 24500, date: masDias(abre, 8), paymentMethod: "debit", paymentMedium: "debit", accountId: "comun", categoryId: "h-alq", description: "Mercado", createdAt: now, updatedAt: now }
    ]
  }));
};

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
await sembrarSesion(context);
const page = await context.newPage();
const runtimeErrors = [];
page.on("pageerror", (error) => runtimeErrors.push(error.message));
await page.addInitScript(seed);

const enter = async (hash) => {
  await page.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
  const choose = page.getByRole("button", { name: /Continuar con La casa/ });
  if (await choose.count() > 0) {
    await choose.first().evaluate((node) => node.click());
    await page.waitForFunction(() => !document.querySelector(".profile-hub"));
    await page.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
  }
  await page.waitForTimeout(400);
};

// 1 · El ciclo se dice con su rango, no con un nombre de mes que engaña.
//     Se mide en Gastos y no en Hogar: Hogar no está acotado por mes y no
//     ofrece selector — no se puede mirar el ciclo pasado de la casa, que es un
//     hueco anotado aparte.
await enter("#gastos/movimientos");
const etiqueta = await page.evaluate(() => {
  const label = document.querySelector(".month-label");
  return { aria: label?.getAttribute("aria-label") ?? "", rango: label?.querySelector(".month-label-range")?.textContent ?? "" };
});
record("cycle-is-named-by-its-range", /^Ciclo:/.test(etiqueta.aria) && /–/.test(etiqueta.rango), etiqueta);

// 2 · El gasto del día 2 del ciclo cuenta en ESTE ciclo. Con el mes calendario
//     caería fuera la mitad de los días del año.
await enter("#hogar/resumen");
const resumen = await page.evaluate(() => document.querySelector(".main-content").innerText);
// 1.745 = el alquiler del día 2 MÁS el mercado del día 8: los dos dentro del
// ciclo. Con el mes calendario, el del día 2 caería fuera.
record("cycle-counts-its-own-spending", /1[.,]745[.,]00/.test(resumen), { resumen: resumen.slice(0, 200) });

// 3 · El abono del día 30 se encuentra. Es el defecto que este gate existe para
//     vigilar: se buscaba en una ventana que ya había cerrado el 25.
const abonos = await page.evaluate(() => {
  const list = document.querySelector(".household-deposit-list");
  if (!list) return { hay: false };
  return { hay: true, texto: list.innerText.replace(/\s+/g, " ").trim(),
    estados: [...list.querySelectorAll("li")].map((li) => li.dataset.state) };
});
/* Lo que el defecto producía era un «no llegó» con la plata ya en la cuenta.
   Que el estado visible sea «pendiente» es correcto y sano: el de este ciclo ya
   entró y lo que se anuncia es el del siguiente. Lo que NUNCA puede pasar es
   acusar de no haber puesto a quien puso. */
record("cycle-never-claims-a-paid-deposit-is-missing", abonos.hay && !abonos.estados.includes("no llegó"), abonos);

// 4 · Y el acuerdo del ciclo se declara donde se acuerdan las demás cosas.
await enter("#hogar/acuerdos");
const acuerdo = await page.evaluate(() => {
  const texto = document.querySelector(".main-content").innerText;
  const select = document.querySelector(".household-cycle-row [role='combobox'], .household-cycle-row button");
  return { dice: /Cu[áa]ndo empieza el mes de la casa/i.test(texto), control: select?.textContent?.trim() ?? null,
    enCurso: /El ciclo en curso va del/.test(texto) };
});
record("cycle-is-an-agreement", acuerdo.dice && acuerdo.enCurso && /26/.test(acuerdo.control ?? ""), acuerdo);

/* 5 · Y las dos pestañas contestan la MISMA pregunta con la misma cifra.
 *
 *     Resumen se alimentaba de `householdPositions` —la posición acumulada
 *     entre personas, el modelo que el dueño del producto rechazó— y «Quién
 *     pone» de `householdFunding` sobre el plan. Resultado: «le toca poner
 *     S/ 622,50» en una pestaña y S/ 872,50 en la de al lado, el mismo ciclo y
 *     la misma gente. Aquí no se mira de dónde sale cada número: se mira que
 *     coincidan en pantalla, que es lo único que ve quien lee. */
/*     Va en un contexto SIN tope, y esto no es un detalle: con el tope de Renzo
 *     los dos modelos coinciden por construcción —Renzo se queda en 500 y el
 *     otro absorbe el resto— y el mutante sobrevivía verde. La discrepancia sólo
 *     asoma con reparto a partes iguales. */
const contextoIgual = await browser.newContext({ viewport: { width: 1366, height: 900 } });
await sembrarSesion(contextoIgual);
const paginaIgual = await contextoIgual.newPage();
paginaIgual.on("pageerror", (error) => runtimeErrors.push(error.message));
await paginaIgual.addInitScript(seed);
await paginaIgual.addInitScript(() => {
  const doc = JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa"));
  delete doc.preferences.householdSplitRule;
  /* Y una entrada registrada como INGRESO a la común, no como aporte. Es lo que
     hace de verdad una persona —«entró plata»— y es lo que separaba las dos
     lecturas: la posición acumulada se la descontaba del reparto y el plan no.
     Sin esta línea el mutante también sobrevivía. */
  doc.movements.push({ kind: "income", id: "ing1", amountMinor: 50000, date: doc.movements[1].date,
    accountId: "comun", paidBy: "renzo", createdAt: Date.now(), updatedAt: Date.now() });
  localStorage.setItem("flowtracker.v3.profile.casa", JSON.stringify(doc));
});
const entrarIgual = async (hash) => {
  await paginaIgual.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
  const choose = paginaIgual.getByRole("button", { name: /Continuar con La casa/ });
  if (await choose.count() > 0) {
    await choose.first().evaluate((node) => node.click());
    await paginaIgual.waitForFunction(() => !document.querySelector(".profile-hub"));
    await paginaIgual.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
  }
  await paginaIgual.waitForTimeout(400);
};
await entrarIgual("#hogar/resumen");
const enResumen = await paginaIgual.evaluate(() => [...document.querySelectorAll(".household-members li")]
  .map((li) => ({ quien: li.querySelector("strong")?.textContent?.trim(),
    toca: (li.querySelector("small")?.textContent ?? "").replace(/^Le corresponde:\s*/, "").trim() })));
await entrarIgual("#hogar/reparto");
const enQuienPone = await paginaIgual.evaluate(() => [...document.querySelectorAll(".household-table tbody tr")]
  .map((tr) => ({ quien: tr.querySelector("th")?.textContent?.trim(), toca: tr.querySelectorAll("td")[0]?.textContent?.trim() })));
await contextoIgual.close();
const cuadran = enResumen.length > 0 && enResumen.length === enQuienPone.length
  && enResumen.every((fila) => enQuienPone.some((otra) => otra.quien === fila.quien && otra.toca === fila.toca));
record("cycle-both-tabs-give-one-answer", cuadran, { enResumen, enQuienPone });

record("cycle-runtime-errors", runtimeErrors.length === 0, runtimeErrors.slice(0, 4));

await browser.close();
const failed = checks.filter((check) => !check.passed);
console.log(JSON.stringify({ result: failed.length ? "failed" : "passed", cycleStart: CYCLE_START, checks }, null, 2));
if (failed.length) process.exitCode = 1;
