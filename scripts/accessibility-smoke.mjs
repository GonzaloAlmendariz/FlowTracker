#!/usr/bin/env node

import { chromium } from "@playwright/test";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });
const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed, evidence });

const context = await browser.newContext({ viewport: { width: 1440, height: 932 } });
await sembrarSesion(context);
const page = await context.newPage();
const recordInvalidFocus = async (id, field, message) => {
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
  const describedBy = await field.getAttribute("aria-describedby");
  const passed = await field.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true")
    && Boolean(describedBy)
    && await page.locator(`[id="${describedBy}"]`).filter({ hasText: message }).count() === 1;
  record(id, passed, { describedBy });
};
await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
const loadDemoTrigger = page.getByRole("button", { name: "Cargar demo completa" });
await loadDemoTrigger.click();
const preserveBeforeDemo = page.getByRole("group", { name: "Confirmar carga de la demo" }).getByRole("button", { name: "Conservar" });
record("demo-replacement-safe-focus", await preserveBeforeDemo.evaluate((node) => node === document.activeElement), "Demo replacement initially focuses the safe action.");
await preserveBeforeDemo.click();
await page.waitForFunction(() => document.activeElement?.id === "load-demo-data");
record("demo-replacement-return", await loadDemoTrigger.evaluate((node) => node === document.activeElement), "Cancelling demo replacement returns focus to its trigger.");
await loadDemoTrigger.click();
await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
await page.goto(`${baseUrl}/#inicio/tarjetas`, { waitUntil: "networkidle" });

record("landmarks", await page.locator("main").count() === 1 && await page.locator('nav[aria-label="Navegación principal"]').count() === 1, "One main landmark and one labeled primary navigation.");

const unnamedButtons = await page.locator("button").evaluateAll((buttons) => buttons
  .filter((button) => !(button.getAttribute("aria-label") || button.textContent?.trim() || button.getAttribute("title")))
  .map((button) => button.outerHTML.slice(0, 160)));
record("button-names", unnamedButtons.length === 0, unnamedButtons.length ? unnamedButtons : "Every rendered button has an accessible name source.");

await page.getByRole("button", { name: "Colapsar el menú" }).click();
const collapsedRailNames = await page.locator('.desktop-rail .nav-item > a').evaluateAll((links) => links.map((link) => ({ label: link.getAttribute("aria-label"), title: link.getAttribute("title") })));
const collapsedAdd = page.locator(".sidebar-add");
record("collapsed-rail-accessible-names",
  collapsedRailNames.length > 0
    && collapsedRailNames.every(({ label, title }) => Boolean(label) && title === label)
    && await collapsedAdd.getAttribute("aria-label") === "Añadir movimiento"
    && await collapsedAdd.getAttribute("title") === "Añadir movimiento",
  { links: collapsedRailNames, add: { label: await collapsedAdd.getAttribute("aria-label"), title: await collapsedAdd.getAttribute("title") } });
await page.getByRole("button", { name: "Expandir el menú" }).click();

const profileEntryEvidence = await page.locator(".sidebar-profile-switcher, .profile-avatar-button").evaluateAll((buttons) => buttons.map((button) => ({
  label: button.getAttribute("aria-label"),
  profileImageLabel: button.querySelector('[role="img"]')?.getAttribute("aria-label") ?? null
})));
record("profile-entry-semantics", profileEntryEvidence.length === 2
  && profileEntryEvidence.every(({ label, profileImageLabel }) => label?.startsWith("Cambiar espacio financiero. Activo:") && profileImageLabel?.startsWith("Perfil local ")), profileEntryEvidence);

const profileHubTrigger = page.locator("#profile-hub-trigger");
await profileHubTrigger.click();
await page.getByRole("heading", { name: "Selecciona un perfil" }).waitFor();
const activeProfileChoice = page.locator('.profile-hub-account[aria-current="true"]');
await page.waitForFunction(() => document.activeElement?.matches('.profile-hub-account[aria-current="true"]'));
record("profile-hub-initial-focus", await activeProfileChoice.evaluate((node) => node === document.activeElement), "The active local space receives focus when the hub opens.");
record("profile-hub-selection-only", await page.locator(".profile-hub form").count() === 0 && await page.getByRole("button", { name: /Crear/ }).count() === 0, "The entry hub exposes only profile choices; creation belongs to Settings.");
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector(".profile-hub"));
// Waiting for the hub to vanish is not waiting for focus to come back: the app restores
// it on the next frame, so checking right here is a coin flip and this assertion failed
// about half the time. Opening already waits for focus (above); closing has to as well.
// A real regression still fails loudly — the wait times out instead of passing by luck.
const focusReturned = await page.waitForFunction(() => document.activeElement?.id === "profile-hub-trigger", null, { timeout: 2_000 })
  .then(() => true, () => false);
record("profile-hub-focus-return", focusReturned && await profileHubTrigger.evaluate((node) => node === document.activeElement), "Escape closes the hub and returns focus to its rail trigger.");
const redundantEmojiImages = await page.locator('.transaction-icon [role="img"], .goal-row [role="img"]').count();
const hiddenInlineEmoji = await page.locator('.transaction-icon [aria-hidden="true"]').count();
record("decorative-inline-emoji", redundantEmojiImages === 0 && hiddenInlineEmoji > 0, { redundantEmojiImages, hiddenInlineEmoji });

const monthTrigger = page.locator(".month-label:visible").first();
await monthTrigger.click();
await page.waitForFunction(() => document.activeElement?.classList.contains("month-cell"));
const initialMonthCell = page.locator('.month-pop .month-cell[tabindex="0"]');
const initialMonth = await initialMonthCell.getAttribute("aria-label");
record("month-picker-initial-focus", await initialMonthCell.evaluate((node) => node === document.activeElement)
  && await page.locator('.month-pop .month-cell[tabindex="0"]').count() === 1
  && await page.locator('.month-pop .month-cell[aria-selected="true"]').count() === 1
  && await page.locator('.month-pop .month-cell[aria-current="date"]').count() === 1, { initialMonth });
await page.keyboard.press("ArrowRight");
await page.waitForFunction((previous) => document.activeElement?.getAttribute("aria-label") !== previous, initialMonth);
const arrowMonth = await page.locator('.month-pop .month-cell[tabindex="0"]').getAttribute("aria-label");
record("month-picker-roving-focus", await page.locator('.month-pop .month-cell[tabindex="0"]').evaluate((node) => node === document.activeElement), { initialMonth, arrowMonth });
const yearBeforeKeyboard = (await page.locator(".month-pop-head strong").innerText()).trim();
await page.keyboard.press("PageDown");
await page.waitForFunction((previous) => document.querySelector(".month-pop-head strong")?.textContent?.trim() !== previous, yearBeforeKeyboard);
record("month-picker-year-navigation", await page.locator('.month-pop .month-cell[tabindex="0"]').evaluate((node) => node === document.activeElement), { yearBeforeKeyboard, yearAfterKeyboard: (await page.locator(".month-pop-head strong").innerText()).trim() });
const nextYearButton = page.locator('.month-pop-head button[aria-label^="Año siguiente:"]');
const yearBeforeButton = (await page.locator(".month-pop-head strong").innerText()).trim();
await nextYearButton.click();
await page.waitForFunction((previous) => document.querySelector(".month-pop-head strong")?.textContent?.trim() !== previous, yearBeforeButton);
record("month-picker-header-navigation", await nextYearButton.evaluate((node) => node === document.activeElement) && await page.locator('.month-pop .month-cell[tabindex="0"]').count() === 1, { yearBeforeButton, yearAfterButton: (await page.locator(".month-pop-head strong").innerText()).trim() });
await page.keyboard.press("Escape");
await page.waitForFunction(() => document.activeElement?.classList.contains("month-label"));
record("month-picker-focus-return", await monthTrigger.evaluate((node) => node === document.activeElement), "Escape closes the month grid and returns focus to its trigger.");

record("home-professional-tabs", await page.getByRole("tab", { name: "Tarjetas" }).count() === 1
  && await page.getByRole("tab", { name: "Calendario" }).count() === 1
  && await page.locator('[role="tab"]', { hasText: "Tarjetas" }).count() === 2
  && await page.locator('[role="tab"]', { hasText: "Calendario" }).count() === 2
  && await page.locator('[role="tab"][aria-selected="true"]', { hasText: "Tarjetas" }).count() === 2,
"Inicio exposes synchronized Tarjetas and Calendario tabs in the rail and page tablist.");
await page.getByRole("tab", { name: "Calendario" }).first().click();
await page.getByRole("tabpanel", { name: "Calendario de Inicio" }).waitFor();
const calendarDays = page.locator(".financial-calendar-instrument .ov-cal-day:not(.muted)");
const firstCalendarDay = calendarDays.first();
const secondCalendarDay = calendarDays.nth(1);
await firstCalendarDay.focus();
await page.keyboard.press("ArrowRight");
const calendarSummary = (await page.locator(".ov-cal-summary").innerText()).trim();
// The month is NOT hardcoded on purpose: this read "2 jul" and started failing the
// moment the calendar stopped opening on July, reporting a broken keyboard when the
// keyboard was fine. What the check is about is that arrowing lands on day 2 and that
// the summary follows the selection — so it asserts exactly that, in any month.
const selectedCalendarLabel = await secondCalendarDay.getAttribute("aria-label");
record("home-calendar-keyboard", await secondCalendarDay.evaluate((node) => node === document.activeElement && node.getAttribute("aria-selected") === "true")
  && /^2\s/.test(calendarSummary) && /^2,/.test(selectedCalendarLabel ?? ""), { calendarSummary, selectedLabel: selectedCalendarLabel });
const calendarStructure = await page.evaluate(() => ({
  instruments: document.querySelectorAll(".financial-calendar-instrument").length,
  gridCells: document.querySelectorAll('.financial-calendar-instrument [role="gridcell"]').length,
  interactiveDays: document.querySelectorAll('.financial-calendar-instrument button[role="gridcell"]').length,
  legends: document.querySelectorAll(".financial-calendar-instrument .ov-cal-legend li").length,
  inspectors: document.querySelectorAll(".financial-calendar-instrument .ov-cal-inspector").length,
  selectedDays: document.querySelectorAll('.financial-calendar-instrument .ov-cal-day[aria-selected="true"]').length,
  valueDays: document.querySelectorAll(".financial-calendar-instrument .ov-cal-values").length,
  dailyTotals: document.querySelectorAll(".financial-calendar-instrument .ov-cal-day-totals > div").length,
  ledgerRows: document.querySelectorAll(".financial-calendar-instrument .ov-cal-ledger > li").length
}));
record("home-calendar-professional-structure", calendarStructure.instruments === 1
  && calendarStructure.gridCells === 42
  && calendarStructure.interactiveDays >= 28
  && calendarStructure.legends === 3
  && calendarStructure.inspectors === 1
  && calendarStructure.selectedDays === 1
  && calendarStructure.valueDays > 0
  && calendarStructure.dailyTotals === 3
  && calendarStructure.ledgerRows > 0, calendarStructure);
