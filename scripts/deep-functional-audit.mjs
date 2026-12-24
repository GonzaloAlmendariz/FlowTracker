#!/usr/bin/env node

import { chromium } from "./lib/navegador.mjs";
import fs from "node:fs";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 932 }, acceptDownloads: true });
await sembrarSesion(context);
const page = await context.newPage();
const checks = [];
const mutations = [];
const record = (id, passed, evidence) => checks.push({ id, passed: Boolean(passed), evidence });
const readActive = () => page.evaluate(() => {
  const registry = JSON.parse(localStorage.getItem("flowtracker.v3.registry") || "null");
  const document = registry ? JSON.parse(localStorage.getItem(`flowtracker.v3.profile.${registry.activeProfileId}`) || "null") : null;
  return { registry, document };
});

try {
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();

  // Localized input + original-currency presentation + CSV traceability.
  await page.goto(`${baseUrl}/#ingresos/movimientos`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Añadir movimiento" }).click();
  const incomeDialog = page.getByRole("dialog");
  await incomeDialog.getByPlaceholder("Ej. mercado semanal").fill("Ingreso USD QA");
  await incomeDialog.getByRole("combobox", { name: "Cuenta de destino" }).click();
  await page.getByRole("option", { name: /Ahorros dólares.*USD/ }).click();
  await incomeDialog.getByLabel("Monto en USD").fill("1 234,50");
  await incomeDialog.getByRole("button", { name: "Guardar ingreso" }).click();
  await page.getByText("Ingreso USD QA", { exact: true }).waitFor();
  const usdCreated = await readActive();
  const usdIncome = usdCreated.document.movements.find((movement) => movement.note === "Ingreso USD QA");
  const usdRow = page.locator(".transaction-row", { hasText: "Ingreso USD QA" });
  record("localized-usd-income", usdIncome?.amountMinor === 123450 && usdIncome?.accountId === "acc-usd" && /USD|US\$|\$/.test(await usdRow.locator(".signed-amount").innerText()), { movement: usdIncome, rendered: await usdRow.locator(".signed-amount").innerText() });
  mutations.push({ action: "added", entity: "income", label: "Ingreso USD QA", revelation: "El parser es-PE y la moneda heredada deben coincidir en captura, fila y persistencia." });

  await page.goto(`${baseUrl}/#analisis/reportes`, { waitUntil: "networkidle" });
  const [csvDownload] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Exportar CSV/ }).click()]);
  const csvPath = await csvDownload.path();
  const csv = csvPath ? fs.readFileSync(csvPath, "utf8") : "";
  record("csv-keeps-currency", csv.includes('"moneda"') && csv.includes('"USD"') && csv.includes('"1234.50"'), { bytes: csv.length, hasCurrencyColumn: csv.includes('"moneda"') });

  await page.goto(`${baseUrl}/#ingresos/movimientos`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Eliminar Ingreso USD QA" }).click();
  await page.getByRole("button", { name: "Confirmar eliminación" }).click();
  const usdDeleted = await readActive();
  record("localized-usd-income-delete", typeof usdDeleted.document.movements.find((movement) => movement.note === "Ingreso USD QA")?.deletedAt === "number", "El alta temporal queda tombstoneada y desaparece de la vista.");
  mutations.push({ action: "removed", entity: "income", label: "Ingreso USD QA", revelation: "La retirada recalcula superficies sin perder el rastro sincronizable." });

  // Editing must not turn a refund into a new expense.
  await page.goto(`${baseUrl}/#gastos/movimientos`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Editar Devolución de delivery" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Guardar cambios" }).click();
  const refundEdited = await readActive();
  record("refund-edit-preserves-kind", refundEdited.document.movements.find((movement) => movement.id === "mov-refund")?.refundOf === "mov-market", refundEdited.document.movements.find((movement) => movement.id === "mov-refund"));

  // The budget's consumption always names and exposes its month.
  await page.goto(`${baseUrl}/#gastos/presupuesto`, { waitUntil: "networkidle" });
  const monthControlLabel = await page.getByRole("button", { name: /Mes:/ }).getAttribute("aria-label");
  const budgetOverviewLabel = await page.locator(".budget-monthly-overview").getAttribute("aria-label");
  /* El mes NO se clava ni se reconstruye. Estaba escrito «julio 2026» y el
     check se ponía rojo cada mes que no fuera julio; reconstruirlo con
     `toLocaleDateString("es-PE")` tampoco sirve, porque devuelve «setiembre»
     y la app escribe «septiembre» —las dos correctas—. Lo que se comprueba
     es la relación: el control dice un mes, y el resumen del presupuesto
     dice ESE mes. Eso es lo que el check existe para cuidar. */
  const mesDelControl = /Mes:\s*(.+?)\.\s*Elegir/i.exec(monthControlLabel ?? "")?.[1]?.trim() ?? "";
  record("budget-month-visible",
    await page.getByRole("button", { name: /Mes:/ }).count() === 1
      && mesDelControl.length > 0
      && (budgetOverviewLabel ?? "").toLowerCase().includes(mesDelControl.toLowerCase()),
    { mesDelControl, monthControl: monthControlLabel, overview: budgetOverviewLabel });

  // Cross-currency transfers require both factual legs and persist both integers.
  await page.goto(`${baseUrl}/#cuentas/movimientos`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Mover dinero" }).click();
  const transferForm = page.locator(".transfer-form");
  await transferForm.getByRole("combobox", { name: "Hacia" }).click();
  await page.getByRole("option", { name: /Ahorros dólares.*USD/ }).click();
  await transferForm.getByLabel("Monto enviado").fill("740");
  await transferForm.getByLabel(/Monto recibido/).fill("200");
  await transferForm.getByRole("button", { name: "Transferir" }).click();
  const fxSaved = await readActive();
  const fxMovement = fxSaved.document.movements.find((movement) => movement.kind === "transfer" && movement.amountMinor === 74000 && movement.amountToMinor === 20000 && movement.to?.id === "acc-usd");
  record("cross-currency-transfer", Boolean(fxMovement), fxMovement);
  mutations.push({ action: "added", entity: "transfer", label: "PEN 740 → USD 200", revelation: "Una transferencia FX necesita dos piernas manuales; una tasa implícita 1:1 es inaceptable." });

  // Create and remove a truly empty USD account.
  await page.goto(`${baseUrl}/#cuentas/resumen`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Nueva cuenta" }).click();
  const accountForm = page.locator(".account-create-form");
  await accountForm.getByPlaceholder("Ej. Cuenta sueldo").fill("Cuenta USD QA");
  await accountForm.getByRole("combobox", { name: "Moneda" }).click();
  await page.getByRole("option", { name: "Dólares (USD)", exact: true }).click();
  await accountForm.getByLabel("Saldo de hoy").fill("0");
  await accountForm.getByRole("button", { name: "Crear cuenta" }).click();
  const accountCreated = await readActive();
  const qaAccount = accountCreated.document.accounts.find((account) => account.name === "Cuenta USD QA");
  record("account-create", qaAccount?.currency === "USD", qaAccount);
  mutations.push({ action: "added", entity: "account", label: "Cuenta USD QA", revelation: "El alta conserva moneda y saldo inicial sin contaminar agregados PEN." });
  await page.getByRole("button", { name: "Archivar Cuenta USD QA" }).click();
  await page.getByRole("button", { name: "Archivar o retirar" }).click();
  const accountDeleted = await readActive();
  record("empty-account-delete", typeof accountDeleted.document.accounts.find((account) => account.name === "Cuenta USD QA")?.deletedAt === "number", "Una cuenta sin hechos se retira; una usada seguiría la vía de archivo.");
  mutations.push({ action: "removed", entity: "account", label: "Cuenta USD QA", revelation: "La distinción retirar/archivar preserva integridad referencial." });

  // Card payment boundary rejects an overpayment and leaves the form open.
  await page.goto(`${baseUrl}/#credito`, { waitUntil: "networkidle" });
  const visa = page.locator(".credit-card", { hasText: "Visa Signature" });
  await visa.getByRole("button", { name: "Pagar tarjeta" }).click();
  const paymentForm = visa.locator(".card-payment-form");
  const beforeOverpay = (await readActive()).document.movements.length;
  await paymentForm.getByLabel("Monto").fill("999999");
  await paymentForm.getByRole("button", { name: "Registrar pago" }).click();
  const afterOverpay = await readActive();
  record("card-overpay-blocked", afterOverpay.document.movements.length === beforeOverpay && await paymentForm.isVisible() && await paymentForm.getByText(/no puede superar la deuda/i).count() === 1, { before: beforeOverpay, after: afterOverpay.document.movements.length });

  // Zero-balance goals have an explicit, safe removal path.
  await page.goto(`${baseUrl}/#metas`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Nueva meta" }).click();
  const goalForm = page.locator(".goal-create-form");
  await goalForm.getByPlaceholder("Ej. Viaje").fill("Meta QA");
  await goalForm.getByRole("textbox", { name: /Meta/ }).fill("500");
  await goalForm.getByRole("button", { name: "Crear meta" }).click();
  const goalCreated = await readActive();
  const qaGoal = goalCreated.document.savingsGoals.find((goal) => goal.name === "Meta QA");
  record("goal-create", Boolean(qaGoal?.backingAccountId), qaGoal);
  mutations.push({ action: "added", entity: "goal", label: "Meta QA", revelation: "Incluso una reserva necesita una cuenta real de respaldo." });
  await page.getByRole("button", { name: "Editar Meta QA" }).click();
  await page.getByRole("button", { name: "Retirar meta Meta QA" }).click();
  await page.getByRole("button", { name: "Retirar meta", exact: true }).click();
  const goalDeleted = await readActive();
  record("empty-goal-delete", typeof goalDeleted.document.savingsGoals.find((goal) => goal.name === "Meta QA")?.deletedAt === "number", "Una meta sin fondos se puede retirar sin borrar activos.");
  mutations.push({ action: "removed", entity: "goal", label: "Meta QA", revelation: "Las metas con dinero quedan bloqueadas hasta liberar o transferir su saldo." });

  // Income taxonomy can complete a create/remove lifecycle when unused.
  await page.goto(`${baseUrl}/#ingresos/categorias`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Nueva fuente de ingreso" }).click();
  const sourceForm = page.locator(".source-editor-form.panel-form");
  await sourceForm.getByPlaceholder("Ej. Alquiler").fill("Categoría ingreso QA");
  await sourceForm.getByRole("button", { name: "Crear fuente" }).click();
  const sourceCreated = await readActive();
  const qaSource = sourceCreated.document.incomeSources.find((source) => source.name === "Categoría ingreso QA");
  record("income-category-create", Boolean(qaSource), qaSource);
  mutations.push({ action: "added", entity: "income-category", label: "Categoría ingreso QA", revelation: "La taxonomía de ingresos ya tiene un ciclo de vida verificable, no solo alta/edición." });
  await page.getByRole("button", { name: "Editar Categoría ingreso QA" }).click();
  await page.getByRole("button", { name: "Retirar la fuente", exact: true }).click();
  await page.getByRole("button", { name: "Retirar", exact: true }).click();
  const sourceDeleted = await readActive();
  record("income-category-delete", typeof sourceDeleted.document.incomeSources.find((source) => source.name === "Categoría ingreso QA")?.deletedAt === "number", "Las fuentes en uso o con hijas quedan bloqueadas por el store.");
  mutations.push({ action: "removed", entity: "income-category", label: "Categoría ingreso QA", revelation: "Eliminar solo es seguro cuando no rompe hechos ni recurrencias." });
} catch (error) {
  record("fatal", false, error instanceof Error ? error.stack ?? error.message : String(error));
} finally {
  await browser.close();
}

const report = { result: checks.every((check) => check.passed) ? "passed" : "failed", checks, mutations, isolation: "Chromium context isolated; closing it discarded all audit data." };
console.log(JSON.stringify(report, null, 2));
if (report.result !== "passed") process.exitCode = 1;
