#!/usr/bin/env node

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] || "http://127.0.0.1:4173";
const outputRoot = path.resolve(process.argv[3] || ".identity-build/qa");
const onlyScenario = process.env.VISUAL_QA_ONLY;
fs.mkdirSync(outputRoot, { recursive: true });
const MACBOOK_AIR_15 = Object.freeze({ width: 1440, height: 932 });
const DESKTOP_COMPACT_HEIGHT = Object.freeze({ width: 1366, height: 641 });

const manifest = JSON.parse(fs.readFileSync(path.resolve("identity.json"), "utf8"));
const identity = {
  version: manifest.identity.version,
  manifestHash: manifest.identity.manifest_hash,
  build: `local-vite-${manifest.identity.version}-preview`
};

const browser = await chromium.launch({ headless: true });
const results = [];
const donutScenarios = new Set([
  "analysis-trends",
  "analysis-patterns",
  "analysis-patterns-macbook-air-15",
  "analysis-trends-mobile",
  "analysis-patterns-mobile",
  "dark-analysis-desktop",
  "dark-analysis-mobile",
  "analysis-tooltip-mobile",
  "visual-kit-expense-search",
  "visual-kit-expense-search-compact"
]);
const intermediateOverviewScenarios = new Set(["overview-intermediate-rail"]);
const safeConfirmationScenarios = new Set(["account-removal-confirmation", "card-removal-confirmation", "category-group-removal-confirmation", "category-removal-confirmation", "demo-replacement-confirmation", "reset-replacement-confirmation"]);
const checkboxAlignmentScenarios = new Set();
const datePickerScenarios = new Set(["date-picker-mobile"]);
const selectOverlayScenarios = new Set(["select-overlay-mobile", "time-picker-mobile"]);
const monthPickerScenarios = new Set(["month-picker-mobile"]);
const chartTooltipScenarios = new Set(["analysis-tooltip-mobile"]);
const modalShortcutScenarios = new Set(["modal-command-shortcut-mobile"]);
const commandPaletteScenarios = new Set(["command-palette-mobile"]);
const emojiPickerScenarios = new Set(["emoji-picker-mobile", "visual-kit-emoji-picker-macbook-air-15", "visual-kit-emoji-picker-1366x641"]);
const timePickerScenarios = new Set(["time-picker-mobile"]);
const categoryPickerScenarios = new Set(["category-picker-keyboard-mobile"]);
const movementSegmentScenarios = new Set(["movement-segments-keyboard-mobile"]);
const analysisHorizonScenarios = new Set(["analysis-horizon-keyboard-mobile"]);
const analysisYearScenarios = new Set(["analysis-year-macbook-air-15", "analysis-year-1366x641"]);
const chartSeriesScenarios = new Set(["analysis-series-toggle-mobile"]);
const carouselScenarios = new Set(["overview-carousel-keyboard-mobile"]);
const donutInspectScenarios = new Set(["analysis-donut-inspect-mobile"]);
const progressTrackScenarios = new Set(["visual-kit-progress-states"]);
const guidanceCalculationScenarios = new Set(["analysis-guidance-calculation"]);
const fixedAuditScenarios = new Set(["analysis-budget", "analysis-budget-macbook-air-15", "analysis-budget-fixed-shares-mobile"]);
const savingsSummaryScenarios = new Set(["savings-desktop", "savings-goal-summary-mobile"]);
const accountLiquidityScenarios = new Set(["accounts-desktop", "account-liquidity-summary-mobile"]);
const monthlyJourneyScenarios = new Set(["analysis-trends", "analysis-trends-mobile", "analysis-month-journey-mobile"]);
const visualKitCatalogScenarios = new Set(["visual-kit-catalog-macbook-air-15", "visual-kit-catalog-1366x641"]);
const visualKitIconScenarios = new Set(["visual-kit-icons-macbook-air-15", "visual-kit-icons-1366x641"]);
const visualKitProductPrimitiveScenarios = new Set(["visual-kit-product-primitives-macbook-air-15", "visual-kit-product-primitives-1366x641"]);
const productPrimitiveOverviewScenarios = new Set(["kit-primitives-consumer-overview-macbook-air-15", "kit-primitives-consumer-overview-1366x641"]);
/* Estos dos miden las filas e interruptores de Apariencia. La ruta se nombra
   en la iteración: Ajustes abre en Cuenta desde ADR-0010, y sin nombrarla el
   check contaba 0 filas y 0 interruptores sin que hubiera defecto alguno. */
const productPrimitiveSettingsScenarios = new Set(["kit-primitives-consumer-settings-macbook-air-15", "kit-primitives-consumer-settings-1366x641"]);
const profilesInstrumentConsumerScenarios = new Set(["profiles-instrument-consumer-macbook-air-15", "profiles-instrument-consumer-1366x641"]);
const visualKitProfilesScenarios = new Set(["visual-kit-profiles-macbook-air-15", "visual-kit-profiles-1366x641"]);
const visualKitDataResilienceScenarios = new Set(["visual-kit-data-resilience-macbook-air-15", "visual-kit-data-resilience-1366x641"]);
const dataResilienceConsumerScenarios = new Set(["data-resilience-consumer-macbook-air-15", "data-resilience-consumer-1366x641"]);
const dataResilienceRestoreScenarios = new Set(["backup-restore-confirmation"]);
const dataResilienceErrorScenarios = new Set(["backup-import-error"]);
const dataResilienceResetScenarios = new Set(["reset-replacement-confirmation"]);
const identityConsumerScenarios = new Set(["identity-consumer-macbook-air-15", "identity-consumer-1366x641"]);
const visualKitFeedbackScenarios = new Set(["visual-kit-feedback-macbook-air-15", "visual-kit-feedback-1366x641"]);
const feedbackBannerConsumerScenarios = new Set(["state-error", "feedback-banner-consumer-1366x641"]);
const feedbackToastConsumerScenarios = new Set(["feedback-toast-consumer-macbook-air-15", "feedback-toast-consumer-1366x641"]);
const visualKitDomainPanelScenarios = new Set(["visual-kit-domain-panel-macbook-air-15", "visual-kit-domain-panel-1366x641"]);
const domainPanelConsumerScenarios = new Set(["analysis-trends", "analysis-trends-mobile", "accounts-desktop", "account-liquidity-summary-mobile"]);
const analysisPrimitiveConsumerScenarios = new Set(["analysis-trends", "analysis-trends-mobile"]);
const visualKitReportPreviewScenarios = new Set(["visual-kit-report-preview-macbook-air-15", "visual-kit-report-preview-1366x641"]);
const reportPreviewConsumerScenarios = new Set(["analysis-reports-macbook-air-15", "analysis-reports-1366x641"]);
const visualKitAnalysisPlanScenarios = new Set(["visual-kit-analysis-plan-macbook-air-15", "visual-kit-analysis-plan-1366x641"]);
const analysisPlanConsumerScenarios = new Set(["analysis-budget", "analysis-budget-macbook-air-15"]);
const visualKitAnalysisPatternsScenarios = new Set(["visual-kit-analysis-patterns-macbook-air-15", "visual-kit-analysis-patterns-1366x641"]);
const analysisPatternsConsumerScenarios = new Set(["analysis-patterns", "analysis-patterns-mobile", "analysis-patterns-macbook-air-15"]);
const visualKitAnalysisPurchasesScenarios = new Set(["visual-kit-analysis-purchases-macbook-air-15", "visual-kit-analysis-purchases-1366x641"]);
const analysisPurchasesConsumerScenarios = new Set(["analysis-purchases-macbook-air-15", "analysis-purchases-mobile"]);
const visualKitAnalysisTrendsScenarios = new Set(["visual-kit-analysis-trends-macbook-air-15", "visual-kit-analysis-trends-1366x641"]);
const analysisTrendsConsumerScenarios = new Set(["analysis-trends", "analysis-trends-mobile", "analysis-year-macbook-air-15", "analysis-year-1366x641"]);
const analysisIncomeConsumerScenarios = new Set(["analysis-income-macbook-air-15", "analysis-income-mobile"]);
const analysisTemporalConsumerScenarios = new Set(["analysis-rhythm-macbook-air-15", "analysis-rhythm-mobile"]);
const analysisDebtConsumerScenarios = new Set(["analysis-credit-goals-macbook-air-15", "analysis-credit-goals-mobile"]);
const visualKitCalendarScenarios = new Set(["visual-kit-calendar-macbook-air-15", "visual-kit-calendar-1366x641"]);
const homeCalendarConsumerScenarios = new Set(["home-calendar-macbook-air-15", "home-calendar-1366x641"]);
const visualKitOverviewScenarios = new Set(["visual-kit-overview-instruments-macbook-air-15", "visual-kit-overview-instruments-1366x641"]);
const overviewInstrumentConsumerScenarios = productPrimitiveOverviewScenarios;
const visualKitGuidanceScenarios = new Set(["visual-kit-guidance-macbook-air-15", "visual-kit-guidance-1366x641"]);
const analysisGuidanceConsumerScenarios = new Set(["analysis-reading", "analysis-reading-1366x641"]);
const visualKitFinancialHealthScenarios = visualKitGuidanceScenarios;
const financialHealthConsumerScenarios = analysisGuidanceConsumerScenarios;
const analysisNaturalFlowScenarios = new Set([
  "analysis-trends",
  "analysis-trends-mobile",
  "analysis-reading",
  "analysis-reading-1366x641",
  "analysis-budget",
  "analysis-budget-macbook-air-15",
  "analysis-patterns",
  "analysis-patterns-mobile",
  "analysis-patterns-macbook-air-15",
  ...analysisPurchasesConsumerScenarios,
  ...analysisIncomeConsumerScenarios,
  ...analysisTemporalConsumerScenarios,
  ...analysisDebtConsumerScenarios
]);
const analysisPatternLayoutScenarios = new Set(["analysis-patterns", "analysis-patterns-mobile", "analysis-patterns-macbook-air-15"]);
const visualKitNavigationScenarios = new Set(["visual-kit-navigation-selection-macbook-air-15", "visual-kit-navigation-selection-1366x641"]);
const desktopShellConsumerScenarios = new Set(["shell-signature", "rail-collapsed"]);
const mainNavSelectionScenarios = new Set([...analysisNaturalFlowScenarios, "analysis-year-macbook-air-15", "analysis-year-1366x641", ...visualKitNavigationScenarios]);
const analysisRailSelectionScenarios = new Set([...mainNavSelectionScenarios, "visual-kit-analysis-tabs-macbook-air-15", "visual-kit-analysis-tabs-1366x641"]);
const fieldValidationScenarios = new Set([
  "account-validation-mobile",
  "card-validation-mobile",
  "goal-validation-mobile",
  "transfer-validation-desktop",
  "payment-validation-mobile",
  "contribution-validation-desktop",
  "source-validation-mobile",
  "category-validation-mobile",
  "profile-validation-desktop"
]);

/* Una iteración que se cae no tumba el gate entero: queda en el informe como
   fallo con su error, y las demás se miden igual. Antes el primer selector
   viejo abortaba todo y el informe no decía nada del resto. */
async function runIteration(options) {
  const before = new Set(browser.contexts());
  try {
    await runIterationInner(options);
  } catch (error) {
    for (const context of browser.contexts()) if (!before.has(context)) await context.close().catch(() => {});
    results.push({ id: options.id, name: options.name, viewport: `${options.viewport.width}x${options.viewport.height}`, crashed: String(error?.message ?? error).split("\n")[0].slice(0, 240), runtimeErrors: [] });
  }
}