const overviewPaperHeights = await page.evaluate(() => [".financial-calendar-instrument", ".financial-calendar-body"].map((selector) => {
  const node = document.querySelector(selector);
  return { selector, clientHeight: node.clientHeight, scrollHeight: node.scrollHeight };
}));
record("home-calendar-height", overviewPaperHeights.every((item) => item.scrollHeight <= item.clientHeight + 1), overviewPaperHeights);
await page.getByRole("tab", { name: "Tarjetas" }).first().click();
await page.getByRole("tabpanel", { name: "Tarjetas de Inicio" }).waitFor();

const progressEvidence = await page.getByRole("progressbar").evaluateAll((nodes) => nodes.map((node) => ({
  label: node.getAttribute("aria-label"),
  min: Number(node.getAttribute("aria-valuemin")),
  max: Number(node.getAttribute("aria-valuemax")),
  now: Number(node.getAttribute("aria-valuenow")),
  valueText: node.getAttribute("aria-valuetext")
})));
record("progress-track-semantics", progressEvidence.length > 0 && progressEvidence.every((item) => Boolean(item.label)
  && item.min === 0
  && item.max === 100
  && item.now >= item.min
  && item.now <= item.max
  && Boolean(item.valueText)), progressEvidence);

const carouselRegion = page.locator('.card-carousel[aria-roledescription="carrusel"]');
const carouselNext = carouselRegion.locator('.carousel-arrow.down[aria-label^="Tarjeta siguiente:"]');
const carouselStatus = carouselRegion.locator('.carousel-count[role="status"] .sr-only');
const carouselSlides = carouselRegion.locator('.carousel-card[role="group"]');
const carouselSlideCount = await carouselSlides.count();
await carouselNext.focus();
await page.keyboard.press("ArrowDown");
await page.waitForFunction(() => document.querySelector('.carousel-count[role="status"] .sr-only')?.textContent?.trim().startsWith("2 de "));
const secondCarouselStatus = (await carouselStatus.innerText()).trim();
await page.keyboard.press("End");
await page.waitForFunction((count) => document.querySelector('.carousel-count[role="status"] .sr-only')?.textContent?.trim().startsWith(`${count} de ${count}:`), carouselSlideCount);
const lastCarouselStatus = (await carouselStatus.innerText()).trim();
const activeCarouselSlide = carouselRegion.locator('.carousel-card[aria-hidden="false"]');
record("carousel-slide-semantics", await carouselRegion.getAttribute("aria-labelledby") !== null
  && carouselSlideCount > 1
  && await activeCarouselSlide.count() === 1
  && await activeCarouselSlide.getAttribute("aria-roledescription") === "diapositiva"
  && await activeCarouselSlide.getAttribute("aria-label") === lastCarouselStatus
  && await carouselStatus.locator("xpath=..").getAttribute("aria-live") === "polite", { carouselSlideCount, secondCarouselStatus, lastCarouselStatus });
await page.keyboard.press("Home");
await page.waitForFunction(() => document.querySelector('.carousel-count[role="status"] .sr-only')?.textContent?.trim().startsWith("1 de "));
record("carousel-keyboard-navigation", await carouselNext.evaluate((node) => node === document.activeElement)
  && (await carouselStatus.innerText()).trim().startsWith(`1 de ${carouselSlideCount}:`), "Arrow keys, End and Home change slides without moving focus from the carousel control.");

