#!/usr/bin/env node
/* Comentarios en los gastos de la casa, de punta a punta (2026-12-12).
 *
 * Siembra una casa con un comentario de Rocco que este aparato aún no vio, y
 * recorre lo que hace Gonzalo: ve «1 comentario» y «Nuevo» en la fila, abre el
 * gasto, el «Nuevo» se va, escribe uno, lo cambia y lo borra. Con capturas en
 * escritorio y teléfono, claro y oscuro.
 *
 *     node scripts/comentarios-qa.mjs http://127.0.0.1:5173 [carpeta-de-capturas]
 */
import { chromium } from "./lib/navegador.mjs";
import { mkdirSync } from "node:fs";
import { fijarFecha, sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:5173";
const out = process.argv[3] ?? "qa-comentarios";
mkdirSync(out, { recursive: true });
const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed: Boolean(passed), evidence });

const seed = ({ theme }) => {
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const d = (day) => `${month}-${String(day).padStart(2, "0")}`;
  const profile = (id, name, kind, linked) => ({ id, name, kind, currency: "PEN", locale: "es-PE", linkedProfileIds: linked, createdAt: now, updatedAt: now });
  const blank = (id) => ({ profileId: id, movements: [], accounts: [], creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [], recurringRules: [], movementComments: [], preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now }, meta: { updatedAt: now, schemaVersion: 3 } });
  if (localStorage.getItem("flowtracker.v3.profile.casa")) return;
  if (theme) localStorage.setItem("flowtracker.theme", theme);
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "casa", ownerProfileId: "yo",
    profiles: [profile("yo", "Gonzalo", "personal"), profile("rocco", "Rocco", "personal"), profile("casa", "La casa", "shared", ["yo", "rocco"])] }));
  localStorage.setItem("flowtracker.v3.profile.rocco", JSON.stringify(blank("rocco")));
  localStorage.setItem("flowtracker.v3.profile.yo", JSON.stringify(blank("yo")));
  localStorage.setItem("flowtracker.v3.profile.casa", JSON.stringify({ ...blank("casa"),
    accounts: [
      { id: "comun", name: "Cuenta común", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: d(1), colorRole: "savings", iconKey: "bank", holderProfileIds: ["yo", "rocco"], updatedAt: now },
      { id: "caja", name: "Caja de la casa", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: d(1), colorRole: "other", iconKey: "cash", holderProfileIds: ["yo", "rocco"], updatedAt: now }
    ],
    categoryGroups: [{ id: "hg-alimentacion", name: "Alimentación", colorRole: "food", emoji: "\u{1F37D}", sortOrder: 0, updatedAt: now }],
    categories: [{ groupId: "hg-alimentacion", id: "h-com", name: "Comida", kind: "expense", colorRole: "food", iconKey: "food", emoji: "\u{1F37D}", updatedAt: now }],
    movements: [
      { kind: "expense", id: "g1", amountMinor: 24500, date: d(12), paymentMethod: "debit", behavior: "flexible", accountId: "caja", categoryId: "h-com", note: "Mercado", paidBy: "yo", linkId: "L1", createdAt: now, updatedAt: now },
      { kind: "transfer", id: "g1b", amountMinor: 24500, date: d(12), from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "caja" }, linkId: "L1", createdAt: now, updatedAt: now },
      { kind: "expense", id: "g2", amountMinor: 6800, date: d(14), paymentMethod: "debit", behavior: "flexible", accountId: "comun", categoryId: "h-com", note: "Pan y frutas", createdAt: now, updatedAt: now }
    ],
    movementComments: [
      { id: "cmt-rocco", movementId: "g1", authorProfileId: "rocco", text: "Incluye lo de la cena del sábado con tus papás.", createdAt: now - 3_600_000, updatedAt: now - 3_600_000 }
    ] }));
};

