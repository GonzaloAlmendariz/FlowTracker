#!/usr/bin/env node

import { chromium } from "./lib/navegador.mjs";
import { formularioEntero } from "./lib/formulario-entero.mjs";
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
await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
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

const profileEntryEvidence = await page.locator(".riel-perfil, .profile-avatar-button").evaluateAll((buttons) => buttons.map((button) => ({
  label: button.getAttribute("aria-label"),
  profileImageLabel: button.querySelector('[role="img"]')?.getAttribute("aria-label") ?? null
})));
// El avatar abre el cajón (decisión decision-drawer-and-floating-add-2026-09-22):
// una entrada cambia de espacio, la otra abre el menú; las dos nombran el activo.
record("profile-entry-semantics", profileEntryEvidence.length === 2
  && profileEntryEvidence.some(({ label }) => label?.startsWith("Cambiar de perfil. Abierto:"))
  && profileEntryEvidence.some(({ label }) => label?.startsWith("Abrir menú. Perfil abierto:"))
  && profileEntryEvidence.every(({ profileImageLabel }) => profileImageLabel?.startsWith("Perfil local ")), profileEntryEvidence);

const profileHubTrigger = page.locator("#profile-hub-trigger");
await profileHubTrigger.click();
const activeProfileChoice = page.locator('.perfil-menu .perfil-fila[aria-current="true"]');
await activeProfileChoice.waitFor();
await page.waitForFunction(() => document.activeElement?.matches('.perfil-menu .perfil-fila[aria-current="true"]'));
record("profile-hub-initial-focus", await activeProfileChoice.evaluate((node) => node === document.activeElement), "The active local space receives focus when the profile menu opens.");
record("profile-hub-selection-only", await page.locator(".perfil-menu form").count() === 0 && await page.getByRole("button", { name: /Crear/ }).count() === 0, "The profile menu exposes only profile choices; creation belongs to Settings.");
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector(".perfil-menu"));
// Waiting for the hub to vanish is not waiting for focus to come back: the app restores
// it on the next frame, so checking right here is a coin flip and this assertion failed
// about half the time. Opening already waits for focus (above); closing has to as well.
// A real regression still fails loudly — the wait times out instead of passing by luck.
const focusReturned = await page.waitForFunction(() => document.activeElement?.id === "profile-hub-trigger", null, { timeout: 2_000 })
  .then(() => true, () => false);
record("profile-hub-focus-return", focusReturned && await profileHubTrigger.evaluate((node) => node === document.activeElement), "Escape closes the menu and returns focus to its rail trigger.");
// Inicio ya no lista movimientos: la lista vive en Movimientos. Se mira en otra
// pestaña del mismo contexto para no mover la página principal.
const emojiProbe = await context.newPage();
await emojiProbe.goto(`${baseUrl}/#movimientos/todos`, { waitUntil: "networkidle" });
await emojiProbe.locator(".transaction-icon").first().waitFor();
const redundantEmojiImages = await emojiProbe.locator('.transaction-icon [role="img"], .goal-row [role="img"]').count();
const hiddenInlineEmoji = await emojiProbe.locator('.transaction-icon [aria-hidden="true"]').count();
await emojiProbe.close();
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

// Inicio es una sola página (2026-12-12): sin pestañas; el Calendario vive en Plan › Próximos.
record("home-professional-tabs", await page.locator('.main-content > .compact-subtabs [role="tab"]').count() === 0
  && await page.getByRole("region", { name: "Inicio", exact: true }).count() === 1,
"Inicio es una sola región, sin franja de pestañas que no elige nada.");
await page.goto(`${baseUrl}/#plan/proximos`, { waitUntil: "networkidle" });
await page.locator(".financial-calendar-instrument").first().waitFor();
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
  && calendarStructure.gridCells % 7 === 0 && calendarStructure.gridCells >= 28
  && calendarStructure.interactiveDays >= 28
  /* Sin leyenda a propósito: 0c77c75 (Gonzalo, 2026-09-22) — cada marca se
     lee por su forma y su signo. */
  && calendarStructure.legends === 0
  && calendarStructure.inspectors === 1
  && calendarStructure.selectedDays === 1
  && calendarStructure.valueDays > 0
  && calendarStructure.dailyTotals <= 3
  && calendarStructure.ledgerRows > 0, calendarStructure);
const overviewPaperHeights = await page.evaluate(() => [".financial-calendar-instrument", ".financial-calendar-body"].map((selector) => {
  const node = document.querySelector(selector);
  return { selector, clientHeight: node.clientHeight, scrollHeight: node.scrollHeight };
}));
record("home-calendar-height", overviewPaperHeights.every((item) => item.scrollHeight <= item.clientHeight + 1), overviewPaperHeights);
await page.goto(`${baseUrl}/#inicio/resumen`, { waitUntil: "networkidle" });
await page.getByRole("region", { name: "Inicio", exact: true }).waitFor();

// Inicio ya no dibuja barras de progreso; Plan › Presupuesto sí.
const progressProbe = await context.newPage();
// Las barras de avance del presupuesto viven en Análisis › Presupuesto (2026-12-12).
await progressProbe.goto(`${baseUrl}/#analisis/presupuesto`, { waitUntil: "networkidle" });
/* Sin barras con rol, ESTE check falla y el gate sigue (2026-10-03): un gate
   tiene que fallar UN check, no todos. */