async function runIterationInner({ id, name, viewport, route = "overview", query = "", action, reducedMotion = false, fullPage = false, demo = true, darkMode = false }) {
  const reportName = name
    .replaceAll("mobile", "desktop-compact-height")
    .replaceAll("tablet", "desktop-compact-height")
    .replace("visual-kit-expense-search-compact", "visual-kit-expense-search-desktop-compact-height");
  if (onlyScenario && name !== onlyScenario && reportName !== onlyScenario) return;
  viewport = viewport.width === MACBOOK_AIR_15.width ? MACBOOK_AIR_15 : DESKTOP_COMPACT_HEIGHT;
  const context = await browser.newContext({ viewport, reducedMotion: reducedMotion ? "reduce" : "no-preference", acceptDownloads: true });
  await sembrarSesion(context);
  const page = await context.newPage();
  const runtimeErrors = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (message) => message.type() === "error" && runtimeErrors.push(message.text()));

  if (demo) {
    await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Cargar demo completa/ }).click();
    await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  }
  if (darkMode) {
    /* La pestaña se nombra: Ajustes abre en Cuenta desde ADR-0010 y el
       interruptor del tema vive en Apariencia. */
    await page.goto(`${baseUrl}/#settings/apariencia`, { waitUntil: "networkidle" });
    const themeToggle = page.getByRole("switch", { name: "Activar tema oscuro" });
    if (await themeToggle.getAttribute("aria-checked") !== "true") await themeToggle.click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  }
  const url = `${baseUrl}/${query}#${route}`;
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(reducedMotion ? 40 : 260);
  if (action) await action(page);
  if (fieldValidationScenarios.has(name)) {
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-invalid") === "true");
  }
  if (datePickerScenarios.has(name)) {
    await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "gridcell");
  }
  if (selectOverlayScenarios.has(name)) {
    await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "option");
  }
  if (monthPickerScenarios.has(name)) {
    await page.waitForFunction(() => document.activeElement?.classList.contains("month-cell"));
  }
  if (emojiPickerScenarios.has(name)) {
    await page.waitForFunction(() => document.activeElement?.classList.contains("emoji-cell"));
  }
  if (categoryPickerScenarios.has(name)) {
    await page.waitForFunction(() => document.activeElement?.getAttribute("role") === "radio");
  }
  if (donutScenarios.has(name)) {
    await page.locator(".recharts-pie-sector path").first().waitFor({ state: "visible", timeout: 650 });
  }

  const metrics = await page.evaluate(() => {
    const visible = (node) => {
      const style = getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
    };
    const clippedInteractive = [...document.querySelectorAll("button, a[href], input, textarea, [role='tab'], [role='switch']")]
      .filter(visible)
      .map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          name: node.getAttribute("aria-label") || node.textContent?.trim().replace(/\s+/g, " ").slice(0, 60) || node.tagName,
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom
        };
      })
      .filter((rect) => rect.left < -1 || rect.right > document.documentElement.clientWidth + 1);
    const bottomNav = document.querySelector(".bottom-nav");
    const bottomNavRect = bottomNav && getComputedStyle(bottomNav).display !== "none" ? bottomNav.getBoundingClientRect() : null;
    const activeControl = document.activeElement;
    const obscuredByBottomNav = bottomNavRect && activeControl?.matches?.("button, a[href], input, textarea, [role='tab'], [role='switch']") ? [activeControl]
      .filter((node) => !bottomNav.contains(node) && visible(node))
      .map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          name: node.getAttribute("aria-label") || node.textContent?.trim().replace(/\s+/g, " ").slice(0, 60) || node.tagName,
          top: rect.top,
          bottom: rect.bottom
        };
      })
      .filter((rect) => rect.bottom > bottomNavRect.top && rect.top < bottomNavRect.bottom && rect.top < document.documentElement.clientHeight && rect.bottom > 0) : [];
    const runningAnimations = document.getAnimations({ subtree: true }).filter((animation) => animation.playState === "running");
    const nonInstantAnimations = runningAnimations.filter((animation) => {
      const duration = animation.effect?.getComputedTiming().duration;
      return typeof duration === "number" && duration > 1;
    }).length;
    const internalHorizontalOverflows = [
      ".card-carousel",
      ".carousel-side",
      ".carousel-health",
      ".domain-panel",
      ".analysis-panel",
      ".lab-scroll",
      ".inline-category-form",
      ".category-edit-form",
      ".profile-rename"
    ].flatMap((selector) => [...document.querySelectorAll(selector)].map((node, index) => ({
      selector: `${selector}[${index}]`,
      clientWidth: node.clientWidth,
      scrollWidth: node.scrollWidth
    }))).filter((item) => item.scrollWidth > item.clientWidth + 1);
    const internalVerticalOverflows = [".financial-calendar-body", ".recent-section"].flatMap((selector) => [...document.querySelectorAll(selector)].map((node, index) => ({
      selector: `${selector}[${index}]`,
      clientHeight: node.clientHeight,
      scrollHeight: node.scrollHeight
    }))).filter((item) => item.scrollHeight > item.clientHeight + 1);
    const analysisScrollOwnership = (() => {
      const view = document.querySelector(".domain-view");
      const routeOwner = document.querySelector(".page-frame-body");
      if (!view || !routeOwner) return null;
      const nestedScrollOwners = [...view.querySelectorAll(".panel-body, .domain-rail")]
        .filter(visible)
        .filter((node) => ["auto", "scroll"].includes(getComputedStyle(node).overflowY))
        .map((node) => node.className);
      const patternBody = view.querySelector(".pattern-medium-body");
      const patternPanel = patternBody?.closest(".domain-panel");
      const patternLegendItems = patternBody ? [...patternBody.querySelectorAll(".donut-legend > li")] : [];
      const panelRect = patternPanel?.getBoundingClientRect();
      return {
        routeOverflowY: getComputedStyle(routeOwner).overflowY,
        routeClientHeight: routeOwner.clientHeight,
        routeScrollHeight: routeOwner.scrollHeight,
        nestedScrollOwners,
        patternLegendItems: patternLegendItems.length,
        patternLegendContained: !panelRect || patternLegendItems.every((item) => {
          const itemRect = item.getBoundingClientRect();
          return itemRect.top >= panelRect.top - 1 && itemRect.bottom <= panelRect.bottom + 1;
        })
      };
    })();
    const analysisPanelSymmetry = (() => {
      const differences = [];
      const compareSameRow = (nodes) => {
        const visibleNodes = nodes.filter(visible);
        const rows = new Map();
        visibleNodes.forEach((node) => {
          const rect = node.getBoundingClientRect();
          const row = Math.round(rect.top);
          rows.set(row, [...(rows.get(row) ?? []), rect.height]);
        });
        rows.forEach((heights) => {
          if (heights.length > 1) differences.push(Math.max(...heights) - Math.min(...heights));
        });
      };
      [...document.querySelectorAll(".analysis-health-grid")].filter(visible).forEach((grid) => compareSameRow([...grid.querySelectorAll(":scope > .domain-panel")]));
      const patternHour = document.querySelector(".analysis-patterns-instrument > .analysis-pattern-hours");
      const patternMedium = document.querySelector(".analysis-patterns-instrument > .domain-rail .analysis-pattern-medium");
      if (patternHour && patternMedium && visible(patternHour) && visible(patternMedium)) differences.push(Math.abs(patternHour.getBoundingClientRect().height - patternMedium.getBoundingClientRect().height));
      const planBudget = document.querySelector(".analysis-plan-workspace .analysis-budget-instrument");
      const planFixed = document.querySelector(".analysis-plan-workspace .analysis-fixed-instrument");
      if (planBudget && planFixed && visible(planBudget) && visible(planFixed)) differences.push(Math.abs(planBudget.getBoundingClientRect().height - planFixed.getBoundingClientRect().height));
      return differences.length ? { pairs: differences.length, maxDifference: Math.max(...differences) } : null;
    })();
    const viewportHeightOwnership = (() => {
      if (document.documentElement.dataset.textZoom === "high") return null;
      const shell = document.querySelector(".app-shell");
      const main = document.querySelector(".main-content");
      const routeOwner = document.querySelector(".page-frame-body");
      const root = document.getElementById("root");
      if (!shell || !main || !routeOwner || !root) return null;
      const shellRect = shell.getBoundingClientRect();
      const mainRect = main.getBoundingClientRect();
      const initialRouteScrollTop = routeOwner.scrollTop;
      routeOwner.scrollTop = routeOwner.scrollHeight > routeOwner.clientHeight ? 1 : 0;
      const routeCanScroll = routeOwner.scrollHeight <= routeOwner.clientHeight || routeOwner.scrollTop === 1;
      routeOwner.scrollTop = initialRouteScrollTop;
      return {
        viewportHeight: window.innerHeight,
        documentScrollHeight: document.documentElement.scrollHeight,
        documentOverflowY: getComputedStyle(document.documentElement).overflowY,
        bodyOverflowY: getComputedStyle(document.body).overflowY,
        rootOverflowY: getComputedStyle(root).overflowY,
        shellHeight: shellRect.height,
        shellBottom: shellRect.bottom,
        mainBottom: mainRect.bottom,
        routeOverflowY: getComputedStyle(routeOwner).overflowY,
        routeCanScroll,
        routeClientHeight: routeOwner.clientHeight,
        routeScrollHeight: routeOwner.scrollHeight
      };
    })();
    const negativeYAxisTicks = [...document.querySelectorAll(".recharts-yAxis .recharts-cartesian-axis-tick-value")]
      .map((node) => node.textContent?.trim() ?? "")
      .filter((value) => value.startsWith("-") || value.startsWith("−"));
    const overviewIntermediate = (() => {
      const grid = document.querySelector(".overview-grid");
      const main = document.querySelector(".overview-main");
      const stack = document.querySelector(".analysis-stack");
      const recent = document.querySelector(".recent-section");
      const budget = document.querySelector(".budget-pulse");
      if (!grid || !main || !stack || !recent || !budget) return null;
      const rect = (node) => {
        const bounds = node.getBoundingClientRect();
        return { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom, width: bounds.width, height: bounds.height };
      };
      return { grid: rect(grid), main: rect(main), stack: rect(stack), recent: rect(recent), budget: rect(budget) };
    })();
    const checkboxPair = (() => {
      const field = document.querySelector(".checkbox-field");
      const input = field?.querySelector("input");
      const label = field?.querySelector("span");
      if (!field || !input || !label) return null;
      const inputRect = input.getBoundingClientRect();
      const labelRect = label.getBoundingClientRect();
      return {
        display: getComputedStyle(field).display,
        inputCenter: (inputRect.top + inputRect.bottom) / 2,
        labelCenter: (labelRect.top + labelRect.bottom) / 2
      };
    })();
    const invalidFields = [...document.querySelectorAll('[aria-invalid="true"]')].filter(visible);
    const invalidFieldAssociations = invalidFields.map((field) => {
      const describedBy = field.getAttribute("aria-describedby");
      return { describedBy, messageExists: Boolean(describedBy && document.getElementById(describedBy)) };
    });
    const datePicker = (() => {
      const popover = document.querySelector(".datefield-pop");
      if (!popover || !visible(popover)) return null;
      const cells = [...popover.querySelectorAll('[role="gridcell"]')];
      return {
        cells: cells.length,
        tabStops: cells.filter((cell) => cell.getAttribute("tabindex") === "0").length,
        selected: cells.filter((cell) => cell.getAttribute("aria-selected") === "true").length,
        current: cells.filter((cell) => cell.getAttribute("aria-current") === "date").length,
        activeCell: document.activeElement?.getAttribute("role") === "gridcell"
      };
    })();
    const selectOverlay = (() => {
      const list = document.querySelector(".select-list");
      const dialog = document.querySelector(".dialog-backdrop");
      if (!list || !dialog || !visible(list)) return null;
      return {
        options: list.querySelectorAll('[role="option"]').length,
        activeOption: document.activeElement?.getAttribute("role") === "option",
        dialogLayer: Number.parseInt(getComputedStyle(dialog).zIndex, 10),
        pickerLayer: Number.parseInt(getComputedStyle(list).zIndex, 10)
      };
    })();
    const monthPicker = (() => {
      const popover = document.querySelector(".month-pop");
      if (!popover || !visible(popover)) return null;
      const cells = [...popover.querySelectorAll('.month-cell[role="gridcell"]')];
      return {
        cells: cells.length,
        tabStops: cells.filter((cell) => cell.getAttribute("tabindex") === "0").length,
        selected: cells.filter((cell) => cell.getAttribute("aria-selected") === "true").length,
        current: cells.filter((cell) => cell.getAttribute("aria-current") === "date").length,
        activeCell: document.activeElement?.classList.contains("month-cell")
      };
    })();
    const chartTooltip = (() => {
      const tooltip = document.querySelector(".chart-tt");
      if (!tooltip || !visible(tooltip)) return null;
      const rect = tooltip.getBoundingClientRect();
      const values = [...tooltip.querySelectorAll(".chart-tt-row")].map((row) => row.textContent?.trim() ?? "");
      const chartLayer = document.querySelector(".donut-wrap > .recharts-responsive-container");
      const centerTotal = document.querySelector(".donut-total");
      return {
        rows: values.length,
        exactValues: values.every((value) => /\d[.,]\d{2}/.test(value)),
        contained: rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1 && rect.top >= -1 && rect.bottom <= document.documentElement.clientHeight + 1,
        aboveCenter: Boolean(chartLayer && centerTotal && Number.parseInt(getComputedStyle(chartLayer).zIndex, 10) > Number.parseInt(getComputedStyle(centerTotal).zIndex, 10)),
        centerHidden: Boolean(centerTotal && Number.parseFloat(getComputedStyle(centerTotal).opacity) === 0),
        values
      };
    })();
    const modalShortcut = (() => {
      const dialog = document.querySelector(".movement-dialog");
      if (!dialog || !visible(dialog)) return null;
      return {
        movementDialog: true,
        commandPanels: document.querySelectorAll(".cmdk-content").length,
        activeInsideDialog: Boolean(dialog?.contains(document.activeElement))
      };
    })();
    const commandPalette = (() => {
      const content = document.querySelector(".cmdk-content");
      const overlay = document.querySelector(".cmdk-overlay");
      if (!content || !overlay || !visible(content)) return null;
      const rect = content.getBoundingClientRect();
      const list = content.querySelector(".cmdk-list");
      const footer = content.querySelector(".cmdk-foot");
      return {
        contained: rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1 && rect.top >= -1 && rect.bottom <= document.documentElement.clientHeight + 1,
        inputFocused: document.activeElement?.classList.contains("cmdk-input"),
        selectedItems: content.querySelectorAll('.cmdk-item[data-selected="true"]').length,
        listContained: Boolean(list && list.scrollWidth <= list.clientWidth + 1),
        footerContained: Boolean(footer && footer.scrollWidth <= footer.clientWidth + 1),
        overlayLayer: Number.parseInt(getComputedStyle(overlay).zIndex, 10),
        panelLayer: Number.parseInt(getComputedStyle(content).zIndex, 10)
      };
    })();
    const emojiPicker = (() => {
      const popover = document.querySelector(".emoji-pop");
      if (!popover || !visible(popover)) return null;
      const rect = popover.getBoundingClientRect();
      const tabs = [...popover.querySelectorAll('[role="tab"]')];
      const cells = [...popover.querySelectorAll('[role="gridcell"]')];
      return {
        contained: rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1 && rect.top >= -1 && rect.bottom <= document.documentElement.clientHeight + 1,
        tabs: tabs.length,
        tabStops: tabs.filter((tab) => tab.getAttribute("tabindex") === "0").length,
        selectedTabs: tabs.filter((tab) => tab.getAttribute("aria-selected") === "true").length,
        cells: cells.length,
        cellTabStops: cells.filter((cell) => cell.getAttribute("tabindex") === "0").length,
        selectedCells: cells.filter((cell) => cell.getAttribute("aria-selected") === "true").length,
        activeCell: document.activeElement?.classList.contains("emoji-cell")
      };
    })();
    const timePicker = (() => {
      const field = document.querySelector('.timefield[role="group"]');
      if (!field || !visible(field)) return null;
      const clear = field.querySelector(".timefield-clear");
      const triggers = [...field.querySelectorAll(".select-button")];
      return {
        groupLabel: field.getAttribute("aria-label"),
        values: triggers.map((trigger) => trigger.textContent?.trim() ?? ""),
        clearVisible: Boolean(clear && visible(clear)),
        clearEnabled: Boolean(clear && !clear.hasAttribute("disabled")),
        clearLabel: clear?.getAttribute("aria-label") ?? ""
      };
    })();
    const categoryPicker = (() => {
      const group = document.querySelector('.category-grid[role="radiogroup"]');
      if (!group || !visible(group)) return null;
      const radios = [...group.querySelectorAll('[role="radio"]')];
      const labelId = group.getAttribute("aria-labelledby");
      return {
        radios: radios.length,
        tabStops: radios.filter((radio) => radio.getAttribute("tabindex") === "0").length,
        checked: radios.filter((radio) => radio.getAttribute("aria-checked") === "true").length,
        selectedClasses: radios.filter((radio) => radio.classList.contains("selected")).length,
        activeRadio: document.activeElement?.getAttribute("role") === "radio",
        groupLabel: labelId ? document.getElementById(labelId)?.textContent?.trim() ?? "" : ""
      };
    })();
    const movementSegments = (() => {
      const movement = document.querySelector('.movement-switch[role="radiogroup"]');
      const behavior = document.querySelector('.behavior-options[role="radiogroup"]');
      if (!movement || !behavior || !visible(movement) || !visible(behavior)) return null;
      const summary = (group) => {
        const radios = [...group.querySelectorAll('[role="radio"]')];
        return {
          radios: radios.length,
          tabStops: radios.filter((radio) => radio.getAttribute("tabindex") === "0").length,
          checked: radios.filter((radio) => radio.getAttribute("aria-checked") === "true").length
        };
      };
      return {
        movement: summary(movement),
        behavior: summary(behavior),
        movementLabel: movement.getAttribute("aria-label"),
        behaviorLabelledBy: Boolean(behavior.getAttribute("aria-labelledby")),
        activeBehavior: Boolean(document.activeElement?.closest?.(".behavior-options"))
      };
    })();
    const analysisHorizon = (() => {
      const group = document.querySelector('.trend-range[role="radiogroup"]');
      if (!group || !visible(group)) return null;
      const radios = [...group.querySelectorAll('[role="radio"]')];
      const checked = radios.find((radio) => radio.getAttribute("aria-checked") === "true");
      const detail = document.querySelector('.trend-detail-rows[role="table"]');
      const insights = [...document.querySelectorAll(".trend-insights article > span")];
      const cumulative = document.querySelector('.domain-rail .chart[data-chart-curve="smooth"]');
      return {
        radios: radios.length,
        tabStops: radios.filter((radio) => radio.getAttribute("tabindex") === "0").length,
        checked: radios.filter((radio) => radio.getAttribute("aria-checked") === "true").length,
        activeRadio: document.activeElement?.closest?.(".trend-range") === group,
        selectedLabel: checked?.getAttribute("aria-label") ?? "",
        detailRows: document.querySelectorAll(".trend-detail-row").length,
        detailLabel: detail?.getAttribute("aria-label") ?? "",
        insightLabels: insights.map((node) => node.textContent?.trim() ?? ""),
        cumulativeCaption: cumulative?.querySelector(".sr-only table caption")?.textContent?.trim() ?? ""
      };
    })();
    const chartSeries = (() => {
      const seriesControls = [...document.querySelectorAll('.chart-series-controls[role="group"]')];
      const controls = seriesControls.find((candidate) => candidate.contains(document.activeElement)) ?? seriesControls[0];
      if (!controls || !visible(controls)) return null;
      const buttons = [...controls.querySelectorAll("button")];
      const figure = controls.closest("figure");
      const lines = figure ? [...figure.querySelectorAll(".recharts-line-curve")].filter(visible) : [];
      return {
        groupLabel: controls.getAttribute("aria-label"),
        buttons: buttons.length,
        pressed: buttons.filter((button) => button.getAttribute("aria-pressed") === "true").length,
        disabled: buttons.filter((button) => button.hasAttribute("disabled")).length,
        activeToggle: controls.contains(document.activeElement),
        activeLabel: document.activeElement?.getAttribute("aria-label") ?? "",
        visibleLines: lines.length,
        exactTableColumns: figure?.querySelectorAll(".sr-only table thead th").length ?? 0
      };
    })();
    const carousel = (() => {
      const region = document.querySelector('.card-carousel[aria-roledescription="carrusel"]');
      if (!region || !visible(region)) return null;
      const slides = [...region.querySelectorAll('.carousel-card[role="group"]')];
      const activeSlide = slides.find((slide) => slide.getAttribute("aria-hidden") === "false");
      const controls = region.querySelector('.carousel-stack[role="group"]');
      const titleId = region.getAttribute("aria-labelledby");
      return {
        regionLabel: titleId ? document.getElementById(titleId)?.textContent?.trim() ?? "" : "",
        slides: slides.length,
        visibleSlides: slides.filter((slide) => slide.getAttribute("aria-hidden") === "false").length,
        activeSlideLabel: activeSlide?.getAttribute("aria-label") ?? "",
        activeSlideRoleDescription: activeSlide?.getAttribute("aria-roledescription") ?? "",
        statusText: region.querySelector('.carousel-count[role="status"] .sr-only')?.textContent?.trim() ?? "",
        controls: controls?.querySelectorAll("button").length ?? 0,
        disabledControls: controls?.querySelectorAll("button:disabled").length ?? 0,
        activeInControls: Boolean(controls?.contains(document.activeElement)),
        activeControlLabel: document.activeElement?.getAttribute("aria-label") ?? ""
      };
    })();
    const donutInspect = (() => {
      const legend = document.querySelector(".donut-legend");
      if (!legend || !visible(legend)) return null;
      const buttons = [...legend.querySelectorAll(".donut-legend-button")];
      const figure = legend.closest("figure");
      const sectors = figure ? [...figure.querySelectorAll(".donut-sector")] : [];
      const center = figure?.querySelector(".donut-total");
      return {
        legendLabel: legend.getAttribute("aria-label") ?? "",
        buttons: buttons.length,
        pressed: buttons.filter((button) => button.getAttribute("aria-pressed") === "true").length,
        activeButton: legend.contains(document.activeElement),
        activeLabel: document.activeElement?.getAttribute("aria-label") ?? "",
        sectors: sectors.length,
        emphasized: sectors.filter((sector) => Number.parseFloat(getComputedStyle(sector).opacity) > 0.9).length,
        dimmed: sectors.filter((sector) => Number.parseFloat(getComputedStyle(sector).opacity) < 0.5).length,
        centerLabel: center?.querySelector("span")?.textContent?.trim() ?? "",
        centerValue: center?.querySelector("strong")?.textContent?.trim() ?? "",
        centerPercent: center?.querySelector("small")?.textContent?.trim() ?? "",
        exactTableRows: figure?.querySelectorAll(".sr-only table tbody tr").length ?? 0
      };
    })();
    const progressTracks = (() => {
      const specimen = document.querySelector(".progress-specimens");
      if (!specimen || !visible(specimen)) return null;
      return [...specimen.querySelectorAll('[role="progressbar"]')].map((track) => {
        const fill = track.querySelector("span");
        return {
          label: track.getAttribute("aria-label") ?? "",
          now: Number(track.getAttribute("aria-valuenow")),
          valueText: track.getAttribute("aria-valuetext") ?? "",
          over: track.dataset.over === "true",
          trackWidth: track.getBoundingClientRect().width,
          fillWidth: fill?.getBoundingClientRect().width ?? -1
        };
      });
    })();
    const guidanceCalculation = (() => {
      const items = [...document.querySelectorAll(".guidance-calc")];
      if (!items.length || !visible(items[0])) return null;
      const open = items.filter((item) => item.hasAttribute("open"));
      const summary = items[0].querySelector("summary");
      return {
        items: items.length,
        open: open.length,
        activeSummary: summary === document.activeElement,
        summaryHeight: summary?.getBoundingClientRect().height ?? 0,
        label: summary?.getAttribute("aria-label") ?? "",
        formula: items[0].querySelector(".guidance-formula")?.textContent?.trim() ?? ""
      };
    })();
    const fixedAudit = (() => {
      const audit = document.querySelector(".fixed-audit");
      if (!audit || !visible(audit)) return null;
      const rows = [...audit.querySelectorAll(".fixed-row")];
      const progress = [...audit.querySelectorAll('.fixed-row [role="progressbar"]')];
      const summary = audit.querySelector(".fixed-total");
      return {
        rows: rows.length,
        progress: progress.length,
        shares: progress.map((track) => Number(track.getAttribute("aria-valuenow"))),
        named: progress.filter((track) => track.getAttribute("aria-label")?.startsWith("Peso de ")).length,
        summaryLabel: summary?.getAttribute("aria-label") ?? "",
        monthly: summary?.children[0]?.querySelector("strong")?.textContent?.trim() ?? "",
        annual: summary?.children[1]?.querySelector("strong")?.textContent?.trim() ?? ""
      };
    })();
    const savingsSummary = (() => {
      const summary = document.querySelector(".goal-portfolio-summary");
      if (!summary || !visible(summary)) return null;
      const items = [...summary.querySelectorAll(".goal-summary-item")];
      const rows = [...document.querySelectorAll(".goal-row")];
      const monthly = items[0];
      const nearest = items[1];
      const advanced = items[2];
      return {
        label: summary.getAttribute("aria-label") ?? "",
        items: items.length,
        labels: items.map((item) => item.querySelector("dt")?.textContent?.trim() ?? ""),
        monthly: monthly?.querySelector("dd strong")?.textContent?.trim() ?? "",
        monthlyDetail: monthly?.querySelector("dd span")?.textContent?.trim() ?? "",
        nearestDate: nearest?.querySelector("time")?.getAttribute("datetime") ?? "",
        nearestName: nearest?.querySelector("dd span")?.textContent?.trim() ?? "",
        advancedName: advanced?.querySelector("dd strong")?.textContent?.trim() ?? "",
        advancedPercent: advanced?.querySelector("dd span")?.textContent?.trim() ?? "",
        followsRows: !rows.length || summary.getBoundingClientRect().top >= rows.at(-1).getBoundingClientRect().bottom - 1
      };
    })();
    const accountLiquidity = (() => {
      const summary = document.querySelector(".account-liquidity-summary");
      if (!summary || !visible(summary)) return null;
      const items = [...summary.querySelectorAll(".account-liquidity-item")];
      const tracks = [...summary.querySelectorAll('[role="progressbar"]')];
      const rows = [...document.querySelectorAll(".accounts-panel .category-plan-row")];
      return {
        label: summary.getAttribute("aria-label") ?? "",
        items: items.length,
        currencies: items.map((item) => item.querySelector("dt strong")?.textContent?.trim() ?? ""),
        tracks: tracks.length,
        names: tracks.map((track) => track.getAttribute("aria-label") ?? ""),
        valueTexts: tracks.map((track) => track.getAttribute("aria-valuetext") ?? ""),
        availableValues: items.map((item) => item.querySelector(".account-liquidity-values > span:first-child strong")?.textContent?.trim() ?? ""),
        balanceValues: items.map((item) => item.querySelector(".account-liquidity-values > span:last-child strong")?.textContent?.trim() ?? ""),
        committedDetails: items.map((item) => item.querySelector(".account-liquidity-detail > span:last-child")?.textContent?.trim() ?? ""),
        followsRows: !rows.length || summary.getBoundingClientRect().top >= rows.at(-1).getBoundingClientRect().bottom - 1
      };
    })();
    const monthlyJourney = (() => {
      const summary = document.querySelector('.trend-insights[aria-label="Recorrido financiero del mes"]');
      const stepChart = document.querySelector('.analysis-trend-main .chart[data-chart-curve="step"]');
      const detail = document.querySelector('[role="table"][aria-label="Ingresos, gastos y saldo líquido por día"]');
      if (!summary || !stepChart || !detail || !visible(summary) || !visible(stepChart) || !visible(detail)) return null;
      const insightItems = [...summary.querySelectorAll("article")];
      const exactTable = stepChart.querySelector(".sr-only table");
      return {
        selectedHorizon: document.querySelector('.trend-range [role="radio"][aria-checked="true"]')?.getAttribute("aria-label") ?? "",
        summaryLabel: summary.getAttribute("aria-label") ?? "",
        insights: insightItems.length,
        insightLabels: insightItems.map((item) => item.querySelector("span")?.textContent?.trim() ?? ""),
        insightValues: insightItems.map((item) => item.querySelector("strong")?.textContent?.trim() ?? ""),
        openingDetail: insightItems[0]?.querySelector("small")?.textContent?.trim() ?? "",
        curve: stepChart.getAttribute("data-chart-curve") ?? "",
        chartDescription: stepChart.querySelector(":scope > .sr-only")?.textContent?.trim() ?? "",
        exactCaption: exactTable?.querySelector("caption")?.textContent?.trim() ?? "",
        exactRows: exactTable?.querySelectorAll("tbody tr").length ?? 0,
        detailLabel: detail.getAttribute("aria-label") ?? "",
        detailHeaders: [...detail.querySelectorAll('[role="columnheader"]')].map((header) => header.textContent?.trim() ?? ""),
        detailRows: detail.querySelectorAll('[role="row"]').length
      };
    })();
    const visualKitCatalog = (() => {
      const catalog = document.querySelector(".kit-catalog");
      if (!catalog || !visible(catalog)) return null;
      const lab = document.querySelector(".lab");
      const entries = [...catalog.querySelectorAll(".kit-catalog-entry")];
      const specimenLinks = [...catalog.querySelectorAll(".kit-catalog-specimen")];
      const liveLinks = [...catalog.querySelectorAll(".kit-catalog-live")];
      const specimenTargets = specimenLinks.map((entry) => entry.getAttribute("href") ?? "");
      const liveTargets = liveLinks.map((entry) => entry.getAttribute("href") ?? "");
      return {
        identityVersion: lab?.getAttribute("data-identity-version") ?? "",
        headerVersionText: document.querySelector(".lab-title span")?.textContent?.trim() ?? "",
        entries: entries.length,
        groups: catalog.querySelectorAll(".kit-catalog-group").length,
        searchNamed: catalog.querySelector('input[type="search"]')?.closest("label")?.textContent?.includes("Buscar en el Kit") ?? false,
        specimenLinks: specimenLinks.length,
        uniqueTargets: new Set(specimenTargets).size,
        allTargetsExist: specimenTargets.every((target) => {
          const specimenId = target.match(/^#lab\/(kit-[a-z-]+)$/)?.[1];
          return Boolean(specimenId && document.getElementById(specimenId));
        }),
        liveLinks: liveLinks.length,
        liveTargetsValid: liveTargets.every((target) => /^#(?:inicio\/(?:tarjetas|calendario)|ingresos(?:\/categorias)?|gastos(?:\/(?:categorias|presupuesto))?|cuentas|credito|metas|settings|analisis\/(?:indicadores|tendencias|ingresos-margen|plan|patrones-gasto|actividad-compras|ritmo-fechas|credito-metas|reportes))$/.test(target)),
        liveLinksNamed: liveLinks.every((link) => link.getAttribute("aria-label")?.startsWith("Abrir "))
      };
    })();
    const visualKitIcons = (() => {
      const grid = document.querySelector(".kit-icon-grid");
      if (!grid || !visible(grid)) return null;
      const specimens = [...grid.querySelectorAll(".kit-icon-specimen")];
      return {
        specimens: specimens.length,
        uniqueLabels: new Set(specimens.map((item) => item.querySelector("strong")?.textContent?.trim())).size,
        hiddenGlyphs: specimens.filter((item) => item.querySelector("svg")?.getAttribute("aria-hidden") === "true").length,
        contained: grid.scrollWidth <= grid.clientWidth + 1
      };
    })();
    const visualKitProductPrimitives = (() => {
      const family = document.querySelector("#kit-product-primitives");
      if (!family || !visible(family)) return null;
      const loading = family.querySelector('.loading-layout[role="status"][aria-busy="true"]');
      return {
        pageIntros: family.querySelectorAll(".page-intro").length,
        sectionHeadings: family.querySelectorAll(".section-heading").length,
        metrics: family.querySelectorAll(".metric").length,
        settingsRows: family.querySelectorAll(".setting-row").length,
        toggles: family.querySelectorAll('.toggle[role="switch"]').length,
        loadingStates: loading ? 1 : 0,
        namedLoading: Boolean(loading?.getAttribute("aria-label")),
        contained: family.scrollWidth <= family.clientWidth + 1
      };
    })();
    const analysisRailSelection = (() => {
      const hash = window.location.hash;
      const scope = hash.includes("kit-navigation")
        ? document.querySelector("#kit-navigation")
        : hash.includes("kit-temporal")
          ? document.querySelector("#kit-temporal")
          : document.querySelector(".app-shell");
      const rail = scope?.querySelector(".nav-subtabs");
      const active = rail?.querySelector(".nav-subtab.current");
      if (!rail || !active || !visible(rail) || !visible(active)) return null;
      const generated = (value) => Boolean(value && !["none", "normal", '""'].includes(value));
      const activeBackground = getComputedStyle(active).backgroundColor;
      const railStyle = getComputedStyle(rail);
      const parent = scope?.querySelector(".sidebar nav a.current.parent");
      const parentBackground = parent ? getComputedStyle(parent).backgroundImage !== "none" || !["transparent", "rgba(0, 0, 0, 0)"].includes(getComputedStyle(parent).backgroundColor) : false;
      return {
        tabs: rail.querySelectorAll(".nav-subtab").length,
        active: rail.querySelectorAll(".nav-subtab.current").length,
        hasConnector: generated(getComputedStyle(rail, "::before").content),
        hasStructuralLine: Number.parseFloat(railStyle.borderInlineStartWidth) > 0 && railStyle.borderInlineStartStyle !== "none",
        hasActiveMarker: generated(getComputedStyle(active, "::before").content),
        shaded: !["transparent", "rgba(0, 0, 0, 0)"].includes(activeBackground),
        parents: parent ? 1 : 0,
        hasParentMarker: parent ? generated(getComputedStyle(parent, "::after").content) : false,
        parentShaded: parentBackground,
        contained: rail.scrollWidth <= rail.clientWidth + 1
      };
    })();
    const desktopShellStructure = (() => {
      const rails = [...document.querySelectorAll(".desktop-rail")].filter(visible);
      if (!rails.length) return null;
      const navLinks = rails.flatMap((rail) => [...rail.querySelectorAll(':scope > nav[aria-label="Navegación principal"] > .nav-item > a, :scope > .sidebar-foot .sidebar-settings-nav > .nav-item > a')]);
      const tabs = rails.flatMap((rail) => [...rail.querySelectorAll('.nav-subtabs > [role="tab"]')]);
      const toolbars = [...document.querySelectorAll(".page-frame-toolbar")];
      const railRect = rails[0].getBoundingClientRect();
      const foot = rails[0].querySelector(":scope > .sidebar-foot");
      const footRect = foot?.getBoundingClientRect();
      return {
        rails: rails.length,
        navLinks: navLinks.length,
        uniqueLabels: new Set(navLinks.map((link) => link.textContent?.trim())).size,
        currentPages: navLinks.filter((link) => link.getAttribute("aria-current") === "page").length,
        activeParents: navLinks.filter((link) => link.classList.contains("parent") && link.classList.contains("current")).length,
        tabs: tabs.length,
        selectedTabs: tabs.filter((tab) => tab.getAttribute("aria-selected") === "true").length,
        toggles: rails.reduce((sum, rail) => sum + rail.querySelectorAll(":scope > .sidebar-head > .rail-toggle").length, 0),
        addActions: rails.reduce((sum, rail) => sum + rail.querySelectorAll(":scope > .sidebar-foot > .sidebar-add").length, 0),
        profiles: rails.reduce((sum, rail) => sum + rail.querySelectorAll(":scope > .sidebar-foot > .sidebar-profile").length, 0),
        searchActions: rails.reduce((sum, rail) => sum + rail.querySelectorAll(':scope > .sidebar-foot .icon-button[aria-label="Buscar movimientos"]').length, 0),
        toolbars: toolbars.length,
        previewToolbars: toolbars.filter((toolbar) => toolbar.classList.contains("kit-toolbar-preview") && visible(toolbar)).length,
        namedToolbars: toolbars.filter((toolbar) => Boolean(toolbar.getAttribute("aria-label"))).length,
        railWidth: railRect.width,
        collapsed: Boolean(document.querySelector(".rail-collapsed")),
        footerContained: !footRect || (footRect.top >= railRect.top - 1 && footRect.bottom <= railRect.bottom + 1),
        tabIcons: tabs.reduce((sum, tab) => sum + tab.querySelectorAll("svg").length, 0),
        contained: rails.every((rail) => rail.scrollWidth <= rail.clientWidth + 1)
      };
    })();
    const visualKitFeedback = (() => {
      const family = document.querySelector("#kit-feedback");
      if (!family || !visible(family)) return null;
      const toast = family.querySelector('.toast[role="status"]');
      const banners = [...family.querySelectorAll(".status-banner")];
      return {
        toasts: toast ? 1 : 0,
        toastActions: toast?.querySelectorAll(".toast-action").length ?? 0,
        namedToastClose: Boolean(toast?.querySelector('button[aria-label="Cerrar notificación"]')),
        banners: banners.length,
        alerts: banners.filter((banner) => banner.getAttribute("role") === "alert").length,
        statuses: banners.filter((banner) => banner.getAttribute("role") === "status").length,
        chartLoading: family.querySelectorAll('.chart-loading[role="status"][aria-live="polite"]').length,
        contained: family.scrollWidth <= family.clientWidth + 1
      };
    })();
    const feedbackConsumer = (() => {
      const banners = [...document.querySelectorAll(".main-content > .status-banner")].filter(visible);
      const toasts = [...document.querySelectorAll('.app-shell > .toast[role="status"]')].filter(visible);
      return {
        banners: banners.length,
        alerts: banners.filter((banner) => banner.getAttribute("role") === "alert").length,
        bannerActions: banners.filter((banner) => banner.querySelector("button")).length,
        toasts: toasts.length,
        namedToastCloses: toasts.filter((toast) => toast.querySelector('button[aria-label="Cerrar notificación"]')).length
      };
    })();
    const financialCalendarStructure = (() => {
      const instruments = [...document.querySelectorAll(".financial-calendar-instrument")].filter(visible);
      if (!instruments.length) return null;
      const instrument = instruments[0];
      const rect = instrument.getBoundingClientRect();
      const homeTabs = [...document.querySelectorAll('[role="tab"]')].filter((tab) => ["Tarjetas", "Calendario"].includes(tab.textContent?.trim() ?? ""));
      return {
        instruments: instruments.length,
        directHeadings: [...instrument.children].filter((child) => child.classList.contains("panel-head")).length,
        grids: instrument.querySelectorAll('[role="grid"][aria-label="Días clave del mes"]').length,
        cells: instrument.querySelectorAll('[role="gridcell"]').length,
        interactiveDays: instrument.querySelectorAll('button[role="gridcell"]').length,
        legends: instrument.querySelectorAll(".ov-cal-legend li").length,
        summaries: instrument.querySelectorAll(".ov-cal-summary").length,
        inspectors: instrument.querySelectorAll(".ov-cal-inspector").length,
        selectedDays: instrument.querySelectorAll('.ov-cal-day[aria-selected="true"]').length,
        valueDays: instrument.querySelectorAll(".ov-cal-values").length,
        dailyTotals: instrument.querySelectorAll(".ov-cal-day-totals > div").length,
        emptyRows: instrument.querySelectorAll(".ov-cal-ledger .is-empty").length,
        expanded: instrument.querySelectorAll(".ov-calendar.is-expanded").length,
        homeTabs: homeTabs.length,
        selectedHomeTabs: homeTabs.filter((tab) => tab.getAttribute("aria-selected") === "true").length,
        route: window.location.hash,
        contained: instrument.scrollWidth <= instrument.clientWidth + 1 && rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1
      };
    })();
    const overviewInstrumentStructure = (() => {
      const scope = window.location.hash === "#lab/kit-overview" ? document.querySelector("#kit-overview") : document.querySelector(".home-view");
      if (!scope) return null;
      const budgetInstruments = [...scope.querySelectorAll('.budget-pulse[aria-label="Consumo del mes"]')].filter(visible);
      const recentInstruments = [...scope.querySelectorAll('.recent-section[aria-label="Actividad reciente"]')].filter(visible);
      if (!budgetInstruments.length && !recentInstruments.length) return null;
      const surfaces = [...budgetInstruments, ...recentInstruments];
      return {
        budgets: budgetInstruments.length,
        recent: recentInstruments.length,
        directHeadings: surfaces.filter((surface) => [...surface.children].some((child) => child.classList.contains("section-heading"))).length,
        budgetRows: budgetInstruments.reduce((sum, instrument) => sum + instrument.querySelectorAll(".budget-item").length, 0),
        progressTracks: budgetInstruments.reduce((sum, instrument) => sum + instrument.querySelectorAll('[role="progressbar"]').length, 0),
        transactions: recentInstruments.reduce((sum, instrument) => sum + instrument.querySelectorAll(".transaction-row").length, 0),
        expenseActions: recentInstruments.reduce((sum, instrument) => sum + [...instrument.querySelectorAll("button")].filter((button) => button.textContent?.trim() === "Ver gastos").length, 0),
        contained: surfaces.every((surface) => surface.scrollWidth <= surface.clientWidth + 1)
      };
    })();
    const domainPanelStructure = (() => {
      const scope = window.location.hash === "#lab/kit-analysis" ? document.querySelector("#kit-analysis") : document;
      const panels = [...scope.querySelectorAll(".domain-panel")].filter(visible);
      const headings = [...scope.querySelectorAll(".panel-head")].filter(visible);
      if (!panels.length) return null;
      return {
        panels: panels.length,
        headings: headings.length,
        directHeadings: panels.filter((panel) => [...panel.children].some((child) => child.classList.contains("panel-head"))).length,
        orphanHeadings: headings.filter((heading) => !heading.parentElement?.classList.contains("domain-panel")).length,
        contained: panels.every((panel) => panel.scrollWidth <= panel.clientWidth + 1)
      };
    })();
    const analysisPrimitiveStructure = (() => {
      const scope = window.location.hash === "#lab/kit-analysis" ? document.querySelector("#kit-analysis") : document;
      if (!scope) return null;
      const bands = [...scope.querySelectorAll(".trend-insights")].filter(visible);
      const tables = [...scope.querySelectorAll('.trend-detail-rows[role="table"]')].filter(visible);
      if (!bands.length && !tables.length) return null;
      return {
        bands: bands.length,
        insightItems: bands.reduce((sum, band) => sum + band.querySelectorAll(":scope > article").length, 0),
        tables: tables.length,
        headers: tables.reduce((sum, table) => sum + table.querySelectorAll('[role="columnheader"]').length, 0),
        rows: tables.reduce((sum, table) => sum + table.querySelectorAll('[role="row"]').length, 0),
        contained: [...bands, ...tables].every((node) => node.scrollWidth <= node.clientWidth + 1)
      };
    })();
    const analysisReportPreviewStructure = (() => {
      const previews = [...document.querySelectorAll(".analysis-report-preview")].filter(visible);
      if (!previews.length) return null;
      const tables = previews.map((preview) => preview.querySelector("table.report-table")).filter(Boolean);
      return {
        previews: previews.length,
        notes: previews.filter((preview) => {
          const note = preview.querySelector('.report-scope[role="note"]');
          return note ? visible(note) : false;
        }).length,
        tables: tables.length,
        headers: tables.reduce((sum, table) => sum + table.querySelectorAll("thead th").length, 0),
        rows: tables.reduce((sum, table) => sum + table.querySelectorAll("tbody tr").length, 0),
        captions: tables.map((table) => table.querySelector("caption")?.textContent?.trim() ?? ""),
        contained: previews.every((preview) => {
          const rect = preview.getBoundingClientRect();
          return rect.left >= -1 && rect.right <= document.documentElement.clientWidth + 1;
        })
      };
    })();
    const analysisReportInstrumentStructure = (() => {
      const instruments = [...document.querySelectorAll(".analysis-report-instrument")].filter(visible);
      const workspaces = [...document.querySelectorAll(".analysis-report-workspace")].filter(visible);
      const kpiBands = workspaces.flatMap((workspace) => [...workspace.querySelectorAll(":scope > .domain-kpis")]);
      if (!instruments.length) return null;
      return {
        workspaces: workspaces.length,
        kpiBands: kpiBands.length,
        kpis: kpiBands.reduce((sum, band) => sum + band.querySelectorAll(":scope > .kpi-tile").length, 0),
        instruments: instruments.length,
        headings: instruments.reduce((sum, instrument) => sum + instrument.querySelectorAll(":scope > .panel-head").length, 0),
        previews: instruments.reduce((sum, instrument) => sum + instrument.querySelectorAll(":scope > .analysis-report-preview").length, 0),
        exportButtons: instruments.reduce((sum, instrument) => sum + instrument.querySelectorAll(".report-download").length, 0),
        namedExportButtons: instruments.reduce((sum, instrument) => sum + [...instrument.querySelectorAll(".report-download")].filter((button) => button.textContent?.trim() === "Exportar CSV").length, 0),
        enabledExportButtons: instruments.reduce((sum, instrument) => sum + [...instrument.querySelectorAll(".report-download")].filter((button) => !button.disabled).length, 0),
        contained: [...workspaces, ...instruments].every((instrument) => instrument.scrollWidth <= instrument.clientWidth + 1)
      };
    })();
    const analysisPlanStructure = (() => {
      const workspaces = [...document.querySelectorAll(".analysis-plan-workspace")].filter(visible);
      const kpiBands = workspaces.flatMap((workspace) => [...workspace.querySelectorAll(":scope > .domain-kpis")]);
      const budgets = [...document.querySelectorAll(".analysis-budget-instrument")].filter(visible);
      const fixed = [...document.querySelectorAll(".analysis-fixed-instrument")].filter(visible);
      const commitmentPanels = [...document.querySelectorAll(".analysis-commitment-burden-panel")].filter(visible);
      const contained = [...workspaces, ...budgets, ...fixed, ...commitmentPanels].every((instrument) => {
        const frame = instrument.getBoundingClientRect();
        return frame.left >= -1 && frame.right <= window.innerWidth + 1 && instrument.scrollWidth <= instrument.clientWidth + 1;
      });
      return {
        workspaces: workspaces.length,
        kpiBands: kpiBands.length,
        kpis: kpiBands.reduce((sum, band) => sum + band.querySelectorAll(":scope > .kpi-tile").length, 0),
        budgetInstruments: budgets.length,
        fixedInstruments: fixed.length,
        budgetHeadings: budgets.reduce((sum, instrument) => sum + instrument.querySelectorAll(":scope > .panel-head").length, 0),
        fixedHeadings: fixed.reduce((sum, instrument) => sum + instrument.querySelectorAll(":scope > .panel-head").length, 0),
        budgetRows: budgets.reduce((sum, instrument) => sum + instrument.querySelectorAll(".budget-item").length, 0),
        fixedRows: fixed.reduce((sum, instrument) => sum + instrument.querySelectorAll(".fixed-row").length, 0),
        progressTracks: [...budgets, ...fixed].reduce((sum, instrument) => sum + instrument.querySelectorAll('[role="progressbar"]').length, 0),
        charts: budgets.reduce((sum, instrument) => sum + instrument.querySelectorAll(".chart").length, 0),
        summaries: fixed.reduce((sum, instrument) => sum + instrument.querySelectorAll(".fixed-total > div").length, 0),
        commitmentPanels: commitmentPanels.length,
        commitmentCharts: commitmentPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart").length, 0),
        commitmentTables: commitmentPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table").length, 0),
        commitmentNotes: commitmentPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-note").length, 0),
        contained
      };
    })();
    const analysisPatternsStructure = (() => {
      const workspaces = [...document.querySelectorAll(".analysis-patterns-workspace")].filter(visible);
      const kpiBands = workspaces.flatMap((workspace) => [...workspace.querySelectorAll(":scope > .domain-kpis")]);
      const instruments = [...document.querySelectorAll(".analysis-patterns-instrument")].filter(visible);
      const hourPanels = instruments.flatMap((instrument) => [...instrument.querySelectorAll(".analysis-pattern-hours")]);
      const mediumPanels = instruments.flatMap((instrument) => [...instrument.querySelectorAll(".analysis-pattern-medium")]);
      const structurePanels = instruments.flatMap((instrument) => [...instrument.querySelectorAll(".analysis-pattern-structure")]);
      const advancedPanels = instruments.flatMap((instrument) => [...instrument.querySelectorAll(".analysis-pattern-advanced-grid > .domain-panel")]);
      const incomePanels = instruments.flatMap((instrument) => [...instrument.querySelectorAll(".analysis-pattern-income")]);
      const concentrationPanels = instruments.flatMap((instrument) => [...instrument.querySelectorAll(".analysis-pattern-concentration")]);
      return {
        workspaces: workspaces.length,
        kpiBands: kpiBands.length,
        kpis: kpiBands.reduce((sum, band) => sum + band.querySelectorAll(":scope > .kpi-tile").length, 0),
        instruments: instruments.length,
        hourPanels: hourPanels.length,
        mediumPanels: mediumPanels.length,
        structurePanels: structurePanels.length,
        advancedPanels: advancedPanels.length,
        headings: [...hourPanels, ...mediumPanels, ...structurePanels, ...advancedPanels].reduce((sum, panel) => sum + panel.querySelectorAll(":scope > .panel-head").length, 0),
        hourCharts: hourPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart").length, 0),
        mediumCharts: mediumPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart").length, 0),
        structureCharts: structurePanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart").length, 0),
        advancedCharts: advancedPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart").length, 0),
        advancedNotes: advancedPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-note").length, 0),
        incomeSeriesControls: incomePanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-series-controls button").length, 0),
        concentrationSeriesControls: concentrationPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".concentration-list li").length, 0),
        heatMaps: hourPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".hour-heatmap").length, 0),
        heatCells: hourPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".heat-cell").length, 0),
        mediumLegendItems: mediumPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".donut-legend > li").length, 0),
        notes: mediumPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-note").length, 0),
        structureNotes: structurePanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-note").length, 0),
        exactTables: [...hourPanels, ...mediumPanels, ...structurePanels, ...advancedPanels].reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table").length, 0),
        contained: [...workspaces, ...instruments].every((instrument) => instrument.scrollWidth <= instrument.clientWidth + 1)
      };
    })();
    const expenseActivityStructure = (() => {
      const grids = [...document.querySelectorAll(".analysis-expense-activity-grid")].filter(visible);
      if (!grids.length) return null;
      const panels = grids.flatMap((grid) => [...grid.querySelectorAll(":scope > .domain-panel")]);
      return {
        grids: grids.length,
        panels: panels.length,
        headings: panels.reduce((sum, panel) => sum + panel.querySelectorAll(":scope > .panel-head").length, 0),
        charts: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart").length, 0),
        exactTables: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table").length, 0),
        exactRows: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table tbody tr").length, 0),
        notes: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-note").length, 0),
        seriesControls: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-series-controls button").length, 0),
        contained: [...grids, ...panels].every((node) => node.scrollWidth <= node.clientWidth + 1)
      };
    })();
    const temporalPressureStructure = (() => {
      const grids = [...document.querySelectorAll(".analysis-temporal-grid")].filter(visible);
      if (!grids.length) return null;
      const panels = grids.flatMap((grid) => [...grid.querySelectorAll(":scope > .domain-panel")]);
      const pressurePanels = panels.filter((panel) => panel.classList.contains("analysis-temporal-pressure"));
      const weeklyPanels = panels.filter((panel) => panel.classList.contains("analysis-temporal-weekly"));
      const upcomingPanels = panels.filter((panel) => panel.classList.contains("analysis-temporal-upcoming"));
      const dayPanels = panels.filter((panel) => panel.classList.contains("analysis-temporal-days"));
      return {
        grids: grids.length,
        panels: panels.length,
        headings: panels.reduce((sum, panel) => sum + panel.querySelectorAll(":scope > .panel-head").length, 0),
        charts: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart").length, 0),
        exactTables: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table").length, 0),
        notes: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-note").length, 0),
        heatmaps: pressurePanels.reduce((sum, panel) => sum + panel.querySelectorAll(".spending-pressure-map").length, 0),
        heatCells: pressurePanels.reduce((sum, panel) => sum + panel.querySelectorAll(".pressure-row > span").length, 0),
        weeklyControls: weeklyPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-series-controls button").length, 0),
        upcomingRows: upcomingPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table tbody tr").length, 0),
        dayControls: dayPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-series-controls button").length, 0),
        contained: [...grids, ...panels].every((node) => node.scrollWidth <= node.clientWidth + 1)
      };
    })();
    const analysisTrendsStructure = (() => {
      const instruments = [...document.querySelectorAll(".analysis-trends-instrument")].filter(visible);
      const mainPanels = instruments.flatMap((instrument) => [...instrument.querySelectorAll(".analysis-trend-main")]);
      const cumulativePanels = instruments.flatMap((instrument) => [...instrument.querySelectorAll(".analysis-trend-cumulative")]);
      const compositionPanels = instruments.flatMap((instrument) => [...instrument.querySelectorAll(".analysis-trend-composition")]);
      const detailPanels = instruments.flatMap((instrument) => [...instrument.querySelectorAll(".analysis-trend-detail")]);
      const insights = mainPanels.flatMap((panel) => [...panel.querySelectorAll(".trend-insights")]);
      const selectedRange = instruments[0]?.querySelector('.trend-range [role="radio"][aria-checked="true"]')?.getAttribute("aria-label") ?? "";
      return {
        instruments: instruments.length,
        mainPanels: mainPanels.length,
        cumulativePanels: cumulativePanels.length,
        compositionPanels: compositionPanels.length,
        detailPanels: detailPanels.length,
        headings: [...mainPanels, ...cumulativePanels, ...compositionPanels, ...detailPanels].reduce((sum, panel) => sum + panel.querySelectorAll(":scope > .panel-head").length, 0),
        charts: [...mainPanels, ...cumulativePanels, ...compositionPanels].reduce((sum, panel) => sum + panel.querySelectorAll(".chart").length, 0),
        insightBands: insights.length,
        insightItems: insights.reduce((sum, band) => sum + band.querySelectorAll(":scope > article").length, 0),
        insightLabels: insights.flatMap((band) => [...band.querySelectorAll(":scope > article > span")].map((label) => label.textContent?.trim() ?? "")),
        rangeRadios: instruments.reduce((sum, instrument) => sum + instrument.querySelectorAll('.trend-range [role="radio"]').length, 0),
        selectedRange,
        chartTables: [...mainPanels, ...cumulativePanels, ...compositionPanels].reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table").length, 0),
        detailTables: detailPanels.reduce((sum, panel) => sum + panel.querySelectorAll('.trend-detail-rows[role="table"]').length, 0),
        detailRows: detailPanels.reduce((sum, panel) => sum + panel.querySelectorAll('.trend-detail-rows [role="row"]').length, 0),
        compositionLegendItems: compositionPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".donut-legend > li").length, 0),
        contained: instruments.every((instrument) => instrument.scrollWidth <= instrument.clientWidth + 1)
      };
    })();
    const guidancePrimitiveStructure = (() => {
      const grids = [...document.querySelectorAll(".guidance-items")].filter(visible);
      if (!grids.length) return null;
      const workspaces = [...document.querySelectorAll(".analysis-indicators-instrument")].filter(visible);
      const kpiBands = workspaces.flatMap((workspace) => [...workspace.querySelectorAll(":scope > .domain-kpis")]);
      const panels = workspaces.flatMap((workspace) => [...workspace.querySelectorAll(":scope > .analysis-guidance-panel")]);
      const items = grids.flatMap((grid) => [...grid.querySelectorAll(":scope > .guidance-item")]);
      const disclosures = items.map((item) => item.querySelector(".guidance-calc")).filter(Boolean);
      return {
        workspaces: workspaces.length,
        kpiBands: kpiBands.length,
        kpis: kpiBands.reduce((sum, band) => sum + band.querySelectorAll(":scope > .kpi-tile").length, 0),
        panels: panels.length,
        headings: panels.reduce((sum, panel) => sum + panel.querySelectorAll(":scope > .panel-head").length, 0),
        grids: grids.length,
        items: items.length,
        disclosures: disclosures.length,
        open: disclosures.filter((details) => details.hasAttribute("open")).length,
        formulas: disclosures.filter((details) => (details.querySelector(".guidance-formula")?.textContent?.trim().length ?? 0) > 0).length,
        notes: [...document.querySelectorAll('.guidance-disclaimer[role="note"]')].filter(visible).length,
        contained: [...workspaces, ...grids].every((node) => node.scrollWidth <= node.clientWidth + 1)
      };
    })();
    const financialHealthStructure = (() => {
      const grids = [...document.querySelectorAll(".analysis-health-grid:not(.analysis-income-grid):not(.analysis-temporal-grid):not(.analysis-debt-savings-grid):not(.analysis-cash-low-grid):not(.analysis-expense-activity-grid)")].filter(visible);
      if (!grids.length) return null;
      const panels = grids.flatMap((grid) => [...grid.querySelectorAll(":scope > .domain-panel")]);
      const netWorthPanels = panels.filter((panel) => panel.classList.contains("analysis-health-networth"));
      const coveragePanels = panels.filter((panel) => panel.classList.contains("analysis-health-coverage"));
      const debtPanels = panels.filter((panel) => panel.classList.contains("analysis-health-debt"));
      const forecastPanels = panels.filter((panel) => panel.classList.contains("analysis-health-forecast"));
      return {
        grids: grids.length,
        panels: panels.length,
        headings: panels.reduce((sum, panel) => sum + panel.querySelectorAll(":scope > .panel-head").length, 0),
        charts: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart").length, 0),
        exactTables: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table").length, 0),
        netWorthPanels: netWorthPanels.length,
        netWorthSeriesControls: netWorthPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-series-controls button").length, 0),
        coveragePanels: coveragePanels.length,
        debtPanels: debtPanels.length,
        debtRows: debtPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".analysis-debt-list article").length, 0),
        forecastPanels: forecastPanels.length,
        forecastRows: forecastPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".analysis-forecast-events li").length, 0),
        notes: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-note").length, 0),
        contained: [...grids, ...panels].every((node) => node.scrollWidth <= node.clientWidth + 1)
      };
    })();
    const incomeMarginStructure = (() => {
      const grids = [...document.querySelectorAll(".analysis-income-grid")].filter(visible);
      if (!grids.length) return null;
      const panels = grids.flatMap((grid) => [...grid.querySelectorAll(":scope > .domain-panel")]);
      const sourcePanels = panels.filter((panel) => panel.classList.contains("analysis-income-sources"));
      return {
        grids: grids.length,
        panels: panels.length,
        headings: panels.reduce((sum, panel) => sum + panel.querySelectorAll(":scope > .panel-head").length, 0),
        charts: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart").length, 0),
        exactTables: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table").length, 0),
        notes: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-note").length, 0),
        sourceControls: sourcePanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-series-controls button").length, 0),
        timingRows: panels.filter((panel) => panel.classList.contains("analysis-income-timing")).reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table tbody tr").length, 0),
        contained: [...grids, ...panels].every((node) => node.scrollWidth <= node.clientWidth + 1)
      };
    })();
    const debtSavingsStructure = (() => {
      const grids = [...document.querySelectorAll(".analysis-debt-savings-grid")].filter(visible);
      if (!grids.length) return null;
      const panels = grids.flatMap((grid) => [...grid.querySelectorAll(":scope > .domain-panel")]);
      const debtPanels = panels.filter((panel) => panel.classList.contains("analysis-debt-history"));
      const flowPanels = panels.filter((panel) => panel.classList.contains("analysis-card-flow"));
      const historyPanels = panels.filter((panel) => panel.classList.contains("analysis-goal-history"));
      const pacePanels = panels.filter((panel) => panel.classList.contains("analysis-goal-pace"));
      return {
        grids: grids.length,
        panels: panels.length,
        headings: panels.reduce((sum, panel) => sum + panel.querySelectorAll(":scope > .panel-head").length, 0),
        charts: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart").length, 0),
        exactTables: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table").length, 0),
        notes: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-note").length, 0),
        debtRows: debtPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table tbody tr").length, 0),
        cardFlowControls: flowPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-series-controls button").length, 0),
        cardFlowRows: flowPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table tbody tr").length, 0),
        goalHistoryControls: historyPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-series-controls button").length, 0),
        goalHistoryRows: historyPanels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table tbody tr").length, 0),
        goalPaceControls: pacePanels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-series-controls button").length, 0),
        goalPaceRows: pacePanels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table tbody tr").length, 0),
        contained: [...grids, ...panels].every((node) => node.scrollWidth <= node.clientWidth + 1)
      };
    })();
    const cashLowStructure = (() => {
      const grids = [...document.querySelectorAll(".analysis-cash-low-grid")].filter(visible);
      if (!grids.length) return null;
      const panels = grids.flatMap((grid) => [...grid.querySelectorAll(":scope > .domain-panel")]);
      return {
        grids: grids.length,
        panels: panels.length,
        headings: panels.reduce((sum, panel) => sum + panel.querySelectorAll(":scope > .panel-head").length, 0),
        charts: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart").length, 0),
        exactTables: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table").length, 0),
        notes: panels.reduce((sum, panel) => sum + panel.querySelectorAll(".chart-note").length, 0),
        minimumRows: panels.filter((panel) => panel.classList.contains("analysis-cash-minimum")).reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table tbody tr").length, 0),
        openingLowControls: panels.filter((panel) => panel.classList.contains("analysis-cash-opening-low")).reduce((sum, panel) => sum + panel.querySelectorAll(".chart-series-controls button").length, 0),
        drawdownRows: panels.filter((panel) => panel.classList.contains("analysis-cash-drawdown")).reduce((sum, panel) => sum + panel.querySelectorAll(".sr-only table tbody tr").length, 0),
        pressureControls: panels.filter((panel) => panel.classList.contains("analysis-cash-pressure-days")).reduce((sum, panel) => sum + panel.querySelectorAll(".chart-series-controls button").length, 0),
        contained: [...grids, ...panels].every((node) => node.scrollWidth <= node.clientWidth + 1)
      };
    })();
    const productPrimitiveConsumer = {
      pageIntros: document.querySelectorAll(".main-content > .page-intro").length,
      sectionHeadings: document.querySelectorAll(".page-frame-body .section-heading").length,
      metrics: document.querySelectorAll(".page-frame-body .metric").length,
      settingsRows: document.querySelectorAll(".page-frame-body .setting-row").length,
      toggles: document.querySelectorAll('.page-frame-body .toggle[role="switch"]').length
    };
    const profilesInstrumentStructure = (() => {
      const instruments = [...document.querySelectorAll(".profiles-instrument")].filter(visible);
      if (!instruments.length) return null;
      const rows = instruments.flatMap((instrument) => [...instrument.querySelectorAll(".profile-row")]);
      return {
        instruments: instruments.length,
        headings: instruments.reduce((sum, instrument) => sum + instrument.querySelectorAll(":scope > .section-heading").length, 0),
        rows: rows.length,
        active: rows.filter((row) => row.querySelector(":scope > .profile-active")).length,
        switchButtons: rows.filter((row) => [...row.querySelectorAll(":scope > button")].some((button) => button.textContent?.trim() === "Usar")).length,
        renameButtons: rows.filter((row) => row.querySelector(':scope > button[aria-label^="Renombrar "]')).length,
        createTriggers: instruments.reduce((sum, instrument) => sum + [...instrument.querySelectorAll(":scope > .section-heading button")].filter((button) => button.textContent?.includes("Nuevo perfil")).length, 0),
        createForms: instruments.reduce((sum, instrument) => sum + instrument.querySelectorAll(":scope > .profile-create-form").length, 0),
        renameForms: rows.reduce((sum, row) => sum + row.querySelectorAll(":scope > .profile-rename").length, 0),
        contained: instruments.every((instrument) => instrument.scrollWidth <= instrument.clientWidth + 1)
      };
    })();
    const dataResilienceStructure = (() => {
      const workspaces = [...document.querySelectorAll(".data-resilience-workspace")].filter((workspace) => workspace.querySelector(".backup-section") && visible(workspace.querySelector(".backup-section")));
      if (!workspaces.length) return null;
      const panels = workspaces.flatMap((workspace) => [...workspace.querySelectorAll(".backup-section")]);
      const asides = workspaces.flatMap((workspace) => [...workspace.querySelectorAll(":scope > .settings-aside")]);
      const buttons = workspaces.flatMap((workspace) => [...workspace.querySelectorAll("button")]);
      const buttonCount = (label) => buttons.filter((button) => button.textContent?.trim() === label).length;
      return {
        workspaces: workspaces.length,
        panels: panels.length,
        headings: panels.reduce((sum, panel) => sum + panel.querySelectorAll(":scope > .section-heading").length, 0),
        exportButtons: buttonCount("Exportar respaldo"),
        restoreTriggers: buttonCount("Restaurar respaldo"),
        fileInputs: workspaces.reduce((sum, workspace) => sum + workspace.querySelectorAll('input[type="file"][accept="application/json,.json"]').length, 0),
        restoreConfirmations: workspaces.reduce((sum, workspace) => sum + workspace.querySelectorAll('.backup-confirm[role="group"][aria-label="Confirmar restauración del respaldo"]').length, 0),
        safeRestoreActions: buttonCount("Conservar datos actuales"),
        restoreActions: buttonCount("Restaurar datos"),
        errors: workspaces.reduce((sum, workspace) => sum + workspace.querySelectorAll('.backup-error[role="alert"]').length, 0),
        namedErrorCloses: buttonCount("Cerrar aviso"),
        resetTriggers: workspaces.reduce((sum, workspace) => sum + workspace.querySelectorAll("#reset-local-data").length, 0),
        resetConfirmations: asides.reduce((sum, aside) => sum + aside.querySelectorAll(":scope > .inline-delete-confirm").length, 0),
        contained: [...panels, ...asides].every((node) => node.scrollWidth <= node.clientWidth + 1)
      };
    })();
    const identityConsumer = (() => {
      const card = document.querySelector(".identity-card");
      if (!card || !visible(card)) return null;
      return {
        version: card.getAttribute("data-identity-version") ?? "",
        label: card.querySelector(".eyebrow")?.textContent?.trim() ?? "",
        contained: card.scrollWidth <= card.clientWidth + 1
      };
    })();
    return {
      title: document.title,
      theme: document.documentElement.dataset.theme || "light",
      route: window.location.hash.slice(1),
      bodyWidth: document.body.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
      bodyHeight: document.body.scrollHeight,
      mainVisible: Boolean(document.querySelector("main")?.getBoundingClientRect().width),
      kitHorizontalOverflow: (() => {
        const kit = document.querySelector(".lab-scroll");
        return kit ? kit.scrollWidth > kit.clientWidth + 1 : false;
      })(),
      h1: document.querySelector("h1")?.textContent?.trim() ?? "",
      rootFontSize: getComputedStyle(document.documentElement).fontSize,
      textZoomMode: document.documentElement.dataset.textZoom || "standard",
      activeElement: document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent?.trim().slice(0, 60) || document.activeElement?.tagName,
      chartTables: document.querySelectorAll(".chart .sr-only table").length,
      donutSectorCount: [...document.querySelectorAll(".recharts-pie-sector path")].filter((node) => {
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      }).length,
      donutTrackCount: document.querySelectorAll(".donut-track-layer circle").length,
      inlineDeleteConfirmationCount: document.querySelectorAll(".inline-delete-confirm").length,
      clippedInteractive,
      obscuredByBottomNav,
      internalHorizontalOverflows,
      internalVerticalOverflows,
      analysisScrollOwnership,
      analysisPanelSymmetry,
      negativeYAxisTicks,
      overviewIntermediate,
      checkboxPair,
      invalidFieldCount: invalidFields.length,
      invalidFieldAssociations,
      activeInvalidField: document.activeElement?.getAttribute("aria-invalid") === "true",
      datePicker,
      selectOverlay,
      monthPicker,
      chartTooltip,
      modalShortcut,
      commandPalette,
      emojiPicker,
      timePicker,
      categoryPicker,
      movementSegments,
      analysisHorizon,
      chartSeries,
      carousel,
      donutInspect,
      progressTracks,
      guidanceCalculation,
      fixedAudit,
      savingsSummary,
      accountLiquidity,
      monthlyJourney,
      visualKitCatalog,
      visualKitIcons,
      visualKitProductPrimitives,
      productPrimitiveConsumer,
      profilesInstrumentStructure,
      dataResilienceStructure,
      identityConsumer,
      analysisRailSelection,
      desktopShellStructure,
      visualKitFeedback,
      feedbackConsumer,
      financialCalendarStructure,
      overviewInstrumentStructure,
      domainPanelStructure,
      analysisPrimitiveStructure,
      analysisReportPreviewStructure,
      analysisReportInstrumentStructure,
      analysisPlanStructure,
      analysisPatternsStructure,
      expenseActivityStructure,
      temporalPressureStructure,
      analysisTrendsStructure,
      guidancePrimitiveStructure,
      financialHealthStructure,
      incomeMarginStructure,
      debtSavingsStructure,
      cashLowStructure,
      viewportHeightOwnership,
      nonInstantAnimations
    };
  });
  const screenshot = path.join(outputRoot, `${id}-${reportName}.png`);
  await page.screenshot({ path: screenshot, fullPage, animations: "disabled" });
  results.push({
    id,
    name: reportName,
    url,
    viewport: `${viewport.width}x${viewport.height}`,
    state: query || "default",
    reducedMotion,
    fullPage,
    screenshot: path.relative(process.cwd(), screenshot),
    overflow: metrics.bodyWidth > metrics.viewportWidth + 1,
    runtimeErrors,
    axisScalePassed: !analysisPatternLayoutScenarios.has(name) || metrics.negativeYAxisTicks.length === 0,
    compositionChartPassed: !donutScenarios.has(name) || (metrics.donutSectorCount > 0 && metrics.donutTrackCount > 0),
    intermediateOverviewPassed: !intermediateOverviewScenarios.has(name) || Boolean(metrics.overviewIntermediate
      && Math.abs(metrics.overviewIntermediate.main.left - metrics.overviewIntermediate.grid.left) <= 1
      && Math.abs(metrics.overviewIntermediate.stack.right - metrics.overviewIntermediate.grid.right) <= 1
      && metrics.overviewIntermediate.main.right < metrics.overviewIntermediate.stack.left
      && Math.abs(metrics.overviewIntermediate.recent.left - metrics.overviewIntermediate.main.left) <= 1
      && Math.abs(metrics.overviewIntermediate.recent.right - metrics.overviewIntermediate.main.right) <= 1
      && Math.abs(metrics.overviewIntermediate.budget.left - metrics.overviewIntermediate.stack.left) <= 1
      && Math.abs(metrics.overviewIntermediate.budget.right - metrics.overviewIntermediate.stack.right) <= 1),
    safeConfirmationPassed: !safeConfirmationScenarios.has(name) || (metrics.inlineDeleteConfirmationCount === 1 && metrics.activeElement === "Conservar"),
    darkThemePassed: !darkMode || metrics.theme === "dark",
    checkboxAlignmentPassed: !checkboxAlignmentScenarios.has(name) || Boolean(metrics.checkboxPair && metrics.checkboxPair.display === "grid" && Math.abs(metrics.checkboxPair.inputCenter - metrics.checkboxPair.labelCenter) <= 1),
    fieldValidationPassed: !fieldValidationScenarios.has(name) || (metrics.invalidFieldCount > 0 && metrics.activeInvalidField && metrics.invalidFieldAssociations.every((item) => item.messageExists)),
    datePickerPassed: !datePickerScenarios.has(name) || Boolean(metrics.datePicker && metrics.datePicker.cells === 42 && metrics.datePicker.tabStops === 1 && metrics.datePicker.selected === 1 && metrics.datePicker.current === 1 && metrics.datePicker.activeCell),
    selectOverlayPassed: !selectOverlayScenarios.has(name) || Boolean(metrics.selectOverlay && metrics.selectOverlay.options > 1 && metrics.selectOverlay.activeOption && metrics.selectOverlay.pickerLayer > metrics.selectOverlay.dialogLayer),
    monthPickerPassed: !monthPickerScenarios.has(name) || Boolean(metrics.monthPicker && metrics.monthPicker.cells === 12 && metrics.monthPicker.tabStops === 1 && metrics.monthPicker.selected === 1 && metrics.monthPicker.current === 1 && metrics.monthPicker.activeCell),
    chartTooltipPassed: !chartTooltipScenarios.has(name) || Boolean(metrics.chartTooltip && metrics.chartTooltip.rows > 0 && metrics.chartTooltip.exactValues && metrics.chartTooltip.contained && metrics.chartTooltip.aboveCenter && metrics.chartTooltip.centerHidden),
    modalShortcutPassed: !modalShortcutScenarios.has(name) || Boolean(metrics.modalShortcut && metrics.modalShortcut.movementDialog && metrics.modalShortcut.commandPanels === 0 && metrics.modalShortcut.activeInsideDialog),
    commandPalettePassed: !commandPaletteScenarios.has(name) || Boolean(metrics.commandPalette && metrics.commandPalette.contained && metrics.commandPalette.inputFocused && metrics.commandPalette.selectedItems === 1 && metrics.commandPalette.listContained && metrics.commandPalette.footerContained && metrics.commandPalette.panelLayer > metrics.commandPalette.overlayLayer),
    emojiPickerPassed: !emojiPickerScenarios.has(name) || Boolean(metrics.emojiPicker && metrics.emojiPicker.contained && metrics.emojiPicker.tabs === 13 && metrics.emojiPicker.tabStops === 1 && metrics.emojiPicker.selectedTabs === 1 && metrics.emojiPicker.cells > 0 && metrics.emojiPicker.cellTabStops === 1 && metrics.emojiPicker.selectedCells <= 1 && metrics.emojiPicker.activeCell),
    timePickerPassed: !timePickerScenarios.has(name) || Boolean(metrics.timePicker && metrics.timePicker.groupLabel === "Hora del movimiento" && metrics.timePicker.values.join("|") === "9|00|a. m." && metrics.timePicker.clearVisible && metrics.timePicker.clearEnabled && metrics.timePicker.clearLabel.includes("9:00 a. m.")),
    categoryPickerPassed: !categoryPickerScenarios.has(name) || Boolean(metrics.categoryPicker && metrics.categoryPicker.radios > 1 && metrics.categoryPicker.tabStops === 1 && metrics.categoryPicker.checked === 1 && metrics.categoryPicker.selectedClasses === 1 && metrics.categoryPicker.activeRadio && metrics.categoryPicker.groupLabel.endsWith("Categoría")),
    movementSegmentsPassed: !movementSegmentScenarios.has(name) || Boolean(metrics.movementSegments && metrics.movementSegments.movement.radios === 2 && metrics.movementSegments.movement.tabStops === 1 && metrics.movementSegments.movement.checked === 1 && metrics.movementSegments.behavior.radios === 2 && metrics.movementSegments.behavior.tabStops === 1 && metrics.movementSegments.behavior.checked === 1 && metrics.movementSegments.movementLabel === "Tipo de movimiento" && metrics.movementSegments.behaviorLabelledBy && metrics.movementSegments.activeBehavior),
    analysisHorizonPassed: !analysisHorizonScenarios.has(name) || Boolean(metrics.analysisHorizon && metrics.analysisHorizon.radios === 3 && metrics.analysisHorizon.tabStops === 1 && metrics.analysisHorizon.checked === 1 && metrics.analysisHorizon.activeRadio && metrics.analysisHorizon.selectedLabel.startsWith("Semestre.") && metrics.analysisHorizon.detailRows >= 6),
    analysisYearPassed: !analysisYearScenarios.has(name) || Boolean(metrics.analysisHorizon
      && metrics.analysisHorizon.radios === 3 && metrics.analysisHorizon.tabStops === 1 && metrics.analysisHorizon.checked === 1
      && metrics.analysisHorizon.activeRadio && metrics.analysisHorizon.selectedLabel.startsWith("Año.")
      && metrics.analysisHorizon.detailRows === 13 && metrics.analysisHorizon.detailLabel === "Ingresos, gastos y margen por mes"
      && metrics.analysisHorizon.insightLabels.join("|") === "Ingresos|Margen|Pico de gasto"
      && metrics.analysisHorizon.cumulativeCaption === "Margen acumulado"),
    chartSeriesPassed: !chartSeriesScenarios.has(name) || Boolean(metrics.chartSeries && metrics.chartSeries.groupLabel === "Series visibles" && metrics.chartSeries.buttons === 2 && metrics.chartSeries.pressed === 1 && metrics.chartSeries.disabled === 1 && metrics.chartSeries.activeToggle && metrics.chartSeries.activeLabel === "Mostrar serie Parte del gasto" && metrics.chartSeries.visibleLines === 1 && metrics.chartSeries.exactTableColumns === 4),
    carouselPassed: !carouselScenarios.has(name) || Boolean(metrics.carousel && metrics.carousel.regionLabel === "Tarjetas y cuentas" && metrics.carousel.slides > 1 && metrics.carousel.visibleSlides === 1 && metrics.carousel.activeSlideLabel.startsWith(`${metrics.carousel.slides} de ${metrics.carousel.slides}:`) && metrics.carousel.activeSlideRoleDescription === "diapositiva" && metrics.carousel.statusText === metrics.carousel.activeSlideLabel && metrics.carousel.controls === 2 && metrics.carousel.disabledControls === 0 && metrics.carousel.activeInControls && metrics.carousel.activeControlLabel.startsWith("Tarjeta siguiente:")),
    donutInspectPassed: !donutInspectScenarios.has(name) || Boolean(metrics.donutInspect && metrics.donutInspect.legendLabel.startsWith("Inspeccionar ") && metrics.donutInspect.buttons > 1 && metrics.donutInspect.pressed === 1 && metrics.donutInspect.activeButton && metrics.donutInspect.centerLabel.length > 0 && metrics.donutInspect.activeLabel.startsWith(`Quitar destaque de ${metrics.donutInspect.centerLabel}:`) && metrics.donutInspect.sectors === metrics.donutInspect.buttons && metrics.donutInspect.emphasized === 1 && metrics.donutInspect.dimmed === metrics.donutInspect.sectors - 1 && metrics.donutInspect.centerValue.startsWith("S/") && /\d/.test(metrics.donutInspect.centerValue) && metrics.donutInspect.centerPercent.endsWith("%") && metrics.donutInspect.exactTableRows === metrics.donutInspect.buttons),
    progressTrackPassed: !progressTrackScenarios.has(name) || Boolean(metrics.progressTracks && metrics.progressTracks.length === 3
      && metrics.progressTracks[0].now === 0 && metrics.progressTracks[0].fillWidth <= 0.5
      && metrics.progressTracks[1].now === 73 && Math.abs(metrics.progressTracks[1].fillWidth / metrics.progressTracks[1].trackWidth - 0.73) <= 0.01
      && metrics.progressTracks[2].now === 100 && metrics.progressTracks[2].over && metrics.progressTracks[2].valueText.startsWith("108%")
      && Math.abs(metrics.progressTracks[2].fillWidth - metrics.progressTracks[2].trackWidth) <= 0.5),
    guidanceCalculationPassed: !guidanceCalculationScenarios.has(name) || Boolean(metrics.guidanceCalculation
      && metrics.guidanceCalculation.items > 1 && metrics.guidanceCalculation.open === 1
      && metrics.guidanceCalculation.activeSummary && metrics.guidanceCalculation.summaryHeight >= 44
      && metrics.guidanceCalculation.label.startsWith("Cómo se calcula ") && metrics.guidanceCalculation.formula.length > 0),
    fixedAuditPassed: !fixedAuditScenarios.has(name) || Boolean(metrics.fixedAudit && metrics.fixedAudit.rows > 1
      && metrics.fixedAudit.progress === metrics.fixedAudit.rows && metrics.fixedAudit.named === metrics.fixedAudit.rows
      && Math.abs(metrics.fixedAudit.shares.reduce((sum, share) => sum + share, 0) - 100) <= 1
      && metrics.fixedAudit.summaryLabel === "Resumen de compromisos fijos"
      && metrics.fixedAudit.monthly.startsWith("S/") && metrics.fixedAudit.annual.startsWith("S/")
      && metrics.fixedAudit.monthly !== metrics.fixedAudit.annual),
    savingsSummaryPassed: !savingsSummaryScenarios.has(name) || Boolean(metrics.savingsSummary
      && metrics.savingsSummary.label === "Síntesis de tus metas" && metrics.savingsSummary.items === 3
      && metrics.savingsSummary.labels.join("|") === "Necesario al mes|Próxima fecha|Más avanzada"
      && metrics.savingsSummary.monthly.startsWith("S/") && /^\d+ de \d+/.test(metrics.savingsSummary.monthlyDetail)
      && /^\d{4}-\d{2}-\d{2}$/.test(metrics.savingsSummary.nearestDate) && metrics.savingsSummary.nearestName.length > 0
      && metrics.savingsSummary.advancedName.length > 0 && metrics.savingsSummary.advancedPercent.endsWith("% alcanzado")),
    accountLiquidityPassed: !accountLiquidityScenarios.has(name) || Boolean(metrics.accountLiquidity
      && metrics.accountLiquidity.label === "Disponibilidad por moneda" && metrics.accountLiquidity.items > 0
      && metrics.accountLiquidity.tracks === metrics.accountLiquidity.items
      && metrics.accountLiquidity.currencies.every((currency) => currency.length === 3)
      && metrics.accountLiquidity.names.every((label, index) => label === `Disponibilidad real en ${metrics.accountLiquidity.currencies[index]}`)
      && metrics.accountLiquidity.valueTexts.every((value) => value.endsWith("% del saldo disponible para usar"))
      && metrics.accountLiquidity.availableValues.every((value) => /\d/.test(value))
      && metrics.accountLiquidity.balanceValues.every((value) => /\d/.test(value))
      && metrics.accountLiquidity.committedDetails.every((value) => value.endsWith("apartado o comprometido"))
      && metrics.accountLiquidity.followsRows),
    monthlyJourneyPassed: !monthlyJourneyScenarios.has(name) || Boolean(metrics.monthlyJourney
      && metrics.monthlyJourney.selectedHorizon.startsWith("Mes.")
      && metrics.monthlyJourney.summaryLabel === "Recorrido financiero del mes" && metrics.monthlyJourney.insights === 3
      && metrics.monthlyJourney.insightLabels.join("|") === "Saldo inicial|Saldo al cierre|Gasto acumulado"
      && metrics.monthlyJourney.insightValues.every((value) => value.startsWith("S/"))
      && metrics.monthlyJourney.openingDetail === "cuentas líquidas al iniciar el periodo"
      && metrics.monthlyJourney.curve === "step" && metrics.monthlyJourney.chartDescription.includes("Saldo líquido desde S/") && metrics.monthlyJourney.chartDescription.includes("gasto acumulado de S/")
      && metrics.monthlyJourney.exactCaption === "Saldo líquido y Gasto acumulado"
      && metrics.monthlyJourney.exactRows > 1 && metrics.monthlyJourney.exactRows <= 32
      && metrics.monthlyJourney.detailLabel === "Ingresos, gastos y saldo líquido por día"
      && metrics.monthlyJourney.detailHeaders.join("|") === "Día|Ingresos|Gastos|Saldo"
      && metrics.monthlyJourney.detailRows === metrics.monthlyJourney.exactRows),
    visualKitCatalogPassed: !visualKitCatalogScenarios.has(name) || Boolean(metrics.visualKitCatalog
      && metrics.visualKitCatalog.identityVersion === identity.version
      && metrics.visualKitCatalog.headerVersionText.includes(`v${identity.version}`)
      /* 79 desde el 2026-09-22, cuando el plan del ciclo pasó a superficie
         propia. EL CONTEO ESTÁ CLAVADO EN TRES GATES —aquí, `visual-kit-qa` y
         `accessibility-smoke`— y publicar un componente es subirlo en los
         tres: actualicé dos y éste se quedó atrás, con `qa:visual` en rojo
         cinco horas sin que nadie lo mirara. */
      && metrics.visualKitCatalog.entries === 105 && metrics.visualKitCatalog.groups === 7
      && metrics.visualKitCatalog.searchNamed && metrics.visualKitCatalog.uniqueTargets >= 15
      && metrics.visualKitCatalog.specimenLinks === metrics.visualKitCatalog.entries
      && metrics.visualKitCatalog.allTargetsExist
      && metrics.visualKitCatalog.liveLinks === metrics.visualKitCatalog.entries
      && metrics.visualKitCatalog.liveTargetsValid && metrics.visualKitCatalog.liveLinksNamed),
    visualKitIconsPassed: !visualKitIconScenarios.has(name) || Boolean(metrics.visualKitIcons
      /* 47 desde el 2026-09-22 (revamp F2): siete nuevos —más, atrás, abrir,
         las tres flechas de referencia y atención—. Candado a propósito, como
         el del catálogo. */
      && metrics.visualKitIcons.specimens === 47 && metrics.visualKitIcons.uniqueLabels === 47
      && metrics.visualKitIcons.hiddenGlyphs === 47 && metrics.visualKitIcons.contained),
    visualKitProductPrimitivesPassed: !visualKitProductPrimitiveScenarios.has(name) || Boolean(metrics.visualKitProductPrimitives
      && metrics.visualKitProductPrimitives.pageIntros === 1
      && metrics.visualKitProductPrimitives.sectionHeadings === 2
      && metrics.visualKitProductPrimitives.metrics === 2
      && metrics.visualKitProductPrimitives.settingsRows === 1
      && metrics.visualKitProductPrimitives.toggles === 1
      && metrics.visualKitProductPrimitives.loadingStates === 1
      && metrics.visualKitProductPrimitives.namedLoading
      && metrics.visualKitProductPrimitives.contained),
    productPrimitiveOverviewPassed: !productPrimitiveOverviewScenarios.has(name) || Boolean(metrics.productPrimitiveConsumer
      && metrics.productPrimitiveConsumer.pageIntros === 1
      && metrics.productPrimitiveConsumer.sectionHeadings >= 2
      && metrics.productPrimitiveConsumer.metrics === 0
      && metrics.productPrimitiveConsumer.settingsRows === 0),
    productPrimitiveSettingsPassed: !productPrimitiveSettingsScenarios.has(name) || Boolean(metrics.productPrimitiveConsumer
      && metrics.productPrimitiveConsumer.pageIntros === 1
      && metrics.productPrimitiveConsumer.sectionHeadings === 1
      && metrics.productPrimitiveConsumer.settingsRows === 3
      && metrics.productPrimitiveConsumer.toggles === 3),
    profilesInstrumentConsumerPassed: !profilesInstrumentConsumerScenarios.has(name) || Boolean(metrics.profilesInstrumentStructure
      && metrics.profilesInstrumentStructure.instruments === 1
      && metrics.profilesInstrumentStructure.headings === 1
      && metrics.profilesInstrumentStructure.rows > 0
      && metrics.profilesInstrumentStructure.active === 1
      && metrics.profilesInstrumentStructure.switchButtons === metrics.profilesInstrumentStructure.rows - 1
      && metrics.profilesInstrumentStructure.renameButtons === metrics.profilesInstrumentStructure.rows
      && metrics.profilesInstrumentStructure.createTriggers === 1
      && metrics.profilesInstrumentStructure.createForms === 0
      && metrics.profilesInstrumentStructure.renameForms === 0
      && metrics.profilesInstrumentStructure.contained),
    visualKitProfilesPassed: !visualKitProfilesScenarios.has(name) || Boolean(metrics.profilesInstrumentStructure
      && metrics.profilesInstrumentStructure.instruments === 1
      && metrics.profilesInstrumentStructure.headings === 1
      && metrics.profilesInstrumentStructure.rows === 3
      && metrics.profilesInstrumentStructure.active === 1
      && metrics.profilesInstrumentStructure.switchButtons === 2
      && metrics.profilesInstrumentStructure.renameButtons === 3
      && metrics.profilesInstrumentStructure.createTriggers === 1
      && metrics.profilesInstrumentStructure.createForms === 0
      && metrics.profilesInstrumentStructure.renameForms === 0
      && metrics.profilesInstrumentStructure.contained),
    visualKitDataResiliencePassed: !visualKitDataResilienceScenarios.has(name) || Boolean(metrics.dataResilienceStructure
      && metrics.dataResilienceStructure.workspaces === 1
      && metrics.dataResilienceStructure.panels === 1
      && metrics.dataResilienceStructure.headings === 1
      && metrics.dataResilienceStructure.exportButtons === 1
      && metrics.dataResilienceStructure.restoreTriggers === 1
      // Dos desde el 2026-09-20: el respaldo de un perfil y el de TODOS los
      // perfiles con sus enlaces, que es lo que hace falta para mudarse de
      // navegador sin rehacer la casa a mano.
      && metrics.dataResilienceStructure.fileInputs === 2
      && metrics.dataResilienceStructure.restoreConfirmations === 1
      && metrics.dataResilienceStructure.safeRestoreActions === 1
      && metrics.dataResilienceStructure.restoreActions === 1
      && metrics.dataResilienceStructure.errors === 0
      && metrics.dataResilienceStructure.resetTriggers === 1
      && metrics.dataResilienceStructure.resetConfirmations === 0
      && metrics.dataResilienceStructure.contained),
    dataResilienceConsumerPassed: !dataResilienceConsumerScenarios.has(name) || Boolean(metrics.dataResilienceStructure
      && metrics.dataResilienceStructure.workspaces === 1
      && metrics.dataResilienceStructure.panels === 1
      && metrics.dataResilienceStructure.headings === 1
      && metrics.dataResilienceStructure.exportButtons === 1
      && metrics.dataResilienceStructure.restoreTriggers === 1
      // Dos desde el 2026-09-20: el respaldo de un perfil y el de TODOS los
      // perfiles con sus enlaces, que es lo que hace falta para mudarse de
      // navegador sin rehacer la casa a mano.
      && metrics.dataResilienceStructure.fileInputs === 2
      && metrics.dataResilienceStructure.restoreConfirmations === 0
      && metrics.dataResilienceStructure.errors === 0
      && metrics.dataResilienceStructure.resetTriggers === 1
      && metrics.dataResilienceStructure.resetConfirmations === 0
      && metrics.dataResilienceStructure.contained),
    dataResilienceStatePassed: (!dataResilienceRestoreScenarios.has(name) || Boolean(metrics.dataResilienceStructure
      && metrics.dataResilienceStructure.restoreConfirmations === 1
      && metrics.dataResilienceStructure.safeRestoreActions === 1
      && metrics.dataResilienceStructure.restoreActions === 1))
      && (!dataResilienceErrorScenarios.has(name) || Boolean(metrics.dataResilienceStructure
        && metrics.dataResilienceStructure.errors === 1
        && metrics.dataResilienceStructure.namedErrorCloses === 1))
      && (!dataResilienceResetScenarios.has(name) || Boolean(metrics.dataResilienceStructure
        && metrics.dataResilienceStructure.resetConfirmations === 1)),
    identityConsumerPassed: !identityConsumerScenarios.has(name) || Boolean(metrics.identityConsumer
      && metrics.identityConsumer.version === identity.version
      && metrics.identityConsumer.label === `IDENTIDAD ${identity.version} ACTIVA`
      && metrics.identityConsumer.contained),
    analysisRailSelectionPassed: !analysisRailSelectionScenarios.has(name) || Boolean(metrics.analysisRailSelection
      && metrics.analysisRailSelection.tabs === 9
      && metrics.analysisRailSelection.active === 1
      && !metrics.analysisRailSelection.hasConnector
      && !metrics.analysisRailSelection.hasStructuralLine
      && !metrics.analysisRailSelection.hasActiveMarker
      && metrics.analysisRailSelection.shaded
      && (!mainNavSelectionScenarios.has(name) || (metrics.analysisRailSelection.parents === 1
        && !metrics.analysisRailSelection.hasParentMarker
        && metrics.analysisRailSelection.parentShaded
        && metrics.desktopShellStructure?.footerContained
        && metrics.desktopShellStructure.tabIcons === 0))
      && metrics.analysisRailSelection.contained),
    visualKitShellPassed: !visualKitNavigationScenarios.has(name) || Boolean(metrics.desktopShellStructure
      && metrics.desktopShellStructure.rails === 1
      && metrics.desktopShellStructure.navLinks === 8
      && metrics.desktopShellStructure.uniqueLabels === 8
      && metrics.desktopShellStructure.currentPages === 1
      && metrics.desktopShellStructure.activeParents === 1
      && metrics.desktopShellStructure.tabs === 9
      && metrics.desktopShellStructure.selectedTabs === 1
      && metrics.desktopShellStructure.toggles === 1
      && metrics.desktopShellStructure.addActions === 1
      && metrics.desktopShellStructure.profiles === 1
      && metrics.desktopShellStructure.searchActions === 1
      && metrics.desktopShellStructure.toolbars === 1
      && metrics.desktopShellStructure.previewToolbars === 1
      && metrics.desktopShellStructure.namedToolbars === 1
      && metrics.desktopShellStructure.contained),
    desktopShellConsumerPassed: !desktopShellConsumerScenarios.has(name) || Boolean(metrics.desktopShellStructure
      && metrics.desktopShellStructure.rails === 1
      && metrics.desktopShellStructure.navLinks === 8
      && metrics.desktopShellStructure.uniqueLabels === 8
      && metrics.desktopShellStructure.currentPages === 1
      && metrics.desktopShellStructure.activeParents === 1
      && metrics.desktopShellStructure.tabs === 2
      && metrics.desktopShellStructure.selectedTabs === 1
      && metrics.desktopShellStructure.toggles === 1
      && metrics.desktopShellStructure.addActions === 1
      && metrics.desktopShellStructure.profiles === 1
      && metrics.desktopShellStructure.searchActions === 1
      && metrics.desktopShellStructure.toolbars === 1
      && metrics.desktopShellStructure.namedToolbars === 1
      && (name !== "rail-collapsed" || (metrics.desktopShellStructure.collapsed && metrics.desktopShellStructure.railWidth < 100))
      && (name !== "shell-signature" || (!metrics.desktopShellStructure.collapsed && metrics.desktopShellStructure.railWidth > 100))
      && metrics.desktopShellStructure.contained),
    visualKitFeedbackPassed: !visualKitFeedbackScenarios.has(name) || Boolean(metrics.visualKitFeedback
      && metrics.visualKitFeedback.toasts === 1
      && metrics.visualKitFeedback.toastActions === 1
      && metrics.visualKitFeedback.namedToastClose
      && metrics.visualKitFeedback.banners === 2
      && metrics.visualKitFeedback.alerts === 1
      && metrics.visualKitFeedback.statuses === 1
      && metrics.visualKitFeedback.chartLoading === 1
      && metrics.visualKitFeedback.contained),
    visualKitCalendarPassed: !visualKitCalendarScenarios.has(name) || Boolean(metrics.financialCalendarStructure
      && metrics.financialCalendarStructure.instruments === 1
      && metrics.financialCalendarStructure.directHeadings === 1
      && metrics.financialCalendarStructure.grids === 1
      && metrics.financialCalendarStructure.cells === 42
      && metrics.financialCalendarStructure.interactiveDays >= 28
      && metrics.financialCalendarStructure.legends === 3
      && metrics.financialCalendarStructure.summaries === 1
      && metrics.financialCalendarStructure.inspectors === 1
      && metrics.financialCalendarStructure.selectedDays === 1
      && (metrics.financialCalendarStructure.valueDays > 0 || metrics.financialCalendarStructure.emptyRows === 1)
      && metrics.financialCalendarStructure.dailyTotals === 3
      && metrics.financialCalendarStructure.expanded === 1
      && metrics.financialCalendarStructure.contained),
    homeCalendarConsumerPassed: !homeCalendarConsumerScenarios.has(name) || Boolean(metrics.financialCalendarStructure
      && metrics.financialCalendarStructure.instruments === 1
      && metrics.financialCalendarStructure.directHeadings === 1
      && metrics.financialCalendarStructure.grids === 1
      && metrics.financialCalendarStructure.cells === 42
      && metrics.financialCalendarStructure.interactiveDays >= 28
      && metrics.financialCalendarStructure.legends === 3
      && metrics.financialCalendarStructure.summaries === 1
      && metrics.financialCalendarStructure.inspectors === 1
      && metrics.financialCalendarStructure.selectedDays === 1
      && metrics.financialCalendarStructure.valueDays > 0
      && metrics.financialCalendarStructure.dailyTotals === 3
      && metrics.financialCalendarStructure.expanded === 1
      && metrics.financialCalendarStructure.homeTabs === 4
      && metrics.financialCalendarStructure.selectedHomeTabs === 2
      && metrics.financialCalendarStructure.route === "#inicio/calendario"
      && metrics.productPrimitiveConsumer?.metrics === 4
      && metrics.financialCalendarStructure.contained),
    visualKitOverviewPassed: !visualKitOverviewScenarios.has(name) || Boolean(metrics.overviewInstrumentStructure
      && metrics.overviewInstrumentStructure.budgets === 1
      && metrics.overviewInstrumentStructure.recent === 1
      && metrics.overviewInstrumentStructure.directHeadings === 2
      && metrics.overviewInstrumentStructure.budgetRows === 3
      && metrics.overviewInstrumentStructure.progressTracks === 3
      && metrics.overviewInstrumentStructure.transactions === 5
      && metrics.overviewInstrumentStructure.expenseActions === 1
      && metrics.overviewInstrumentStructure.contained),
    overviewInstrumentConsumerPassed: !overviewInstrumentConsumerScenarios.has(name) || Boolean(metrics.overviewInstrumentStructure
      && metrics.overviewInstrumentStructure.budgets === 1
      && metrics.overviewInstrumentStructure.recent === 1
      && metrics.overviewInstrumentStructure.directHeadings === 2
      && metrics.overviewInstrumentStructure.budgetRows === 3
      && metrics.overviewInstrumentStructure.progressTracks === 3
      && metrics.overviewInstrumentStructure.transactions === 5
      && metrics.overviewInstrumentStructure.expenseActions === 1
      && metrics.overviewInstrumentStructure.contained),
    feedbackBannerConsumerPassed: !feedbackBannerConsumerScenarios.has(name) || Boolean(metrics.feedbackConsumer
      && metrics.feedbackConsumer.banners === 1
      && metrics.feedbackConsumer.alerts === 1
      && metrics.feedbackConsumer.bannerActions === 1),
    feedbackToastConsumerPassed: !feedbackToastConsumerScenarios.has(name) || Boolean(metrics.feedbackConsumer
      && metrics.feedbackConsumer.toasts === 1
      && metrics.feedbackConsumer.namedToastCloses === 1),
    visualKitDomainPanelPassed: !visualKitDomainPanelScenarios.has(name) || Boolean(metrics.domainPanelStructure
      && metrics.domainPanelStructure.panels === 1
      && metrics.domainPanelStructure.headings === 1
      && metrics.domainPanelStructure.directHeadings === 1
      && metrics.domainPanelStructure.orphanHeadings === 0
      && metrics.domainPanelStructure.contained),
    domainPanelConsumerPassed: !domainPanelConsumerScenarios.has(name) || Boolean(metrics.domainPanelStructure
      && metrics.domainPanelStructure.panels > 0
      && metrics.domainPanelStructure.headings === metrics.domainPanelStructure.panels
      && metrics.domainPanelStructure.directHeadings === metrics.domainPanelStructure.panels
      && metrics.domainPanelStructure.orphanHeadings === 0
      && metrics.domainPanelStructure.contained),
    visualKitAnalysisPrimitivesPassed: !visualKitDomainPanelScenarios.has(name) || Boolean(metrics.analysisPrimitiveStructure
      && metrics.analysisPrimitiveStructure.bands === 1
      && metrics.analysisPrimitiveStructure.insightItems === 3
      && metrics.analysisPrimitiveStructure.tables === 1
      && metrics.analysisPrimitiveStructure.headers === 4
      && metrics.analysisPrimitiveStructure.rows === 4
      && metrics.analysisPrimitiveStructure.contained),
    analysisPrimitiveConsumerPassed: !analysisPrimitiveConsumerScenarios.has(name) || Boolean(metrics.analysisPrimitiveStructure
      && metrics.analysisPrimitiveStructure.bands === 1
      && metrics.analysisPrimitiveStructure.insightItems === 3
      && metrics.analysisPrimitiveStructure.tables === 1
      && metrics.analysisPrimitiveStructure.headers === 4
      && metrics.monthlyJourney
      && metrics.analysisPrimitiveStructure.rows === metrics.monthlyJourney.exactRows
      && metrics.analysisPrimitiveStructure.contained),
    visualKitReportPreviewPassed: !visualKitReportPreviewScenarios.has(name) || Boolean(metrics.analysisReportPreviewStructure
      && metrics.analysisReportPreviewStructure.previews === 1
      && metrics.analysisReportPreviewStructure.notes === 1
      && metrics.analysisReportPreviewStructure.tables === 1
      && metrics.analysisReportPreviewStructure.headers === 5
      && metrics.analysisReportPreviewStructure.rows === 3
      && metrics.analysisReportPreviewStructure.captions[0] === "Vista previa del reporte de julio de 2026"
      && metrics.analysisReportPreviewStructure.contained
      && metrics.analysisReportInstrumentStructure?.instruments === 1
      && metrics.analysisReportInstrumentStructure.workspaces === 1
      && metrics.analysisReportInstrumentStructure.kpiBands === 1
      && metrics.analysisReportInstrumentStructure.kpis === 4
      && metrics.analysisReportInstrumentStructure.headings === 1
      && metrics.analysisReportInstrumentStructure.previews === 1
      && metrics.analysisReportInstrumentStructure.exportButtons === 1
      && metrics.analysisReportInstrumentStructure.namedExportButtons === 1
      && metrics.analysisReportInstrumentStructure.enabledExportButtons === 1
      && metrics.analysisReportInstrumentStructure.contained),
    reportPreviewConsumerPassed: !reportPreviewConsumerScenarios.has(name) || Boolean(metrics.analysisReportPreviewStructure
      && metrics.analysisReportPreviewStructure.previews === 1
      && metrics.analysisReportPreviewStructure.notes === 1
      && metrics.analysisReportPreviewStructure.tables === 1
      && metrics.analysisReportPreviewStructure.headers === 5
      && metrics.analysisReportPreviewStructure.rows > 0
      && metrics.analysisReportPreviewStructure.captions[0].startsWith("Vista previa del reporte de ")
      && metrics.analysisReportPreviewStructure.contained
      && metrics.analysisReportInstrumentStructure?.instruments === 1
      && metrics.analysisReportInstrumentStructure.workspaces === 1
      && metrics.analysisReportInstrumentStructure.kpiBands === 1
      && metrics.analysisReportInstrumentStructure.kpis === 4
      && metrics.analysisReportInstrumentStructure.headings === 1
      && metrics.analysisReportInstrumentStructure.previews === 1
      && metrics.analysisReportInstrumentStructure.exportButtons === 1
      && metrics.analysisReportInstrumentStructure.namedExportButtons === 1
      && metrics.analysisReportInstrumentStructure.enabledExportButtons === 1
      && metrics.analysisReportInstrumentStructure.contained),
    visualKitAnalysisPlanPassed: !visualKitAnalysisPlanScenarios.has(name) || Boolean(metrics.analysisPlanStructure
      && metrics.analysisPlanStructure.workspaces === 1
      && metrics.analysisPlanStructure.kpiBands === 1
      && metrics.analysisPlanStructure.kpis === 3
      && metrics.analysisPlanStructure.budgetInstruments === 1
      && metrics.analysisPlanStructure.fixedInstruments === 1
      && metrics.analysisPlanStructure.budgetHeadings === 1
      && metrics.analysisPlanStructure.fixedHeadings === 1
      && metrics.analysisPlanStructure.budgetRows === 3
      && metrics.analysisPlanStructure.fixedRows === 3
      && metrics.analysisPlanStructure.progressTracks === 6
      && metrics.analysisPlanStructure.charts === 1
      && metrics.analysisPlanStructure.summaries === 2
      && metrics.analysisPlanStructure.commitmentPanels === 1
      && metrics.analysisPlanStructure.commitmentCharts === 1
      && metrics.analysisPlanStructure.commitmentTables === 1
      && metrics.analysisPlanStructure.commitmentNotes === 1
      && metrics.analysisPlanStructure.contained),
    analysisPlanConsumerPassed: !analysisPlanConsumerScenarios.has(name) || Boolean(metrics.analysisPlanStructure
      && metrics.analysisPlanStructure.workspaces === 1
      && metrics.analysisPlanStructure.kpiBands === 1
      && metrics.analysisPlanStructure.kpis === 3
      && metrics.analysisPlanStructure.budgetInstruments === 1
      && metrics.analysisPlanStructure.fixedInstruments === 1
      && metrics.analysisPlanStructure.budgetHeadings === 1
      && metrics.analysisPlanStructure.fixedHeadings === 1
      && metrics.analysisPlanStructure.budgetRows > 0
      && metrics.analysisPlanStructure.fixedRows > 0
      && metrics.analysisPlanStructure.progressTracks === metrics.analysisPlanStructure.budgetRows + metrics.analysisPlanStructure.fixedRows
      && metrics.analysisPlanStructure.charts === 1
      && metrics.analysisPlanStructure.summaries === 2
      && metrics.analysisPlanStructure.commitmentPanels === 1
      && metrics.analysisPlanStructure.commitmentCharts === 1
      && metrics.analysisPlanStructure.commitmentTables === 1
      && metrics.analysisPlanStructure.commitmentNotes === 1
      && metrics.analysisPlanStructure.contained),
    visualKitAnalysisPatternsPassed: !visualKitAnalysisPatternsScenarios.has(name) || Boolean(metrics.analysisPatternsStructure
      && metrics.analysisPatternsStructure.workspaces === 1
      && metrics.analysisPatternsStructure.kpiBands === 1
      && metrics.analysisPatternsStructure.kpis === 3
      && metrics.analysisPatternsStructure.instruments === 1
      && metrics.analysisPatternsStructure.hourPanels === 1
      && metrics.analysisPatternsStructure.mediumPanels === 1
      && metrics.analysisPatternsStructure.structurePanels === 1
      && metrics.analysisPatternsStructure.advancedPanels === 2
      && metrics.analysisPatternsStructure.headings === 5
      && metrics.analysisPatternsStructure.hourCharts === 1
      && metrics.analysisPatternsStructure.mediumCharts === 1
      && metrics.analysisPatternsStructure.structureCharts === 1
      && metrics.analysisPatternsStructure.advancedCharts === 2
      && metrics.analysisPatternsStructure.advancedNotes === 2
      && metrics.analysisPatternsStructure.incomeSeriesControls === 0
      && metrics.analysisPatternsStructure.concentrationSeriesControls > 0
      && metrics.analysisPatternsStructure.heatMaps === 1
      && metrics.analysisPatternsStructure.heatCells === 24
      && metrics.analysisPatternsStructure.mediumLegendItems === 3
      && metrics.analysisPatternsStructure.notes === 1
      && metrics.analysisPatternsStructure.structureNotes === 1
      && metrics.analysisPatternsStructure.exactTables === 6
      && metrics.analysisPatternsStructure.contained),
    analysisPatternsConsumerPassed: !analysisPatternsConsumerScenarios.has(name) || Boolean(metrics.analysisPatternsStructure
      && metrics.analysisPatternsStructure.workspaces === 1
      && metrics.analysisPatternsStructure.kpiBands === 1
      && metrics.analysisPatternsStructure.kpis === 3
      && metrics.analysisPatternsStructure.instruments === 1
      && metrics.analysisPatternsStructure.hourPanels === 1
      && metrics.analysisPatternsStructure.mediumPanels === 1
      && metrics.analysisPatternsStructure.structurePanels === 1
      && metrics.analysisPatternsStructure.advancedPanels === 2
      && metrics.analysisPatternsStructure.headings === 5
      && metrics.analysisPatternsStructure.hourCharts === 1
      && metrics.analysisPatternsStructure.mediumCharts === 1
      && metrics.analysisPatternsStructure.structureCharts === 1
      && metrics.analysisPatternsStructure.advancedCharts === 2
      && metrics.analysisPatternsStructure.advancedNotes === 2
      && metrics.analysisPatternsStructure.incomeSeriesControls === 0
      && metrics.analysisPatternsStructure.concentrationSeriesControls > 0
      && metrics.analysisPatternsStructure.heatMaps === 1
      && metrics.analysisPatternsStructure.heatCells === 24
      && metrics.analysisPatternsStructure.mediumLegendItems > 0
      && metrics.analysisPatternsStructure.structureNotes === 1
      && metrics.analysisPatternsStructure.exactTables === 6
      && metrics.analysisPatternsStructure.contained),
    visualKitAnalysisPurchasesPassed: !visualKitAnalysisPurchasesScenarios.has(name) || Boolean(metrics.expenseActivityStructure
      && metrics.expenseActivityStructure.grids === 1
      && metrics.expenseActivityStructure.panels === 4
      && metrics.expenseActivityStructure.headings === 4
      && metrics.expenseActivityStructure.charts === 4
      && metrics.expenseActivityStructure.exactTables === 4
      && metrics.expenseActivityStructure.exactRows === 24
      && metrics.expenseActivityStructure.notes === 4
      && metrics.expenseActivityStructure.seriesControls === 8
      && metrics.expenseActivityStructure.contained),
    analysisPurchasesConsumerPassed: !analysisPurchasesConsumerScenarios.has(name) || Boolean(metrics.expenseActivityStructure
      && metrics.expenseActivityStructure.grids === 1
      && metrics.expenseActivityStructure.panels === 4
      && metrics.expenseActivityStructure.headings === 4
      && metrics.expenseActivityStructure.charts === 4
      && metrics.expenseActivityStructure.exactTables === 4
      && metrics.expenseActivityStructure.exactRows === 48
      && metrics.expenseActivityStructure.notes === 4
      && metrics.expenseActivityStructure.seriesControls === 8
      && metrics.expenseActivityStructure.contained),
    visualKitAnalysisTrendsPassed: !visualKitAnalysisTrendsScenarios.has(name) || Boolean(metrics.analysisTrendsStructure
      && metrics.analysisTrendsStructure.instruments === 1
      && metrics.analysisTrendsStructure.mainPanels === 1
      && metrics.analysisTrendsStructure.cumulativePanels === 1
      && metrics.analysisTrendsStructure.compositionPanels === 1
      && metrics.analysisTrendsStructure.detailPanels === 1
      && metrics.analysisTrendsStructure.headings === 4
      && metrics.analysisTrendsStructure.charts === 3
      && metrics.analysisTrendsStructure.insightBands === 1
      && metrics.analysisTrendsStructure.insightItems === 3
      && metrics.analysisTrendsStructure.rangeRadios === 3
      && metrics.analysisTrendsStructure.chartTables === 3
      && metrics.analysisTrendsStructure.detailTables === 1
      && metrics.analysisTrendsStructure.detailRows > 1
      && metrics.analysisTrendsStructure.compositionLegendItems === 4
      && (name === "visual-kit-analysis-trends-macbook-air-15"
        ? metrics.analysisTrendsStructure.selectedRange.startsWith("Mes.") && metrics.analysisTrendsStructure.insightLabels.join("|") === "Saldo inicial|Saldo al cierre|Gasto acumulado"
        : metrics.analysisTrendsStructure.selectedRange.startsWith("Año.") && metrics.analysisTrendsStructure.insightLabels.join("|") === "Ingresos|Margen|Pico de gasto")
      && metrics.analysisTrendsStructure.contained),
    analysisTrendsConsumerPassed: !analysisTrendsConsumerScenarios.has(name) || Boolean(metrics.analysisTrendsStructure
      && metrics.analysisTrendsStructure.instruments === 1
      && metrics.analysisTrendsStructure.mainPanels === 1
      && metrics.analysisTrendsStructure.cumulativePanels === 1
      && metrics.analysisTrendsStructure.compositionPanels === 1
      && metrics.analysisTrendsStructure.detailPanels === 1
      && metrics.analysisTrendsStructure.headings === 4
      && metrics.analysisTrendsStructure.charts === 3
      && metrics.analysisTrendsStructure.insightBands === 1
      && metrics.analysisTrendsStructure.insightItems === 3
      && metrics.analysisTrendsStructure.rangeRadios === 3
      && metrics.analysisTrendsStructure.chartTables === 3
      && metrics.analysisTrendsStructure.detailTables === 1
      && metrics.analysisTrendsStructure.detailRows > 1
      && metrics.analysisTrendsStructure.compositionLegendItems > 0
      && metrics.analysisTrendsStructure.contained
      && metrics.cashLowStructure?.grids === 1
      && metrics.cashLowStructure.panels === 4
      && metrics.cashLowStructure.charts === 4
      && metrics.cashLowStructure.exactTables === 4
      && metrics.cashLowStructure.notes === 4
      && metrics.cashLowStructure.minimumRows === 12
      && metrics.cashLowStructure.openingLowControls === 2
      && metrics.cashLowStructure.drawdownRows === 12
      && metrics.cashLowStructure.pressureControls === 2
      && metrics.cashLowStructure.contained),
    visualKitGuidancePassed: !visualKitGuidanceScenarios.has(name) || Boolean(metrics.guidancePrimitiveStructure
      && metrics.guidancePrimitiveStructure.workspaces === 1
      && metrics.guidancePrimitiveStructure.kpiBands === 1
      && metrics.guidancePrimitiveStructure.kpis === 5
      && metrics.guidancePrimitiveStructure.panels === 1
      && metrics.guidancePrimitiveStructure.headings === 1
      && metrics.guidancePrimitiveStructure.grids === 1
      && metrics.guidancePrimitiveStructure.items === 5
      && metrics.guidancePrimitiveStructure.disclosures === 5
      && metrics.guidancePrimitiveStructure.open === 1
      && metrics.guidancePrimitiveStructure.formulas === 5
      && metrics.guidancePrimitiveStructure.notes === 1
      && metrics.guidancePrimitiveStructure.contained),
    analysisGuidanceConsumerPassed: !analysisGuidanceConsumerScenarios.has(name) || Boolean(metrics.guidancePrimitiveStructure
      && metrics.guidancePrimitiveStructure.workspaces === 1
      && metrics.guidancePrimitiveStructure.kpiBands === 1
      && metrics.guidancePrimitiveStructure.kpis >= 3
      && metrics.guidancePrimitiveStructure.panels === 1
      && metrics.guidancePrimitiveStructure.headings === 1
      && metrics.guidancePrimitiveStructure.grids === 1
      && metrics.guidancePrimitiveStructure.items > 1
      && metrics.guidancePrimitiveStructure.disclosures === metrics.guidancePrimitiveStructure.items
      && metrics.guidancePrimitiveStructure.open === 0
      && metrics.guidancePrimitiveStructure.formulas === metrics.guidancePrimitiveStructure.items
      && metrics.guidancePrimitiveStructure.notes === 1
      && metrics.guidancePrimitiveStructure.contained),
    visualKitFinancialHealthPassed: !visualKitFinancialHealthScenarios.has(name) || Boolean(metrics.financialHealthStructure
      && metrics.financialHealthStructure.grids === 1
      && metrics.financialHealthStructure.panels === 4
      && metrics.financialHealthStructure.headings === 4
      && metrics.financialHealthStructure.charts === 4
      && metrics.financialHealthStructure.exactTables === 4
      && metrics.financialHealthStructure.netWorthPanels === 1
      && metrics.financialHealthStructure.netWorthSeriesControls === 3
      && metrics.financialHealthStructure.coveragePanels === 1
      && metrics.financialHealthStructure.debtPanels === 1
      && metrics.financialHealthStructure.debtRows > 0
      && metrics.financialHealthStructure.forecastPanels === 1
      && metrics.financialHealthStructure.forecastRows > 0
      && metrics.financialHealthStructure.notes === 2
      && metrics.financialHealthStructure.contained
      && metrics.incomeMarginStructure?.grids === 1
      && metrics.incomeMarginStructure.panels === 4
      && metrics.incomeMarginStructure.headings === 4
      && metrics.incomeMarginStructure.charts === 4
      && metrics.incomeMarginStructure.exactTables === 4
      && metrics.incomeMarginStructure.notes === 4
      && metrics.incomeMarginStructure.sourceControls === 2
      && metrics.incomeMarginStructure.timingRows === 31
      && metrics.incomeMarginStructure.contained
      && metrics.debtSavingsStructure?.grids === 1
      && metrics.debtSavingsStructure.panels === 4
      && metrics.debtSavingsStructure.headings === 4
      && metrics.debtSavingsStructure.charts === 4
      && metrics.debtSavingsStructure.exactTables === 4
      && metrics.debtSavingsStructure.notes === 4
      && metrics.debtSavingsStructure.debtRows === 12
      && metrics.debtSavingsStructure.cardFlowControls === 2
      && metrics.debtSavingsStructure.cardFlowRows === 12
      && metrics.debtSavingsStructure.goalHistoryControls === 3
      && metrics.debtSavingsStructure.goalHistoryRows === 12
      && metrics.debtSavingsStructure.goalPaceControls === 2
      && metrics.debtSavingsStructure.goalPaceRows > 0
      && metrics.debtSavingsStructure.contained
      && metrics.cashLowStructure?.grids === 1
      && metrics.cashLowStructure.panels === 4
      && metrics.cashLowStructure.headings === 4
      && metrics.cashLowStructure.charts === 4
      && metrics.cashLowStructure.exactTables === 4
      && metrics.cashLowStructure.notes === 4
      && metrics.cashLowStructure.minimumRows === 12
      && metrics.cashLowStructure.openingLowControls === 2
      && metrics.cashLowStructure.drawdownRows === 12
      && metrics.cashLowStructure.pressureControls === 2
      && metrics.cashLowStructure.contained),
    financialHealthConsumerPassed: !financialHealthConsumerScenarios.has(name) || Boolean(metrics.financialHealthStructure
      && metrics.financialHealthStructure.grids === 1
      && metrics.financialHealthStructure.panels === 4
      && metrics.financialHealthStructure.headings === 4
      && metrics.financialHealthStructure.charts === 4
      && metrics.financialHealthStructure.exactTables === 4
      && metrics.financialHealthStructure.netWorthSeriesControls === 3
      && metrics.financialHealthStructure.debtRows > 0
      && metrics.financialHealthStructure.forecastRows > 0
      && metrics.financialHealthStructure.notes === 2
      && metrics.financialHealthStructure.contained),
    analysisIncomeConsumerPassed: !analysisIncomeConsumerScenarios.has(name) || Boolean(metrics.incomeMarginStructure
      && metrics.incomeMarginStructure.grids === 1
      && metrics.incomeMarginStructure.panels === 4
      && metrics.incomeMarginStructure.charts === 4
      && metrics.incomeMarginStructure.exactTables === 4
      && metrics.incomeMarginStructure.notes === 4
      && metrics.incomeMarginStructure.sourceControls === 2
      && metrics.incomeMarginStructure.timingRows === 31
      && metrics.incomeMarginStructure.contained),
    analysisTemporalConsumerPassed: !analysisTemporalConsumerScenarios.has(name) || Boolean(metrics.temporalPressureStructure
      && metrics.temporalPressureStructure.grids === 1
      && metrics.temporalPressureStructure.panels === 4
      && metrics.temporalPressureStructure.charts === 4
      && metrics.temporalPressureStructure.exactTables === 4
      && metrics.temporalPressureStructure.notes === 4
      && metrics.temporalPressureStructure.heatCells === 35
      && metrics.temporalPressureStructure.weeklyControls === 2
      && metrics.temporalPressureStructure.upcomingRows === 31
      && metrics.temporalPressureStructure.dayControls === 2
      && metrics.temporalPressureStructure.contained),
    analysisDebtConsumerPassed: !analysisDebtConsumerScenarios.has(name) || Boolean(metrics.debtSavingsStructure
      && metrics.debtSavingsStructure.grids === 1
      && metrics.debtSavingsStructure.panels === 4
      && metrics.debtSavingsStructure.charts === 4
      && metrics.debtSavingsStructure.exactTables === 4
      && metrics.debtSavingsStructure.notes === 4
      && metrics.debtSavingsStructure.debtRows === 12
      && metrics.debtSavingsStructure.cardFlowControls === 2
      && metrics.debtSavingsStructure.cardFlowRows === 12
      && metrics.debtSavingsStructure.goalHistoryControls === 3
      && metrics.debtSavingsStructure.goalHistoryRows === 12
      && metrics.debtSavingsStructure.goalPaceControls === 2
      && metrics.debtSavingsStructure.goalPaceRows > 0
      && metrics.debtSavingsStructure.contained),
    analysisPanelSymmetryPassed: !metrics.analysisPanelSymmetry || metrics.analysisPanelSymmetry.maxDifference <= 1,
    analysisNaturalFlowPassed: !analysisNaturalFlowScenarios.has(name) || Boolean(metrics.analysisScrollOwnership
      && ["auto", "scroll"].includes(metrics.analysisScrollOwnership.routeOverflowY)
      && metrics.analysisScrollOwnership.nestedScrollOwners.length === 0
      && (!["analysis-trends", "analysis-trends-mobile"].includes(name)
        || metrics.analysisScrollOwnership.routeScrollHeight > metrics.analysisScrollOwnership.routeClientHeight)
      && (!analysisPatternLayoutScenarios.has(name) || (metrics.analysisScrollOwnership.patternLegendItems === 6
        && metrics.analysisScrollOwnership.patternLegendContained))),
    viewportHeightPassed: !metrics.viewportHeightOwnership || Boolean(
      ["hidden", "clip"].includes(metrics.viewportHeightOwnership.documentOverflowY)
      && ["hidden", "clip"].includes(metrics.viewportHeightOwnership.bodyOverflowY)
      && ["hidden", "clip"].includes(metrics.viewportHeightOwnership.rootOverflowY)
      && metrics.viewportHeightOwnership.documentScrollHeight <= metrics.viewportHeightOwnership.viewportHeight + 1
      && Math.abs(metrics.viewportHeightOwnership.shellHeight - metrics.viewportHeightOwnership.viewportHeight) <= 1
      && metrics.viewportHeightOwnership.shellBottom <= metrics.viewportHeightOwnership.viewportHeight + 1
      && metrics.viewportHeightOwnership.mainBottom <= metrics.viewportHeightOwnership.viewportHeight + 1
      && ["auto", "scroll"].includes(metrics.viewportHeightOwnership.routeOverflowY)
      && metrics.viewportHeightOwnership.routeCanScroll
    ),
    ...metrics,
    identityVersion: identity.version,
    manifestHash: identity.manifestHash
  });
  await context.close();
}

