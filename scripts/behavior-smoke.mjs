#!/usr/bin/env node

import { chromium } from "@playwright/test";
import fs from "node:fs";

const baseUrl = process.argv[2] || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed, evidence });

await page.goto(`${baseUrl}/#overview`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Buscar movimientos" }).click();
record("global-search", page.url().endsWith("#transactions") && await page.locator("#transaction-search").evaluate((node) => node === document.activeElement), "The global search command opens the movement register and focuses its search field.");
await page.goto(`${baseUrl}/#overview`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Añadir movimiento" }).click();
await page.getByPlaceholder("Ej. mercado semanal").fill("Compra de prueba automatizada");
await page.getByLabel("Monto en soles").fill("123.45");
await page.getByRole("button", { name: "Transporte" }).click();
await page.getByRole("button", { name: "Guardar salida" }).click();

record("movement-success", await page.getByRole("status").filter({ hasText: "Salida agregada" }).count() === 1, "Successful expense creates a non-blocking status confirmation.");

await page.getByRole("link", { name: /Movimientos/ }).first().click();
record("movement-visible", await page.getByText("Compra de prueba automatizada").count() === 1, "New expense appears in the movement register without reload.");

const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem("flow-catcher.transactions") || "[]"));
record("local-persistence", persisted.some((item) => item.description === "Compra de prueba automatizada" && item.amount === 123.45), "The movement is serialized in local browser storage.");

await page.getByRole("button", { name: "Editar Compra de prueba automatizada" }).click();
const editPrefill = {
  description: await page.getByPlaceholder("Ej. mercado semanal").inputValue(),
  amount: await page.getByLabel("Monto en soles").inputValue(),
  title: await page.getByRole("heading", { name: "Editar salida" }).count()
};
record("movement-edit-prefill", editPrefill.description === "Compra de prueba automatizada" && editPrefill.amount === "123.45" && editPrefill.title === 1, editPrefill);
await page.getByPlaceholder("Ej. mercado semanal").fill("Compra corregida automatizada");
await page.getByLabel("Monto en soles").fill("100.25");
await page.getByRole("button", { name: "Fijo" }).click();
await page.getByRole("button", { name: "Salud" }).click();
await page.getByRole("button", { name: "Guardar cambios" }).click();
await page.waitForTimeout(50);
const editedMovement = await page.evaluate(() => JSON.parse(localStorage.getItem("flow-catcher.transactions") || "[]"));
record("movement-edit-persistence", editedMovement.some((item) => item.description === "Compra corregida automatizada" && item.amount === 100.25 && item.behavior === "fixed" && item.categoryId === "health") && !editedMovement.some((item) => item.description === "Compra de prueba automatizada"), "Editing replaces the persisted movement and recalculates its governed fields without creating a duplicate.");

await page.getByRole("button", { name: "Eliminar Compra corregida automatizada" }).click();
record("movement-delete-safeguard", await page.getByRole("button", { name: "Conservar" }).evaluate((node) => node === document.activeElement), "Destructive confirmation appears inline and initially focuses the safe action.");
await page.getByRole("button", { name: "Conservar" }).click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Eliminar Compra corregida automatizada");
record("movement-delete-cancel", await page.getByText("Compra corregida automatizada").count() === 1 && await page.getByRole("button", { name: "Eliminar Compra corregida automatizada" }).evaluate((node) => node === document.activeElement), "Cancelling deletion preserves the movement and returns focus to its trigger.");
await page.getByRole("button", { name: "Eliminar Compra corregida automatizada" }).click();
await page.getByRole("button", { name: "Confirmar eliminación" }).click();
await page.waitForTimeout(50);
const afterMovementRemoval = await page.evaluate(() => JSON.parse(localStorage.getItem("flow-catcher.transactions") || "[]"));
record("movement-delete-persistence", !afterMovementRemoval.some((item) => item.description === "Compra corregida automatizada") && await page.getByText("Compra corregida automatizada").count() === 0 && await page.locator("#transaction-search").evaluate((node) => node === document.activeElement), "Confirmed deletion removes the movement from UI and local persistence, then restores focus to the register search.");

await page.getByRole("button", { name: "Salidas" }).click();
const visibleIncome = await page.getByText("Sueldo mensual").count();
record("transaction-filter", visibleIncome === 0, "Expense filter removes income rows from the rendered register.");