await progressProbe.getByRole("progressbar").first().waitFor({ timeout: 8_000 }).catch(() => {});
const progressEvidence = await progressProbe.getByRole("progressbar").evaluateAll((nodes) => nodes.map((node) => ({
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
await progressProbe.close();

/* El visor de tarjetas salió de Inicio (2026-12-12) y sigue en el kit (#lab):
   su contrato de teclado y semántica se comprueba ahí, en otra pestaña. */
const carouselPage = await context.newPage();
await carouselPage.goto(`${baseUrl}/#lab`, { waitUntil: "networkidle" });
await carouselPage.locator('.card-carousel[aria-roledescription="carrusel"]').first().waitFor();
const carouselRegion = carouselPage.locator('.card-carousel[aria-roledescription="carrusel"]').first();
const carouselNext = carouselRegion.locator('.carousel-arrow.down[aria-label^="Tarjeta siguiente:"]');
const carouselStatus = carouselRegion.locator('.carousel-count[role="status"] .sr-only');
const carouselSlides = carouselRegion.locator('.carousel-card[role="group"]');
const carouselSlideCount = await carouselSlides.count();
await carouselNext.focus();
await carouselPage.keyboard.press("ArrowDown");
await carouselPage.waitForFunction(() => document.querySelector('.carousel-count[role="status"] .sr-only')?.textContent?.trim().startsWith("2 de "));
const secondCarouselStatus = (await carouselStatus.innerText()).trim();
await carouselPage.keyboard.press("End");
await carouselPage.waitForFunction((count) => document.querySelector('.carousel-count[role="status"] .sr-only')?.textContent?.trim().startsWith(`${count} de ${count}:`), carouselSlideCount);
const lastCarouselStatus = (await carouselStatus.innerText()).trim();
const activeCarouselSlide = carouselRegion.locator('.carousel-card[aria-hidden="false"]');
record("carousel-slide-semantics", await carouselRegion.getAttribute("aria-labelledby") !== null
  && carouselSlideCount > 1
  && await activeCarouselSlide.count() === 1
  && await activeCarouselSlide.getAttribute("aria-roledescription") === "diapositiva"
  && await activeCarouselSlide.getAttribute("aria-label") === lastCarouselStatus
  && await carouselStatus.locator("xpath=..").getAttribute("aria-live") === "polite", { carouselSlideCount, secondCarouselStatus, lastCarouselStatus });
await carouselPage.keyboard.press("Home");
await carouselPage.waitForFunction(() => document.querySelector('.carousel-count[role="status"] .sr-only')?.textContent?.trim().startsWith("1 de "));
record("carousel-keyboard-navigation", await carouselNext.evaluate((node) => node === document.activeElement)
  && (await carouselStatus.innerText()).trim().startsWith(`1 de ${carouselSlideCount}:`), "Arrow keys, End and Home change slides without moving focus from the carousel control.");

await carouselPage.close();

const origin = page.locator(".add-command:visible").first();
await origin.focus();
await origin.click();
await page.waitForTimeout(50);
record("dialog-initial-focus", await page.locator('.movement-dialog input[inputmode="decimal"]').first().evaluate((node) => node === document.activeElement), "Initial focus moves to the amount field (registro rápido: el monto primero).");
await page.keyboard.press("Control+K");
await page.waitForTimeout(50);
record("modal-command-shortcut-priority", await page.locator(".cmdk-content").count() === 0 && await page.locator('.movement-dialog input[inputmode="decimal"]').first().evaluate((node) => node === document.activeElement), "The movement dialog keeps focus and suppresses a command palette beneath its modal layer.");
await formularioEntero(page);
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
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") ?.startsWith("Fecha del movimiento"));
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
/* La descripción es opcional (Gonzalo, 2026-12-12): el primer campo que falta es el monto. */
const invalidDescription = page.locator('.movement-dialog input[inputmode="decimal"]').first();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const describedError = await invalidDescription.getAttribute("aria-describedby");
record("field-error-association", await invalidDescription.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true") && Boolean(describedError) && await page.locator(`[id="${describedError}"]`).filter({ hasText: "Ingresa un monto mayor que cero" }).count() === 1, { describedError });
const curvedFormStateEvidence = await page.evaluate(() => {
  const expectedRadius = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--radius-control"));
  const targets = [...document.querySelectorAll(".movement-dialog .behavior-field button, .movement-dialog .form-error, .movement-dialog .recurrence-field, .movement-dialog .recurrence-note, .movement-dialog .select-button, .movement-dialog .more-details")]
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
const commandInput = page.getByPlaceholder("Busca una sección, una acción o escribe «taxi 12.50 yape»…");
await commandInput.waitFor();
record("command-shortcut-available", await commandInput.evaluate((node) => node === document.activeElement), "The same shortcut opens and focuses the command palette outside a modal workflow.");
await page.keyboard.press("Control+K");
await page.waitForFunction(() => !document.querySelector(".cmdk-content") && document.activeElement?.classList.contains("add-command"));
record("command-shortcut-toggle-return", await origin.evaluate((node) => node === document.activeElement), "Toggling the command palette closed returns focus to its previous control.");
await page.keyboard.press("Control+K");
await commandInput.fill("kit visual");
const openVisualKit = page.getByText("Abrir kit visual", { exact: true });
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
  && visualKitMetrics.entries === 105 && visualKitMetrics.groups === 7 && visualKitMetrics.search
  && visualKitMetrics.specimenLinks === visualKitMetrics.entries && visualKitMetrics.liveLinks === visualKitMetrics.entries
  && !visualKitMetrics.overflow, visualKitMetrics);
const patternsConsumer = visualKitCatalog.locator('[data-kit-id="analysis-patterns"] .kit-catalog-live');
await patternsConsumer.click();
await page.waitForURL(/#analisis\/gastos$/);
await page.getByRole("tabpanel", { name: "Análisis · Gastos" }).waitFor();
await page.locator('[role="tab"][aria-selected="true"]', { hasText: "Gastos" }).first().waitFor({ state: "attached" });
const selectedPatternTabs = page.locator('[role="tab"][aria-selected="true"]', { hasText: "Gastos" });
record("visual-kit-opens-real-consumer", await selectedPatternTabs.count() === 2
  && await page.getByRole("tab", { name: "Gastos", selected: true }).count() === 1,
  "The catalog opens the exact real Analysis surface, synchronizing the visible desktop rail and its accessibility reflow counterpart.");
/* Revamp F7 (a553c71): Análisis dejó de ser una sección y su vista vieja
   —`.analysis-pattern-advanced-grid`, `.analysis-temporal-grid`…— salió del
   código. Lo que esas comprobaciones protegían sigue valiendo en las pantallas
   donde viven ahora las lecturas: cada panel con gráfico lleva su tabla
   exacta para lector de pantalla, y las series se prenden y apagan con
   botones que dicen lo que hacen. Medido con la demo el 2026-09-23: 34
   paneles con gráfico en 8 pantallas, 34 con tabla. */
// Desde el 2026-12-12 las lecturas viven juntas en Análisis, una pestaña por pregunta.
const readingScreens = ["analisis/flujo", "analisis/gastos", "analisis/ingresos", "analisis/patrimonio", "analisis/deudas", "analisis/presupuesto", "analisis/metas", "analisis/fechas"];
const readingEvidence = [];
for (const screen of readingScreens) {
  await page.goto(`${baseUrl}/#${screen}`, { waitUntil: "networkidle" });
  await page.locator(".readings .reading-panel").first().waitFor({ state: "attached" });
  /* Los gráficos se cargan perezosos (lazy + Suspense): contar apenas aparece
     el primer panel contaba sólo los que ya habían llegado. */
  await page.waitForFunction(() => !document.querySelector(".chart-loading")
    && [...document.querySelectorAll(".chart")].every((figure) => figure.querySelector("svg, .chart-empty, .sr-only table")), null, { timeout: 8_000 }).catch(() => {});
  readingEvidence.push({ screen, ...await page.evaluate(() => {
    const panels = [...document.querySelectorAll(".readings .reading-panel")];
    const charted = panels.filter((panel) => panel.querySelector(".plot svg, .chart svg, figure svg, .chart .concentration-list, .chart .compact-series"));
    const series = [...document.querySelectorAll('.readings .chart-series-controls[role="group"] button')];
    return {
      charted: charted.length,
      withoutTable: charted.filter((panel) => !panel.querySelector(".sr-only table")).map((panel) => panel.querySelector("h2, h3")?.textContent?.trim() ?? "?"),
      unnamedSeries: series.filter((button) => !button.getAttribute("aria-label") || button.getAttribute("aria-pressed") == null).length
    };
  }) });
}
record("readings-exact-tables",
  readingEvidence.reduce((sum, item) => sum + item.charted, 0) >= 30
    && readingEvidence.every((item) => item.charted > 0 && item.withoutTable.length === 0 && item.unnamedSeries === 0),
  readingEvidence);

await page.goto(`${baseUrl}/#analisis/gastos`, { waitUntil: "networkidle" });
const seriesToggle = page.locator('.readings .chart-series-controls[role="group"] button[aria-pressed="true"]:not(:disabled)').first();
const seriesName = (await seriesToggle.getAttribute("aria-label"))?.replace(/^Ocultar serie /, "") ?? "";
await seriesToggle.focus();
await page.keyboard.press("Enter");
const hiddenToggle = page.getByRole("button", { name: `Mostrar serie ${seriesName}` }).first();
const hiddenPressed = await hiddenToggle.getAttribute("aria-pressed");
await hiddenToggle.focus();
await page.keyboard.press("Enter");
record("readings-series-keyboard", Boolean(seriesName) && hiddenPressed === "false"
  && await page.getByRole("button", { name: `Ocultar serie ${seriesName}` }).first().getAttribute("aria-pressed") === "true",
  { seriesName, hiddenPressed });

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
await page.getByRole("button", { name: "Eliminar", exact: true }).click();
await page.waitForFunction((neighborLabel) => neighborLabel
  ? document.activeElement?.getAttribute("aria-label") === neighborLabel
  : document.activeElement?.matches(".empty-state .button-primary"), adjacentEditLabel);
const recoveryFocused = await page.evaluate((neighborLabel) => neighborLabel
  ? document.activeElement?.getAttribute("aria-label") === neighborLabel
  : document.activeElement?.matches(".empty-state .button-primary"), adjacentEditLabel);
record("delete-confirmation-recovery-focus", recoveryFocused, { removed: editedLabel, focusTarget: recoveryLabel });

// Revamp: categorías de gasto y fuentes de ingreso viven juntas en Plan › Categorías.
await page.goto(`${baseUrl}/#categorias`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Nueva fuente de ingreso" }).click();
await page.getByRole("button", { name: "Crear fuente" }).click();
await recordInvalidFocus("source-create-validation", page.getByPlaceholder("Ej. Alquiler"), "Escribe un nombre para la fuente");
await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).click();
await page.locator(".source-taxonomy .source-chip").first().click();
const sourceEditForm = page.locator(".source-editor-form").filter({ has: page.getByRole("button", { name: "Guardar" }) });
const sourceEditName = sourceEditForm.locator("input").first();
await sourceEditName.fill("");
await sourceEditForm.getByRole("button", { name: "Guardar" }).click();
await recordInvalidFocus("source-edit-validation", sourceEditName, "Escribe un nombre para la fuente");
await page.keyboard.press("Escape");

await page.goto(`${baseUrl}/#categorias`, { waitUntil: "networkidle" });
/* Categorías por grupo (2026-09-26): cada alta y cada edición abre su hoja;
   un nombre vacío devuelve el foco al campo con su mensaje, y retirar pide
   confirmación con el foco en «Conservar». */
const guardarHoja = () => page.getByRole("dialog").last().getByRole("button", { name: "Guardar", exact: true }).click();
/* Se espera a que no quede NINGUNA hoja: con dos en pantalla un instante
   (una cerrándose, otra abriéndose), `getByRole("dialog").waitFor` fallaba
   por modo estricto, el catch lo tragaba y la prueba seguía antes de tiempo. */
// El panel lateral vive montado como `role="dialog"` bajo aria-hidden: no cuenta.
const sinHojas = () => page.waitForFunction(() => [...document.querySelectorAll('[role="dialog"]')].every((node) => node.closest('[aria-hidden="true"]')), null, { timeout: 4000 }).catch(() => {});
const cerrarHoja = async () => { await page.keyboard.press("Escape"); await sinHojas(); };
await page.getByRole("button", { name: "Nueva categoría" }).click();
await guardarHoja();
await recordInvalidFocus("group-create-validation", page.getByPlaceholder("Ej. Disfrutar"), "Escribe un nombre para la categoría");
await cerrarHoja();
await page.locator(".category-board-group").filter({ hasText: "Estilo de vida" }).getByRole("button", { name: /^Nueva subcategoría en / }).click();
await guardarHoja();
await recordInvalidFocus("category-create-validation", page.getByPlaceholder("Ej. Comer fuera"), "Escribe un nombre para la subcategoría");
await cerrarHoja();
await page.locator(".category-board-head").first().click();
const groupEditName = page.getByRole("dialog").last().getByPlaceholder("Ej. Disfrutar");
await groupEditName.fill("");
await guardarHoja();
await recordInvalidFocus("group-edit-validation", groupEditName, "Escribe un nombre para la categoría");
await cerrarHoja();
await page.locator(".category-board-chips .category-fila").first().click();
const categoryEditName = page.getByRole("dialog").last().getByPlaceholder("Ej. Comer fuera");
await categoryEditName.fill("");
await guardarHoja();
await recordInvalidFocus("category-edit-validation", categoryEditName, "Escribe un nombre para la subcategoría");
await cerrarHoja();
// Un grupo nuevo, vacío, para probar el retiro sin tocar los de la demo.
await page.getByRole("button", { name: "Nueva categoría" }).click();
await page.getByPlaceholder("Ej. Disfrutar").fill("Grupo temporal QA");
await guardarHoja();
await sinHojas();
await page.locator(".category-board-group").filter({ hasText: "Grupo temporal QA" }).locator(".category-board-head").click();
const groupRemovalTrigger = page.getByRole("button", { name: "Retirar la categoría" });
await groupRemovalTrigger.click();
const preserveGroup = page.getByRole("group", { name: /Confirmar retiro de la categoría/ }).getByRole("button", { name: "Conservar" });
record("group-removal-safe-focus", await preserveGroup.evaluate((node) => node === document.activeElement), "Group removal initially focuses the safe action.");
await preserveGroup.click();
await page.waitForFunction(() => document.activeElement?.textContent === "Retirar la categoría");
record("group-removal-return", await groupRemovalTrigger.evaluate((node) => node === document.activeElement), "Cancelling group removal returns focus to its trigger.");
await cerrarHoja();
await page.locator(".category-board-group").filter({ hasText: "Grupo temporal QA" }).getByRole("button", { name: /^Nueva subcategoría en / }).click();
await page.getByPlaceholder("Ej. Comer fuera").fill("Categoría temporal QA");
await guardarHoja();
await sinHojas();
await page.getByRole("button", { name: "Categoría temporal QA" }).click();
const categoryRemovalTrigger = page.getByRole("button", { name: "Retirar la subcategoría" });
await categoryRemovalTrigger.click();
const preserveCategory = page.getByRole("group", { name: "Confirmar retiro de la subcategoría Categoría temporal QA" }).getByRole("button", { name: "Conservar" });
record("category-removal-safe-focus", await preserveCategory.evaluate((node) => node === document.activeElement), "Category removal initially focuses the safe action.");
await preserveCategory.click();
await page.waitForFunction(() => document.activeElement?.textContent === "Retirar la subcategoría");
record("category-removal-return", await categoryRemovalTrigger.evaluate((node) => node === document.activeElement), "Cancelling category removal returns focus to its trigger.");
await cerrarHoja();

await page.goto(`${baseUrl}/#cuentas`, { waitUntil: "networkidle" });
/* La banda «Disponibilidad por moneda» salió en Revamp F6 (c3c74a1): Cuentas
   es una lista y cada fila dice lo suyo. Lo que se protege ahora es que cada
   cuenta sea un botón con nombre y que diga cuánto hay disponible. */
const accountRows = await page.locator(".task-row-list .task-row").evaluateAll((rows) => rows.map((row) => ({
  tag: row.tagName,
  name: row.textContent?.replace(/\s+/g, " ").trim() ?? ""
})).filter((row) => /disponible/i.test(row.name)));
record("account-liquidity-by-currency", accountRows.length > 0
  && accountRows.every((row) => row.tag === "BUTTON" && /S\/|\$|US\$/.test(row.name)),
{ accountRows: accountRows.slice(0, 4) });
await page.getByRole("button", { name: "Nueva cuenta" }).click();
await page.getByRole("button", { name: "Crear cuenta" }).click();
const accountNameError = page.getByPlaceholder("Ej. Cuenta sueldo");
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const accountErrorId = await accountNameError.getAttribute("aria-describedby");
record("account-field-validation", await accountNameError.evaluate((node) => node === document.activeElement) && Boolean(accountErrorId) && await page.locator(`[id="${accountErrorId}"]`).filter({ hasText: "Escribe un nombre para la cuenta" }).count() === 1, { accountErrorId });
await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).click();
await page.goto(`${baseUrl}/#cuentas/resumen`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Mover dinero" }).click();
await page.getByRole("button", { name: "Transferir" }).click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const transferAmountError = page.locator(".transfer-form input").last();
const transferErrorId = await transferAmountError.getAttribute("aria-describedby");
record("transfer-field-validation", await transferAmountError.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true") && Boolean(transferErrorId) && await page.locator(`[id="${transferErrorId}"]`).filter({ hasText: "monto mayor que cero" }).count() === 1, { transferErrorId });
await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).click();
await page.goto(`${baseUrl}/#cuentas/resumen`, { waitUntil: "networkidle" });
/* Archivar vive ahora dentro de la hoja de la cuenta, no en la fila. */
await page.getByRole("button", { name: /Cuenta sueldo/ }).first().click();
const accountRemovalOrigin = page.getByRole("button", { name: "Archivar cuenta", exact: true });
await accountRemovalOrigin.click();
const preserveAccount = page.getByRole("group", { name: "Confirmar archivo de Cuenta sueldo" }).getByRole("button", { name: "Conservar" });
record("account-removal-safe-focus", await preserveAccount.evaluate((node) => node === document.activeElement), "Account removal focuses the safe action before archive or deletion.");
await preserveAccount.click();
await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Archivar cuenta");
record("account-removal-return", await accountRemovalOrigin.evaluate((node) => node === document.activeElement), "Cancelling account removal returns focus to its trigger.");
await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).click();

await page.goto(`${baseUrl}/#credito`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Nueva tarjeta" }).click();
await page.getByRole("button", { name: "Crear tarjeta" }).click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const cardNameError = page.getByPlaceholder("Ej. Visa BCP");
const cardErrorId = await cardNameError.getAttribute("aria-describedby");
record("card-field-validation", await cardNameError.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true") && Boolean(cardErrorId) && await page.locator(`[id="${cardErrorId}"]`).filter({ hasText: "Escribe un nombre para la tarjeta" }).count() === 1, { cardErrorId });
await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).click();
await page.getByRole("button", { name: "Pagar tarjeta" }).first().click();
// El pago llega con el monto del estado ya escrito: se vacía para probar el error.
await page.locator(".card-payment-form input").last().fill("");
await page.getByRole("button", { name: "Registrar pago" }).click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const paymentAmountError = page.locator(".card-payment-form input").last();
const paymentErrorId = await paymentAmountError.getAttribute("aria-describedby");
record("payment-field-validation", await paymentAmountError.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true") && Boolean(paymentErrorId) && await page.locator(`[id="${paymentErrorId}"]`).filter({ hasText: "monto mayor que cero" }).count() === 1, { paymentErrorId });
await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).first().click();
/* Retirar vive en la hoja «Más acciones» de la tarjeta. */
await page.getByRole("button", { name: "Más acciones de Visa Signature" }).click();
const cardRemovalOrigin = page.getByRole("button", { name: /^Retirar tarjeta/ });
await cardRemovalOrigin.click();
const preserveCard = page.getByRole("group", { name: "Confirmar retiro de Visa Signature" }).getByRole("button", { name: "Conservar" });
record("card-removal-safe-focus", await preserveCard.evaluate((node) => node === document.activeElement), "Card removal focuses the safe action before deletion.");
await preserveCard.click();
await page.waitForFunction(() => document.activeElement?.id?.startsWith("delete-card-"));
record("card-removal-return", await cardRemovalOrigin.evaluate((node) => node === document.activeElement), "Cancelling card removal returns focus to its trigger.");
await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).click();

await page.goto(`${baseUrl}/#metas`, { waitUntil: "networkidle" });
const savingsSummary = page.getByRole("region", { name: "Síntesis de tus metas" });
const savingsSummaryLabels = await savingsSummary.locator("dt").allTextContents();
const savingsSummaryValues = await savingsSummary.locator("dd").allTextContents();
const savingsSummaryDate = await savingsSummary.locator("time").getAttribute("datetime");
record("savings-goal-summary", await savingsSummary.count() === 1
  && savingsSummaryLabels.join("|") === "Aporte necesario al mes|Próxima fecha"
  && savingsSummaryValues.length === 2 && savingsSummaryValues.every((value) => value.trim().length > 0)
  && savingsSummaryValues[0].trim().startsWith("S/")
  && /^\d{4}-\d{2}-\d{2}$/.test(savingsSummaryDate ?? "")
  && await savingsSummary.getByRole("img", { name: /% alcanzado/ }).count() === 1,
{ savingsSummaryLabels, savingsSummaryValues, savingsSummaryDate });
await page.getByRole("button", { name: "Nueva meta" }).click();
await page.getByRole("button", { name: "Crear meta" }).click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const goalNameError = page.getByPlaceholder("Ej. Viaje");
const goalErrorId = await goalNameError.getAttribute("aria-describedby");
record("goal-field-validation", await goalNameError.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true") && Boolean(goalErrorId) && await page.locator(`[id="${goalErrorId}"]`).filter({ hasText: "Escribe un nombre para la meta" }).count() === 1, { goalErrorId });
await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).click();
await page.getByRole("button", { name: "Aportar a Fondo de emergencia" }).click();
await page.getByRole("button", { name: "Reservar", exact: true }).click();
await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
const contributionAmountError = page.locator(".goal-contribution-form input").last();
const contributionErrorId = await contributionAmountError.getAttribute("aria-describedby");
record("contribution-field-validation", await contributionAmountError.evaluate((node) => node === document.activeElement && node.getAttribute("aria-invalid") === "true") && Boolean(contributionErrorId) && await page.locator(`[id="${contributionErrorId}"]`).filter({ hasText: "monto para reservar" }).count() === 1, { contributionErrorId });

await page.goto(`${baseUrl}/#settings/perfiles`, { waitUntil: "networkidle" });
const settingsCurrentTab = page.locator('.ajustes a[aria-current="page"]');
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
/* Perfiles vive en su panel: crear y renombrar abren hojas, no un popover. */
const newProfileTrigger = page.getByRole("button", { name: "Nuevo perfil" });
await newProfileTrigger.click();
// Toda hoja pone el foco en su título (DetailSheet), que anuncia dónde se está;
// el campo queda a un Tab. Se acepta el título de ESTA hoja o su campo.
await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Nuevo perfil" || document.activeElement?.getAttribute("placeholder") === "Ej. Negocio", null, { timeout: 3_000 }).catch(() => {});
record("profile-create-popover", await page.getByRole("dialog", { name: "Nuevo perfil" }).count() === 1
  && await page.evaluate(() => (document.activeElement?.tagName === "H2" && document.activeElement.textContent?.trim() === "Nuevo perfil") || document.activeElement?.getAttribute("placeholder") === "Ej. Negocio"),
  "Profile creation opens as a sheet and focuses its title or field.");
await page.getByRole("button", { name: "Crear perfil" }).click();
await recordInvalidFocus("profile-create-validation", page.getByPlaceholder("Ej. Negocio"), "Escribe un nombre para el perfil");
await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).click();
await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Nuevo perfil", null, { timeout: 5000 }).catch(() => {});
record("profile-create-popover-return", await newProfileTrigger.evaluate((node) => node === document.activeElement), "Closing profile creation returns focus to its trigger.");
await page.locator(".profile-list-row").first().click();
await page.locator('[aria-label^="Renombrar "]').first().click();
const profileRenameInput = page.locator('input[aria-label^="Nuevo nombre de "]');
await profileRenameInput.fill("");
await page.getByRole("button", { name: "Guardar", exact: true }).click();
await recordInvalidFocus("profile-rename-validation", profileRenameInput, "Escribe el nuevo nombre");
await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).last().click();
await page.getByRole("button", { name: /^(Cerrar|Atrás)$/ }).last().click();
record("settings-profile-grouping", await page.locator("#settings-panel").getAttribute("aria-label") === "Perfiles"
  && await page.locator('.ajustes a[aria-current="page"]', { hasText: "Perfiles" }).count() === 1
  && await page.locator('.ajustes a[aria-current="page"]').count() === 1
  && await page.locator(".identity-card").count() === 0,
  "Profiles are isolated in their named settings subtab and internal identity metadata is absent from product settings.");
await page.locator(".ajustes").getByRole("link", { name: /^Respaldo/ }).click();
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

/* La ruta Análisis ya no existe (navigation.ts aliasa sus pestañas a
   Cuentas, Movimientos y Deudas): las lecturas viven como paneles en esas
   rutas. Se comprueban las mismas propiedades —equivalente en tabla, series
   operables con teclado, dona inspeccionable— donde viven hoy. */
// Ingresos se abre por su alias viejo `#analisis/ingresos-margen` a propósito: comprueba que el enlace de
// Análisis siga llevando a sus lecturas (y que la ruta no quede sin gate).
// 2026-12-12: Análisis vuelve a ser la casa de las lecturas.
const readingRoutes = ["analisis/flujo", "analisis/gastos", "analisis/ingresos-margen", "analisis/patrimonio", "analisis/deudas", "analisis/presupuesto"];
const chartEquivalents = [];
for (const route of readingRoutes) {
  await page.goto(`${baseUrl}/#${route}`, { waitUntil: "networkidle" });
  await page.locator(".chart").first().waitFor({ state: "attached" });
  /* Los gráficos se cargan perezosos (lazy + Suspense): contar apenas aparece
     el primer panel contaba sólo los que ya habían llegado. */
  await page.waitForFunction(() => !document.querySelector(".chart-loading")
    && [...document.querySelectorAll(".chart")].every((figure) => figure.querySelector("svg, .chart-empty, .sr-only table")), null, { timeout: 8_000 }).catch(() => {});
  chartEquivalents.push({ route, ...await page.evaluate(() => {
    const drawn = [...document.querySelectorAll(".chart")].filter((figure) => !figure.querySelector(".chart-empty"));
    return {
      drawn: drawn.length,
      withTable: drawn.filter((figure) => figure.querySelector(".sr-only table caption")).length,
      exactCells: drawn.flatMap((figure) => [...figure.querySelectorAll(".sr-only table td")].map((cell) => cell.textContent ?? "")).filter((value) => /\d[.,]\d{2}/.test(value)).length
    };
  }) });
}
record("chart-equivalents", chartEquivalents.every((item) => item.drawn > 0 && item.withTable === item.drawn)
  && chartEquivalents.some((item) => item.exactCells > 0), chartEquivalents);

await page.goto(`${baseUrl}/#analisis/flujo`, { waitUntil: "networkidle" });
const seriesControls = page.getByRole("group", { name: "Series del gráfico" }).first();
await seriesControls.waitFor();
const firstSeriesName = ((await seriesControls.getByRole("button").first().getAttribute("aria-label")) ?? "").replace(/^Ocultar serie /, "");
await seriesControls.getByRole("button", { name: `Ocultar serie ${firstSeriesName}` }).focus();
await page.keyboard.press("Space");
const showFirstSeries = seriesControls.getByRole("button", { name: `Mostrar serie ${firstSeriesName}` });
await showFirstSeries.waitFor();
record("chart-series-controls", await seriesControls.getByRole("button").count() === 2
  && await seriesControls.locator('button[aria-pressed="true"]').count() === 1
  && await seriesControls.locator("button:disabled").count() === 1
  && await showFirstSeries.evaluate((node) => node === document.activeElement)
  && await seriesControls.locator("xpath=ancestor::figure[1]").locator(".sr-only table").count() === 1,
  { firstSeriesName, note: "Keyboard legend filtering keeps one visible series locked and the exact-value table." });
await page.keyboard.press("Space");
await seriesControls.getByRole("button", { name: `Ocultar serie ${firstSeriesName}` }).waitFor();

await page.goto(`${baseUrl}/#analisis/gastos`, { waitUntil: "networkidle" });
const donutLegend = page.locator(".donut-legend").first();
/* Sin dona con leyenda en Movimientos › Gastos, ESTE check falla y el gate
   sigue (2026-10-03): el `waitFor` sin tope mataba el gate y los contrastes y
   el teléfono que vienen después no corrían nunca. */
const hayDona = await donutLegend.waitFor({ timeout: 8_000 }).then(() => true, () => false);
if (!hayDona) record("donut-legend-inspection", false, { note: "No hay .donut-legend en #movimientos/gastos." });
else {
  const firstSlice = donutLegend.locator(".donut-legend-button").first();
  await firstSlice.focus();
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.querySelector('.donut-legend-button[aria-pressed="true"]'));
  const donutFigure = donutLegend.locator("xpath=ancestor::figure[1]");
  await page.waitForFunction(() => {
    const sectors = document.querySelector(".donut-legend")?.closest("figure")?.querySelectorAll(".donut-sector");
    if (!sectors?.length) return false;
    const opacities = [...sectors].map((sector) => Number.parseFloat(sector.getAttribute("opacity") ?? getComputedStyle(sector).opacity));
    return opacities.filter((opacity) => opacity > 0.9).length === 1 && opacities.filter((opacity) => opacity < 0.5).length === opacities.length - 1;
  }, null, { timeout: 5_000 }).catch(() => {});
  // La opacidad la pone la app como atributo en cada sector; el estilo computado
  // llegó vacío en una corrida (NaN → null) con el sector ya pintado.
  const donutOpacities = await donutFigure.locator(".donut-sector").evaluateAll((sectors) => sectors.map((sector) => Number.parseFloat(sector.getAttribute("opacity") ?? getComputedStyle(sector).opacity)));
  const donutButtonCount = await donutLegend.locator("button").count();
  record("donut-legend-inspection", donutButtonCount > 1
    && await donutLegend.locator('button[aria-pressed="true"]').count() === 1
    && await firstSlice.evaluate((node) => node === document.activeElement && Boolean(node.getAttribute("aria-label")?.startsWith("Quitar selección de ")))
    && donutOpacities.filter((opacity) => opacity > 0.9).length === 1
    && donutOpacities.filter((opacity) => opacity < 0.5).length === donutButtonCount - 1
    && await donutFigure.locator(".sr-only table tbody tr").count() === donutButtonCount,
    { donutButtonCount, donutOpacities, label: await firstSlice.getAttribute("aria-label") });
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.querySelector('.donut-legend-button[aria-pressed="true"]'));
}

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
for (const [route, canonicalRoute] of [["inicio", "inicio"], ["movimientos", "movimientos"], ["plan", "plan"], ["deudas", "deudas"], ["cuentas", "cuentas"], ["settings", "settings"]]) {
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
await mobilePage.goto(`${baseUrl}/#movimientos/todos`, { waitUntil: "networkidle" });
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
    movementsNavVisible: visible(document.querySelector('.sidebar a[href^="#movimientos"]')),
    mainVisible: visible(document.querySelector("main"))
  };
});
record("desktop-compact-height-shell", mobileMetrics.scrollWidth <= mobileMetrics.viewportWidth + 1
  && mobileMetrics.sidebar !== "none" && ["none", "absent"].includes(mobileMetrics.topbar) && ["none", "absent"].includes(mobileMetrics.bottomNav)
  && mobileMetrics.desktopAddVisible && mobileMetrics.movementsNavVisible && mobileMetrics.mainVisible, mobileMetrics);
