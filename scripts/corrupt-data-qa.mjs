/* Un dato malo no puede dejar sin salida a nadie.
 *
 * React desmonta el árbol entero cuando un render lanza, así que un solo
 * registro a medio escribir dejaba las DOCE rutas en blanco —no la pantalla
 * que lo mostraba: todas— y sin más salida que borrar el almacenamiento del
 * navegador. Medido el 2026-09-20 con una meta sin moneda y un movimiento sin
 * fecha: `Intl.NumberFormat` y `Intl.DateTimeFormat` lanzan y se lo llevan
 * todo por delante.
 *
 * Este gate siembra un documento corrupto EN DISCO —que es por donde puede
 * entrar, porque el esquema ya guarda la importación y el sobre de sync— y
 * exige dos cosas de cada ruta: que dibuje algo, y que si lo que dibuja es la
 * pantalla de último recurso, ésta ofrezca abrir sin los registros dañados y
 * descargar el respaldo.
 *
 *     node scripts/corrupt-data-qa.mjs http://127.0.0.1:4174
 */
import { webkit } from "@playwright/test";
import { sembrarSesion } from "./lib/qa-session.mjs";
const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
/* Documento EN DISCO con campos obligatorios ausentes. El esquema no mira esto:
 * `repository.ts:156` hace `JSON.parse(raw) as ProfileDocument`. */
const seed = () => {
  const now = Date.now(); const hoy = new Date().toISOString().slice(0, 10);
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "p",
    profiles: [{ id: "p", name: "Sonda", kind: "personal", currency: "PEN", locale: "es-PE", createdAt: now, updatedAt: now }] }));
  localStorage.setItem("flowtracker.v3.profile.p", JSON.stringify({
    profileId: "p", creditCards: [], paymentInstruments: [], savingsAllocations: [], categoryGroups: [],
    recurringRules: [], householdPlan: [], householdAgreements: [], loans: [], incomeSources: [{ id: "s1", name: "Sueldo", updatedAt: now }],
    accounts: [{ id: "a1", name: "Cuenta", kind: "bank", currency: "PEN", openingBalanceMinor: 100000, openingAsOf: hoy, colorRole: "income", iconKey: "bank", updatedAt: now }],
    savingsGoals: [{ id: "g1", updatedAt: now }],                       // meta sin nada
    categories: [{ id: "c1", name: "Comida", updatedAt: now }],          // sin colorRole/iconKey
    movements: [
      { kind: "expense", id: "m1", amountMinor: 5000, date: hoy, accountId: "a1", categoryId: "c1", createdAt: now, updatedAt: now },
      { kind: "expense", id: "m2", amountMinor: 7000, accountId: "a1", createdAt: now, updatedAt: now },           // sin fecha
      { kind: "income", id: "m3", amountMinor: 9000, date: hoy, createdAt: now, updatedAt: now },                   // sin cuenta
      { kind: "expense", id: "m4", date: hoy, accountId: "a1", createdAt: now, updatedAt: now }                     // sin monto
    ],
    preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now },
    meta: { updatedAt: now, schemaVersion: 3 }
  }));
};
const RUTAS = ["#inicio/tarjetas", "#inicio/calendario", "#ingresos/movimientos", "#gastos/movimientos",
  "#gastos/categorias", "#cuentas/resumen", "#credito/resumen", "#metas", "#analisis/indicadores",
  "#analisis/tendencias", "#analisis/composicion", "#settings/perfiles"];
const browser = await webkit.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await sembrarSesion(context);
await context.addInitScript(seed);
const page = await context.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.goto(`${baseUrl}/#inicio/tarjetas`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
const malas = [];
for (const r of RUTAS) {
  await page.evaluate((h) => { location.hash = h.slice(1); }, r);
  await page.waitForTimeout(420);
  const t = await page.evaluate(() => (document.querySelector(".main-content") ?? document.querySelector(".crash-screen"))?.innerText ?? "");
  const sucio = [...new Set(t.match(/NaN|Invalid Date|undefined|\[object Object\]|null/g) ?? [])];
  if (!t.trim() || sucio.length) {
    const ctx = (t.match(/.{0,55}(NaN|undefined|Invalid Date).{0,35}/g) ?? []).slice(0, 2);
    malas.push({ ruta: r, vacia: !t.trim(), sucio, ctx });
  }
}
const pantalla = await page.evaluate(() => ({
  titulo: document.querySelector(".crash-card h1")?.textContent ?? null,
  botones: [...document.querySelectorAll(".crash-actions button")].map((b) => b.textContent?.trim())
}));
await browser.close();

const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed: Boolean(passed), evidence });

record("corrupt-no-route-is-blank", malas.every((m) => !m.vacia), malas.filter((m) => m.vacia));
record("corrupt-no-uncaught-runtime-errors", errs.length === 0, [...new Set(errs)].slice(0, 4));
record("corrupt-crash-screen-offers-a-way-out-and-the-backup",
  pantalla.titulo != null && /^Abrir sin es/.test(pantalla.botones[0] ?? "") && pantalla.botones[1] === "Descargar respaldo", pantalla);
record("corrupt-money-and-dates-degrade-to-a-dash",
  malas.every((m) => !m.sucio.includes("NaN") && !m.sucio.includes("Invalid Date")),
  malas.filter((m) => m.sucio.includes("NaN") || m.sucio.includes("Invalid Date")));

const failed = checks.filter((c) => !c.passed);
console.log(JSON.stringify({ result: failed.length ? "failed" : "passed", engine: "webkit", checks }, null, 2));
if (failed.length) process.exit(1);

