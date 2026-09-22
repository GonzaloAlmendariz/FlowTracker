import { chromium } from "@playwright/test";
import { sembrarSesion } from "../scripts/lib/qa-session.mjs";
const baseUrl = "http://127.0.0.1:4202";
const seed = () => {
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const d = (day) => `${month}-${String(day).padStart(2, "0")}`;
  const profile = (id, name, kind, linked) => ({ id, name, kind, currency: "PEN", locale: "es-PE", linkedProfileIds: linked, createdAt: now, updatedAt: now });
  const blank = (id) => ({ profileId: id, movements: [], accounts: [], creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [], recurringRules: [], preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now }, meta: { updatedAt: now, schemaVersion: 3 } });
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "casa",
    profiles: [profile("yo", "Gonzalo", "personal"), profile("renzo", "Renzo", "personal"), profile("casa", "La casa", "shared", ["yo", "renzo"])] }));
  localStorage.setItem("flowtracker.v3.profile.renzo", JSON.stringify(blank("renzo")));
  localStorage.setItem("flowtracker.v3.profile.yo", JSON.stringify({ ...blank("yo"),
    accounts: [{ id: "bcp", name: "Cuenta sueldo", bankName: "BCP", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 320000, openingAsOf: d(1), colorRole: "income", iconKey: "bank", updatedAt: now }],
    incomeSources: [{ id: "sueldo", name: "Sueldo", updatedAt: now }],
    categories: [{ id: "c-comida", name: "Comida", kind: "expense", colorRole: "food", iconKey: "food", updatedAt: now }],
    /* Su tarjeta, porque la lavadora de la casa la paga con ella: sin una
       tarjeta en su libro el selector de cuotas no aparece y el check 8b no
       tiene qué medir. */
    creditCards: [{ id: "visa", name: "Visa", currency: "PEN", creditLimitMinor: 800000, closingDay: 20, dueDay: 5, openingDebtMinor: 0, openingAsOf: d(1), colorRole: "other", iconKey: "card", updatedAt: now }],
    movements: [{ kind: "income", id: "i1", amountMinor: 450000, date: d(1), accountId: "bcp", sourceId: "sueldo", createdAt: now, updatedAt: now }] }));
  localStorage.setItem("flowtracker.v3.profile.casa", JSON.stringify({ ...blank("casa"),
    accounts: [
      { id: "comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: d(1), colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo", "renzo"], updatedAt: now },
      { id: "caja", name: "Caja de la casa", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: d(1), colorRole: "other", iconKey: "cash", holderProfileIds: ["yo", "renzo"], updatedAt: now }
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
    preferences: { motion: true, compact: false, startDayOfMonth: 1, householdSplitRule: [{ profileId: "renzo", capMinor: 50000 }], updatedAt: now },
    movements: [
      { kind: "expense", id: "g1", amountMinor: 150000, date: d(4), paymentMethod: "debit", behavior: "fixed", accountId: "comun", categoryId: "h-alq", description: "Alquiler", createdAt: now, updatedAt: now },
      { kind: "expense", id: "g2", amountMinor: 8900, date: d(8), paymentMethod: "debit", behavior: "flexible", accountId: "caja", categoryId: "h-ant", description: "Comida de Antonia", paidBy: "yo", linkId: "L1", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "g2b", amountMinor: 8900, date: d(8), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, linkId: "L1", createdAt: now, updatedAt: now },
      { kind: "expense", id: "g3", amountMinor: 24500, date: d(12), paymentMethod: "debit", behavior: "flexible", accountId: "caja", categoryId: "h-com", description: "Mercado", paidBy: "yo", linkId: "L2", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "g3b", amountMinor: 24500, date: d(12), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, linkId: "L2", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "a1", amountMinor: 50000, date: d(3), from: { kind: "account", id: "renzo", profileId: "renzo" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now },
      { kind: "transfer", id: "a2", amountMinor: 120000, date: d(3), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now }
    ] }));
};
const b = await chromium.launch();
const c = await b.newContext({ viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true });
await sembrarSesion(c);
await c.addInitScript(seed);
const p = await c.newPage();
const err = []; p.on("pageerror", e => err.push(e.message));
await p.addInitScript(() => { const r = JSON.parse(localStorage.getItem("flowtracker.v3.registry")); if (r) { r.activeProfileId = "yo"; localStorage.setItem("flowtracker.v3.registry", JSON.stringify(r)); } });
await p.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });
const elegir = p.locator(".profile-hub button").filter({ hasText: "Gonzalo" });
if (await elegir.count() > 0) { await elegir.first().evaluate((n) => n.click()); await p.waitForTimeout(400); await p.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" }); }
await p.waitForTimeout(500);
await p.getByRole("button", { name: "Añadir gasto" }).click();
const d = p.getByRole("dialog"); await d.waitFor();
await p.getByRole("switch", { name: /es de la casa/i }).first().click();
await p.waitForTimeout(300);
await d.getByPlaceholder("Ej. mercado semanal").fill("Lavadora");
await d.getByLabel("Monto en soles").fill("1800");
await d.getByRole("combobox", { name: "Pagado con" }).click();
await p.getByRole("option", { name: /Visa/ }).first().click();
await d.getByRole("combobox", { name: "Número de cuotas" }).click();
await p.getByRole("option", { name: "12 cuotas", exact: true }).click();
await d.getByRole("radio", { name: /Vivienda y servicios/ }).click();
await d.getByRole("radio", { name: "Alquiler", exact: true }).click();
await d.getByRole("button", { name: "Guardar gasto" }).click();
await p.waitForTimeout(800);
/* Al perfil de la casa SIN recargar: `addInitScript(seed)` vuelve a sembrar en
   cada carga y se lleva por delante la lavadora recién registrada. Es la
   trampa de este gate, ya anotada. */
await p.evaluate(() => document.getElementById("profile-hub-trigger")?.click());
await p.waitForTimeout(500);
const abrirCasa = p.locator(".profile-hub button").filter({ hasText: "La casa" });
await abrirCasa.first().evaluate((n) => n.click());
await p.waitForTimeout(900);
console.log("LIBRO CASA", JSON.stringify(await p.evaluate(() => {
  const casa = JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa"));
  return casa.movements.map((m) => ({ id: m.id, kind: m.kind, note: m.note ?? m.description, monto: m.amountMinor, fecha: m.date, cuenta: m.accountId }));
}), null, 1));
for (const r of process.argv.slice(2)) {
  await p.evaluate((h) => { window.location.hash = h; }, `#${r}`); await p.waitForTimeout(1200);
  console.log(`===== ${r} =====`);
  await p.evaluate(() => document.querySelector(".toast, [class*=toast]")?.remove());
  console.log("PARTIDAS", JSON.stringify(await p.evaluate(() => [...document.querySelectorAll(".household-plan-line-head")].map((h) => {
    const r = h.getBoundingClientRect();
    return { alto: Math.round(r.height), desborda: h.scrollWidth > h.clientWidth + 1,
      hijos: [...h.children].map((c) => Math.round(c.getBoundingClientRect().width)) };
  }))));
  await p.evaluate(() => document.querySelector(".household-plan-line")?.scrollIntoView({ block: "center" }));
  await p.waitForTimeout(400);
  await p.screenshot({ path: `.tmp-sonda/${r.replace(/\//g, "-")}.png` });
  console.log(await p.evaluate(() => (document.querySelector(".main-content")?.innerText ?? "").trim() || ("SIN MAIN · body=" + document.body.innerText.slice(0,400))));
}
if (err.length) console.log("ERRORES", err);
await b.close();