await mobilePage.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await mobilePage.evaluate(() => { window.location.hash = "deudas"; });
await mobilePage.waitForFunction(() => document.querySelector(".page-intro h1")?.textContent === "Deudas");
await mobilePage.waitForTimeout(50);
const mobileRouteOrigin = await mobilePage.evaluate(() => ({
  scrollY: window.scrollY,
  routeScrollTop: document.querySelector(".page-frame-body")?.scrollTop ?? null,
  introTop: document.querySelector(".page-intro")?.getBoundingClientRect().top ?? null,
  topbarBottom: document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? null
}));
record("desktop-route-origin", mobileRouteOrigin.scrollY === 0 && mobileRouteOrigin.routeScrollTop === 0 && mobileRouteOrigin.introTop >= mobileRouteOrigin.topbarBottom, mobileRouteOrigin);
await mobilePage.goto(`${baseUrl}/#categorias`, { waitUntil: "networkidle" });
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
// La hora vive bajo «Más detalles» desde el registro rápido (2026-12-12).
await formularioEntero(mobilePage);
/* Desde 2026-10-03 la hora va de 1 a 12 con a. m./p. m. aparte (Gonzalo elegía
   «04» para las 4 de la tarde), y un gasto nuevo de hoy trae la hora de ahora
   propuesta: se quita primero, y se elige 9 a. m. a mano. */