const origin = page.locator(".add-command:visible").first();
await origin.focus();
await origin.click();
await page.waitForTimeout(50);
record("dialog-initial-focus", await page.locator('input[placeholder="Ej. mercado semanal"]').evaluate((node) => node === document.activeElement), "Initial focus moves to the description field.");
await page.keyboard.press("Control+K");
await page.waitForTimeout(50);
record("modal-command-shortcut-priority", await page.locator(".cmdk-content").count() === 0 && await page.locator('input[placeholder="Ej. mercado semanal"]').evaluate((node) => node === document.activeElement), "The movement dialog keeps focus and suppresses a command palette beneath its modal layer.");
const dateTrigger = page.getByRole("button", { name: "Fecha del movimiento" });
await dateTrigger.click();
await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "gridcell");
const initialDateCell = page.locator('.datefield-day[tabindex="0"]');
const initialDate = await initialDateCell.getAttribute("data-date");
record("date-picker-initial-focus", await initialDateCell.evaluate((node) => node === document.activeElement) && await page.locator('.datefield-day[tabindex="0"]').count() === 1, { initialDate });
await page.keyboard.press("ArrowRight");
await page.waitForFunction((previous) => document.activeElement?.getAttribute("data-date") !== previous, initialDate);
const arrowDate = await page.locator('.datefield-day[tabindex="0"]').getAttribute("data-date");
record("date-picker-roving-focus", await page.locator('.datefield-day[tabindex="0"]').evaluate((node) => node === document.activeElement) && await page.locator('.datefield-day[tabindex="0"]').count() === 1, { initialDate, arrowDate });
const monthBeforeKeyboard = (await page.locator(".datefield-head strong").innerText()).trim();
await page.keyboard.press("PageDown");
await page.waitForFunction((previous) => document.querySelector(".datefield-head strong")?.textContent?.trim() !== previous, monthBeforeKeyboard);
const monthAfterKeyboard = (await page.locator(".datefield-head strong").innerText()).trim();
record("date-picker-page-navigation", await page.locator('.datefield-day[tabindex="0"]').evaluate((node) => node === document.activeElement) && await page.locator('.datefield-day[tabindex="0"]').count() === 1, { monthBeforeKeyboard, monthAfterKeyboard });
const nextMonthButton = page.locator('.datefield-head button[aria-label^="Mes siguiente:"]');
const monthBeforeButton = monthAfterKeyboard;
await nextMonthButton.click();
await page.waitForFunction((previous) => document.querySelector(".datefield-head strong")?.textContent?.trim() !== previous, monthBeforeButton);
record("date-picker-header-navigation", await nextMonthButton.evaluate((node) => node === document.activeElement) && await page.locator('.datefield-day[tabindex="0"]').count() === 1, { monthBeforeButton, monthAfterButton: (await page.locator(".datefield-head strong").innerText()).trim() });
await page.keyboard.press("Escape");
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Fecha del movimiento");
record("date-picker-focus-return", await dateTrigger.evaluate((node) => node === document.activeElement), "Escape closes the calendar and returns focus to its trigger.");
const paymentTrigger = page.getByRole("combobox", { name: "Pagado con" });
await paymentTrigger.click();
await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "option");
const overlayLayers = await page.evaluate(() => ({
  dialog: Number.parseInt(getComputedStyle(document.querySelector(".dialog-backdrop")).zIndex, 10),
  picker: Number.parseInt(getComputedStyle(document.querySelector(".select-list")).zIndex, 10)
}));
record("select-overlay-layer", overlayLayers.picker > overlayLayers.dialog, overlayLayers);
await page.keyboard.press("Escape");
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Pagado con");
record("select-overlay-focus-return", await paymentTrigger.evaluate((node) => node === document.activeElement), "Escape closes the listbox and returns focus without closing the movement dialog.");
await paymentTrigger.click();
const alternatePayment = page.locator('.select-option[data-state="unchecked"]').first();
const alternatePaymentLabel = (await alternatePayment.innerText()).trim();
await alternatePayment.click();
await page.waitForFunction((label) => document.activeElement?.getAttribute("aria-label") === "Pagado con" && document.activeElement?.textContent?.includes(label), alternatePaymentLabel);
record("select-overlay-pointer-selection", await paymentTrigger.evaluate((node, label) => node === document.activeElement && node.textContent?.includes(label), alternatePaymentLabel), { alternatePaymentLabel });
await page.getByRole("dialog").getByRole("button", { name: "Guardar gasto" }).click();
const invalidDescription = page.locator('input[placeholder="Ej. mercado semanal"]');
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const describedError = await invalidDescription.getAttribute("aria-describedby");
record("field-error-association", await invalidDescription.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true") && Boolean(describedError) && await page.locator(`[id="${describedError}"]`).filter({ hasText: "Escribe una descripción breve" }).count() === 1, { describedError });
const curvedFormStateEvidence = await page.evaluate(() => {
  const expectedRadius = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--radius-control"));
  const targets = [...document.querySelectorAll(".movement-dialog .behavior-field button, .movement-dialog .form-error, .movement-dialog .recurrence-field, .movement-dialog .recurrence-note")]
    .filter((node) => {
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden";
    })
    .map((node) => ({
      selector: node.className || node.textContent?.trim(),
      radius: Number.parseFloat(getComputedStyle(node).borderTopLeftRadius)
    }));
  return { expectedRadius, targets };
});
record("curved-form-surfaces", curvedFormStateEvidence.targets.length >= 3
  && curvedFormStateEvidence.targets.every(({ radius }) => radius >= curvedFormStateEvidence.expectedRadius),
curvedFormStateEvidence);
await page.keyboard.press("Escape");
record("dialog-focus-return", await origin.evaluate((node) => node === document.activeElement), "Escape closes the dialog and returns focus to the opening command.");
await page.keyboard.press("Control+K");
const commandInput = page.getByPlaceholder("Salta a una sección o ejecuta una acción…");
await commandInput.waitFor();
record("command-shortcut-available", await commandInput.evaluate((node) => node === document.activeElement), "The same shortcut opens and focuses the command palette outside a modal workflow.");
await page.keyboard.press("Control+K");
await page.waitForFunction(() => !document.querySelector(".cmdk-content") && document.activeElement?.classList.contains("add-command"));
record("command-shortcut-toggle-return", await origin.evaluate((node) => node === document.activeElement), "Toggling the command palette closed returns focus to its previous control.");
await page.keyboard.press("Control+K");
await commandInput.fill("kit visual");
const openVisualKit = page.getByText("Abrir Kit Visual", { exact: true });
const visualKitCommandCount = await openVisualKit.count();
record("visual-kit-command-discoverable", visualKitCommandCount === 1, "Command-K ofrece una sola entrada inequívoca para revisar manualmente el Kit Visual gobernado.");
if (visualKitCommandCount === 1) {
  await openVisualKit.click();
  await page.waitForURL(/#lab$/);
} else {
  await page.goto(`${baseUrl}/#lab`, { waitUntil: "networkidle" });
}
const visualKitCatalog = page.locator(".kit-catalog");
await visualKitCatalog.waitFor();
const visualKitMetrics = await visualKitCatalog.evaluate((catalog) => ({
  entries: catalog.querySelectorAll(".kit-catalog-entry").length,
  groups: catalog.querySelectorAll(".kit-catalog-group").length,
  search: Boolean(catalog.querySelector('input[type="search"]')),
  specimenLinks: catalog.querySelectorAll(".kit-catalog-specimen").length,
  liveLinks: catalog.querySelectorAll(".kit-catalog-live").length,
  overflow: catalog.scrollWidth > catalog.clientWidth + 1
}));
record("visual-kit-command-opens-catalog", visualKitCommandCount === 1
  && visualKitMetrics.entries === 84 && visualKitMetrics.groups === 7 && visualKitMetrics.search
  && visualKitMetrics.specimenLinks === visualKitMetrics.entries && visualKitMetrics.liveLinks === visualKitMetrics.entries
  && !visualKitMetrics.overflow, visualKitMetrics);
const patternsConsumer = visualKitCatalog.locator('[data-kit-id="analysis-patterns"] .kit-catalog-live');
await patternsConsumer.click();
await page.waitForURL(/#analisis\/patrones-gasto$/);
await page.getByRole("tabpanel", { name: "Gastos de Análisis" }).waitFor();
await page.locator('[role="tab"][aria-selected="true"]', { hasText: "Gastos" }).first().waitFor({ state: "attached" });
const selectedPatternTabs = page.locator('[role="tab"][aria-selected="true"]', { hasText: "Gastos" });
record("visual-kit-opens-real-consumer", await selectedPatternTabs.count() === 2
  && await page.getByRole("tab", { name: "Gastos", selected: true }).count() === 1,
  "The catalog opens the exact real Analysis surface, synchronizing the visible desktop rail and its accessibility reflow counterpart.");
const analysisNestedTabs = page.locator('.nav-subtabs[aria-label="Vistas de Análisis"] .nav-subtab');
const analysisNestedTabMetrics = await analysisNestedTabs.evaluateAll((tabs) => tabs.map((tab) => ({
  name: tab.textContent?.trim(),
  height: tab.getBoundingClientRect().height,
  icons: tab.querySelectorAll("svg").length
})));
record("analysis-nested-tabs-text-only", analysisNestedTabMetrics.length === 9
  && analysisNestedTabMetrics.every((tab) => Boolean(tab.name) && tab.height >= 24 && tab.icons === 0),
  analysisNestedTabMetrics);

const advancedPatterns = page.locator(".analysis-pattern-advanced-grid");
await advancedPatterns.locator(".sr-only table").nth(1).waitFor({ state: "attached" });
record("analysis-advanced-patterns",
  await advancedPatterns.locator(":scope > .domain-panel").count() === 2
    && await advancedPatterns.locator(".chart").count() === 2
    && await advancedPatterns.locator(".sr-only table").count() === 2
    && await advancedPatterns.locator(".analysis-pattern-deviation .sr-only table tbody tr").count() === 12
    && await advancedPatterns.locator(".analysis-pattern-concentration .sr-only table tbody tr").count() > 0
    && await advancedPatterns.locator(".analysis-pattern-concentration .chart-series-controls button").count() === 2,
  "Advanced personal-finance patterns preserve exact tables, explicit missing-month cells, and keyboard-operable series controls.");
await page.goto(`${baseUrl}/#analisis/actividad-compras`, { waitUntil: "networkidle" });
const expenseActivity = page.locator(".analysis-expense-activity-grid");
await expenseActivity.locator(".sr-only table").nth(3).waitFor({ state: "attached" });
record("analysis-expense-activity",
  await expenseActivity.locator(":scope > .domain-panel").count() === 4
    && await expenseActivity.locator(".chart").count() === 4
    && await expenseActivity.locator(".sr-only table").count() === 4
    && await expenseActivity.locator(".sr-only table tbody tr").count() === 48,
  "Purchase frequency, active days, typical amount, refunds, and upper range retain exact 12-month tables.");
await page.goto(`${baseUrl}/#analisis/ritmo-fechas`, { waitUntil: "networkidle" });
const temporalPressure = page.locator(".analysis-temporal-grid");
await temporalPressure.locator(".sr-only table").nth(3).waitFor({ state: "attached" });
const weeklyFlowControls = temporalPressure.locator(".analysis-temporal-weekly").getByRole("group", { name: "Series visibles" });
await weeklyFlowControls.getByRole("button", { name: "Ocultar serie Ingreso promedio" }).click();
record("analysis-temporal-pressure",
  await temporalPressure.locator(":scope > .domain-panel").count() === 4
    && await temporalPressure.locator(".chart").count() === 4
    && await temporalPressure.locator(".sr-only table").count() === 4
    && await temporalPressure.locator(".pressure-row > span").count() === 35
    && await temporalPressure.locator(".analysis-temporal-pressure .sr-only table tbody tr").count() === 35
    && await temporalPressure.locator(".analysis-temporal-weekly .sr-only table tbody tr").count() === 5
    && await temporalPressure.locator(".analysis-temporal-upcoming .sr-only table tbody tr").count() === 31
    && await temporalPressure.locator(".analysis-temporal-days .sr-only table tbody tr").count() > 0
    && await weeklyFlowControls.locator("button:disabled").count() === 1,
  "Temporal pressure charts retain 35 heatmap cells, exact weekly and daily tables, and keyboard-operable series controls.");
await weeklyFlowControls.getByRole("button", { name: "Mostrar serie Ingreso promedio" }).click();

await page.goto(`${baseUrl}/#ingresos`, { waitUntil: "networkidle" });
const rowActionGroups = await page.locator('.transaction-actions[role="group"]').evaluateAll((groups) => groups.map((group) => ({
  label: group.getAttribute("aria-label"),
  buttons: group.querySelectorAll("button").length
})));
record("transaction-action-groups", rowActionGroups.length > 0
  && rowActionGroups.every((group) => Boolean(group.label) && group.buttons === 2), rowActionGroups);
const editOrigin = page.locator('.transaction-actions button[aria-label^="Editar "]').first();
const editedLabel = (await editOrigin.getAttribute("aria-label"))?.replace(/^Editar /, "") ?? "";
await editOrigin.focus();
await editOrigin.click();
await page.waitForFunction((label) => {
  const field = document.querySelector('input[placeholder="Ej. mercado semanal"]');
  return field === document.activeElement && field?.value === label;
}, editedLabel);
record("edit-dialog-focus-prefill", await page.getByPlaceholder("Ej. mercado semanal").evaluate((node, label) => node === document.activeElement && node.value === label, editedLabel), { editedLabel });
await page.keyboard.press("Escape");
record("edit-dialog-focus-return", await editOrigin.evaluate((node) => node === document.activeElement), "Escape closes movement editing and returns focus to its originating row action.");
const deleteOrigin = page.getByRole("button", { name: `Eliminar ${editedLabel}` });
await deleteOrigin.click();
const safeDelete = page.getByRole("button", { name: "Conservar" });
record("delete-confirmation-focus", await safeDelete.evaluate((node) => node === document.activeElement), "Inline deletion confirmation initially focuses the non-destructive action.");
await safeDelete.click();
await page.waitForFunction((label) => document.activeElement?.getAttribute("aria-label") === `Eliminar ${label}`, editedLabel);
record("delete-confirmation-return", await deleteOrigin.evaluate((node) => node === document.activeElement), "Cancelling deletion returns focus to the destructive trigger.");
const editActions = page.locator('.transaction-actions button[aria-label^="Editar "]');
const adjacentEditLabel = await editActions.count() > 1 ? await editActions.nth(1).getAttribute("aria-label") : null;
const recoveryLabel = adjacentEditLabel ?? "Añadir movimiento";
await deleteOrigin.click();
await page.getByRole("button", { name: "Confirmar eliminación" }).click();
await page.waitForFunction((neighborLabel) => neighborLabel
  ? document.activeElement?.getAttribute("aria-label") === neighborLabel
  : document.activeElement?.matches(".empty-state .button-primary"), adjacentEditLabel);
const recoveryFocused = await page.evaluate((neighborLabel) => neighborLabel
  ? document.activeElement?.getAttribute("aria-label") === neighborLabel
  : document.activeElement?.matches(".empty-state .button-primary"), adjacentEditLabel);
record("delete-confirmation-recovery-focus", recoveryFocused, { removed: editedLabel, focusTarget: recoveryLabel });

await page.getByRole("tab", { name: "Categorías" }).first().click();
await page.getByRole("button", { name: "Nueva categoría o subcategoría" }).click();
await page.getByRole("button", { name: "Crear fuente" }).click();
await recordInvalidFocus("source-create-validation", page.getByPlaceholder("Ej. Alquiler"), "Escribe un nombre para la fuente");
await page.getByRole("button", { name: "Cerrar", exact: true }).click();
await page.locator(".source-editor-row .row-action").first().click();
const sourceEditForm = page.locator(".source-editor-form").filter({ has: page.getByRole("button", { name: "Guardar" }) });
const sourceEditName = sourceEditForm.locator("input").first();
await sourceEditName.fill("");
await sourceEditForm.getByRole("button", { name: "Guardar" }).click();
await recordInvalidFocus("source-edit-validation", sourceEditName, "Escribe un nombre para la fuente");
await sourceEditForm.getByRole("button", { name: "Cancelar" }).click();

await page.goto(`${baseUrl}/#gastos`, { waitUntil: "networkidle" });
await page.getByRole("tab", { name: "Categorías" }).first().click();
await page.getByRole("button", { name: "Nueva categoría" }).click();
await page.getByRole("button", { name: "Crear categoría" }).click();
await recordInvalidFocus("group-create-validation", page.getByPlaceholder("Ej. Esenciales"), "Escribe un nombre para la categoría");
await page.getByRole("button", { name: "Cerrar", exact: true }).click();
await page.getByRole("button", { name: "Nueva subcategoría" }).click();
await page.getByRole("button", { name: "Crear subcategoría" }).click();
await recordInvalidFocus("category-create-validation", page.getByPlaceholder("Ej. Mascotas"), "Escribe un nombre para la subcategoría");
await page.getByRole("button", { name: "Cerrar", exact: true }).click();
await page.locator('.planner-group-head .row-action[aria-label^="Editar categoría "]').first().click();
const groupEditForm = page.locator(".planner-group .category-edit-form").first();
const groupEditName = groupEditForm.locator("input").first();
await groupEditName.fill("");
await groupEditForm.getByRole("button", { name: "Guardar" }).click();
await recordInvalidFocus("group-edit-validation", groupEditName, "Escribe un nombre para la categoría");
await groupEditForm.getByRole("button", { name: "Cancelar" }).click();
await page.locator(".category-plan-row .row-action").first().click();
const categoryEditForm = page.locator(".category-plan-group .category-edit-form").first();
const categoryEditName = categoryEditForm.locator("input").first();
await categoryEditName.fill("");
await categoryEditForm.getByRole("button", { name: "Guardar" }).click();
await recordInvalidFocus("category-edit-validation", categoryEditName, "Escribe un nombre para la subcategoría");
await categoryEditForm.getByRole("button", { name: "Cancelar" }).click();
await page.locator('.planner-group-head .row-action[aria-label^="Editar categoría "]').first().click();
const groupRemovalTrigger = page.locator('[id^="remove-group-"]').first();
await groupRemovalTrigger.click();
const preserveGroup = page.getByRole("group", { name: /Confirmar eliminación de la categoría/ }).getByRole("button", { name: "Conservar" });
record("group-removal-safe-focus", await preserveGroup.evaluate((node) => node === document.activeElement), "Macrogroup removal initially focuses the safe action.");
await preserveGroup.click();
await page.waitForFunction(() => document.activeElement?.id.startsWith("remove-group-"));
record("group-removal-return", await groupRemovalTrigger.evaluate((node) => node === document.activeElement), "Cancelling macrogroup removal returns focus to its trigger.");
await page.locator(".planner-group .category-edit-form").first().getByRole("button", { name: "Cancelar" }).click();
await page.getByRole("button", { name: "Nueva subcategoría" }).click();
await page.getByPlaceholder("Ej. Mascotas").fill("Categoría temporal QA");
await page.getByRole("combobox", { name: "Categoría padre" }).click();
await page.getByRole("option", { name: "Estilo de vida" }).click();
await page.getByRole("button", { name: "Crear subcategoría" }).click();
await page.getByRole("button", { name: "Editar subcategoría Categoría temporal QA" }).click();
const categoryRemovalTrigger = page.locator('[id^="remove-category-"]').first();
await categoryRemovalTrigger.click();
const preserveCategory = page.getByRole("group", { name: "Confirmar eliminación de la subcategoría Categoría temporal QA" }).getByRole("button", { name: "Conservar" });
record("category-removal-safe-focus", await preserveCategory.evaluate((node) => node === document.activeElement), "Category removal initially focuses the safe action.");
await preserveCategory.click();
await page.waitForFunction(() => document.activeElement?.id.startsWith("remove-category-"));
record("category-removal-return", await categoryRemovalTrigger.evaluate((node) => node === document.activeElement), "Cancelling category removal returns focus to its trigger.");

await page.goto(`${baseUrl}/#cuentas`, { waitUntil: "networkidle" });
const accountLiquidity = page.getByRole("region", { name: "Disponibilidad por moneda" });
const accountCurrencyLabels = await accountLiquidity.locator("dt strong").allTextContents();
const accountLiquidityTracks = await accountLiquidity.getByRole("progressbar").evaluateAll((tracks) => tracks.map((track) => ({
  label: track.getAttribute("aria-label"),
  min: Number(track.getAttribute("aria-valuemin")),
  max: Number(track.getAttribute("aria-valuemax")),
  now: Number(track.getAttribute("aria-valuenow")),
  valueText: track.getAttribute("aria-valuetext")
})));
record("account-liquidity-by-currency", await accountLiquidity.count() === 1
  && accountCurrencyLabels.join("|") === "PEN|USD"
  && accountLiquidityTracks.length === accountCurrencyLabels.length
  && accountLiquidityTracks.every((track, index) => track.label === `Disponibilidad real en ${accountCurrencyLabels[index]}`
    && track.min === 0 && track.max === 100 && track.now >= 0 && track.now <= 100
    && track.valueText?.endsWith("% del saldo disponible para usar"))
  && await accountLiquidity.getByText(/apartado o comprometido$/).count() === accountCurrencyLabels.length,
{ accountCurrencyLabels, accountLiquidityTracks });
await page.getByRole("button", { name: "Nueva cuenta" }).click();
await page.getByRole("button", { name: "Crear cuenta" }).click();
const accountNameError = page.getByPlaceholder("Ej. Cuenta sueldo");
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const accountErrorId = await accountNameError.getAttribute("aria-describedby");
record("account-field-validation", await accountNameError.evaluate((node) => node === document.activeElement) && Boolean(accountErrorId) && await page.locator(`[id="${accountErrorId}"]`).filter({ hasText: "Escribe un nombre para la cuenta" }).count() === 1, { accountErrorId });
await page.getByRole("button", { name: "Cerrar", exact: true }).click();
await page.goto(`${baseUrl}/#cuentas/movimientos`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Mover dinero" }).click();
await page.getByRole("button", { name: "Transferir" }).click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const transferAmountError = page.locator(".transfer-form input").last();
const transferErrorId = await transferAmountError.getAttribute("aria-describedby");
record("transfer-field-validation", await transferAmountError.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true") && Boolean(transferErrorId) && await page.locator(`[id="${transferErrorId}"]`).filter({ hasText: "monto mayor que cero" }).count() === 1, { transferErrorId });
await page.getByRole("button", { name: "Cerrar", exact: true }).click();
await page.goto(`${baseUrl}/#cuentas/resumen`, { waitUntil: "networkidle" });
const accountRemovalOrigin = page.getByRole("button", { name: "Archivar Cuenta sueldo" });
await accountRemovalOrigin.click();
const preserveAccount = page.getByRole("group", { name: "Confirmar archivo de Cuenta sueldo" }).getByRole("button", { name: "Conservar" });
record("account-removal-safe-focus", await preserveAccount.evaluate((node) => node === document.activeElement), "Account removal focuses the safe action before archive or deletion.");
await preserveAccount.click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Archivar Cuenta sueldo");
record("account-removal-return", await accountRemovalOrigin.evaluate((node) => node === document.activeElement), "Cancelling account removal returns focus to its trigger.");

await page.goto(`${baseUrl}/#credito`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Nueva tarjeta" }).click();
await page.getByRole("button", { name: "Crear tarjeta" }).click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const cardNameError = page.getByPlaceholder("Ej. Visa BCP");
const cardErrorId = await cardNameError.getAttribute("aria-describedby");
record("card-field-validation", await cardNameError.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true") && Boolean(cardErrorId) && await page.locator(`[id="${cardErrorId}"]`).filter({ hasText: "Escribe un nombre para la tarjeta" }).count() === 1, { cardErrorId });
await page.getByRole("button", { name: "Cerrar", exact: true }).click();
await page.getByRole("button", { name: "Pagar tarjeta" }).first().click();
await page.getByRole("button", { name: "Registrar pago" }).click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const paymentAmountError = page.locator(".card-payment-form input").last();
const paymentErrorId = await paymentAmountError.getAttribute("aria-describedby");
record("payment-field-validation", await paymentAmountError.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true") && Boolean(paymentErrorId) && await page.locator(`[id="${paymentErrorId}"]`).filter({ hasText: "monto mayor que cero" }).count() === 1, { paymentErrorId });
await page.getByRole("button", { name: "Cerrar", exact: true }).first().click();
const cardRemovalOrigin = page.getByRole("button", { name: "Borrar Visa Signature" });
await cardRemovalOrigin.click();
const preserveCard = page.getByRole("group", { name: "Confirmar eliminación de Visa Signature" }).getByRole("button", { name: "Conservar" });
record("card-removal-safe-focus", await preserveCard.evaluate((node) => node === document.activeElement), "Card removal focuses the safe action before deletion.");
await preserveCard.click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Borrar Visa Signature");
record("card-removal-return", await cardRemovalOrigin.evaluate((node) => node === document.activeElement), "Cancelling card removal returns focus to its trigger.");

await page.goto(`${baseUrl}/#metas`, { waitUntil: "networkidle" });
const savingsSummary = page.getByRole("region", { name: "Síntesis de tus metas" });
const savingsSummaryLabels = await savingsSummary.locator("dt").allTextContents();
const savingsSummaryValues = await savingsSummary.locator("dd strong").allTextContents();
const savingsSummaryDate = await savingsSummary.locator("time").getAttribute("datetime");
record("savings-goal-summary", await savingsSummary.count() === 1
  && savingsSummaryLabels.join("|") === "Necesario al mes|Próxima fecha|Más avanzada"
  && savingsSummaryValues.length === 3 && savingsSummaryValues.every((value) => value.trim().length > 0)
  && savingsSummaryValues[0].trim().startsWith("S/")
  && /^\d{4}-\d{2}-\d{2}$/.test(savingsSummaryDate ?? "")
  && await savingsSummary.getByText(/^\d+ de \d+ con fecha y saldo pendiente$/).count() === 1
  && await savingsSummary.getByText(/% alcanzado$/).count() === 1,
{ savingsSummaryLabels, savingsSummaryValues, savingsSummaryDate });
await page.getByRole("button", { name: "Nueva meta" }).click();
await page.getByRole("button", { name: "Crear meta" }).click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const goalNameError = page.getByPlaceholder("Ej. Viaje");
const goalErrorId = await goalNameError.getAttribute("aria-describedby");
record("goal-field-validation", await goalNameError.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true") && Boolean(goalErrorId) && await page.locator(`[id="${goalErrorId}"]`).filter({ hasText: "Escribe un nombre para la meta" }).count() === 1, { goalErrorId });
await page.getByRole("button", { name: "Cerrar", exact: true }).click();
await page.getByRole("button", { name: "Aportar a Fondo de emergencia" }).click();
await page.getByRole("button", { name: "Reservar", exact: true }).click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const contributionAmountError = page.locator(".goal-contribution-form input").last();
const contributionErrorId = await contributionAmountError.getAttribute("aria-describedby");
record("contribution-field-validation", await contributionAmountError.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true") && Boolean(contributionErrorId) && await page.locator(`[id="${contributionErrorId}"]`).filter({ hasText: "monto para reservar" }).count() === 1, { contributionErrorId });

await page.goto(`${baseUrl}/#settings/perfiles`, { waitUntil: "networkidle" });
const settingsCurrentTab = page.getByRole("tab", { name: "Perfiles", selected: true });
const primaryCurrentEvidence = await settingsCurrentTab.evaluate((node) => {
  const primaryAction = document.querySelector(".sidebar-add");
  const probe = document.createElement("span");
  probe.style.background = "var(--primary-solid)";
  probe.style.color = "var(--primary-on)";
  document.body.append(probe);
  const expected = getComputedStyle(probe);
  const expectedBackground = expected.backgroundColor;
  const expectedForeground = expected.color;
  probe.remove();

  const actual = getComputedStyle(node);
  const action = primaryAction ? getComputedStyle(primaryAction) : null;
  const icon = node.querySelector("svg");
  return {
    background: actual.backgroundColor,
    backgroundImage: actual.backgroundImage,
    foreground: actual.color,
    iconForeground: icon ? getComputedStyle(icon).color : null,
    borderColor: actual.borderColor,
    boxShadow: actual.boxShadow,
    actionBackgroundImage: action?.backgroundImage ?? null,
    actionBorderColor: action?.borderColor ?? null,
    expectedBackground,
    expectedForeground
  };
});
record("primary-solid-current-foreground", primaryCurrentEvidence.foreground === primaryCurrentEvidence.expectedForeground
  && primaryCurrentEvidence.iconForeground === primaryCurrentEvidence.expectedForeground,
primaryCurrentEvidence);
record("settings-tabs-primary-material", primaryCurrentEvidence.backgroundImage !== "none"
  && primaryCurrentEvidence.backgroundImage === primaryCurrentEvidence.actionBackgroundImage
  && primaryCurrentEvidence.borderColor === primaryCurrentEvidence.actionBorderColor
  && primaryCurrentEvidence.boxShadow.includes("inset"),
primaryCurrentEvidence);
const newProfileTrigger = page.getByRole("button", { name: "Nuevo perfil" });
await newProfileTrigger.click();
record("profile-create-popover", await page.getByRole("dialog", { name: "Crear perfil" }).count() === 1 && await page.getByLabel("Nombre del perfil").evaluate((node) => node === document.activeElement), "Profile creation opens as an anchored Settings popover and focuses its field.");
await page.getByRole("button", { name: "Crear perfil" }).click();
await recordInvalidFocus("profile-create-validation", page.getByPlaceholder("Ej. Hogar"), "Escribe un nombre para el perfil");
await page.getByRole("button", { name: "Cancelar", exact: true }).click();
await page.waitForFunction(() => document.activeElement?.matches('.profiles-instrument [aria-haspopup="dialog"]'));
record("profile-create-popover-return", await newProfileTrigger.evaluate((node) => node === document.activeElement), "Cancelling profile creation returns focus to the Settings trigger.");
await page.locator('.profile-row .row-action[aria-label^="Renombrar "]').first().click();
const profileRenameForm = page.locator(".profile-rename");
const profileRenameInput = profileRenameForm.locator("input");
await profileRenameInput.fill("");
await profileRenameForm.getByRole("button", { name: "Guardar" }).click();
await recordInvalidFocus("profile-rename-validation", profileRenameInput, "Escribe el nuevo nombre del perfil");
record("settings-profile-grouping", await page.getByRole("tabpanel", { name: "Perfiles de Ajustes" }).count() === 1
  && await page.locator('[role="tab"][aria-selected="true"]', { hasText: "Perfiles" }).count() === 1
  && await page.getByRole("tab", { name: "Perfiles", selected: true }).count() === 1
  && await page.locator(".identity-card").count() === 0,
  "Profiles are isolated in their named settings subtab and internal identity metadata is absent from product settings.");
await page.getByRole("tab", { name: "Teléfono y respaldo" }).first().click();
record("settings-internal-identity-absent", await page.locator(".identity-card").count() === 0,
  "Internal identity metadata remains outside every product Settings subtab.");
const [backupDownload] = await Promise.all([
  page.waitForEvent("download"),
  page.getByRole("button", { name: "Exportar respaldo" }).click()
]);
await page.getByLabel("Seleccionar respaldo JSON").setInputFiles(await backupDownload.path());
const preserveBackup = page.getByRole("button", { name: "Conservar datos actuales" });
await preserveBackup.waitFor();
record("backup-confirmation-focus", await preserveBackup.evaluate((node) => node === document.activeElement), "Backup replacement initially focuses the non-destructive action.");
await preserveBackup.click();
await page.waitForFunction(() => document.activeElement?.id === "backup-import-trigger");
record("backup-confirmation-return", await page.getByRole("button", { name: "Restaurar respaldo" }).evaluate((node) => node === document.activeElement), "Cancelling backup replacement returns focus to the import trigger.");
await page.getByLabel("Seleccionar respaldo JSON").setInputFiles({ name: "respaldo-invalido.json", mimeType: "application/json", buffer: Buffer.from("not-json") });
await page.getByRole("alert").waitFor();
record("backup-error-semantics", await page.getByRole("alert").filter({ hasText: "No pudimos preparar el respaldo" }).count() === 1 && await page.getByRole("button", { name: "Cerrar aviso" }).count() === 1, "Invalid backup feedback uses an alert with a named recovery action.");

await page.goto(`${baseUrl}/#analisis/indicadores`, { waitUntil: "networkidle" });
let readingTab = page.getByRole("tab", { name: "Panorama" }).first();
const firstCalculation = page.locator(".guidance-calc summary").first();
await firstCalculation.focus();
await page.keyboard.press("Enter");
const firstCalculationDetails = firstCalculation.locator("xpath=..");
await page.waitForFunction(() => document.querySelector(".guidance-calc")?.hasAttribute("open"));
const guidanceDisclosureMetrics = await firstCalculation.evaluate((node) => ({
  focused: node === document.activeElement,
  height: node.getBoundingClientRect().height,
  minHeight: Number.parseFloat(getComputedStyle(node).minHeight)
}));
record("guidance-calculation-disclosure", await firstCalculationDetails.getAttribute("open") !== null
  && guidanceDisclosureMetrics.focused && guidanceDisclosureMetrics.minHeight >= 44 && guidanceDisclosureMetrics.height >= 43.5
  && (await firstCalculationDetails.locator(".guidance-formula").textContent())?.trim().length > 0,
  { label: await firstCalculation.getAttribute("aria-label"), formula: (await firstCalculationDetails.locator(".guidance-formula").textContent())?.trim(), ...guidanceDisclosureMetrics });
await page.keyboard.press("Enter");
const financialHealth = page.locator(".analysis-health-grid:not(.analysis-income-grid):not(.analysis-debt-savings-grid):not(.analysis-cash-low-grid)");
await financialHealth.locator(".sr-only table").nth(3).waitFor({ state: "attached" });
const netWorthControls = financialHealth.locator(".analysis-health-networth").getByRole("group", { name: "Series visibles" });
const hideHoldings = netWorthControls.getByRole("button", { name: "Ocultar serie Lo que tienes" });
await hideHoldings.focus();
await page.keyboard.press("Space");
const debtToggle = netWorthControls.getByRole("button").nth(1);
await debtToggle.focus();
await page.keyboard.press("Space");
const remainingNetWorth = netWorthControls.getByRole("button", { name: /Serie Patrimonio neto visible/ });
record("analysis-financial-health-instruments",
  await netWorthControls.getByRole("button").count() === 3
    && await netWorthControls.locator('button[aria-pressed="true"]').count() === 1
    && await remainingNetWorth.isDisabled()
    && await debtToggle.evaluate((node) => node === document.activeElement)
    && await financialHealth.locator(".analysis-health-networth .sr-only table tbody tr").count() === 12
    && await financialHealth.locator(".analysis-health-coverage .sr-only table tbody tr").count() === 12
    && await financialHealth.locator(".analysis-health-forecast .sr-only table tbody tr").count() === 31
    && await financialHealth.locator(".analysis-debt-list article").count() > 0
    && await financialHealth.locator(".analysis-forecast-events li").count() > 0,
  "Long-horizon charts retain exact tables and keyboard series controls without allowing every series to disappear.");
await page.keyboard.press("Space");
await netWorthControls.getByRole("button", { name: "Mostrar serie Lo que tienes" }).focus();
await page.keyboard.press("Space");
await page.goto(`${baseUrl}/#analisis/ingresos-margen`, { waitUntil: "networkidle" });
const incomeMargin = page.locator(".analysis-income-grid");
await incomeMargin.locator(".sr-only table").nth(3).waitFor({ state: "attached" });
const sourceControls = incomeMargin.locator(".analysis-income-sources").getByRole("group", { name: "Series visibles" });
const hideSourceShare = sourceControls.getByRole("button", { name: "Ocultar serie Parte del ingreso" });
await hideSourceShare.click();
record("analysis-income-margin-instruments",
  await incomeMargin.locator(":scope > .domain-panel").count() === 4
    && await incomeMargin.locator(".chart").count() === 4
    && await incomeMargin.locator(".sr-only table").count() === 4
    && await incomeMargin.locator(".analysis-income-margin .sr-only table tbody tr").count() === 12
    && await incomeMargin.locator(".analysis-income-rate .sr-only table tbody tr").count() === 12
    && await incomeMargin.locator(".analysis-income-sources .sr-only table tbody tr").count() > 0
    && await incomeMargin.locator(".analysis-income-timing .sr-only table tbody tr").count() === 31
    && await sourceControls.locator("button:disabled").count() === 1,
  "Margin and income charts retain completed-month gaps, exact values, and a keyboard series lock without labeling margin as realized savings.");
await sourceControls.getByRole("button", { name: "Mostrar serie Parte del ingreso" }).click();
await page.goto(`${baseUrl}/#analisis/credito-metas`, { waitUntil: "networkidle" });
const debtSavings = page.locator(".analysis-debt-savings-grid");
await debtSavings.locator(".sr-only table").nth(3).waitFor({ state: "attached" });
const goalHistoryControls = debtSavings.locator(".analysis-goal-history").getByRole("group", { name: "Series visibles" });
await goalHistoryControls.getByRole("button", { name: "Ocultar serie Aportado / reservado" }).click();
await goalHistoryControls.getByRole("button", { name: "Ocultar serie Liberado" }).click();
record("analysis-debt-savings-instruments",
  await debtSavings.locator(":scope > .domain-panel").count() === 4
    && await debtSavings.locator(".chart").count() === 4
    && await debtSavings.locator(".sr-only table").count() === 4
    && await debtSavings.locator(".analysis-debt-history .sr-only table tbody tr").count() === 12
    && await debtSavings.locator(".analysis-card-flow .sr-only table tbody tr").count() === 12
    && await debtSavings.locator(".analysis-goal-history .sr-only table tbody tr").count() === 12
    && await debtSavings.locator(".analysis-goal-pace .sr-only table tbody tr").count() > 0
    && await debtSavings.locator(".analysis-card-flow .chart-series-controls button").count() === 2
    && await goalHistoryControls.locator("button:disabled").count() === 1
    && await debtSavings.locator(".analysis-goal-pace .chart-series-controls button").count() === 2,
  "Debt and savings history retain exact monthly values, currency-lane labels, and a keyboard series lock.");
await goalHistoryControls.getByRole("button", { name: "Mostrar serie Liberado" }).click();
await goalHistoryControls.getByRole("button", { name: "Mostrar serie Aportado / reservado" }).click();
await page.goto(`${baseUrl}/#analisis/tendencias`, { waitUntil: "networkidle" });
const cashLow = page.locator(".analysis-cash-low-grid");
await cashLow.locator(".sr-only table").nth(3).waitFor({ state: "attached" });
const pressureDayControls = cashLow.locator(".analysis-cash-pressure-days").getByRole("group", { name: "Series visibles" });
await pressureDayControls.getByRole("button", { name: "Ocultar serie Bajo saldo inicial" }).click();
record("analysis-cash-low-instruments",
  await cashLow.locator(":scope > .domain-panel").count() === 4
    && await cashLow.locator(".chart").count() === 4
    && await cashLow.locator(".sr-only table").count() === 4
    && await cashLow.locator(".analysis-cash-minimum .sr-only table tbody tr").count() === 12
    && await cashLow.locator(".analysis-cash-opening-low .sr-only table tbody tr").count() === 12
    && await cashLow.locator(".analysis-cash-drawdown .sr-only table tbody tr").count() === 12
    && await cashLow.locator(".analysis-cash-pressure-days .sr-only table tbody tr").count() === 12
    && await cashLow.locator(".analysis-cash-opening-low .chart-series-controls button").count() === 2
    && await pressureDayControls.locator("button:disabled").count() === 1,
  "Intramonth cash lows preserve exact daily-ledger results and keyboard-operable series controls.");
await pressureDayControls.getByRole("button", { name: "Mostrar serie Bajo saldo inicial" }).click();
await page.goto(`${baseUrl}/#analisis/indicadores`, { waitUntil: "networkidle" });
readingTab = page.getByRole("tab", { name: "Panorama" }).first();
await readingTab.focus();
await page.keyboard.press("ArrowDown");
const trendsTab = page.getByRole("tab", { name: "Flujo de caja" });
await page.waitForFunction(() => document.activeElement?.textContent?.includes("Flujo de caja"));
record("analysis-tabs-keyboard", await trendsTab.evaluate((node) => node === document.activeElement && node.getAttribute("aria-selected") === "true" && node.getAttribute("aria-controls") === "analysis-panel") && await page.getByRole("tabpanel", { name: "Flujo de caja de Análisis" }).count() === 1, "Arrow keys move selection and focus to the controlled Analysis panel.");
const monthlyJourneySummary = page.locator('.trend-insights[aria-label="Recorrido financiero del mes"]');
await monthlyJourneySummary.waitFor({ state: "visible" });
const monthlyJourneyLabels = await monthlyJourneySummary.locator("article > span").allTextContents();
const monthlyJourneyValues = await monthlyJourneySummary.locator("article > strong").allTextContents();
const monthlyJourneyChart = page.locator('.analysis-trend-main .chart[data-chart-curve="step"]');
const monthlyJourneyDetail = page.getByRole("table", { name: "Ingresos, gastos y saldo líquido por día" });
await monthlyJourneyChart.waitFor({ state: "visible" });
await monthlyJourneyDetail.waitFor({ state: "visible" });
const monthlyJourneyDays = Number((await page.locator(".trend-detail-count").innerText()).match(/\d+/)?.[0] ?? 0);
record("analysis-monthly-cash-journey", monthlyJourneyLabels.map((label) => label.trim()).join("|") === "Saldo inicial|Saldo al cierre|Gasto acumulado"
  && monthlyJourneyValues.length === 3 && monthlyJourneyValues.every((value) => value.trim().startsWith("S/"))
  && await monthlyJourneySummary.getByText(/cuentas líquidas al iniciar/).count() === 1
  && await monthlyJourneyChart.getAttribute("data-chart-curve") === "step"
  && await monthlyJourneyChart.locator(".sr-only table caption").textContent() === "Saldo líquido y Gasto acumulado"
  && monthlyJourneyDays > 0
  && await monthlyJourneyChart.locator(".sr-only table tbody tr").count() === monthlyJourneyDays + 1
  && await monthlyJourneyDetail.getByRole("columnheader").allTextContents().then((labels) => labels.join("|")) === "Día|Ingresos|Gastos|Saldo"
  && await monthlyJourneyDetail.getByRole("row").count() === monthlyJourneyDays + 1,
{ monthlyJourneyLabels, monthlyJourneyValues, monthlyJourneyDays });
const selectedHorizon = page.locator('.trend-range [role="radio"][aria-checked="true"]');
const horizonMaterialEvidence = await selectedHorizon.evaluate((node) => {
  const action = document.querySelector(".sidebar-add");
  const selected = getComputedStyle(node);
  const primaryAction = action ? getComputedStyle(action) : null;
  return {
    backgroundImage: selected.backgroundImage,
    foreground: selected.color,
    borderColor: selected.borderColor,
    boxShadow: selected.boxShadow,
    actionBackgroundImage: primaryAction?.backgroundImage ?? null,
    actionForeground: primaryAction?.color ?? null,
    actionBorderColor: primaryAction?.borderColor ?? null
  };
});
record("analysis-horizon-primary-material", horizonMaterialEvidence.backgroundImage !== "none"
  && horizonMaterialEvidence.backgroundImage === horizonMaterialEvidence.actionBackgroundImage
  && horizonMaterialEvidence.foreground === horizonMaterialEvidence.actionForeground
  && horizonMaterialEvidence.borderColor === horizonMaterialEvidence.actionBorderColor
  && horizonMaterialEvidence.boxShadow.includes("inset"),
horizonMaterialEvidence);
const initialHorizon = await selectedHorizon.getAttribute("aria-label");
await selectedHorizon.focus();
await page.keyboard.press("ArrowRight");
const nextHorizon = page.locator('.trend-range [role="radio"][aria-checked="true"]');
await page.waitForFunction((label) => document.querySelector('.trend-range [role="radio"][aria-checked="true"]')?.getAttribute("aria-label") !== label, initialHorizon);
record("analysis-horizon-radiogroup", initialHorizon !== await nextHorizon.getAttribute("aria-label")
  && await page.locator('.trend-range [role="radio"][tabindex="0"]').count() === 1
  && await page.locator('.trend-range [role="radio"][aria-checked="true"]').count() === 1
  && await nextHorizon.evaluate((node) => node === document.activeElement), { initialHorizon, nextHorizon: await nextHorizon.getAttribute("aria-label") });
const seriesControls = page.getByRole("group", { name: "Series visibles" }).first();
const hideIncome = seriesControls.getByRole("button", { name: "Ocultar serie Ingresos" });
await hideIncome.focus();
await page.keyboard.press("Space");
const showIncome = seriesControls.getByRole("button", { name: "Mostrar serie Ingresos" });
await showIncome.waitFor();
record("chart-series-controls", await seriesControls.getByRole("button").count() === 2
  && await seriesControls.locator('button[aria-pressed="true"]').count() === 1
  && await seriesControls.locator("button:disabled").count() === 1
  && await showIncome.evaluate((node) => node === document.activeElement)
  && await seriesControls.locator("xpath=ancestor::figure[1]").locator(".recharts-line-curve:visible").count() === 1
  && await seriesControls.locator("xpath=ancestor::figure[1]").locator(".sr-only table thead th").count() === 3,
  "Keyboard legend filtering preserves one visible series and the exact-value table.");
await page.keyboard.press("Space");
await seriesControls.getByRole("button", { name: "Ocultar serie Ingresos" }).waitFor();
const donutLegend = page.locator(".donut-legend").first();
const housingLegend = donutLegend.locator(".donut-legend-button").filter({ hasText: "Vivienda" });
await housingLegend.focus();
await page.keyboard.press("Space");
await page.waitForFunction(() => document.querySelector('.donut-legend-button[aria-pressed="true"]'));
await page.waitForFunction(() => {
  const sectors = [...document.querySelectorAll(".donut-legend")][0]
    ?.closest("figure")
    ?.querySelectorAll(".donut-sector");
  if (!sectors?.length) return false;
  const opacities = [...sectors].map((sector) => Number.parseFloat(getComputedStyle(sector).opacity));
  return opacities.filter((opacity) => opacity > 0.9).length === 1
    && opacities.filter((opacity) => opacity < 0.5).length === opacities.length - 1;
});
const donutFigure = donutLegend.locator("xpath=ancestor::figure[1]");
const donutOpacities = await donutFigure.locator(".donut-sector").evaluateAll((sectors) => sectors.map((sector) => Number.parseFloat(getComputedStyle(sector).opacity)));
const donutButtonCount = await donutLegend.locator("button").count();
record("donut-legend-inspection", donutButtonCount > 1
  && await donutLegend.locator('button[aria-pressed="true"]').count() === 1
  && await housingLegend.evaluate((node) => node === document.activeElement && node.getAttribute("aria-label")?.startsWith("Quitar destaque de Vivienda:"))
  && donutOpacities.filter((opacity) => opacity > 0.9).length === 1
  && donutOpacities.filter((opacity) => opacity < 0.5).length === donutButtonCount - 1
  && (await donutFigure.locator(".donut-total span").textContent())?.trim() === "Vivienda"
  && (await donutFigure.locator(".donut-total small").textContent())?.trim().endsWith("%")
  && await donutFigure.locator(".sr-only table tbody tr").count() === donutButtonCount,
  "Keyboard inspection highlights one composition segment while preserving every exact table row.");
await page.keyboard.press("Space");
await page.waitForFunction(() => !document.querySelector('.donut-legend-button[aria-pressed="true"]'));
await nextHorizon.focus();
await page.waitForFunction(() => document.querySelector(".donut-total span")?.textContent?.trim() === "total");
await page.locator(".recharts-responsive-container").first().waitFor();
const chartCount = await page.locator(".recharts-responsive-container").count();
const tableCaptions = await page.locator("table caption").allTextContents();
const exactChartCells = (await page.locator(".chart .sr-only table td").allTextContents()).filter((value) => /\d[.,]\d{2}/.test(value));
record("chart-equivalents", chartCount === 7 && tableCaptions.length >= 7 && exactChartCells.length > 0, { chartCount, tableCaptions, exactCellSample: exactChartCells.slice(0, 3) });

await page.getByRole("tab", { name: "Presupuesto" }).first().click();
const fixedShareEvidence = await page.locator('.fixed-row [role="progressbar"]').evaluateAll((tracks) => tracks.map((track) => ({
  label: track.getAttribute("aria-label"),
  now: Number(track.getAttribute("aria-valuenow")),
  valueText: track.getAttribute("aria-valuetext")
})));
const fixedSummaryValues = await page.getByLabel("Resumen de compromisos fijos").locator("strong").allTextContents();
record("fixed-commitment-shares", fixedShareEvidence.length > 1
  && fixedShareEvidence.every((item) => item.label?.startsWith("Peso de ") && item.valueText?.endsWith("de los compromisos fijos"))
  && Math.abs(fixedShareEvidence.reduce((sum, item) => sum + item.now, 0) - 100) <= 1
  && fixedSummaryValues.length === 2 && fixedSummaryValues[0] !== fixedSummaryValues[1],
  { fixedShareEvidence, fixedSummaryValues });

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

await page.goto(`${baseUrl}/#inicio/tarjetas`, { waitUntil: "networkidle" });
await page.evaluate(() => document.documentElement.style.fontSize = "51.2px");
await page.waitForFunction(() => document.documentElement.dataset.textZoom === "high");
const zoomMetrics = [];
for (const [route, canonicalRoute] of [["inicio/tarjetas", "inicio"], ["ingresos", "ingresos"], ["gastos", "gastos"], ["analisis", "analisis"], ["settings", "settings"]]) {
  await page.evaluate((nextRoute) => { window.location.hash = nextRoute; }, route);
  await page.waitForFunction((nextRoute) => window.location.hash === `#${nextRoute}` || window.location.hash.startsWith(`#${nextRoute}/`), canonicalRoute);
  zoomMetrics.push(await page.evaluate((currentRoute) => ({
    route: currentRoute,
    rootFontSize: getComputedStyle(document.documentElement).fontSize,
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
    primaryActionVisible: [...document.querySelectorAll(".add-command")].some((node) => node.getBoundingClientRect().width > 0),
    mainVisible: Boolean(document.querySelector("main")?.getBoundingClientRect().width),
    largeTextMode: document.documentElement.dataset.textZoom
  }), route));
}
record("text-zoom-320", zoomMetrics.every((item) => item.rootFontSize === "51.2px" && item.scrollWidth <= item.viewportWidth + 1 && item.primaryActionVisible && item.mainVisible && item.largeTextMode === "high"), zoomMetrics);

await context.close();

const mobile = await browser.newContext({ viewport: { width: 1366, height: 641 } });
await sembrarSesion(mobile);
const mobilePage = await mobile.newPage();
await mobilePage.goto(`${baseUrl}/#analisis`, { waitUntil: "networkidle" });
const mobileMetrics = await mobilePage.evaluate(() => {
  const visible = (node) => Boolean(node && getComputedStyle(node).display !== "none" && node.getBoundingClientRect().width > 0);
  const display = (selector) => {
    const node = document.querySelector(selector);
    return node ? getComputedStyle(node).display : "absent";
  };
  return {
    scrollWidth: document.body.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
    sidebar: display(".sidebar"),
    topbar: display(".topbar"),
    bottomNav: display(".bottom-nav"),
    desktopAddVisible: visible(document.querySelector(".sidebar-add")),
    analysisNavVisible: visible(document.querySelector('.sidebar a[href^="#analisis"]')),
    mainVisible: visible(document.querySelector("main"))
  };
});
record("desktop-compact-height-shell", mobileMetrics.scrollWidth <= mobileMetrics.viewportWidth + 1
  && mobileMetrics.sidebar !== "none" && ["none", "absent"].includes(mobileMetrics.topbar) && ["none", "absent"].includes(mobileMetrics.bottomNav)
  && mobileMetrics.desktopAddVisible && mobileMetrics.analysisNavVisible && mobileMetrics.mainVisible, mobileMetrics);
await mobilePage.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await mobilePage.evaluate(() => { window.location.hash = "credito"; });
await mobilePage.waitForFunction(() => document.querySelector(".page-intro h1")?.textContent === "Crédito");
await mobilePage.waitForTimeout(50);
const mobileRouteOrigin = await mobilePage.evaluate(() => ({
  scrollY: window.scrollY,
  routeScrollTop: document.querySelector(".page-frame-body")?.scrollTop ?? null,
  introTop: document.querySelector(".page-intro")?.getBoundingClientRect().top ?? null,
  topbarBottom: document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? null
}));
record("desktop-route-origin", mobileRouteOrigin.scrollY === 0 && mobileRouteOrigin.routeScrollTop === 0 && mobileRouteOrigin.introTop >= mobileRouteOrigin.topbarBottom, mobileRouteOrigin);
await mobilePage.goto(`${baseUrl}/#gastos`, { waitUntil: "networkidle" });
await mobilePage.getByRole("tab", { name: "Categorías" }).first().click();
await mobilePage.getByRole("button", { name: "Nueva categoría" }).click();
const emojiTrigger = mobilePage.getByRole("button", { name: "Elegir emoji" });
await emojiTrigger.click();
await mobilePage.waitForFunction(() => document.activeElement?.classList.contains("emoji-cell"));
const initialEmoji = await mobilePage.locator('.emoji-cell[tabindex="0"]').getAttribute("aria-label");
const emojiInitialMetrics = await mobilePage.evaluate(() => ({
  tabStops: document.querySelectorAll('.emoji-pop [role="tab"][tabindex="0"]').length,
  selectedTabs: document.querySelectorAll('.emoji-pop [role="tab"][aria-selected="true"]').length,
  cellTabStops: document.querySelectorAll('.emoji-pop [role="gridcell"][tabindex="0"]').length,
  activeCell: document.activeElement?.classList.contains("emoji-cell")
}));
record("emoji-picker-initial-focus", emojiInitialMetrics.tabStops === 1 && emojiInitialMetrics.selectedTabs === 1 && emojiInitialMetrics.cellTabStops === 1 && emojiInitialMetrics.activeCell, { initialEmoji, ...emojiInitialMetrics });
await mobilePage.keyboard.press("Shift+Tab");
const initialEmojiGroup = await mobilePage.locator('.emoji-pop [role="tab"][aria-selected="true"]').getAttribute("aria-label");
await mobilePage.keyboard.press("ArrowRight");
const nextEmojiGroup = await mobilePage.locator('.emoji-pop [role="tab"][aria-selected="true"]').getAttribute("aria-label");
record("emoji-picker-tab-navigation", initialEmojiGroup !== nextEmojiGroup && await mobilePage.locator('.emoji-pop [role="tab"][tabindex="0"]').evaluate((node) => node === document.activeElement), { initialEmojiGroup, nextEmojiGroup });
await mobilePage.keyboard.press("Tab");
const groupFirstEmoji = await mobilePage.locator('.emoji-cell[tabindex="0"]').getAttribute("aria-label");
await mobilePage.keyboard.press("ArrowRight");
const nextEmoji = await mobilePage.locator('.emoji-cell[tabindex="0"]').getAttribute("aria-label");
record("emoji-picker-grid-navigation", groupFirstEmoji !== nextEmoji && await mobilePage.locator('.emoji-cell[tabindex="0"]').evaluate((node) => node === document.activeElement), { groupFirstEmoji, nextEmoji });
await mobilePage.keyboard.press("Enter");
await mobilePage.waitForFunction(() => !document.querySelector(".emoji-pop") && document.activeElement?.classList.contains("emoji-trigger"));
record("emoji-picker-selection-return", await emojiTrigger.evaluate((node) => node === document.activeElement), "Keyboard selection closes the picker and returns focus to its trigger.");
await mobilePage.goto(`${baseUrl}/#inicio/tarjetas`, { waitUntil: "networkidle" });
await mobilePage.locator(".add-command:visible").first().click();
const hourTrigger = mobilePage.getByRole("combobox", { name: "Hora del movimiento · horas" });
const minuteTrigger = mobilePage.getByRole("combobox", { name: "Hora del movimiento · minutos" });
await hourTrigger.click();
await mobilePage.getByRole("option", { name: "09", exact: true }).click();
const clearTime = mobilePage.getByRole("button", { name: "Quitar hora 09:00" });
record("time-picker-autocomplete", await hourTrigger.filter({ hasText: "09" }).count() === 1 && await minuteTrigger.filter({ hasText: "00" }).count() === 1 && await clearTime.count() === 1, "Selecting one part completes a valid HH:MM value and reveals a named clear action.");
await clearTime.click();
await mobilePage.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Hora del movimiento · horas");
record("time-picker-clear-return", await hourTrigger.evaluate((node) => node === document.activeElement) && await mobilePage.locator(".timefield .select-placeholder").count() === 2 && await mobilePage.locator('.timefield[role="group"][aria-label="Hora del movimiento"]').count() === 1, "Clearing optional time resets both parts and returns focus to hours.");
const expenseTypeRadio = mobilePage.getByRole("radio", { name: "Gasto" });
await expenseTypeRadio.focus();
await mobilePage.keyboard.press("ArrowLeft");
const incomeTypeRadio = mobilePage.getByRole("radio", { name: "Ingreso" });
const incomeSelected = await incomeTypeRadio.evaluate((node) => node === document.activeElement && node.getAttribute("aria-checked") === "true");
await mobilePage.keyboard.press("ArrowRight");
const expenseRestored = await expenseTypeRadio.evaluate((node) => node === document.activeElement && node.getAttribute("aria-checked") === "true");
record("movement-type-radiogroup", incomeSelected && expenseRestored
  && await mobilePage.locator('.movement-switch [role="radio"][tabindex="0"]').count() === 1
  && await mobilePage.locator('.movement-switch [role="radio"][aria-checked="true"]').count() === 1, "Arrow navigation switches movement type and preserves one checked tab stop.");
const flexibleRadio = mobilePage.getByRole("radio", { name: "Flexible" });
await flexibleRadio.focus();
await mobilePage.keyboard.press("ArrowLeft");
const fixedRadio = mobilePage.getByRole("radio", { name: "Fijo" });
record("movement-behavior-radiogroup", await fixedRadio.evaluate((node) => node === document.activeElement && node.getAttribute("aria-checked") === "true")
  && await mobilePage.locator('.behavior-options [role="radio"][tabindex="0"]').count() === 1
  && await mobilePage.locator('.behavior-options [role="radio"][aria-checked="true"]').count() === 1
  && await mobilePage.locator('.behavior-options[role="radiogroup"]').getAttribute("aria-labelledby") !== null, "Behavior is one labelled arrow-key choice.");
const selectedCategoryGroupRadio = mobilePage.locator('.category-group-grid [role="radio"][aria-checked="true"]');
const initialCategoryGroup = await selectedCategoryGroupRadio.getAttribute("aria-label");
await selectedCategoryGroupRadio.focus();
await mobilePage.keyboard.press("ArrowRight");
const nextCategoryGroupRadio = mobilePage.locator('.category-group-grid [role="radio"][aria-checked="true"]');
const nextCategoryGroup = await nextCategoryGroupRadio.getAttribute("aria-label");
const categoryGroupKeyboardState = await mobilePage.evaluate(() => ({
  active: document.activeElement?.getAttribute("aria-label"),
  transition: document.querySelector(".subcategory-panel")?.getAttribute("data-transition"),
  selectedSubcategories: document.querySelectorAll('.subcategory-grid [role="radio"][aria-checked="true"]').length,
  runningAnimations: document.querySelector(".subcategory-panel")?.getAnimations().filter((animation) => animation.playState === "running").length ?? -1
}));
record("movement-category-group-radiogroup", initialCategoryGroup !== nextCategoryGroup
  && categoryGroupKeyboardState.active === nextCategoryGroup
  && categoryGroupKeyboardState.transition === "keyboard"
  && categoryGroupKeyboardState.selectedSubcategories === 0
  && categoryGroupKeyboardState.runningAnimations === 0
  && await mobilePage.locator('.category-group-grid [role="radio"][tabindex="0"]').count() === 1
  && await mobilePage.locator('.category-group-grid [role="radio"][aria-checked="true"]').count() === 1
  && await mobilePage.locator('.category-group-grid[role="radiogroup"]').getAttribute("aria-labelledby") !== null,
{ initialCategoryGroup, nextCategoryGroup, ...categoryGroupKeyboardState });
await mobilePage.locator('.subcategory-grid [role="radio"]').first().click();
const selectedCategoryRadio = mobilePage.locator('.category-grid [role="radio"][aria-checked="true"]');
const initialCategory = (await selectedCategoryRadio.innerText()).trim();
await selectedCategoryRadio.focus();
await mobilePage.keyboard.press("ArrowRight");
const nextCategoryRadio = mobilePage.locator('.category-grid [role="radio"][aria-checked="true"]');
const nextCategory = (await nextCategoryRadio.innerText()).trim();
record("movement-category-radiogroup", initialCategory !== nextCategory
  && await mobilePage.locator('.category-grid [role="radio"][tabindex="0"]').count() === 1
  && await mobilePage.locator('.category-grid [role="radio"][aria-checked="true"]').count() === 1
  && await nextCategoryRadio.evaluate((node) => node === document.activeElement)
  && await mobilePage.locator('.category-grid[role="radiogroup"]').getAttribute("aria-labelledby") !== null, { initialCategory, nextCategory });
await mobile.close();

// ---- El hogar ------------------------------------------------------------------
// 104 checks above and not one of them touched the household, which is where most of
// the recent work went. A screen nobody checks is a screen that regresses quietly.
const houseContext = await browser.newContext({ viewport: { width: 1366, height: 641 } });
await sembrarSesion(houseContext);
const house = await houseContext.newPage();
// Seeded rather than clicked through. Creating the profiles by hand is a flow the
// behaviour gate already covers, and driving it here only made this check depend on a
// dialog fitting the viewport. What is under test is the household SCREENS.
await house.addInitScript(() => {
  const now = Date.now();
  const month = new Date().toISOString().slice(0, 7);
  const profile = (id, name, kind, linked) => ({ id, name, kind, currency: "PEN", locale: "es-PE", linkedProfileIds: linked, createdAt: now, updatedAt: now });
  const blank = (id) => ({
    profileId: id, movements: [], accounts: [], creditCards: [], loans: [], paymentInstruments: [],
    savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [],
    recurringRules: [], preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now },
    meta: { updatedAt: now, schemaVersion: 3 }
  });
  localStorage.setItem("flowtracker.v3.registry", JSON.stringify({
    schemaVersion: 3,
    activeProfileId: "a11y-casa",
    profiles: [
      profile("a11y-yo", "Gonzalo A11Y", "personal"),
      profile("a11y-renzo", "Renzo A11Y", "personal"),
      profile("a11y-casa", "Casa A11Y", "shared", ["a11y-yo", "a11y-renzo"])
    ]
  }));
  localStorage.setItem("flowtracker.v3.profile.a11y-yo", JSON.stringify(blank("a11y-yo")));
  localStorage.setItem("flowtracker.v3.profile.a11y-renzo", JSON.stringify(blank("a11y-renzo")));
  localStorage.setItem("flowtracker.v3.profile.a11y-casa", JSON.stringify({
    ...blank("a11y-casa"),
    accounts: [{ id: "a11y-comun", name: "Cuenta común", kind: "cash", currency: "PEN", openingBalanceMinor: 0, colorRole: "accounts", iconKey: "account", holderProfileIds: ["a11y-yo", "a11y-renzo"], updatedAt: now }],
    incomeSources: [{ id: "a11y-src", name: "Abono", updatedAt: now }],
    categories: [{ id: "a11y-cat", name: "Casa", kind: "expense", colorRole: "expense", iconKey: "home", updatedAt: now }],
    /* DOS reglas, a propósito: el plan del ciclo saca una partida de cada una,
       y con una sola no se vería si dos interruptores del mismo control se
       distinguen al oído — que es justo lo que se comprueba. */
    recurringRules: [
      { id: "a11y-r1", label: "Alquiler", type: "expense", amountMinor: 150000, cadence: "monthly", dueDay: 4, categoryId: "a11y-cat", accountId: "a11y-comun", paymentMethod: "debit", behavior: "fixed", startDate: `${month}-01`, updatedAt: now },
      { id: "a11y-r2", label: "Luz", type: "expense", amountMinor: 12000, cadence: "monthly", dueDay: 20, categoryId: "a11y-cat", accountId: "a11y-comun", paymentMethod: "debit", behavior: "fixed", startDate: `${month}-01`, updatedAt: now }
    ],
    // Two deposits on purpose: one would not reveal duplicate button names.
    movements: [
      { kind: "income", id: "a11y-inc-1", amountMinor: 50000, date: `${month}-10`, accountId: "a11y-comun", sourceId: "a11y-src", createdAt: now, updatedAt: now },
      { kind: "income", id: "a11y-inc-2", amountMinor: 30000, date: `${month}-20`, accountId: "a11y-comun", sourceId: "a11y-src", createdAt: now, updatedAt: now }
    ]
  }));
});

// With more than one local space the app opens on the chooser, by design. Getting past
// it is part of reaching the household at all.
const enterHouse = async (hash) => {
  await house.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
  const choose = house.getByRole("button", { name: /Continuar con Casa A11Y/ });
  if (await choose.count() > 0) {
    // Dispatched rather than clicked: the chooser sits inside the app's
    // overflow-hidden shell and Playwright's actionability check never settles on
    // "scrolled into view". Whether that button is clickable is the hub's own concern
    // and has its own checks; here it is only the door to the screens under test.
    await choose.first().evaluate((node) => node.click());
    await house.waitForFunction(() => !document.querySelector(".profile-hub"));
    await house.goto(`${baseUrl}/${hash}`, { waitUntil: "networkidle" });
  }
};
await enterHouse("#hogar/resumen");
// La casa ganó «Acuerdos» (identidad 3.5.0).
const houseTabs = ["Resumen", "Reparto", "Aportes", "Acuerdos"];
const houseTabsPresent = [];
for (const name of houseTabs) houseTabsPresent.push(await house.getByRole("tab", { name }).count() === 1);
record("household-tabs-exposed", houseTabsPresent.every(Boolean),
  { tabs: houseTabs, present: houseTabsPresent });

// Each tab has to own a panel and say so, or a screen-reader user lands in a region
// with no name and no idea which of the three they are in.
for (const name of houseTabs) {
  await house.getByRole("tab", { name }).click();
  await house.waitForTimeout(60);
  const panel = house.locator('[role="tabpanel"]#household-panel');
  const labelled = await panel.evaluate((node) => Boolean(node.getAttribute("aria-label")?.trim()));
  const selected = await house.getByRole("tab", { name }).getAttribute("aria-selected");
  record(`household-tab-panel-${name.toLowerCase()}`, labelled && selected === "true",
    { name, labelled, selected });
}

// The reclassification offer: two deposits would otherwise render four buttons with the
// same visible text, and a screen reader would read them as one choice offered twice.
await enterHouse("#hogar/aportes");
await house.locator(".household-income-fix button").first().waitFor();
const fixNames = await house.locator(".household-income-fix button").evaluateAll((nodes) =>
  nodes.map((node) => node.getAttribute("aria-label") ?? node.textContent.trim()));
record("household-income-fix-distinct-names", fixNames.length >= 4 && new Set(fixNames).size === fixNames.length,
  { count: fixNames.length, unique: new Set(fixNames).size, sample: fixNames.slice(0, 2) });
record("household-income-fix-reachable-by-keyboard",
  await house.locator(".household-income-fix button").first().evaluate((node) => node.tabIndex >= 0 && !node.disabled),
  "Every offer to fix a deposit is a real button, reachable without a mouse.");
/* El plan del ciclo, al oído. Cada partida lleva un interruptor, y todos son
   el MISMO control repetido: si su nombre accesible no dice de qué partida es
   y cómo está, un lector de pantalla lee cinco veces «interruptor» y no hay
   forma de saber cuál se está tocando. Es la misma clase de defecto que la
   comprobación de arriba. */
await enterHouse("#hogar/plan");
await house.locator(".household-plan-line").first().waitFor();
const interruptores = await house.locator('.household-plan-line [role="switch"]').evaluateAll((nodes) =>
  nodes.map((node) => ({ nombre: node.getAttribute("aria-label") ?? node.textContent.trim(), estado: node.getAttribute("aria-checked") })));
record("household-plan-switches-say-which-line-and-how",
  interruptores.length >= 2
  && new Set(interruptores.map((i) => i.nombre)).size === interruptores.length
  && interruptores.every((i) => /entra este ciclo/.test(i.nombre) && (i.estado === "true" || i.estado === "false")),
  interruptores);

await houseContext.close();

const reduced = await browser.newContext({ viewport: { width: 1366, height: 641 }, reducedMotion: "reduce" });
await sembrarSesion(reduced);
const reducedPage = await reduced.newPage();
await reducedPage.goto(`${baseUrl}/#inicio/tarjetas`, { waitUntil: "networkidle" });
await reducedPage.waitForTimeout(20);
const reducedMetrics = await reducedPage.evaluate(() => ({
  headerAnimationDuration: getComputedStyle(document.querySelector(".page-frame-header")).animationDuration,
  nonInstantAnimations: document.getAnimations().filter((animation) => {
    const timing = animation.effect?.getComputedTiming?.();
    return animation.playState === "running" && (Number(timing?.duration) > 1 || Number(timing?.delay) > 0);
  }).length,
  mediaMatches: matchMedia("(prefers-reduced-motion: reduce)").matches
}));
record("reduced-motion", reducedMetrics.mediaMatches && reducedMetrics.nonInstantAnimations === 0 && ["0s", "0.001s"].includes(reducedMetrics.headerAnimationDuration), reducedMetrics);

/* Y la pantalla de Apariencia no afirma lo contrario. `useMotionReduced`
   respeta la preferencia del sistema pase lo que pase con el interruptor, así
   que la app NO anima; la fila seguía diciendo «encendido · anima los cambios
   de pantalla». Un interruptor que afirma algo que no está pasando. */
await reducedPage.goto(`${baseUrl}/#settings/apariencia`, { waitUntil: "networkidle" });
await reducedPage.waitForTimeout(400);
const filaMovimiento = await reducedPage.evaluate(() => {
  const fila = [...document.querySelectorAll(".setting-row")].find((n) => /Movimiento funcional/.test(n.innerText));
  const sw = fila?.querySelector('[role="switch"]');
  return { texto: fila?.innerText.replace(/\n/g, " · ").trim() ?? null,
    encendido: sw?.getAttribute("aria-checked") ?? null, deshabilitado: sw?.disabled ?? null };
});
record("the-motion-row-does-not-claim-motion-the-system-forbids",
  filaMovimiento.encendido === "false" && filaMovimiento.deshabilitado === true
  && /Tu sistema pide menos movimiento/.test(filaMovimiento.texto ?? ""),
  filaMovimiento);
await reduced.close();

await browser.close();
const report = { result: checks.every((check) => check.passed) ? "passed" : "failed", checks };
console.log(JSON.stringify(report, null, 2));
if (report.result !== "passed") process.exitCode = 1;