const browser = await chromium.launch({ headless: true });
const run = async (name, viewport, theme) => {
  const context = await browser.newContext({ viewport, colorScheme: theme === "dark" ? "dark" : "light", isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
  await fijarFecha(context);
  await sembrarSesion(context);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(seed, { theme });
  await page.goto(`${baseUrl}/#movimientos/gastos`, { waitUntil: "networkidle" });
  const choose = page.getByRole("button", { name: /Continuar con La casa/ });
  if (await choose.count() > 0) {
    await choose.first().evaluate((node) => node.click());
    await page.goto(`${baseUrl}/#movimientos/gastos`, { waitUntil: "networkidle" });
  }
  await page.waitForTimeout(600);
  const row = page.locator("#tx-g1");
  await row.scrollIntoViewIfNeeded();
  /* La línea de datos y el globo, que dice cuántos hay en su nombre accesible. */
  const leer = (id) => page.locator(id).evaluate((el) => [el.querySelector(".tx-meta")?.textContent, el.querySelector(".tx-comments:not(.is-empty)")?.getAttribute("aria-label")].join(" · ").replace(/\s+/g, " "));
  const meta = await leer("#tx-g1");
  record(`${name}: la fila dice cuántos comentarios y que hay uno nuevo`, /1 comentario/.test(meta) && /Nuevo/.test(meta), meta);
  await page.screenshot({ path: `${out}/${name}-1-lista.png`, fullPage: false });

  await page.locator("#tx-g1 .tx-comments").click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await page.waitForTimeout(500);
  record(`${name}: el detalle muestra el comentario de Rocco`, await dialog.getByText("Incluye lo de la cena").count() === 1 && await dialog.getByText("Rocco", { exact: true }).count() >= 1, "");
  record(`${name}: el comentario ajeno no se puede editar`, await dialog.getByRole("button", { name: "Editar" }).count() === 0, "");
  await page.screenshot({ path: `${out}/${name}-2-detalle.png` });

  await dialog.getByLabel("Escribe un comentario").fill("Sí, y el vino lo pagué aparte.");
  await dialog.getByRole("button", { name: "Comentar" }).click();
  await page.waitForTimeout(300);
  record(`${name}: el comentario propio aparece con el nombre`, await dialog.locator(".house-comment.is-mine").count() === 1, await dialog.locator(".house-comment.is-mine").innerText().catch(() => ""));
  await page.screenshot({ path: `${out}/${name}-3-escrito.png` });

  await dialog.getByRole("button", { name: "Editar" }).click();
  await dialog.getByLabel("Cambiar comentario").fill("Sí, y el vino lo pagué yo aparte.");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await page.waitForTimeout(300);
  const mine = await dialog.locator(".house-comment.is-mine").innerText();
  record(`${name}: editar cambia el texto y lo marca`, /lo pagué yo aparte/.test(mine) && /editado/.test(mine), mine.replace(/\s+/g, " "));

  await dialog.getByRole("button", { name: "Eliminar" }).click();
  await page.screenshot({ path: `${out}/${name}-4-borrar.png` });
  await page.waitForTimeout(700); // la confirmación ignora el segundo toque inmediato
  await dialog.getByRole("button", { name: "Eliminar", exact: true }).last().click();
  await page.waitForTimeout(300);
  record(`${name}: borrar lo quita`, await dialog.locator(".house-comment.is-mine").count() === 0, "");

  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  const after = await leer("#tx-g1");
  record(`${name}: al cerrar, la fila ya no dice Nuevo`, /1 comentario/.test(after) && !/Nuevo/.test(after), after);
  const other = await leer("#tx-g2");
  record(`${name}: un gasto sin comentarios no lleva el dato`, !/comentario/.test(other), other);
  await page.screenshot({ path: `${out}/${name}-5-lista-despues.png` });
  record(`${name}: sin errores en la página`, errors.length === 0, errors.join(" | "));
  await context.close();
};

await run("escritorio-claro", { width: 1366, height: 900 }, "light");
await run("escritorio-oscuro", { width: 1366, height: 900 }, "dark");
await run("telefono-claro", { width: 390, height: 844 }, "light");
await run("telefono-oscuro", { width: 390, height: 844 }, "dark");
await browser.close();

for (const check of checks) console.log(`${check.passed ? "ok  " : "FALLA"} ${check.id}${check.evidence ? `  (${check.evidence})` : ""}`);
const failed = checks.filter((check) => !check.passed).length;
console.log(`\n${checks.length - failed} de ${checks.length}`);
process.exit(failed ? 1 : 0);