const hourTrigger = mobilePage.getByRole("combobox", { name: "Hora del movimiento · horas" });
const minuteTrigger = mobilePage.getByRole("combobox", { name: "Hora del movimiento · minutos" });
const periodTrigger = mobilePage.getByRole("combobox", { name: "Hora del movimiento · a. m. o p. m." });
const proposedTime = mobilePage.locator(".timefield .timefield-clear:not([disabled])");
const timeWasProposed = await proposedTime.count() === 1;
if (timeWasProposed) await proposedTime.click();
await hourTrigger.click();
await mobilePage.getByRole("option", { name: "9", exact: true }).click();
await periodTrigger.click();
await mobilePage.getByRole("option", { name: "a. m.", exact: true }).click();
const clearTime = mobilePage.getByRole("button", { name: "Quitar hora 9:00 a. m." });
record("time-picker-autocomplete", timeWasProposed && await hourTrigger.filter({ hasText: "9" }).count() === 1 && await minuteTrigger.filter({ hasText: "00" }).count() === 1 && await clearTime.count() === 1, "A new movement proposes the current time; picking 9 a. m. completes 09:00 and names the clear action in 12-hour form.");
await clearTime.click();
await mobilePage.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Hora del movimiento · horas");
record("time-picker-clear-return", await hourTrigger.evaluate((node) => node === document.activeElement) && await mobilePage.locator(".timefield .select-placeholder").count() === 3 && await mobilePage.locator('.timefield[role="group"][aria-label="Hora del movimiento"]').count() === 1, "Clearing optional time resets hour, minutes and period, and returns focus to hours.");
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
const flexibleRadio = mobilePage.getByRole("radio", { name: "Variable" });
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
      profile("a11y-rocco", "Rocco A11Y", "personal"),
      profile("a11y-casa", "Casa A11Y", "shared", ["a11y-yo", "a11y-rocco"])
    ]
  }));
  localStorage.setItem("flowtracker.v3.profile.a11y-yo", JSON.stringify(blank("a11y-yo")));
  localStorage.setItem("flowtracker.v3.profile.a11y-rocco", JSON.stringify(blank("a11y-rocco")));
  localStorage.setItem("flowtracker.v3.profile.a11y-casa", JSON.stringify({
    ...blank("a11y-casa"),
    accounts: [{ id: "a11y-comun", name: "Cuenta común", kind: "cash", currency: "PEN", openingBalanceMinor: 0, colorRole: "accounts", iconKey: "account", holderProfileIds: ["a11y-yo", "a11y-rocco"], updatedAt: now }],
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
/* Rediseño de la casa (2026-09-26): sin franja de pestañas. Ciclo y Aportes
   son destinos de la barra, y cada uno dibuja un panel con nombre, o quien usa
   lector de pantalla cae en una región muda. */
const houseViews = [["ciclo", "#hogar/resumen"], ["aportes", "#hogar/aportes"]];
for (const [name, hash] of houseViews) {
  await house.evaluate((h) => { window.location.hash = h; }, hash);
  await house.waitForTimeout(300);
  const panel = house.locator("#household-panel");
  const labelled = await panel.count() === 1 && await panel.evaluate((node) => Boolean(node.getAttribute("aria-label")?.trim()));
  const noStrip = await house.locator('.main-content > [role="tablist"]').count() === 0;
  record(`household-tab-panel-${name}`, labelled && noStrip, { name, labelled, noStrip });
}

// The reclassification offer: two deposits would otherwise render four buttons with the
// same visible text, and a screen reader would read them as one choice offered twice.
// Hoy cada depósito sin aportante es UNA fila-botón que abre la hoja de declarar;
// su nombre (fecha + importe) tiene que distinguirlo de los demás.
await enterHouse("#hogar/aportes");
await house.locator("[aria-label='Por asignar'] .house-row").first().waitFor();
const fixNames = await house.locator("[aria-label='Por asignar'] .house-row").evaluateAll((nodes) =>
  nodes.map((node) => node.getAttribute("aria-label") ?? node.textContent.trim()));
record("household-income-fix-distinct-names", fixNames.length >= 2 && new Set(fixNames).size === fixNames.length,
  { count: fixNames.length, unique: new Set(fixNames).size, sample: fixNames.slice(0, 2) });
record("household-income-fix-reachable-by-keyboard",
  await house.locator("[aria-label='Por asignar'] .house-row").first().evaluate((node) => node.tabIndex >= 0 && !node.disabled),
  "Every offer to fix a deposit is a real button, reachable without a mouse.");
/* El plan del ciclo, al oído. Cada partida lleva un interruptor, y todos son
   el MISMO control repetido: si su nombre accesible no dice de qué partida es
   y cómo está, un lector de pantalla lee cinco veces «interruptor» y no hay
   forma de saber cuál se está tocando. Es la misma clase de defecto que la
   comprobación de arriba. */
await enterHouse("#plan/ciclo");
await house.locator(".house-budget").first().waitFor();
const interruptores = await house.locator('.house-budget [role="switch"]').evaluateAll((nodes) =>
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

/* Y Apariencia no ofrece un interruptor que contradiga al sistema: desde
   2026-09-25 no hay interruptor de animaciones, el movimiento lo decide la
   preferencia del sistema (medida arriba, «reduced-motion»). */
await reducedPage.goto(`${baseUrl}/#settings/apariencia`, { waitUntil: "networkidle" });
await reducedPage.waitForTimeout(400);
const filaMovimiento = await reducedPage.evaluate(() => ({
  filas: [...document.querySelectorAll(".setting-row strong")].map((n) => n.textContent.trim()),
  temas: document.querySelectorAll('[role="radiogroup"][aria-label="Tema"] [role="radio"]').length,
  animaciones: [...document.querySelectorAll(".setting-row")].some((n) => /Animaciones/.test(n.innerText))
}));
record("the-motion-row-does-not-claim-motion-the-system-forbids", !filaMovimiento.animaciones && filaMovimiento.temas === 3, filaMovimiento);
await reduced.close();

await browser.close();
const report = { result: checks.every((check) => check.passed) ? "passed" : "failed", checks };
console.log(JSON.stringify(report, null, 2));
if (report.result !== "passed") process.exitCode = 1;
