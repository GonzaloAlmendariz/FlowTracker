#!/usr/bin/env node

import { chromium } from "@playwright/test";

const baseUrl = process.argv[2] || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });
const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed, evidence });
const backupFixture = JSON.stringify({ schema: "flow-catcher.local-backup", schemaVersion: 1, exportedAt: "2026-07-16T12:00:00.000Z", data: { transactions: [], categories: [], preferences: { motion: true, compact: false } } });

const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
await page.goto(`${baseUrl}/#overview`, { waitUntil: "networkidle" });

record("landmarks", await page.locator("main").count() === 1 && await page.locator('nav[aria-label="Navegación principal"]').count() === 1, "One main landmark and one labeled primary navigation.");

const unnamedButtons = await page.locator("button").evaluateAll((buttons) => buttons
  .filter((button) => !(button.getAttribute("aria-label") || button.textContent?.trim() || button.getAttribute("title")))
  .map((button) => button.outerHTML.slice(0, 160)));
record("button-names", unnamedButtons.length === 0, unnamedButtons.length ? unnamedButtons : "Every rendered button has an accessible name source.");

const origin = page.locator(".add-command");
await origin.focus();
await origin.click();
await page.waitForTimeout(50);
record("dialog-initial-focus", await page.locator('input[placeholder="Ej. mercado semanal"]').evaluate((node) => node === document.activeElement), "Initial focus moves to the description field.");
await page.keyboard.press("Escape");
record("dialog-focus-return", await origin.evaluate((node) => node === document.activeElement), "Escape closes the dialog and returns focus to the opening command.");

await page.goto(`${baseUrl}/#transactions`, { waitUntil: "networkidle" });
const editOrigin = page.getByRole("button", { name: "Editar Sueldo mensual" });
await editOrigin.focus();
await editOrigin.click();
record("edit-dialog-focus-prefill", await page.getByPlaceholder("Ej. mercado semanal").evaluate((node) => node === document.activeElement && node.value === "Sueldo mensual"), "Editing opens the governed dialog, preloads the movement, and moves focus to its description.");
await page.keyboard.press("Escape");
record("edit-dialog-focus-return", await editOrigin.evaluate((node) => node === document.activeElement), "Escape closes movement editing and returns focus to its originating row action.");
const deleteOrigin = page.getByRole("button", { name: "Eliminar Sueldo mensual" });
await deleteOrigin.click();
const safeDelete = page.getByRole("button", { name: "Conservar" });
record("delete-confirmation-focus", await safeDelete.evaluate((node) => node === document.activeElement), "Inline deletion confirmation initially focuses the non-destructive action.");
await safeDelete.click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Eliminar Sueldo mensual");
record("delete-confirmation-return", await deleteOrigin.evaluate((node) => node === document.activeElement), "Cancelling deletion returns focus to the destructive trigger.");

await page.goto(`${baseUrl}/#settings`, { waitUntil: "networkidle" });
await page.getByLabel("Seleccionar respaldo JSON").setInputFiles({ name: "respaldo-valido.json", mimeType: "application/json", buffer: Buffer.from(backupFixture) });
const preserveBackup = page.getByRole("button", { name: "Conservar datos actuales" });
await preserveBackup.waitFor();
record("backup-confirmation-focus", await preserveBackup.evaluate((node) => node === document.activeElement), "Backup replacement initially focuses the non-destructive action.");
await preserveBackup.click();
await page.waitForFunction(() => document.activeElement?.id === "backup-import-trigger");
record("backup-confirmation-return", await page.getByRole("button", { name: "Restaurar respaldo" }).evaluate((node) => node === document.activeElement), "Cancelling backup replacement returns focus to the import trigger.");
await page.getByLabel("Seleccionar respaldo JSON").setInputFiles({ name: "respaldo-invalido.json", mimeType: "application/json", buffer: Buffer.from("not-json") });
await page.getByRole("alert").waitFor();
record("backup-error-semantics", await page.getByRole("alert").filter({ hasText: "No pudimos preparar el respaldo" }).count() === 1 && await page.getByRole("button", { name: "Cerrar aviso" }).count() === 1, "Invalid backup feedback uses an alert with a named recovery action.");