await page.getByRole("link", { name: /Plan/ }).first().click();
await page.getByRole("button", { name: "Nueva categoría" }).click();
await page.getByPlaceholder("Ej. Mascotas").fill("Mascotas");
await page.locator(".inline-category-form").getByPlaceholder("0").fill("260");
await page.getByRole("button", { name: "Crear categoría" }).click();
record("category-personalization", await page.getByText("Mascotas", { exact: true }).count() === 1, "A custom category with a monthly plan is added to the governed icon list.");
await page.waitForTimeout(50);
await page.reload({ waitUntil: "networkidle" });
const storedCategories = await page.evaluate(() => JSON.parse(localStorage.getItem("flow-catcher.categories.v1") || "[]"));
record("category-persistence", storedCategories.some((item) => item.name === "Mascotas" && item.budget === 260) && await page.getByText("Mascotas", { exact: true }).count() === 1, "The custom category is serialized safely and restored after a full reload.");

await page.getByRole("button", { name: "Editar Mascotas" }).click();
await page.getByLabel("Nombre de Mascotas").fill("Mascotas y cuidado");
await page.getByLabel("Plan mensual para Mascotas").fill("320");
await page.getByRole("button", { name: "Guardar cambios" }).click();
await page.waitForTimeout(50);
await page.reload({ waitUntil: "networkidle" });
const editedCustom = await page.evaluate(() => JSON.parse(localStorage.getItem("flow-catcher.categories.v1") || "[]"));
record("custom-category-edit", editedCustom.some((item) => item.name === "Mascotas y cuidado" && item.budget === 320) && await page.getByText("Mascotas y cuidado", { exact: true }).count() === 1, "A custom category name and budget survive reload after editing.");

await page.getByRole("button", { name: "Editar Vivienda" }).click();
await page.getByLabel("Nombre de Vivienda").fill("Hogar");
await page.getByLabel("Plan mensual para Vivienda").fill("2000");
await page.getByRole("button", { name: "Guardar cambios" }).click();
await page.waitForTimeout(50);
await page.reload({ waitUntil: "networkidle" });
const editedDefault = await page.evaluate(() => JSON.parse(localStorage.getItem("flow-catcher.categories.v1") || "[]"));
record("default-category-override", editedDefault.some((item) => item.id === "housing" && item.name === "Hogar" && item.budget === 2000) && await page.getByText("Hogar", { exact: true }).count() === 1, "A predetermined category can be renamed and re-budgeted without replacing its governed icon.");

await page.getByRole("button", { name: "Editar Mascotas y cuidado" }).click();
await page.getByRole("button", { name: "Retirar" }).click();
await page.getByRole("button", { name: "Confirmar retiro" }).click();
await page.waitForTimeout(50);
const afterRemoval = await page.evaluate(() => JSON.parse(localStorage.getItem("flow-catcher.categories.v1") || "[]"));
record("custom-category-removal", !afterRemoval.some((item) => item.id?.startsWith("custom-")) && await page.getByText("Mascotas y cuidado", { exact: true }).count() === 0, "An unused custom category is removed only after an explicit confirmation step.");

await page.getByRole("link", { name: /Reportes/ }).first().click();
const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: /Exportar lectura mensual/ }).click()
]);
record("report-export", download.suggestedFilename() === "flow-catcher-julio-2026.csv", { filename: download.suggestedFilename() });

await page.getByRole("link", { name: /Ajustes/ }).first().click();
await page.getByRole("switch", { name: "Activar movimiento" }).click();
await page.getByRole("switch", { name: "Activar vista compacta" }).click();
const preferences = await page.evaluate(() => ({ motion: document.documentElement.dataset.motion, density: document.documentElement.dataset.density }));
record("functional-preferences", preferences.motion === "off" && preferences.density === "compact", preferences);
await page.reload({ waitUntil: "networkidle" });
const restoredPreferences = await page.evaluate(() => ({ motion: document.documentElement.dataset.motion, density: document.documentElement.dataset.density, storedMotion: localStorage.getItem("flow-catcher.motion"), storedDensity: localStorage.getItem("flow-catcher.density") }));
record("preference-persistence", restoredPreferences.motion === "off" && restoredPreferences.density === "compact" && restoredPreferences.storedMotion === "off" && restoredPreferences.storedDensity === "compact", restoredPreferences);

const [backupDownload] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: "Exportar respaldo" }).click()
]);
const backupPath = await backupDownload.path();
const backupDocument = JSON.parse(fs.readFileSync(backupPath, "utf8"));
record("backup-export", backupDownload.suggestedFilename() === "flow-catcher-respaldo-2026-07-16.json" && backupDocument.schema === "flow-catcher.local-backup" && backupDocument.schemaVersion === 1 && backupDocument.identity.version === "1.1.0" && backupDocument.identity.manifestHash === "sha256:7dc104fa814e7f4221fa3b21ea3804e21a384a7cf4e8b762c16c8ab2ce3ac9cf" && backupDocument.data.transactions.length === 10 && backupDocument.data.preferences.motion === false && backupDocument.data.preferences.compact === true, { filename: backupDownload.suggestedFilename(), schema: backupDocument.schema, identity: backupDocument.identity, transactions: backupDocument.data.transactions.length });

