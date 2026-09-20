#!/usr/bin/env node

/* La casa, sobre datos que se parecen a los suyos.
 *
 * Los invariantes del hogar ya están probados en frío (`household.test.ts`,
 * `invariants.test.ts`). Lo que nadie miraba es si la PANTALLA dice lo mismo que
 * el dominio: el titular de «Este mes» usaba `sharedMinor`, que deja fuera lo
 * pagado desde la cuenta común, así que la cifra grande decía 334 mientras la
 * composición justo debajo sumaba 1.834. Dos números para la misma pregunta.
 *
 *     node scripts/household-qa.mjs http://127.0.0.1:4174
 */
import { chromium } from "@playwright/test";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed: Boolean(passed), evidence });
// es-PE escribe 1,834.00: la coma es el millar y el punto el decimal.
const soles = (text) => Number((text.match(/S\/\s*([\d.,]+)/)?.[1] ?? "0").replace(/,/g, "")) || 0;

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
    movements: [{ kind: "income", id: "i1", amountMinor: 450000, date: d(1), accountId: "bcp", sourceId: "sueldo", createdAt: now, updatedAt: now }] }));
  localStorage.setItem("flowtracker.v3.profile.casa", JSON.stringify({ ...blank("casa"),
    accounts: [
      { id: "comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: d(1), colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo", "rocco"], updatedAt: now },
      { id: "caja", name: "Caja de la casa", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: d(1), colorRole: "other", iconKey: "cash", holderProfileIds: ["yo", "rocco"], updatedAt: now }
    ],
    categories: [
      { id: "h-alq", name: "Alquiler", kind: "expense", colorRole: "housing", iconKey: "housing", emoji: "\u{1F3E0}", updatedAt: now },
      { id: "h-ant", name: "Antonia", kind: "expense", colorRole: "other", iconKey: "other", emoji: "\u{1F408}", updatedAt: now },
      { id: "h-com", name: "Comida", kind: "expense", colorRole: "food", iconKey: "food", emoji: "\u{1F37D}", updatedAt: now },
      { id: "h-lim", name: "Limpieza", kind: "expense", colorRole: "services", iconKey: "services", emoji: "\u{1F9F9}", updatedAt: now }
    ],
    recurringRules: [
      { id: "r-alq", label: "Alquiler", type: "expense", amountMinor: 150000, cadence: "monthly", dueDay: 4, categoryId: "h-alq", accountId: "comun", paymentMethod: "debit", behavior: "fixed", startDate: d(1), updatedAt: now },
      { id: "r-luz", label: "Luz", type: "expense", amountMinor: 12000, cadence: "monthly", dueDay: 20, categoryId: "h-lim", accountId: "comun", paymentMethod: "debit", behavior: "fixed", startDate: d(1), updatedAt: now }
    ],
    preferences: { motion: true, compact: false, startDayOfMonth: 1, householdSplitRule: [{ profileId: "rocco", capMinor: 50000 }], updatedAt: now },
    movements: [
      { kind: "expense", id: "g1", amountMinor: 150000, date: d(4), paymentMethod: "debit", paymentMedium: "debit", accountId: "comun", categoryId: "h-alq", description: "Alquiler", createdAt: now, updatedAt: now },
      { kind: "expense", id: "g2", amountMinor: 8900, date: d(8), paymentMethod: "debit", paymentMedium: "debit", accountId: "caja", categoryId: "h-ant", description: "Comida de Antonia", paidBy: "yo", linkId: "L1", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "g2b", amountMinor: 8900, date: d(8), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, linkId: "L1", createdAt: now, updatedAt: now },
      { kind: "expense", id: "g3", amountMinor: 24500, date: d(12), paymentMethod: "debit", paymentMedium: "debit", accountId: "caja", categoryId: "h-com", description: "Mercado", paidBy: "yo", linkId: "L2", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "g3b", amountMinor: 24500, date: d(12), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, linkId: "L2", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "a1", amountMinor: 50000, date: d(3), from: { kind: "account", id: "rocco", profileId: "rocco" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now },
      { kind: "transfer", id: "a2", amountMinor: 120000, date: d(3), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "comun" }, createdAt: now, updatedAt: now }
    ] }));
};

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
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

await enter("#hogar/resumen");

// 1 · El titular dice lo mismo que la composición de abajo.
const resumen = await page.evaluate(() => {
  const cost = document.querySelector(".household-cost")?.textContent ?? "";
  const filas = [...document.querySelectorAll(".household-categories li, .household-categories tr")]
    .map((li) => li.textContent.replace(/\s+/g, " ").trim());
  return { cost, filas, texto: document.querySelector(".main-content").innerText };
});
const composicion = (resumen.texto.split("El gasto de la casa")[1] ?? "")
  .split("\n").map((line) => line.trim()).filter(Boolean)
  .filter((line) => /^S\/\s/.test(line)).map(soles);