await runIteration({ id: "01", name: "shell-signature", viewport: { width: 1440, height: 1000 } });

await runIteration({
  id: "02",
  name: "rail-collapsed",
  viewport: { width: 1366, height: 900 },
  action: async (page) => {
    await page.getByRole("button", { name: "Colapsar el menú" }).click();
    await page.waitForTimeout(450);
  }
});

await runIteration({ id: "03", name: "type-numeric-hierarchy", viewport: { width: 1024, height: 768 } });

await runIteration({
  id: "03b",
  name: "overview-intermediate-rail",
  viewport: { width: 1024, height: 900 },
  action: async (page) => {
    await page.locator(".analysis-stack").scrollIntoViewIfNeeded();
  }
});

await runIteration({
  id: "04",
  name: "movement-error-state",
  viewport: { width: 1440, height: 1000 },
  action: async (page) => {
    await page.locator(".sidebar-add").click();
    await page.getByRole("dialog").getByRole("button", { name: "Guardar gasto" }).click();
    await page.getByRole("alert").waitFor();
  }
});

await runIteration({
  id: "05a",
  name: "category-personalization",
  viewport: { width: 1440, height: 1000 },
  route: "gastos",
  action: async (page) => {
    await page.getByRole("tab", { name: "Categorías" }).first().click();
    await page.getByRole("button", { name: "Nueva categoría" }).click();
  }
});

