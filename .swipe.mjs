import { chromium } from "@playwright/test";
import { sembrarSesion } from "./scripts/lib/qa-session.mjs";
const base = process.argv[2];
const browser = await chromium.launch();
const probar = async (ancho) => {
  const context = await browser.newContext({ viewport: { width: ancho, height: 900 }, isMobile: ancho < 520, hasTouch: true });
  await sembrarSesion(context);
  await context.addInitScript(() => {
    const t = Date.now(), hoy = new Date().toISOString().slice(0, 10);
    const cuenta = (id, name, saldo) => ({ id, name, kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: saldo, openingAsOf: hoy, colorRole: "income", iconKey: "bank", updatedAt: t });
    const doc = { profileId: "p1", loans: [], savingsGoals: [], savingsAllocations: [], categoryGroups: [], categories: [], movements: [], recurringRules: [], paymentInstruments: [], incomeSources: [],
      accounts: [cuenta("a1", "Cuenta soles", 4600), cuenta("a2", "Cuenta sueldo", 8298), cuenta("a3", "Ahorros", 20000)],
      creditCards: [{ id: "oro", name: "Visa Oro", issuerName: "Scotiabank", currency: "PEN", creditLimitMinor: 55000, closingDay: 4, dueDay: 1, openingDebtMinor: 21845, openingAsOf: hoy, colorRole: "debt", iconKey: "card", updatedAt: t }],
      preferences: { motion: true, compact: false, startDayOfMonth: 1, theme: "dark", updatedAt: t }, meta: { updatedAt: t, schemaVersion: 3 } };
    try {
      localStorage.setItem("flowtracker.v3.registry", JSON.stringify({ schemaVersion: 3, activeProfileId: "p1", profiles: [{ id: "p1", name: "Gonzalo", kind: "personal", currency: "PEN", locale: "es-PE", createdAt: t, updatedAt: t }] }));
      localStorage.setItem("flowtracker.v3.profile.p1", JSON.stringify(doc));
    } catch { /* nada */ }
  });
  const page = await context.newPage();
  await page.goto(`${base}/#inicio/tarjetas`, { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const antes = await page.evaluate(() => ({
    alto: Math.round(document.querySelector(".carousel-stack")?.getBoundingClientRect().height ?? 0),
    activa: document.querySelector(".carousel-count")?.textContent?.trim(),
    horizontal: document.querySelector(".card-carousel")?.classList.contains("is-horizontal")
  }));
  // Arrastre en el eje que corresponde.
  const v = await page.locator(".carousel-viewport").boundingBox();
  const cx = v.x + v.width / 2, cy = v.y + v.height / 2;
  await page.mouse.move(cx, cy); await page.mouse.down();
  if (antes.horizontal) await page.mouse.move(cx - 120, cy, { steps: 12 });
  else await page.mouse.move(cx, cy - 120, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const despues = await page.evaluate(() => document.querySelector(".carousel-count")?.textContent?.trim());
  await context.close();
  return { ancho, ...antes, tras_arrastrar: despues };
};
console.log(JSON.stringify([await probar(390), await probar(1280)], null, 1));
await browser.close();