const sumaComposicion = Math.round(composicion.reduce((total, value) => total + value, 0) * 100) / 100;
const titular = soles(resumen.cost);
record("household-headline-matches-composition", composicion.length > 0 && Math.abs(titular - sumaComposicion) < 0.01,
  { titular, sumaComposicion, partidas: composicion });

// 2 · La caja vale cero, siempre. Es la definición, no un efecto.
const caja = await page.evaluate(() => {
  const doc = JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa"));
  const box = doc.accounts.find((account) => account.liquidity === "caja");
  if (!box) return { hay: false };
  let saldo = box.openingBalanceMinor;
  for (const m of doc.movements) {
    if (m.deletedAt) continue;
    if (m.kind === "expense" && m.accountId === box.id) saldo -= m.amountMinor;
    if (m.kind === "transfer" && m.to?.id === box.id) saldo += m.amountMinor;
    if (m.kind === "transfer" && m.from?.id === box.id && !m.from?.profileId) saldo -= m.amountMinor;
  }
  return { hay: true, saldoMinor: saldo };
});
record("household-cash-box-is-zero", caja.hay && caja.saldoMinor === 0, caja);

// 3 · El tope se respeta exacto: Rocco pone 500, Gonzalo el resto, sin céntimos sueltos.
await enter("#hogar/reparto");
const reparto = await page.evaluate(() => document.querySelector(".main-content").innerText);
const aportes = [...reparto.matchAll(/(Gonzalo|Rocco)\s+S\/\s*([\d.,]+)\s+S\/\s*([\d.,]+)/g)]
  .map((match) => ({ quien: match[1], puso: match[2], leToca: match[3] }));
record("household-cap-is-exact", aportes.length === 2 && aportes.some((row) => row.quien === "Rocco" && row.leToca === "500.00"),
  { aportes, regla: (reparto.match(/aporta hasta[^\n]+/) ?? [])[0] });

// 4 · Un vencimiento próximo se ve, y dice su límite honesto.
await enter("#hogar/resumen");
const vencimientos = await page.evaluate(() => {
  const texto = document.querySelector(".main-content").innerText;
  return { hay: /vence/.test(texto), limite: /la app no te avisa por su cuenta si está cerrada/.test(texto) };
});
record("household-dues-are-shown-with-their-limit", vencimientos.hay && vencimientos.limite, vencimientos);

// 5 · El acuerdo se puede DECLARAR, que es lo que no existía: la regla se leía
//     y se pintaba como frase, pero ninguna superficie la escribía.
await enter("#hogar/acuerdos");
const fila = page.locator(".household-agreement").filter({ hasText: "Rocco" });
await fila.getByRole("button", { name: "Cambiar" }).click();
await page.waitForTimeout(250);
await fila.locator("input").nth(1).fill("30");
await fila.getByRole("button", { name: "Guardar" }).click();
await page.waitForTimeout(500);
const guardado = await page.evaluate(() => {
  const doc = JSON.parse(localStorage.getItem("flowtracker.v3.profile.casa"));
  return (doc.preferences.householdSplitRule ?? []).find((entry) => entry.profileId === "rocco") ?? null;
});
record("household-agreement-is-declarable", guardado?.contributionDay === 30 && guardado?.capMinor === 50000, guardado);

// 6 · Y una vez declarado, la casa dice si llegó — como hecho con su fecha, no
//     como reproche a quien debe.
await enter("#hogar/resumen");
const abonos = await page.evaluate(() => {
  const list = document.querySelector(".household-deposit-list");
  if (!list) return { hay: false };
  return { hay: true, texto: list.innerText.replace(/\s+/g, " ").trim(),
    estados: [...list.querySelectorAll("li")].map((li) => li.dataset.state) };
});
record("household-deposits-are-shown", abonos.hay && abonos.estados.length > 0
  && !/no pag|debe|incumpl/i.test(abonos.texto), abonos);

// 7 · Un solo editor de lo que se repite: en la casa vive en Acuerdos, así que
//     Gastos no lo ofrece otra vez.
await enter("#gastos/movimientos");
const pestañasGasto = await page.evaluate(() => [...new Set([...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent.trim()))]);
record("household-has-one-recurrence-editor", !pestañasGasto.includes("Recurrentes"), { pestañasGasto });

record("household-runtime-errors", runtimeErrors.length === 0, runtimeErrors.slice(0, 4));

await browser.close();
const failed = checks.filter((check) => !check.passed);
console.log(JSON.stringify({ result: failed.length ? "failed" : "passed", checks }, null, 2));
if (failed.length) process.exitCode = 1;
