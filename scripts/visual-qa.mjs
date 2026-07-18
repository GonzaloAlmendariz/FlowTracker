#!/usr/bin/env node

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const baseUrl = process.argv[2] || "http://127.0.0.1:4173";
const outputRoot = path.resolve(process.argv[3] || ".identity-build/qa");
fs.mkdirSync(outputRoot, { recursive: true });

const browser = await chromium.launch({ headless: true });
const results = [];
const backupFixture = JSON.stringify({ schema: "flow-catcher.local-backup", schemaVersion: 1, exportedAt: "2026-07-16T12:00:00.000Z", data: { transactions: [], categories: [], preferences: { motion: true, compact: false } } });

async function runIteration({ id, name, viewport, route = "#overview", query = "", action, reducedMotion = false, fullPage = false }) {
  const context = await browser.newContext({ viewport, reducedMotion: reducedMotion ? "reduce" : "no-preference" });
  const page = await context.newPage();
  const runtimeErrors = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (message) => message.type() === "error" && runtimeErrors.push(message.text()));
  const url = `${baseUrl}/${query}${route}`;
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(260);
  if (action) await action(page);
  const metrics = await page.evaluate(() => ({
    title: document.title,
    bodyWidth: document.body.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
    bodyHeight: document.body.scrollHeight,
    mainVisible: Boolean(document.querySelector("main")),
    h1: document.querySelector("h1")?.textContent?.trim() ?? "",
    rootFontSize: getComputedStyle(document.documentElement).fontSize,
    textZoomMode: document.documentElement.dataset.textZoom || "standard",
    activeElement: document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent?.trim().slice(0, 60) || document.activeElement?.tagName
  }));
  const screenshot = path.join(outputRoot, `${id}-${name}.png`);
  await page.screenshot({ path: screenshot, fullPage, animations: "disabled" });
  const result = {
    id,
    name,
    url,
    viewport: `${viewport.width}x${viewport.height}`,
    state: query || "default",
    reducedMotion,
    fullPage,
    screenshot: path.relative(process.cwd(), screenshot),
    overflow: metrics.bodyWidth > metrics.viewportWidth + 1,
    runtimeErrors,
    ...metrics,
    identityVersion: "1.1.0",
    manifestHash: "sha256:7dc104fa814e7f4221fa3b21ea3804e21a384a7cf4e8b762c16c8ab2ce3ac9cf"
  };
  results.push(result);
  await context.close();
}

await runIteration({ id: "01", name: "shell-signature", viewport: { width: 1440, height: 1000 } });

await runIteration({
  id: "02",
  name: "logo-icons",
  viewport: { width: 1440, height: 1000 },
  action: async (page) => {
    const mark = page.locator(".brand-lockup");
    await mark.focus();
  }
});

await runIteration({
  id: "03",
  name: "type-numeric-hierarchy",
  viewport: { width: 1024, height: 768 }
});

await runIteration({
  id: "04",
  name: "movement-error-state",
  viewport: { width: 1440, height: 1000 },
  action: async (page) => {
    await page.getByRole("button", { name: "Añadir movimiento" }).click();
    await page.getByRole("button", { name: "Guardar salida" }).click();
    await page.waitForTimeout(100);
  }
});

await runIteration({
  id: "05",
  name: "plan-personalization",
  viewport: { width: 1440, height: 1000 },
  route: "#plan",
  action: async (page) => {
    await page.getByRole("button", { name: "Nueva categoría" }).click();
  }
});

await runIteration({
  id: "05b",
  name: "category-editor",
  viewport: { width: 1440, height: 1000 },
  route: "#plan",
  action: async (page) => {
    await page.getByRole("button", { name: "Editar Vivienda" }).click();
  }
});

await runIteration({ id: "06", name: "reports-charts", viewport: { width: 1440, height: 1000 }, route: "#reports" });

await runIteration({ id: "07", name: "responsive-compact", viewport: { width: 1024, height: 768 }, route: "#transactions" });

await runIteration({ id: "08", name: "responsive-mobile", viewport: { width: 390, height: 844 } });

await runIteration({
  id: "09",
  name: "mobile-dialog-focus",
  viewport: { width: 390, height: 844 },
  reducedMotion: true,
  action: async (page) => {
    const add = page.getByRole("button", { name: "Añadir movimiento" }).last();
    await add.click();
    await page.keyboard.press("Tab");
  }
});

await runIteration({ id: "10a", name: "state-empty", viewport: { width: 390, height: 844 }, query: "?state=empty" });
await runIteration({ id: "10b", name: "state-error", viewport: { width: 1440, height: 1000 }, query: "?state=error" });
await runIteration({ id: "10c", name: "state-loading", viewport: { width: 1024, height: 768 }, query: "?state=loading" });

await runIteration({
  id: "13",
  name: "text-reflow-320",
  viewport: { width: 1440, height: 1000 },
  action: async (page) => {
    await page.evaluate(() => document.documentElement.style.fontSize = "51.2px");
    await page.waitForFunction(() => document.documentElement.dataset.textZoom === "high");
  }
});

await runIteration({
  id: "14a",
  name: "movement-editor",
  viewport: { width: 1440, height: 1000 },
  route: "#transactions",
  action: async (page) => {
    await page.getByRole("button", { name: "Editar Sueldo mensual" }).click();
  }
});

await runIteration({
  id: "14b",
  name: "movement-delete-confirmation",
  viewport: { width: 1440, height: 1000 },
  route: "#transactions",
  action: async (page) => {
    await page.getByRole("button", { name: "Eliminar Corredor y taxi" }).click();
  }
});

await runIteration({ id: "15a", name: "local-backup-settings", viewport: { width: 1440, height: 1000 }, route: "#settings" });

await runIteration({
  id: "15b",
  name: "backup-restore-confirmation",
  viewport: { width: 1440, height: 1000 },
  route: "#settings",
  action: async (page) => {
    await page.getByLabel("Seleccionar respaldo JSON").setInputFiles({ name: "respaldo-valido.json", mimeType: "application/json", buffer: Buffer.from(backupFixture) });
    await page.getByRole("button", { name: "Conservar datos actuales" }).waitFor();
  }
});

await runIteration({
  id: "15c",
  name: "backup-import-error",
  viewport: { width: 390, height: 844 },
  route: "#settings",
  action: async (page) => {
    await page.getByLabel("Seleccionar respaldo JSON").setInputFiles({ name: "respaldo-invalido.json", mimeType: "application/json", buffer: Buffer.from("not-json") });
    await page.getByRole("alert").waitFor();
  }
});

await browser.close();

const report = {
  build: "local-vite-1.1.0-preview",
  baseUrl,
  result: results.every((item) => !item.overflow && item.runtimeErrors.length === 0 && item.mainVisible) ? "passed" : "failed",
  iterations: results
};
fs.writeFileSync(path.join(outputRoot, "visual-qa-report.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));

if (report.result !== "passed") process.exitCode = 1;