await runIteration({
  id: "05b",
  name: "category-editor",
  viewport: { width: 1440, height: 1000 },
  route: "gastos",
  action: async (page) => {
    await page.getByRole("tab", { name: "Categorías" }).first().click();
    await page.getByRole("button", { name: "Editar subcategoría Vivienda" }).click();
  }
});

await runIteration({
  id: "06a",
  name: "analysis-trends",
  viewport: { width: 1440, height: 1000 },
  route: "analisis",
  action: async (page) => {
    await page.getByRole("tab", { name: "Flujo de caja" }).click();
    await page.locator(".chart .sr-only table").first().waitFor({ state: "attached" });
    await page.waitForTimeout(450);
  }
});

await runIteration({
  id: "06b",
  name: "analysis-patterns",
  viewport: { width: 1024, height: 768 },
  route: "analisis",
  action: async (page) => {
    await page.getByRole("tab", { name: "Gastos" }).first().click();
    await page.locator(".chart .sr-only table").first().waitFor({ state: "attached" });
  }
});

await runIteration({
  id: "06c",
  name: "analysis-reading",
  viewport: { width: 1440, height: 1000 },
  route: "analisis",
  action: async (page) => {
    await page.locator(".analysis-health-grid .chart .sr-only table").nth(3).waitFor({ state: "attached" });
    await page.waitForTimeout(450);
  }
});