await page.getByRole("button", { name: /Restablecer datos locales/ }).click();
await page.waitForTimeout(50);
await page.getByLabel("Seleccionar respaldo JSON").setInputFiles(backupPath);
const preserveCurrent = page.getByRole("button", { name: "Conservar datos actuales" });
await preserveCurrent.waitFor();
record("backup-restore-safeguard", await preserveCurrent.evaluate((node) => node === document.activeElement) && await page.getByText(/10 movimientos · 9 categorías/).count() === 1, "A valid backup is summarized before replacement and initially focuses the safe action.");
await preserveCurrent.click();
await page.waitForFunction(() => document.activeElement?.id === "backup-import-trigger");
const afterBackupCancel = await page.evaluate(() => ({ motion: localStorage.getItem("flow-catcher.motion"), density: localStorage.getItem("flow-catcher.density"), categories: JSON.parse(localStorage.getItem("flow-catcher.categories.v1") || "[]") }));
record("backup-restore-cancel", afterBackupCancel.motion === "on" && afterBackupCancel.density === "comfortable" && afterBackupCancel.categories.length === 0, "Cancelling restoration preserves current local data and returns focus to the import trigger.");

await page.getByLabel("Seleccionar respaldo JSON").setInputFiles(backupPath);
await page.getByRole("button", { name: "Restaurar datos" }).click();
await page.waitForTimeout(50);
const restoredBackup = await page.evaluate(() => ({ transactions: JSON.parse(localStorage.getItem("flow-catcher.transactions") || "[]"), categories: JSON.parse(localStorage.getItem("flow-catcher.categories.v1") || "[]"), motion: localStorage.getItem("flow-catcher.motion"), density: localStorage.getItem("flow-catcher.density") }));
record("backup-restore-persistence", restoredBackup.transactions.length === 10 && restoredBackup.categories.some((item) => item.id === "housing" && item.name === "Hogar" && item.budget === 2000) && restoredBackup.motion === "off" && restoredBackup.density === "compact" && await page.getByRole("status").filter({ hasText: "Respaldo restaurado" }).count() === 1, { transactions: restoredBackup.transactions.length, categories: restoredBackup.categories, motion: restoredBackup.motion, density: restoredBackup.density });

await page.getByLabel("Seleccionar respaldo JSON").setInputFiles({ name: "respaldo-invalido.json", mimeType: "application/json", buffer: Buffer.from("{esto no es json") });
await page.getByRole("alert").waitFor();
record("backup-import-error", await page.getByRole("alert").filter({ hasText: "El archivo no contiene JSON válido" }).count() === 1, "Malformed backup data produces a recoverable, named alert without replacing local state.");
await page.getByRole("button", { name: "Cerrar aviso" }).click();

await page.getByRole("button", { name: /Restablecer datos locales/ }).click();
await page.waitForTimeout(50);
const restored = await page.evaluate(() => JSON.parse(localStorage.getItem("flow-catcher.transactions") || "[]"));
const resetState = await page.evaluate(() => ({ categories: JSON.parse(localStorage.getItem("flow-catcher.categories.v1") || "[]"), motion: localStorage.getItem("flow-catcher.motion"), density: localStorage.getItem("flow-catcher.density") }));
record("reset-local-data", restored.length === 10 && !restored.some((item) => item.description === "Compra de prueba automatizada") && resetState.categories.length === 0 && resetState.motion === "on" && resetState.density === "comfortable", { transactions: restored.length, ...resetState });

await page.goto(`${baseUrl}/?state=error#overview`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Reintentar" }).click();
await page.waitForLoadState("networkidle");
record("error-recovery", !page.url().includes("state=error") && await page.getByRole("alert").count() === 0, "Retry removes the recoverable error fixture and restores the default overview.");

await page.getByRole("button", { name: /Julio 2026/ }).click();
record("month-scope", await page.getByRole("menuitem", { name: /Junio 2026/ }).isDisabled(), "Months outside the preview data scope are explicitly disabled.");

await browser.close();
const report = { result: checks.every((check) => check.passed) ? "passed" : "failed", checks };
console.log(JSON.stringify(report, null, 2));
if (report.result !== "passed") process.exitCode = 1;