await page.goto(`${baseUrl}/#reports`, { waitUntil: "networkidle" });
const chartCount = await page.getByRole("img").count();
const tableCaption = await page.locator("table caption", { hasText: "Ingresos y gastos por mes" }).count();
record("chart-equivalents", chartCount >= 2 && tableCaption === 1, `${chartCount} named chart images and one trend data table were rendered.`);

const keyPairs = await page.evaluate(() => {
  const root = getComputedStyle(document.documentElement);
  return [
    ["ink-on-canvas", root.getPropertyValue("--color-ink-primary").trim(), root.getPropertyValue("--color-surface-canvas").trim()],
    ["muted-on-canvas", root.getPropertyValue("--color-ink-muted").trim(), root.getPropertyValue("--color-surface-canvas").trim()],
    ["paper-on-olive", root.getPropertyValue("--color-surface-paper").trim(), root.getPropertyValue("--color-accent-olive").trim()],
    ["paper-on-outflow", root.getPropertyValue("--color-surface-paper").trim(), root.getPropertyValue("--color-data-outflow").trim()],
    ["danger-on-paper", root.getPropertyValue("--color-status-danger").trim(), root.getPropertyValue("--color-surface-paper").trim()]
  ];
});

const luminance = (hex) => {
  const channels = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};
const contrast = (foreground, background) => {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
};
const ratios = keyPairs.map(([name, foreground, background]) => ({ name, ratio: Number(contrast(foreground, background).toFixed(2)) }));
record("critical-contrast", ratios.every((item) => item.ratio >= 4.5), ratios);

await page.goto(`${baseUrl}/#overview`, { waitUntil: "networkidle" });
await page.evaluate(() => document.documentElement.style.fontSize = "51.2px");
await page.waitForFunction(() => document.documentElement.dataset.textZoom === "high");
const zoomMetrics = [];
for (const route of ["overview", "transactions", "plan", "reports", "settings"]) {
  await page.evaluate((nextRoute) => { window.location.hash = nextRoute; }, route);
  await page.waitForFunction((nextRoute) => window.location.hash === `#${nextRoute}`, route);
  zoomMetrics.push(await page.evaluate((currentRoute) => ({
    route: currentRoute,
    rootFontSize: getComputedStyle(document.documentElement).fontSize,
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
    primaryActionVisible: Boolean(document.querySelector(".add-command")?.getBoundingClientRect().width),
    mainVisible: Boolean(document.querySelector("main")?.getBoundingClientRect().width),
    largeTextMode: document.documentElement.dataset.textZoom
  }), route));
}
record("text-zoom-320", zoomMetrics.every((item) => item.rootFontSize === "51.2px" && item.scrollWidth <= item.viewportWidth + 1 && item.primaryActionVisible && item.mainVisible && item.largeTextMode === "high"), zoomMetrics);

await context.close();

const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
const mobilePage = await mobile.newPage();
await mobilePage.goto(`${baseUrl}/#overview`, { waitUntil: "networkidle" });
const mobileMetrics = await mobilePage.evaluate(() => ({ scrollWidth: document.body.scrollWidth, viewportWidth: document.documentElement.clientWidth, bottomNav: getComputedStyle(document.querySelector(".bottom-nav")).display, addTarget: document.querySelector(".mobile-add")?.getBoundingClientRect().width }));
record("compact-reflow", mobileMetrics.scrollWidth <= mobileMetrics.viewportWidth + 1 && mobileMetrics.bottomNav !== "none" && Number(mobileMetrics.addTarget) >= 44, mobileMetrics);
await mobile.close();

const reduced = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
const reducedPage = await reduced.newPage();
await reducedPage.goto(`${baseUrl}/#overview`, { waitUntil: "networkidle" });
const reducedDuration = await reducedPage.locator(".balance-field").evaluate((node) => getComputedStyle(node).animationDuration);
record("reduced-motion", reducedDuration === "0.001s", { animationDuration: reducedDuration });
await reduced.close();

await browser.close();
const report = { result: checks.every((check) => check.passed) ? "passed" : "failed", checks };
console.log(JSON.stringify(report, null, 2));
if (report.result !== "passed") process.exitCode = 1;