await runIteration({
  id: "06d",
  name: "analysis-budget",
  viewport: { width: 1024, height: 768 },
  route: "analisis",
  action: async (page) => {
    await page.getByRole("tab", { name: "Presupuesto" }).first().click();
    await page.locator(".chart .sr-only table").first().waitFor({ state: "attached" });
  }
});

await runIteration({
  id: "06e",
  name: "analysis-trends-mobile",
  viewport: { width: 390, height: 844 },
  route: "analisis",
  action: async (page) => {
    await page.getByRole("tab", { name: "Flujo de caja" }).click();
    await page.locator(".chart .sr-only table").first().waitFor({ state: "attached" });
    await page.waitForTimeout(450);
  }
});

await runIteration({
  id: "06f",
  name: "analysis-patterns-mobile",
  viewport: { width: 390, height: 844 },
  route: "analisis",
  action: async (page) => {
    await page.getByRole("tab", { name: "Gastos" }).first().click();
    await page.locator(".chart .sr-only table").first().waitFor({ state: "attached" });
  }
});

await runIteration({
  id: "06g",
  name: "analysis-reading-1366x641",
  viewport: { width: 1366, height: 641 },
  route: "analisis/indicadores",
  action: async (page) => {
    await page.locator(".analysis-health-grid .chart .sr-only table").nth(3).waitFor({ state: "attached" });
    await page.waitForTimeout(450);
  }
});

