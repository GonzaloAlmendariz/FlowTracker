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
import { chromium } from "./lib/navegador.mjs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
const CYCLE_START = 26;
const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed: Boolean(passed), evidence });

const seed = () => {
  const now = Date.now();
  /* «Hoy» es el de Lima, como en la app. Con el del servidor (UTC), un 26 después
     de las 7 p. m. del 25 la semilla caía en un ciclo que para la app no empezó. */
  const hoy = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Lima" }));
  const iso = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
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
    profiles: [profile("yo", "Gonzalo", "personal"), profile("rocco", "Rocco", "personal"), profile("casa", "La casa", "shared", ["yo", "rocco"])]
  }));
  localStorage.setItem("flowtracker.v3.profile.yo", JSON.stringify(blank("yo", 1)));
  localStorage.setItem("flowtracker.v3.profile.rocco", JSON.stringify(blank("rocco", 1)));
  localStorage.setItem("flowtracker.v3.profile.casa", JSON.stringify({
    ...blank("casa", 26),
    accounts: [{ id: "comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: iso(abre), colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo", "rocco"], updatedAt: now }],
    categories: [{ id: "h-alq", name: "Alquiler", kind: "expense", colorRole: "housing", iconKey: "housing", updatedAt: now }],
    preferences: { motion: true, compact: false, startDayOfMonth: 26, updatedAt: now,
      householdSplitRule: [{ profileId: "rocco", capMinor: 50000, contributionDay: 30 }] },
    movements: [
      // Dos hechos a caballo del borde: uno el día 2 del ciclo y otro pasado el 30.
      { kind: "expense", id: "g1", amountMinor: 150000, date: masDias(abre, 2), paymentMethod: "debit", behavior: "fixed", accountId: "comun", categoryId: "h-alq", description: "Alquiler", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "a1", amountMinor: 50000, date: masDias(abre, 5), from: { kind: "account", id: "rocco", profileId: "rocco" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now },
      /* Un gasto de la común FUERA del plan y sin `paidBy`. Es el caso corriente
         —la casa paga lo suyo— y es el que separa las dos lecturas: el plan sube
         a 1.745 mientras la posición acumulada sigue midiendo otra cosa. Sin él
         las dos pestañas coincidían por casualidad y el mutante del check 5
         sobrevivía. */
      { kind: "expense", id: "g2", amountMinor: 24500, date: masDias(abre, 8), paymentMethod: "debit", behavior: "flexible", accountId: "comun", categoryId: "h-alq", description: "Mercado", createdAt: now, updatedAt: now }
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

const go = async (target, hash) => {
  await target.evaluate((next) => { window.location.hash = next; }, hash);
  await target.waitForTimeout(500);
};
const sinDuro = (text) => (text ?? "").replace(/ /g, " ");
/* Lo que le toca a cada uno, dicho en los tres lugares que lo dicen:
 *   Ciclo       «Gonzalo: aporte de S/ X, acuerdo de S/ PARTE, depósito previsto de S/ Z»   (si hay abono que mostrar)
 *   Presupuesto «Gonzalo: S/ PARTE, Rocco: S/ PARTE»           (Total del ciclo)
 *   Aportes     la misma barra que Ciclo, y su desglose por filas. */
const leerCiclo = (target) => target.evaluate(() => [...document.querySelectorAll(".house-abono .house-plate")].map((row) => ({
  bar: row.querySelector("[role='img']")?.getAttribute("aria-label") ?? "",
  cifra: row.querySelector(".house-abono-lines")?.textContent?.trim() ?? ""
}))).then((rows) => rows.map((row) => {
  const bar = sinDuro(row.bar);
  const m = bar.match(/^(\S+): aporte de S\/ ([\d,]*\d\.\d{2}), acuerdo de S\/ ([\d,]*\d\.\d{2}), depósito previsto de S\/ ([\d,]*\d\.\d{2})/);
  return { quien: m?.[1], parte: m?.[3], falta: m?.[4], cifra: sinDuro(row.cifra), bar };
}));
const leerPresupuesto = (target) => target.evaluate(() => ({
  total: document.querySelector(".house-total .house-total-head strong")?.textContent ?? "",
  barra: document.querySelector(".house-total [role='img']")?.getAttribute("aria-label") ?? "",
  montos: [...document.querySelectorAll(".house-total .house-total-split b")].map((b) => b.textContent)
})).then((r) => ({
  total: sinDuro(r.total).trim(),
  montos: r.montos.map((m) => sinDuro(m).trim()),
  partes: [...sinDuro(r.barra).matchAll(/(\S+): S\/ ([\d,]*\d\.\d{2})/g)].map((m) => ({ quien: m[1], parte: m[2] }))
}));
const leerAportes = (target) => target.evaluate(() => [...document.querySelectorAll(".house-aporte-row")].map((row) => ({
  bar: row.querySelector("[role='img']")?.getAttribute("aria-label") ?? "",
  leyenda: row.querySelector(".house-abono-lines")?.innerText ?? ""
}))).then((rows) => rows.map((row) => {
  const bar = sinDuro(row.bar);
  const leyenda = sinDuro(row.leyenda).replace(/\n/g, " · ");
  return {
    quien: bar.match(/^(\S+):/)?.[1], parte: bar.match(/acuerdo de S\/ ([\d,]*\d\.\d{2})/)?.[1],
    depositado: leyenda.match(/Aporte a la casa[^\d]*S\/ ([\d,]*\d\.\d{2})/)?.[1] ?? "0.00",
    falta: bar.match(/depósito previsto de S\/ ([\d,]*\d\.\d{2})/)?.[1] ?? "0.00", leyenda
  };
}));

// 1 · El ciclo se dice con su rango, no con un nombre de mes que engaña.
//     Se mide en Movimientos, que sí trae el selector del ciclo.
await enter("#movimientos/todos");
const etiqueta = await page.evaluate(() => {
  const label = document.querySelector(".month-label");
  return { aria: label?.getAttribute("aria-label") ?? "", rango: label?.querySelector(".month-label-range")?.textContent ?? "" };
});
record("cycle-is-named-by-its-range", /^Ciclo:/.test(etiqueta.aria) && /–/.test(etiqueta.rango), etiqueta);

// 2 · El gasto del día 2 del ciclo cuenta en ESTE ciclo. Con el mes calendario
//     caería fuera la mitad de los días del año.
await go(page, "#casa/resumen");
/* Ciclo agrupa por tipo (Presupuesto, Gastos fijos, Cuotas, Gastos variables); lo gastado es la suma de lo gastado en cada fila. Esta semilla
   no tiene partidas: los dos gastos caen en «Gastos variables». */
const gastado = await page.evaluate(() => [...document.querySelectorAll(".house-cycle .house-section .house-row")].map((row) => ({
  kind: row.dataset.kind ?? "",
  cifra: row.querySelector(".house-row-figure strong")?.textContent ?? "",
  hecha: Boolean(row.querySelector(".house-row-figure strong.is-done")),
  de: row.querySelector(".house-row-figure small")?.textContent ?? ""
})));
const monto = (texto) => Number((sinDuro(texto).match(/S\/\s*([\d,]*\d\.\d{2})/)?.[1] ?? "0").replace(/,/g, ""));
const totalGastado = Math.round(gastado.reduce((total, fila) => total + (
  fila.kind === "otro" ? monto(fila.cifra)
    : fila.kind === "bolsa" ? (/pasado/.test(fila.de) ? monto(fila.de) + monto(fila.cifra) : monto(fila.de) - monto(fila.cifra))
      : fila.hecha ? monto(fila.cifra) : 0), 0) * 100) / 100;
// 1.745 = el alquiler del día 2 MÁS el mercado del día 8: los dos dentro del
// ciclo. Con el mes calendario, el del día 2 caería fuera.
record("cycle-counts-its-own-spending", totalGastado === 1745, { totalGastado, filas: gastado.map((f) => ({ ...f, cifra: sinDuro(f.cifra) })) });

/* 3 · El abono del día 30 se encuentra. Es el defecto que este gate existe para
 *     vigilar: se buscaba en una ventana que ya había cerrado el 25. Lo que el
 *     defecto producía era pedirle a quien ya puso. Con la semilla, Rocco
 *     (tope 500, día 30) depositó 500 dentro del ciclo: Ciclo lo dice «Al día»,
 *     la línea del ciclo marca su abono hecho y Aportes lo cuenta depositado. */
const enCiclo = await leerCiclo(page);
// El calendario del ciclo está en «Este ciclo»; pasada la mitad se abre en los próximos días.
const esteCiclo = page.getByRole("button", { name: "Este ciclo", exact: true });
if (await esteCiclo.count() > 0) { await esteCiclo.click(); await page.waitForTimeout(200); }
const linea = await page.evaluate(() => document.querySelector("figure.cycle-timeline")?.getAttribute("aria-label") ?? "");
await go(page, "#casa/aportes");
const enAportes = await leerAportes(page);
const roccoCiclo = enCiclo.find((row) => row.quien === "Rocco");
const roccoAportes = enAportes.find((row) => row.quien === "Rocco");
record("cycle-never-claims-a-paid-deposit-is-missing",
  roccoCiclo?.parte === "500.00" && roccoCiclo?.falta === "0.00" && !/Depósito previsto/.test(roccoCiclo?.cifra ?? "")
  && /: Aporte a la cuenta común \(hecho\)/.test(sinDuro(linea))
  && roccoAportes?.depositado === "500.00" && roccoAportes?.falta === "0.00",
  { roccoCiclo, roccoAportes, linea: sinDuro(linea) });

/* 4 · Y el acuerdo del ciclo se declara donde se arma el ciclo: Presupuesto ›
 *     Total del ciclo › Reparto, junto al acuerdo de cada integrante. */
await go(page, "#plan/ciclo");
await page.locator(".house-total").click();
const hoja = page.getByRole("dialog", { name: "Reparto" });
await hoja.waitFor();
await page.waitForTimeout(350);
const acuerdo = await hoja.evaluate((node) => ({
  texto: node.innerText,
  control: node.querySelector(".field [role='combobox'], .field button")?.textContent?.trim() ?? null,
  rango: node.querySelector(".field-hint")?.textContent?.trim() ?? ""
}));
record("cycle-is-an-agreement",
  /Inicio del ciclo/.test(acuerdo.texto) && /Día 26\b/.test(acuerdo.control ?? "")
  && /^Ciclo actual: 26 \S+ – 25 \S+/.test(sinDuro(acuerdo.rango)),
  { control: acuerdo.control, rango: sinDuro(acuerdo.rango) });
await page.keyboard.press("Escape");
await page.waitForTimeout(350);

/* 5 · Y los lugares de la casa contestan la MISMA pregunta con la misma cifra.
 *
 *     Resumen se alimentaba de `householdPositions` —la posición acumulada
 *     entre personas, el modelo que el dueño del producto rechazó— y «Quién
 *     pone» de `householdFunding` sobre el plan: «le toca poner S/ 622,50» en
 *     una pestaña y S/ 872,50 en la de al lado. Aquí no se mira de dónde sale
 *     cada número: se mira que coincidan en pantalla —Ciclo, Presupuesto y
 *     Aportes—, que es lo único que ve quien lee. */
const enPresupuesto = await leerPresupuesto(page);
const tresLugares = enPresupuesto.partes.length === 2 && enPresupuesto.partes.every((p) =>
  enCiclo.some((row) => row.quien === p.quien && row.parte === p.parte)
  && enAportes.some((row) => row.quien === p.quien && row.parte === p.parte));
const faltaIgual = enCiclo.length === 2 && enCiclo.every((row) => enAportes.some((otra) => otra.quien === row.quien && otra.falta === row.falta));

/*     Y en un contexto SIN tope, que no es un detalle: con el tope de Rocco los
 *     dos modelos coinciden por construcción —Rocco se queda en 500 y el otro
 *     absorbe el resto— y el mutante sobrevivía verde. La discrepancia sólo
 *     asoma con reparto a partes iguales. Sin acuerdo ni plan, Ciclo no muestra
 *     abono (no hay día ni presupuesto que lo fije), así que ahí se comparan
 *     Presupuesto y Aportes, y además contra la regla: 1,745 / 2 = 872.50 cada
 *     uno; Rocco depositó 500 → le faltan 372.50. */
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
    accountId: "comun", paidBy: "rocco", createdAt: Date.now(), updatedAt: Date.now() });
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
await entrarIgual("#plan/ciclo");
const igualPresupuesto = await leerPresupuesto(paginaIgual);
await go(paginaIgual, "#casa/aportes");
const igualAportes = await leerAportes(paginaIgual);
const igualEsperado = { Gonzalo: { parte: "872.50", falta: "872.50" }, Rocco: { parte: "872.50", falta: "372.50" } };
const igualCuadra = igualPresupuesto.partes.length === 2
  && igualPresupuesto.partes.every((p) => igualAportes.some((row) => row.quien === p.quien && row.parte === p.parte))
  && Object.entries(igualEsperado).every(([quien, e]) => igualAportes.some((row) => row.quien === quien && row.parte === e.parte && row.falta === e.falta));
record("cycle-both-tabs-give-one-answer", tresLugares && faltaIgual && igualCuadra,
  { conTope: { enCiclo, enPresupuesto: enPresupuesto.partes, enAportes }, sinTope: { enPresupuesto: igualPresupuesto.partes, enAportes: igualAportes } });

/* El total del Presupuesto es lo que se reparte: «Total del ciclo» y la suma
 * de las partes de cada uno son la misma cifra. Sin partidas, el reparto se
 * hace sobre lo gastado (`householdFunding`: sin plan manda el real), así que
 * el total que se muestra tiene que ser ese. */
const sumaDe = (montos) => montos.reduce((total, m) => total + Number(m.replace(/[^\d.]/g, "")), 0);
const totalNum = (texto) => Number(texto.replace(/[^\d.]/g, ""));
record("cycle-total-matches-its-shares",
  Math.abs(totalNum(enPresupuesto.total) - sumaDe(enPresupuesto.montos)) < 0.01
  && Math.abs(totalNum(igualPresupuesto.total) - sumaDe(igualPresupuesto.montos)) < 0.01,
  { conTope: enPresupuesto, sinTope: igualPresupuesto });

/* Y esa entrada sin dueño no se queda así: Aportes la lista en «Ingresos sin asignar»
 * y, declarada de Rocco, cuenta como su aporte —500 + 500 depositados contra
 * una parte de 872.50: al día—. */
const porDeclarar = paginaIgual.locator('.house-section[aria-label="Por asignar"] .house-row');
const habiaPregunta = await porDeclarar.count();
if (habiaPregunta > 0) {
  await porDeclarar.first().click();
  const hojaDeclarar = paginaIgual.getByRole("dialog", { name: "Asignar ingreso" });
  await hojaDeclarar.waitFor();
  await hojaDeclarar.getByRole("button", { name: /Aporte de Rocco/ }).click();
  await paginaIgual.waitForTimeout(600);
}
const trasDeclarar = await leerAportes(paginaIgual);
const quedaPregunta = await porDeclarar.count();
await contextoIgual.close();
const roccoTras = trasDeclarar.find((row) => row.quien === "Rocco");
record("cycle-unassigned-income-can-be-declared-an-aporte",
  habiaPregunta === 1 && quedaPregunta === 0 && roccoTras?.depositado === "1,000.00" && roccoTras?.falta === "0.00",
  { habiaPregunta, quedaPregunta, roccoTras });

record("cycle-runtime-errors", runtimeErrors.length === 0, runtimeErrors.slice(0, 4));

await browser.close();
const failed = checks.filter((check) => !check.passed);
console.log(JSON.stringify({ result: failed.length ? "failed" : "passed", cycleStart: CYCLE_START, checks }, null, 2));
if (failed.length) process.exitCode = 1;