await runIteration({
  id: "06h",
  name: "analysis-budget-macbook-air-15",
  viewport: { width: 1440, height: 932 },
  route: "analisis/plan",
  action: async (page) => page.locator(".chart .sr-only table").first().waitFor({ state: "attached" })
});

await runIteration({
  id: "06i",
  name: "analysis-patterns-macbook-air-15",
  viewport: { width: 1440, height: 932 },
  route: "analisis/patrones-gasto",
  action: async (page) => page.locator(".chart .sr-only table").first().waitFor({ state: "attached" })
});

await runIteration({ id: "06j", name: "analysis-reports-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "analisis/reportes" });
await runIteration({ id: "06k", name: "analysis-reports-1366x641", viewport: { width: 1366, height: 641 }, route: "analisis/reportes" });
await runIteration({ id: "06l", name: "analysis-income-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "analisis/ingresos-margen", action: async (page) => page.locator(".analysis-income-grid .sr-only table").nth(3).waitFor({ state: "attached" }) });
await runIteration({ id: "06m", name: "analysis-income-mobile", viewport: { width: 390, height: 844 }, route: "analisis/ingresos-margen", action: async (page) => page.locator(".analysis-income-grid .sr-only table").nth(3).waitFor({ state: "attached" }) });
await runIteration({ id: "06n", name: "analysis-rhythm-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "analisis/ritmo-fechas", action: async (page) => page.locator(".analysis-temporal-grid .sr-only table").nth(3).waitFor({ state: "attached" }) });
await runIteration({ id: "06o", name: "analysis-rhythm-mobile", viewport: { width: 390, height: 844 }, route: "analisis/ritmo-fechas", action: async (page) => page.locator(".analysis-temporal-grid .sr-only table").nth(3).waitFor({ state: "attached" }) });
await runIteration({ id: "06p", name: "analysis-credit-goals-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "analisis/credito-metas", action: async (page) => page.locator(".analysis-debt-savings-grid .sr-only table").nth(3).waitFor({ state: "attached" }) });
await runIteration({ id: "06q", name: "analysis-credit-goals-mobile", viewport: { width: 390, height: 844 }, route: "analisis/credito-metas", action: async (page) => page.locator(".analysis-debt-savings-grid .sr-only table").nth(3).waitFor({ state: "attached" }) });
await runIteration({ id: "06r", name: "analysis-purchases-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "analisis/actividad-compras", action: async (page) => page.locator(".analysis-expense-activity-grid .sr-only table").nth(3).waitFor({ state: "attached" }) });
await runIteration({ id: "06s", name: "analysis-purchases-mobile", viewport: { width: 390, height: 844 }, route: "analisis/actividad-compras", action: async (page) => page.locator(".analysis-expense-activity-grid .sr-only table").nth(3).waitFor({ state: "attached" }) });

await runIteration({ id: "07", name: "gastos-tablet", viewport: { width: 1024, height: 768 }, route: "gastos" });
await runIteration({ id: "07a", name: "income-desktop", viewport: { width: 1440, height: 1000 }, route: "ingresos" });
await runIteration({ id: "07b", name: "accounts-desktop", viewport: { width: 1440, height: 1000 }, route: "cuentas" });
await runIteration({ id: "07c", name: "credit-desktop", viewport: { width: 1440, height: 1000 }, route: "credito" });
await runIteration({ id: "07d", name: "savings-desktop", viewport: { width: 1440, height: 1000 }, route: "metas" });
await runIteration({ id: "07e", name: "income-mobile", viewport: { width: 390, height: 844 }, route: "ingresos" });
await runIteration({ id: "07f", name: "accounts-mobile", viewport: { width: 390, height: 844 }, route: "cuentas" });
await runIteration({ id: "07g", name: "credit-mobile", viewport: { width: 390, height: 844 }, route: "credito" });
await runIteration({ id: "07h", name: "savings-mobile", viewport: { width: 390, height: 844 }, route: "metas" });
await runIteration({
  id: "07i",
  name: "account-removal-confirmation",
  viewport: { width: 1440, height: 1000 },
  route: "cuentas",
  action: async (page) => {
    await page.getByRole("button", { name: "Archivar Cuenta sueldo" }).click();
    await page.getByRole("group", { name: "Confirmar archivo de Cuenta sueldo" }).waitFor();
  }
});
await runIteration({
  id: "07j",
  name: "card-removal-confirmation",
  viewport: { width: 1440, height: 1000 },
  route: "credito",
  action: async (page) => {
    await page.getByRole("button", { name: "Borrar Visa Signature" }).click();
    await page.getByRole("group", { name: "Confirmar eliminación de Visa Signature" }).waitFor();
  }
});
await runIteration({ id: "08a", name: "overview-mobile", viewport: { width: 390, height: 844 } });
await runIteration({ id: "08b", name: "gastos-mobile-min", viewport: { width: 320, height: 800 }, route: "gastos" });

await runIteration({
  id: "09",
  name: "mobile-dialog-focus",
  viewport: { width: 390, height: 844 },
  reducedMotion: true,
  action: async (page) => {
    await page.getByRole("button", { name: "Añadir movimiento" }).click();
    await page.getByRole("dialog").waitFor();
  }
});

await runIteration({ id: "10a", name: "state-empty", viewport: { width: 390, height: 844 }, query: "?state=empty" });
await runIteration({ id: "10b", name: "state-error", viewport: { width: 1440, height: 1000 }, query: "?state=error" });
await runIteration({ id: "10c", name: "state-loading", viewport: { width: 1024, height: 768 }, query: "?state=loading", demo: false });
await runIteration({ id: "10d", name: "feedback-banner-consumer-1366x641", viewport: { width: 1366, height: 641 }, query: "?state=error", demo: false });

await runIteration({
  id: "11",
  name: "text-reflow-320-percent",
  viewport: { width: 1440, height: 1000 },
  fullPage: true,
  action: async (page) => {
    await page.evaluate(() => { document.documentElement.style.fontSize = "51.2px"; });
    await page.waitForFunction(() => document.documentElement.dataset.textZoom === "high");
  }
});

await runIteration({
  id: "12a",
  name: "movement-editor",
  viewport: { width: 1440, height: 1000 },
  route: "gastos",
  action: async (page) => {
    await page.getByRole("button", { name: "Editar Café camino al trabajo" }).click();
  }
});

await runIteration({
  id: "12b",
  name: "movement-delete-confirmation",
  viewport: { width: 1440, height: 1000 },
  route: "gastos",
  action: async (page) => {
    await page.getByRole("button", { name: "Eliminar Café camino al trabajo" }).click();
  }
});

await runIteration({ id: "13a", name: "local-backup-settings", viewport: { width: 1440, height: 1000 }, route: "settings/datos-respaldo" });

await runIteration({
  id: "13b",
  name: "backup-restore-confirmation",
  viewport: { width: 1440, height: 1000 },
  route: "settings/datos-respaldo",
  action: async (page) => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Exportar respaldo" }).click()
    ]);
    await page.getByLabel("Seleccionar respaldo JSON").setInputFiles(await download.path());
    await page.getByRole("button", { name: "Conservar datos actuales" }).waitFor();
  }
});

await runIteration({
  id: "13c",
  name: "backup-import-error",
  viewport: { width: 390, height: 844 },
  route: "settings/datos-respaldo",
  action: async (page) => {
    await page.getByLabel("Seleccionar respaldo JSON").setInputFiles({ name: "respaldo-invalido.json", mimeType: "application/json", buffer: Buffer.from("not-json") });
    await page.getByRole("alert").waitFor();
  }
});

await runIteration({
  id: "14a",
  name: "visual-kit-expense-search",
  viewport: { width: 1440, height: 1000 },
  route: "lab",
  demo: false,
  action: async (page) => {
    const search = page.locator("#kit-expense-search");
    await search.scrollIntoViewIfNeeded();
    await search.fill("café");
    await page.locator("#kit-expense-search-summary").filter({ hasText: "3 de 9" }).waitFor();
  }
});

await runIteration({
  id: "14b",
  name: "visual-kit-expense-search-compact",
  viewport: { width: 320, height: 800 },
  route: "lab",
  demo: false,
  action: async (page) => {
    const search = page.locator("#kit-expense-search");
    await search.scrollIntoViewIfNeeded();
    await search.fill("café");
    await page.locator("#kit-expense-search-summary").filter({ hasText: "3 de 9" }).waitFor();
  }
});

await runIteration({ id: "14c", name: "visual-kit-catalog-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab", demo: false });
await runIteration({ id: "14d", name: "visual-kit-catalog-1366x641", viewport: { width: 1366, height: 641 }, route: "lab", demo: false });
await runIteration({ id: "14e", name: "visual-kit-icons-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-icons", demo: false });
await runIteration({ id: "14f", name: "visual-kit-icons-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-icons", demo: false });
await runIteration({ id: "14g", name: "visual-kit-product-primitives-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-product-primitives", demo: false });
await runIteration({ id: "14h", name: "visual-kit-product-primitives-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-product-primitives", demo: false });
await runIteration({ id: "14i", name: "kit-primitives-consumer-overview-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "overview" });
await runIteration({ id: "14j", name: "kit-primitives-consumer-overview-1366x641", viewport: { width: 1366, height: 641 }, route: "overview" });
await runIteration({ id: "14k", name: "kit-primitives-consumer-settings-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "settings/apariencia" });
await runIteration({ id: "14l", name: "kit-primitives-consumer-settings-1366x641", viewport: { width: 1366, height: 641 }, route: "settings/apariencia" });
await runIteration({ id: "14la", name: "profiles-instrument-consumer-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "settings/perfiles" });
await runIteration({ id: "14lb", name: "profiles-instrument-consumer-1366x641", viewport: { width: 1366, height: 641 }, route: "settings/perfiles" });
await runIteration({ id: "14lc", name: "visual-kit-profiles-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-settings-profiles", demo: false });
await runIteration({ id: "14ld", name: "visual-kit-profiles-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-settings-profiles", demo: false });
const openProfileHub = async (page) => {
  await page.locator("#profile-hub-trigger").click();
  await page.locator(".perfil-menu").waitFor();
};
await runIteration({ id: "14lda", name: "profile-selection-hub-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "inicio/tarjetas", action: openProfileHub });
await runIteration({ id: "14ldc", name: "profile-selection-hub-dark-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "inicio/tarjetas", action: openProfileHub, darkMode: true });
await runIteration({ id: "14ldb", name: "profile-selection-hub-phone", viewport: { width: 390, height: 844 }, route: "inicio/tarjetas", action: async (page) => {
  await page.evaluate(() => {
    const registryKey = "flowtracker.v3.registry";
    const registry = JSON.parse(localStorage.getItem(registryKey));
    const active = registry.profiles.find((profile) => profile.id === registry.activeProfileId);
    const profileId = "visual-hub-secondary";
    const sourceDocument = localStorage.getItem(`flowtracker.v3.profile.${registry.activeProfileId}`);
    registry.profiles = [...registry.profiles.filter((profile) => profile.id !== profileId), { ...active, id: profileId, name: "Proyecto hogar", updatedAt: Date.now() }];
    localStorage.setItem(registryKey, JSON.stringify(registry));
    localStorage.setItem(`flowtracker.v3.profile.${profileId}`, sourceDocument);
    // La entrada sale sólo si el último perfil ya no se puede abrir.
    localStorage.setItem(registryKey, JSON.stringify({ ...registry, activeProfileId: "ya-no-existe" }));
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Selecciona un perfil" }).waitFor();
} });
await runIteration({ id: "14le", name: "visual-kit-data-resilience-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-settings-data", demo: false });
await runIteration({ id: "14lf", name: "visual-kit-data-resilience-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-settings-data", demo: false });
await runIteration({ id: "14lg", name: "data-resilience-consumer-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "settings/datos-respaldo" });
await runIteration({ id: "14lh", name: "data-resilience-consumer-1366x641", viewport: { width: 1366, height: 641 }, route: "settings/datos-respaldo" });
await runIteration({ id: "14m", name: "visual-kit-analysis-tabs-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-temporal", demo: false });
await runIteration({ id: "14n", name: "visual-kit-analysis-tabs-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-temporal", demo: false });
await runIteration({ id: "14o", name: "visual-kit-feedback-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-feedback", demo: false });
await runIteration({ id: "14p", name: "visual-kit-feedback-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-feedback", demo: false });
const openResetToast = async (page) => {
  await page.getByRole("button", { name: "Restablecer datos locales" }).click();
  await page.getByRole("button", { name: "Restablecer perfil", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Datos y preferencias restablecidos" }).waitFor();
};
await runIteration({ id: "14q", name: "feedback-toast-consumer-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "settings/datos-respaldo", demo: false, action: openResetToast });
await runIteration({ id: "14r", name: "feedback-toast-consumer-1366x641", viewport: { width: 1366, height: 641 }, route: "settings/datos-respaldo", demo: false, action: openResetToast });
await runIteration({ id: "14s", name: "visual-kit-domain-panel-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-analysis", demo: false });
await runIteration({ id: "14t", name: "visual-kit-domain-panel-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-analysis", demo: false });
await runIteration({ id: "14u", name: "visual-kit-guidance-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-analysis-guidance", demo: false, action: async (page) => page.locator("#kit-analysis-guidance .analysis-health-grid .chart .sr-only table").nth(3).waitFor({ state: "attached" }) });
await runIteration({ id: "14v", name: "visual-kit-guidance-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-analysis-guidance", demo: false, action: async (page) => page.locator("#kit-analysis-guidance .analysis-health-grid .chart .sr-only table").nth(3).waitFor({ state: "attached" }) });
await runIteration({ id: "14w", name: "visual-kit-navigation-selection-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-navigation", demo: false });
await runIteration({ id: "14x", name: "visual-kit-navigation-selection-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-navigation", demo: false });
await runIteration({ id: "14y", name: "identity-consumer-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/data", demo: false });
await runIteration({ id: "14z", name: "identity-consumer-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/data", demo: false });
await runIteration({ id: "14aa", name: "visual-kit-emoji-picker-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-composite-inputs", demo: false, action: async (page) => page.getByRole("button", { name: "Elegir emoji" }).click() });
await runIteration({ id: "14ab", name: "visual-kit-emoji-picker-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-composite-inputs", demo: false, action: async (page) => page.getByRole("button", { name: "Elegir emoji" }).click() });
await runIteration({ id: "14ac", name: "visual-kit-report-preview-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-analysis-report", demo: false });
await runIteration({ id: "14ad", name: "visual-kit-report-preview-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-analysis-report", demo: false });
await runIteration({ id: "14ae", name: "visual-kit-analysis-plan-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-analysis-plan", demo: false });
await runIteration({ id: "14af", name: "visual-kit-analysis-plan-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-analysis-plan", demo: false });
await runIteration({ id: "14ag", name: "visual-kit-analysis-patterns-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-analysis-patterns", demo: false });
await runIteration({ id: "14ah", name: "visual-kit-analysis-patterns-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-analysis-patterns", demo: false });
await runIteration({ id: "14ak", name: "visual-kit-analysis-purchases-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-analysis-purchases", demo: false });
await runIteration({ id: "14al", name: "visual-kit-analysis-purchases-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-analysis-purchases", demo: false });
await runIteration({ id: "14ai", name: "visual-kit-analysis-trends-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-analysis-trends", demo: false, action: async (page) => {
  await page.locator("#kit-analysis-trends").getByRole("radio", { name: /^Mes\./ }).click();
  await page.waitForTimeout(450);
} });
await runIteration({ id: "14aj", name: "visual-kit-analysis-trends-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-analysis-trends", demo: false, action: async (page) => {
  await page.locator("#kit-analysis-trends").getByRole("radio", { name: /^Año\./ }).click();
  await page.waitForTimeout(450);
} });
await runIteration({ id: "14ak", name: "visual-kit-calendar-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-calendar", demo: false, action: async (page) => {
  await page.locator("#kit-calendar .financial-calendar-instrument").waitFor();
} });
await runIteration({ id: "14al", name: "visual-kit-calendar-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-calendar", demo: false, action: async (page) => {
  await page.locator("#kit-calendar .financial-calendar-instrument").waitFor();
} });
await runIteration({ id: "14am", name: "home-calendar-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "inicio/calendario", action: async (page) => {
  await page.getByRole("tabpanel", { name: "Inicio · Calendario" }).waitFor();
} });
await runIteration({ id: "14an", name: "home-calendar-1366x641", viewport: { width: 1366, height: 641 }, route: "inicio/calendario", action: async (page) => {
  await page.getByRole("tabpanel", { name: "Inicio · Calendario" }).waitFor();
} });
await runIteration({ id: "14ao", name: "visual-kit-overview-instruments-macbook-air-15", viewport: { width: 1440, height: 932 }, route: "lab/kit-overview", action: async (page) => {
  await page.locator("#kit-overview .kit-overview-instruments").waitFor();
} });
await runIteration({ id: "14ap", name: "visual-kit-overview-instruments-1366x641", viewport: { width: 1366, height: 641 }, route: "lab/kit-overview", action: async (page) => {
  await page.locator("#kit-overview .kit-overview-instruments").waitFor();
} });

await runIteration({
  id: "15a",
  name: "dark-overview-desktop",
  viewport: { width: 1440, height: 1000 },
  route: "overview",
  darkMode: true
});

await runIteration({
  id: "15b",
  name: "dark-analysis-desktop",
  viewport: { width: 1440, height: 1000 },
  route: "analisis",
  darkMode: true,
  action: async (page) => {
    await page.getByRole("tab", { name: "Flujo de caja" }).click();
    await page.locator(".chart .sr-only table").first().waitFor({ state: "attached" });
  }
});

await runIteration({
  id: "15c",
  name: "dark-analysis-mobile",
  viewport: { width: 390, height: 844 },
  route: "analisis",
  darkMode: true,
  action: async (page) => {
    await page.getByRole("tab", { name: "Flujo de caja" }).click();
    await page.locator(".chart .sr-only table").first().waitFor({ state: "attached" });
  }
});

await runIteration({
  id: "16a",
  name: "account-create-mobile",
  viewport: { width: 390, height: 844 },
  route: "cuentas",
  action: async (page) => page.getByRole("button", { name: "Nueva cuenta" }).click()
});

await runIteration({
  id: "16b",
  name: "card-create-mobile",
  viewport: { width: 390, height: 844 },
  route: "credito",
  action: async (page) => page.getByRole("button", { name: "Nueva tarjeta" }).click()
});

await runIteration({
  id: "16c",
  name: "goal-create-mobile",
  viewport: { width: 390, height: 844 },
  route: "metas",
  action: async (page) => page.getByRole("button", { name: "Nueva meta" }).click()
});

await runIteration({
  id: "16d",
  name: "account-transfer-desktop",
  viewport: { width: 1440, height: 1000 },
  route: "cuentas/movimientos",
  action: async (page) => page.getByRole("button", { name: "Mover dinero" }).click()
});

await runIteration({
  id: "16e",
  name: "card-payment-mobile",
  viewport: { width: 390, height: 844 },
  route: "credito",
  action: async (page) => page.getByRole("button", { name: "Pagar tarjeta" }).first().click()
});

await runIteration({
  id: "16f",
  name: "goal-contribution-desktop",
  viewport: { width: 1440, height: 1000 },
  route: "metas",
  action: async (page) => page.getByRole("button", { name: "Aportar a Fondo de emergencia" }).click()
});

await runIteration({
  id: "17a",
  name: "account-validation-mobile",
  viewport: { width: 390, height: 844 },
  route: "cuentas",
  action: async (page) => {
    await page.getByRole("button", { name: "Nueva cuenta" }).click();
    await page.getByRole("button", { name: "Crear cuenta" }).click();
  }
});

await runIteration({
  id: "17b",
  name: "card-validation-mobile",
  viewport: { width: 390, height: 844 },
  route: "credito",
  action: async (page) => {
    await page.getByRole("button", { name: "Nueva tarjeta" }).click();
    await page.getByRole("button", { name: "Crear tarjeta" }).click();
  }
});

await runIteration({
  id: "17c",
  name: "goal-validation-mobile",
  viewport: { width: 390, height: 844 },
  route: "metas",
  action: async (page) => {
    await page.getByRole("button", { name: "Nueva meta" }).click();
    await page.getByRole("button", { name: "Crear meta" }).click();
  }
});

await runIteration({
  id: "17d",
  name: "transfer-validation-desktop",
  viewport: { width: 1440, height: 1000 },
  route: "cuentas/movimientos",
  action: async (page) => {
    await page.getByRole("button", { name: "Mover dinero" }).click();
    await page.getByRole("button", { name: "Transferir" }).click();
  }
});

await runIteration({
  id: "17e",
  name: "payment-validation-mobile",
  viewport: { width: 390, height: 844 },
  route: "credito",
  action: async (page) => {
    await page.getByRole("button", { name: "Pagar tarjeta" }).first().click();
    await page.getByRole("button", { name: "Registrar pago" }).click();
  }
});

await runIteration({
  id: "17f",
  name: "contribution-validation-desktop",
  viewport: { width: 1440, height: 1000 },
  route: "metas",
  action: async (page) => {
    await page.getByRole("button", { name: "Aportar a Fondo de emergencia" }).click();
    await page.getByRole("button", { name: "Reservar", exact: true }).click();
  }
});

await runIteration({
  id: "18a",
  name: "source-validation-mobile",
  viewport: { width: 390, height: 844 },
  route: "ingresos",
  action: async (page) => {
    await page.getByRole("tab", { name: "Categorías" }).first().click();
    await page.getByRole("button", { name: "Nueva fuente de ingreso" }).click();
    await page.getByRole("button", { name: "Crear fuente" }).click();
  }
});

await runIteration({
  id: "18b",
  name: "category-validation-mobile",
  viewport: { width: 390, height: 844 },
  route: "gastos",
  action: async (page) => {
    await page.getByRole("tab", { name: "Categorías" }).first().click();
    await page.getByRole("button", { name: "Nueva categoría" }).click();
    await page.getByRole("button", { name: "Crear categoría" }).click();
  }
});

await runIteration({
  id: "18c",
  name: "profile-validation-desktop",
  viewport: { width: 1440, height: 1000 },
  route: "settings/perfiles",
  action: async (page) => {
    await page.getByRole("button", { name: "Nuevo perfil" }).click();
    await page.getByRole("button", { name: "Crear perfil" }).click();
  }
});

await runIteration({
  id: "19a",
  name: "category-group-removal-confirmation",
  viewport: { width: 1440, height: 1000 },
  route: "gastos",
  action: async (page) => {
    await page.getByRole("tab", { name: "Categorías" }).first().click();
    await page.getByRole("button", { name: "Editar categoría Esenciales" }).click();
    await page.getByRole("button", { name: "Retirar", exact: true }).first().click();
  }
});

await runIteration({
  id: "19b",
  name: "category-removal-confirmation",
  viewport: { width: 390, height: 844 },
  route: "categorias",
  action: async (page) => {
    // Categorías por grupo: una categoría nueva, y su hoja pide confirmar el retiro.
    await page.locator(".category-board-group").filter({ hasText: "Estilo de vida" }).getByRole("button", { name: /^Nueva categoría en / }).click();
    await page.getByPlaceholder("Ej. Comer fuera").fill("Categoría temporal QA");
    await page.getByRole("dialog").getByRole("button", { name: "Guardar", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached", timeout: 4000 }).catch(() => {});
    await page.getByRole("button", { name: "Categoría temporal QA" }).click();
    await page.getByRole("button", { name: "Retirar la categoría" }).click();
  }
});

await runIteration({
  id: "20a",
  name: "demo-replacement-confirmation",
  viewport: { width: 1440, height: 1000 },
  route: "lab/data",
  demo: false,
  action: async (page) => page.getByRole("button", { name: "Cargar demo completa" }).click()
});

await runIteration({
  id: "20b",
  name: "reset-replacement-confirmation",
  viewport: { width: 390, height: 844 },
  route: "settings/datos-respaldo",
  action: async (page) => page.getByRole("button", { name: "Restablecer datos locales" }).click()
});

await runIteration({
  id: "21a",
  name: "date-picker-mobile",
  viewport: { width: 390, height: 844 },
  route: "overview",
  action: async (page) => {
    await page.locator(".add-command:visible").first().click();
    await page.getByRole("button", { name: "Fecha del movimiento" }).click();
  }
});

await runIteration({
  id: "21b",
  name: "select-overlay-mobile",
  viewport: { width: 390, height: 844 },
  route: "overview",
  action: async (page) => {
    await page.locator(".add-command:visible").first().click();
    await page.getByRole("combobox", { name: "Pagado con" }).click();
  }
});

await runIteration({
  id: "22a",
  name: "month-picker-mobile",
  viewport: { width: 390, height: 844 },
  route: "overview",
  action: async (page) => page.locator(".month-label:visible").first().click()
});

await runIteration({
  id: "23a",
  name: "analysis-tooltip-mobile",
  viewport: { width: 390, height: 844 },
  route: "analisis",
  action: async (page) => {
    await page.getByRole("tab", { name: "Flujo de caja" }).click();
    const sector = page.locator(".recharts-pie-sector path").first();
    await sector.waitFor({ state: "visible" });
    const donut = page.locator(".donut-wrap .recharts-wrapper");
    await donut.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    const bounds = await donut.boundingBox();
    if (!bounds) throw new Error("No se pudo medir la dona interactiva.");
    await page.mouse.move(bounds.x + bounds.width * 0.42, bounds.y + bounds.height * 0.08);
    await page.locator(".chart-tt").waitFor({ state: "visible" });
    await page.waitForFunction(() => Number.parseFloat(getComputedStyle(document.querySelector(".donut-total")).opacity) === 0);
  }
});

await runIteration({
  id: "24a",
  name: "modal-command-shortcut-mobile",
  viewport: { width: 390, height: 844 },
  route: "overview",
  action: async (page) => {
    await page.locator(".add-command:visible").first().click();
    await page.keyboard.press("Control+K");
    await page.waitForTimeout(50);
  }
});

await runIteration({
  id: "25a",
  name: "command-palette-mobile",
  viewport: { width: 390, height: 844 },
  route: "overview",
  action: async (page) => {
    await page.keyboard.press("Control+K");
    await page.getByPlaceholder("Busca una sección, una acción o escribe «taxi 12.50 yape»…").waitFor();
    await page.waitForTimeout(50);
  }
});

await runIteration({
  id: "26a",
  name: "emoji-picker-mobile",
  viewport: { width: 390, height: 844 },
  route: "gastos",
  action: async (page) => {
    await page.getByRole("tab", { name: "Categorías" }).first().click();
    await page.getByRole("button", { name: "Nueva categoría" }).click();
    await page.getByRole("button", { name: "Elegir emoji" }).click();
    await page.waitForTimeout(50);
  }
});

await runIteration({
  id: "27a",
  name: "time-picker-mobile",
  viewport: { width: 390, height: 844 },
  route: "overview",
  action: async (page) => {
    await page.locator(".add-command:visible").first().click();
    /* Desde 2026-10-03 la hora va de 1 a 12 con a. m./p. m. aparte, y un gasto
       nuevo de hoy trae la hora de ahora propuesta: se quita y se elige 9 a. m. */
    const propuesta = page.locator(".timefield .timefield-clear:not([disabled])");
    if (await propuesta.count() === 1) await propuesta.click();
    await page.getByRole("combobox", { name: "Hora del movimiento · horas" }).click();
    await page.getByRole("option", { name: "9", exact: true }).click();
    await page.getByRole("combobox", { name: "Hora del movimiento · a. m. o p. m." }).click();
    await page.getByRole("option", { name: "a. m.", exact: true }).click();
    await page.getByRole("combobox", { name: "Hora del movimiento · minutos" }).click();
  }
});

await runIteration({
  id: "28a",
  name: "category-picker-keyboard-mobile",
  viewport: { width: 390, height: 844 },
  route: "overview",
  action: async (page) => {
    await page.locator(".add-command:visible").first().click();
    await page.waitForTimeout(220);
    await page.getByRole("radio", { name: "Alimentación" }).focus();
    await page.keyboard.press("ArrowRight");
  }
});

await runIteration({
  id: "29a",
  name: "movement-segments-keyboard-mobile",
  viewport: { width: 390, height: 844 },
  route: "overview",
  action: async (page) => {
    await page.locator(".add-command:visible").first().click();
    await page.waitForTimeout(220);
    await page.getByRole("radio", { name: "Gasto" }).focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await page.getByRole("radio", { name: "Flexible" }).focus();
    await page.keyboard.press("ArrowLeft");
    await page.locator(".movement-dialog").evaluate((node) => { node.scrollTop = 1; });
  }
});

await runIteration({
  id: "30a",
  name: "analysis-horizon-keyboard-mobile",
  viewport: { width: 390, height: 844 },
  route: "analisis",
  action: async (page) => {
    await page.getByRole("tab", { name: "Flujo de caja" }).click();
    const selectedHorizon = page.locator('.trend-range [role="radio"][aria-checked="true"]');
    await selectedHorizon.focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => document.querySelector('.trend-range [role="radio"][aria-checked="true"]')?.textContent?.trim() === "Semestre");
    await page.locator(".chart .sr-only table").first().waitFor({ state: "attached" });
  }
});

await runIteration({
  id: "31a",
  name: "analysis-series-toggle-mobile",
  viewport: { width: 390, height: 844 },
  route: "analisis",
  action: async (page) => {
    await page.getByRole("tab", { name: "Gastos" }).click();
    const spendingShare = page.getByRole("button", { name: "Ocultar serie Parte del gasto" });
    await spendingShare.focus();
    await page.keyboard.press("Space");
    await page.getByRole("button", { name: "Mostrar serie Parte del gasto" }).waitFor();
    await page.waitForTimeout(450);
  }
});

await runIteration({
  id: "32a",
  name: "overview-carousel-keyboard-mobile",
  viewport: { width: 390, height: 844 },
  route: "overview",
  action: async (page) => {
    const next = page.locator('.carousel-arrow.down[aria-label^="Tarjeta siguiente:"]');
    await next.focus();
    await page.keyboard.press("End");
    await page.waitForFunction(() => {
      const slides = document.querySelectorAll(".carousel-card").length;
      return document.querySelector('.carousel-card[aria-hidden="false"]')?.getAttribute("aria-label")?.startsWith(`${slides} de ${slides}:`);
    });
    await page.waitForTimeout(450);
  }
});

await runIteration({
  id: "33a",
  name: "analysis-donut-inspect-mobile",
  viewport: { width: 390, height: 844 },
  route: "analisis",
  action: async (page) => {
    await page.getByRole("tab", { name: "Flujo de caja" }).click();
    const firstAvailableSegment = page.locator(".donut-legend-button").first();
    await firstAvailableSegment.waitFor({ state: "visible" });
    await firstAvailableSegment.focus();
    await page.keyboard.press("Space");
    await page.locator('.donut-legend-button[aria-pressed="true"]').waitFor();
    await page.waitForTimeout(450);
  }
});

await runIteration({
  id: "34a",
  name: "visual-kit-progress-states",
  viewport: { width: 1440, height: 1000 },
  route: "lab",
  demo: false,
  action: async (page) => {
    await page.locator(".progress-specimens").scrollIntoViewIfNeeded();
    await page.waitForTimeout(450);
  }
});

await runIteration({
  id: "35a",
  name: "analysis-guidance-calculation",
  viewport: { width: 1440, height: 1000 },
  route: "analisis",
  action: async (page) => {
    const summary = page.locator(".guidance-calc summary").first();
    await summary.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector(".guidance-calc")?.hasAttribute("open"));
    await page.waitForTimeout(220);
  }
});

await runIteration({
  id: "36a",
  name: "analysis-budget-fixed-shares-mobile",
  viewport: { width: 390, height: 844 },
  route: "analisis",
  action: async (page) => {
    await page.getByRole("tab", { name: "Presupuesto" }).first().click();
    await page.locator(".fixed-audit").waitFor();
    await page.locator(".chart .sr-only table").first().waitFor({ state: "attached" });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.mouse.move(4, 72);
    await page.waitForTimeout(450);
  }
});

await runIteration({
  id: "37a",
  name: "savings-goal-summary-mobile",
  viewport: { width: 390, height: 844 },
  route: "metas",
  action: async (page) => {
    await page.locator(".goal-portfolio-summary").scrollIntoViewIfNeeded();
    await page.waitForTimeout(220);
  }
});

await runIteration({
  id: "38a",
  name: "account-liquidity-summary-mobile",
  viewport: { width: 390, height: 844 },
  route: "cuentas",
  action: async (page) => {
    await page.locator(".account-liquidity-summary").scrollIntoViewIfNeeded();
    await page.waitForTimeout(220);
  }
});

await runIteration({
  id: "39a",
  name: "analysis-month-journey-mobile",
  viewport: { width: 390, height: 844 },
  route: "analisis",
  action: async (page) => {
    await page.getByRole("tab", { name: "Flujo de caja" }).click();
    const journey = page.locator('.analysis-trend-main .chart[data-chart-curve="step"]');
    await journey.waitFor();
    await journey.scrollIntoViewIfNeeded();
    await page.waitForTimeout(450);
  }
});

const openAnnualAnalysis = async (page) => {
  await page.getByRole("tab", { name: "Flujo de caja" }).click();
  await page.getByRole("radio", { name: "Año. Doce meses hasta el mes seleccionado" }).click();
  await page.waitForFunction(() => document.querySelector('.trend-range [role="radio"][aria-checked="true"]')?.textContent?.trim() === "Año");
  await page.locator('.trend-detail-rows[aria-label="Ingresos, gastos y margen por mes"] .trend-detail-row').nth(12).waitFor();
};

await runIteration({
  id: "40a",
  name: "analysis-year-macbook-air-15",
  viewport: { width: 1440, height: 932 },
  route: "analisis",
  action: openAnnualAnalysis
});

await runIteration({
  id: "40b",
  name: "analysis-year-1366x641",
  viewport: { width: 1366, height: 641 },
  route: "analisis",
  action: openAnnualAnalysis
});

await browser.close();

const approvedViewports = [`${MACBOOK_AIR_15.width}x${MACBOOK_AIR_15.height}`, `${DESKTOP_COMPACT_HEIGHT.width}x${DESKTOP_COMPACT_HEIGHT.height}`];
const report = {
  build: identity.build,
  baseUrl,
  approvedViewports,
  result: results.every((item) => !item.crashed && approvedViewports.includes(item.viewport) && !item.overflow && !item.kitHorizontalOverflow && item.internalHorizontalOverflows.length === 0 && item.internalVerticalOverflows.length === 0 && item.axisScalePassed && item.compositionChartPassed && item.intermediateOverviewPassed && item.safeConfirmationPassed && item.darkThemePassed && item.checkboxAlignmentPassed && item.fieldValidationPassed && item.datePickerPassed && item.selectOverlayPassed && item.monthPickerPassed && item.chartTooltipPassed && item.modalShortcutPassed && item.commandPalettePassed && item.emojiPickerPassed && item.timePickerPassed && item.categoryPickerPassed && item.movementSegmentsPassed && item.analysisHorizonPassed && item.analysisYearPassed && item.chartSeriesPassed && item.carouselPassed && item.donutInspectPassed && item.progressTrackPassed && item.guidanceCalculationPassed && item.fixedAuditPassed && item.savingsSummaryPassed && item.accountLiquidityPassed && item.monthlyJourneyPassed && item.visualKitCatalogPassed && item.visualKitIconsPassed && item.visualKitProductPrimitivesPassed && item.productPrimitiveOverviewPassed && item.productPrimitiveSettingsPassed && item.profilesInstrumentConsumerPassed && item.visualKitProfilesPassed && item.visualKitDataResiliencePassed && item.dataResilienceConsumerPassed && item.dataResilienceStatePassed && item.identityConsumerPassed && item.analysisRailSelectionPassed && item.visualKitShellPassed && item.desktopShellConsumerPassed && item.visualKitFeedbackPassed && item.visualKitCalendarPassed && item.homeCalendarConsumerPassed && item.visualKitOverviewPassed && item.overviewInstrumentConsumerPassed && item.feedbackBannerConsumerPassed && item.feedbackToastConsumerPassed && item.visualKitDomainPanelPassed && item.domainPanelConsumerPassed && item.visualKitAnalysisPrimitivesPassed && item.analysisPrimitiveConsumerPassed && item.visualKitReportPreviewPassed && item.reportPreviewConsumerPassed && item.visualKitAnalysisPlanPassed && item.analysisPlanConsumerPassed && item.visualKitAnalysisPatternsPassed && item.analysisPatternsConsumerPassed && item.visualKitAnalysisPurchasesPassed && item.analysisPurchasesConsumerPassed && item.visualKitAnalysisTrendsPassed && item.analysisTrendsConsumerPassed && item.visualKitGuidancePassed && item.analysisGuidanceConsumerPassed && item.visualKitFinancialHealthPassed && item.financialHealthConsumerPassed && item.analysisIncomeConsumerPassed && item.analysisTemporalConsumerPassed && item.analysisDebtConsumerPassed && item.analysisPanelSymmetryPassed && item.analysisNaturalFlowPassed && item.viewportHeightPassed && item.runtimeErrors.length === 0 && item.mainVisible && item.clippedInteractive.length === 0 && item.obscuredByBottomNav.length === 0 && (!item.reducedMotion || item.nonInstantAnimations === 0)) ? "passed" : "failed",
  iterations: results
};
fs.writeFileSync(path.join(outputRoot, "visual-qa-report.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (report.result !== "passed") process.exitCode = 1;
