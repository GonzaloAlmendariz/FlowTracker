#!/usr/bin/env node

import { chromium } from "./lib/navegador.mjs";
import fs from "node:fs";
import path from "node:path";
import { sembrarSesion } from "./lib/qa-session.mjs";

const baseUrl = process.argv[2] || "http://127.0.0.1:4173";
const outputRoot = path.resolve(process.argv[3] || ".identity-build/qa-house-preview");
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
const iterations = [];

async function inspect({ id, name, route, viewport, reducedMotion = false, houseChecks = false, collapseRail = false, tab, searchChecks = false }) {
  const context = await browser.newContext({ viewport, reducedMotion: reducedMotion ? "reduce" : "no-preference" });
  await sembrarSesion(context);
  const page = await context.newPage();
  const runtimeErrors = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (message) => message.type() === "error" && runtimeErrors.push(message.text()));

  // Every inspection runs against the same rich fictional profile, but each
  // context remains isolated from the user's local browser data.
  await page.goto(`${baseUrl}/#lab/data`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Cargar demo completa/ }).click();
  await page.waitForTimeout(800); // una confirmación no se acepta antes de 700 ms
  await page.getByRole("button", { name: "Cargar demo", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Demo completa cargada" }).waitFor();
  await page.goto(`${baseUrl}/#${route}`, { waitUntil: "networkidle" });
  // Las lecturas llegan perezosas (lazy + Suspense): medir con los gráficos ya pintados.
  await page.waitForFunction(() => !document.querySelector(".chart-loading"), null, { timeout: 8_000 }).catch(() => {});
  if (tab) {
    await page.getByRole("tab", { name: tab }).click();
    if (tab === "Flujo de caja") await page.locator(".chart .sr-only table").first().waitFor({ state: "attached" });
  }
  if (collapseRail) {
    await page.getByRole("button", { name: "Colapsar el menú" }).click();
    await page.waitForTimeout(450);
  } else {
    await page.waitForTimeout(reducedMotion ? 40 : 560);
  }

  const measurements = await page.evaluate(({ reduce }) => {
    const pick = (selector) => document.querySelector(selector);
    const css = (selector) => {
      const node = pick(selector);
      return node ? getComputedStyle(node) : null;
    };
    const rect = (selector) => pick(selector)?.getBoundingClientRect() ?? null;
    const visible = (node) => {
      if (!node) return false;
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && box.width > 0 && box.height > 0;
    };
    const sidebarRect = rect(".sidebar");
    const sidebarStyle = css(".sidebar");
    const main = css(".main-content");
    const monthRect = rect(".month-label");
    const metric = css(".metric > strong");
    const paper = css(".paper-section");
    const transactionSvg = css(".sidebar nav svg");
    const topbar = css(".topbar");
    const toggles = [...document.querySelectorAll(".toggle")].map((node) => {
      const knob = node.querySelector("span");
      return {
        state: node.getAttribute("aria-checked"),
        width: node.getBoundingClientRect().width,
        height: node.getBoundingClientRect().height,
        knobLeft: knob ? Number.parseFloat(getComputedStyle(knob).left) : null,
        knobSize: knob ? knob.getBoundingClientRect().width : null
      };
    });
    const mobileAddRect = rect(".command-actions .command-add") ?? rect(".mobile-add");
    const searchRect = rect(".flow-searchbar");
    const searchInputRect = rect("#transaction-search");
    const runningAnimations = document.getAnimations({ subtree: true }).filter((animation) => animation.playState === "running");
    const nonInstantAnimationList = runningAnimations.filter((animation) => {
      const timing = animation.effect?.getComputedTiming();
      const duration = typeof timing?.duration === "number" ? timing.duration : 0;
      return duration > 1;
    });
    const nonInstantAnimationDetails = nonInstantAnimationList.map((animation) => {
      const target = animation.effect?.target;
      const timing = animation.effect?.getComputedTiming();
      return {
        target: target instanceof Element ? `${target.tagName.toLowerCase()}.${String(target.className || "").replaceAll(" ", ".")}` : "unknown",
        duration: typeof timing?.duration === "number" ? timing.duration : null,
        currentTime: typeof animation.currentTime === "number" ? animation.currentTime : null
      };
    });
    const visibleAddCommands = [...document.querySelectorAll(".add-command, .mobile-add")].filter(visible).length;
    const navLabel = pick(".sidebar nav a span");
    // Inicio › Resumen tras el Revamp: carrusel, cifras del ciclo, dos lecturas y las listas de tarjetas y cuentas.
    const homeOverview = pick(".home-view, main") ? {
      carousels: document.querySelectorAll("main .card-carousel").length,
      summaryStats: document.querySelectorAll("main .summary-stats").length,
      titles: [...document.querySelectorAll("main .domain-panel")].map((panel) => panel.querySelector("h2, h3")?.textContent?.trim() ?? "")
    } : null;
    const navRail = pick(".nav-subtabs");
    const activeSubtab = navRail?.querySelector(".nav-subtab.current") ?? null;
    const activeParent = pick(".sidebar nav a.current.parent");
    const generated = (value) => Boolean(value && !["none", "normal", '""'].includes(value));
    const navHierarchy = navRail && activeSubtab && activeParent ? {
      inlineBorder: Number.parseFloat(getComputedStyle(navRail).borderInlineStartWidth),
      connector: generated(getComputedStyle(navRail, "::before").content),
      activeMarker: generated(getComputedStyle(activeSubtab, "::before").content),
      parentMarker: generated(getComputedStyle(activeParent, "::after").content),
      activeShaded: !["transparent", "rgba(0, 0, 0, 0)"].includes(getComputedStyle(activeSubtab).backgroundColor),
      parentShaded: getComputedStyle(activeParent).backgroundImage !== "none"
        || !["transparent", "rgba(0, 0, 0, 0)"].includes(getComputedStyle(activeParent).backgroundColor)
    } : null;
    const topLevelLinks = [...document.querySelectorAll(".sidebar nav > .nav-item > a")];
    const publicNavigation = {
      labels: topLevelLinks.map((link) => link.textContent?.trim() ?? ""),
      currentLabel: topLevelLinks.find((link) => link.classList.contains("current"))?.textContent?.trim() ?? "",
      currentHref: topLevelLinks.find((link) => link.classList.contains("current"))?.getAttribute("href") ?? ""
    };
    const calendarInstrument = pick(".financial-calendar-instrument");
    const financialCalendar = calendarInstrument ? {
      instruments: document.querySelectorAll(".financial-calendar-instrument").length,
      directHeadings: [...calendarInstrument.children].filter((child) => child.classList.contains("panel-head")).length,
      grids: calendarInstrument.querySelectorAll('[role="grid"][aria-label="Días clave del mes"]').length,
      cells: calendarInstrument.querySelectorAll('[role="gridcell"]').length,
      legends: calendarInstrument.querySelectorAll(".ov-cal-legend li").length,
      summaries: calendarInstrument.querySelectorAll(".ov-cal-summary").length,
      inspectors: calendarInstrument.querySelectorAll(".ov-cal-inspector").length,
      selectedDays: calendarInstrument.querySelectorAll('.ov-cal-day[aria-selected="true"]').length,
      valueDays: calendarInstrument.querySelectorAll(".ov-cal-values").length,
      dailyTotals: calendarInstrument.querySelectorAll(".ov-cal-day-totals > div").length,
      selectedHomeTabs: document.querySelectorAll('[aria-label="Vistas de Inicio"] [role="tab"][aria-selected="true"]').length,
      contained: calendarInstrument.scrollWidth <= calendarInstrument.clientWidth + 1
    } : null;

    return {
      title: document.title,
      route: window.location.hash.slice(1),
      h1: pick("h1")?.textContent?.trim() ?? "",
      mainVisible: visible(pick("main")),
      bodyWidth: document.body.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
      sidebar: sidebarRect && {
        x: sidebarRect.x,
        width: sidebarRect.width,
        right: sidebarRect.right,
        borderRadius: sidebarStyle?.borderRadius,
        backdropFilter: sidebarStyle?.backdropFilter || sidebarStyle?.webkitBackdropFilter,
        backgroundImage: sidebarStyle?.backgroundImage
      },
      mainMarginLeft: main?.marginLeft ?? null,
      railCollapsed: pick(".app-shell")?.classList.contains("rail-collapsed") ?? false,
      navLabelVisible: visible(navLabel),
      month: monthRect && {
        width: monthRect.width,
        height: monthRect.height,
        label: pick(".month-label")?.getAttribute("aria-label")
      },
      metric: metric && { fontSize: metric.fontSize, fontWeight: metric.fontWeight },
      paperBackdropFilter: paper?.backdropFilter ?? null,
      transactionStrokeWidth: transactionSvg?.strokeWidth ?? null,
      topbarDisplay: topbar?.display ?? null,
      toggles,
      mobileAdd: mobileAddRect && { width: mobileAddRect.width, height: mobileAddRect.height },
      bottomNavDisplay: css(".bottom-nav")?.display ?? null,
      search: searchRect && {
        x: searchRect.x,
        right: searchRect.right,
        width: searchRect.width,
        inputWidth: searchInputRect?.width ?? 0
      },
      chartTables: document.querySelectorAll(".chart .sr-only table").length,
      homeOverview,
      navHierarchy,
      publicNavigation,
      financialCalendar,
      visibleAddCommands,
      runningAnimations: runningAnimations.length,
      nonInstantAnimations: nonInstantAnimationList.length,
      nonInstantAnimationDetails,
      reducedMotion: reduce
    };
  }, { reduce: reducedMotion });

  const assertions = {
    renders: measurements.mainVisible && measurements.h1.length > 0 && (measurements.route === route || measurements.route.startsWith(`${route}/`)),
    noHorizontalOverflow: measurements.bodyWidth <= measurements.viewportWidth + 1,
    noRuntimeErrors: runtimeErrors.length === 0,
    singleVisibleAddCommand: measurements.visibleAddCommands === 1
  };

  if (houseChecks) {
    Object.assign(assertions, {
      // identity 3.0.0 · house-taste materials.rail: the navigation rail is a solid
      // deep-olive slab carrying its own light-to-dark gradient (ASPECTO board),
      // not translucent chrome. The v2 backdrop-filter pin no longer applies; the
      // rail geometry and its --radius-overlay (24px) remain governed.
      materialRail: measurements.sidebar?.x === 12
        && measurements.sidebar?.width === 184
        && measurements.sidebar?.right === 196
        && measurements.sidebar?.borderRadius === "24px"
        && /linear-gradient/.test(measurements.sidebar?.backgroundImage ?? ""),
      contentOffset208: measurements.mainMarginLeft === "208px",
      governedMonthControl: measurements.month?.height === 34
        && measurements.month.width >= 152
        && measurements.month.label?.startsWith("Mes:"),
      overviewArchitecture: measurements.homeOverview?.carousels === 1
        && measurements.homeOverview.summaryStats === 1
        && ["Ingresos frente a gastos", "Evolución del patrimonio", "Tus tarjetas", "Tus cuentas"].every((title) => measurements.homeOverview.titles.includes(title)),
      shadingOnlyNavigation: measurements.navHierarchy?.inlineBorder === 0
        && measurements.navHierarchy.connector === false
        && measurements.navHierarchy.activeMarker === false
        && measurements.navHierarchy.parentMarker === false
        && measurements.navHierarchy.activeShaded
        && measurements.navHierarchy.parentShaded,
      solidDataSurface: !measurements.paperBackdropFilter || measurements.paperBackdropFilter === "none",
      twoLayerIconography: Number.parseFloat(measurements.transactionStrokeWidth) === 1.5
    });
  }

  if (collapseRail) {
    Object.assign(assertions, {
      collapsedRailGeometry: measurements.railCollapsed
        && measurements.sidebar?.x === 8
        && measurements.sidebar?.width === 48
        && measurements.mainMarginLeft === "64px",
      collapsedRailLabels: measurements.navLabelVisible === false
    });
  }

  /* `startsWith` y no `===`: al nombrar la pestaña (`settings/apariencia`)
     la comparación exacta dejó de entrar y las dos aserciones de abajo
     desaparecieron del informe. El gate seguía en verde sin medir nada. */
  if (route.startsWith("settings")) {
    Object.assign(assertions, {
      /* El interruptor se mide en Moneda y ciclo («Sumar los dólares en
         soles»): el tema se elige entre tres opciones, ya no es un sí o no. */
      masterSwitchGeometry: measurements.toggles.length >= 1
        && measurements.toggles.every((item) => item.width === 44 && item.height === 24),
      /* La posición del pulgar se pina por su SIMETRÍA, no por dos números.
         Clavados en 22 y 2, el pin decía que estaba bien un pulgar con 2 px
         arriba y 4 abajo dentro de la pista, y habría bloqueado el arreglo
         en vez de detectarlo. Lo que debe cumplirse es que el hueco sea el
         mismo a los dos lados, apagado y encendido. */
      masterSwitchStatePosition: (() => {
        const hueco = (item) => (item.height - item.knobSize) / 2;
        /* Con un solo interruptor puede no haber uno de cada estado: se
           mide la simetría de los que haya, en su posición. */
        if (!measurements.toggles.length) return false;
        return measurements.toggles.every((item) => item.state === "true"
          ? item.knobLeft === item.width - item.knobSize - hueco(item)
          : item.knobLeft === hueco(item));
      })()
    });
  }

  if (route === "credito") {
    Object.assign(assertions, {
      canonicalCreditDestination: measurements.route === "credito/resumen"
        && measurements.publicNavigation.currentLabel === "Crédito"
        && measurements.publicNavigation.currentHref === "#credito/resumen"
        && !measurements.publicNavigation.labels.includes("Deudas")
    });
  }

  if (route === "inicio/calendario") {
    Object.assign(assertions, {
      exactFinancialCalendar: measurements.financialCalendar?.instruments === 1
        && measurements.financialCalendar.directHeadings === 1
        && measurements.financialCalendar.grids === 1
        && measurements.financialCalendar.cells === 42
        // Sin leyenda a propósito (0c77c75, Gonzalo 2026-09-22): cada marca se lee por su forma.
        && measurements.financialCalendar.legends === 0
        && measurements.financialCalendar.summaries === 1
        && measurements.financialCalendar.inspectors === 1
        && measurements.financialCalendar.selectedDays === 1
        && measurements.financialCalendar.valueDays > 0
        && measurements.financialCalendar.dailyTotals <= 3
        && measurements.financialCalendar.selectedHomeTabs === 2
        && measurements.financialCalendar.contained
    });
  }

  if (searchChecks) {
    Object.assign(assertions, {
      desktopSearchContained: measurements.search?.x >= 0
        && measurements.search.right <= measurements.viewportWidth
        && measurements.search.width > 0
        && measurements.search.inputWidth >= 100
    });
  }

  if (tab === "Flujo de caja") assertions.chartEquivalents = measurements.chartTables >= 3;
  if (reducedMotion) assertions.reducedMotion = measurements.nonInstantAnimations === 0;

  const screenshot = path.join(outputRoot, `${id}-${name}.png`);
  await page.screenshot({ path: screenshot, fullPage: false, animations: "disabled" });
  iterations.push({
    id,
    name,
    route,
    viewport: `${viewport.width}x${viewport.height}`,
    screenshot: path.relative(process.cwd(), screenshot),
    assertions,
    passed: Object.values(assertions).every(Boolean),
    runtimeErrors,
    measurements,
    identityVersion: identity.version,
    manifestHash: identity.manifestHash
  });
  await context.close();
}

await inspect({ id: "01", name: "inicio-tarjetas-macbook-air-15", route: "inicio/resumen", viewport: MACBOOK_AIR_15, houseChecks: true });
await inspect({ id: "01b", name: "inicio-tarjetas-1366x641", route: "inicio/resumen", viewport: DESKTOP_COMPACT_HEIGHT, houseChecks: true });
await inspect({ id: "01c", name: "credito-macbook-air-15", route: "deudas/tarjetas", viewport: MACBOOK_AIR_15 });
await inspect({ id: "01d", name: "credito-1366x641", route: "deudas/tarjetas", viewport: DESKTOP_COMPACT_HEIGHT });
await inspect({ id: "01e", name: "credito-compromisos-macbook-air-15", route: "deudas/cuotas", viewport: MACBOOK_AIR_15 });
await inspect({ id: "01f", name: "credito-compromisos-1366x641", route: "deudas/cuotas", viewport: DESKTOP_COMPACT_HEIGHT });
await inspect({ id: "02", name: "inicio-tarjetas-collapsed-1366x641", route: "inicio/resumen", viewport: DESKTOP_COMPACT_HEIGHT, collapseRail: true });
await inspect({ id: "03", name: "gastos-macbook-air-15", route: "movimientos/gastos", viewport: MACBOOK_AIR_15 });
await inspect({ id: "04", name: "analisis-tendencias-1366x641", route: "movimientos/todos", viewport: DESKTOP_COMPACT_HEIGHT });
await inspect({ id: "05", name: "cuentas-macbook-air-15", route: "cuentas/resumen", viewport: MACBOOK_AIR_15 });
await inspect({ id: "06", name: "gastos-search-1366x641", route: "movimientos/gastos", viewport: DESKTOP_COMPACT_HEIGHT, searchChecks: true });
/* La pestaña se nombra: Ajustes ya no abre en Apariencia desde que existe
   Cuenta, y el pin contaba cero interruptores sin que eso fuera un defecto. */
await inspect({ id: "07", name: "settings-switches-macbook-air-15", route: "settings/moneda", viewport: MACBOOK_AIR_15 });
await inspect({ id: "08", name: "reduced-motion-1366x641", route: "inicio/resumen", viewport: DESKTOP_COMPACT_HEIGHT, reducedMotion: true });
await inspect({ id: "09", name: "inicio-calendario-macbook-air-15", route: "inicio/calendario", viewport: MACBOOK_AIR_15 });
await inspect({ id: "10", name: "inicio-calendario-1366x641", route: "inicio/calendario", viewport: DESKTOP_COMPACT_HEIGHT });

await browser.close();

const report = {
  build: identity.build,
  baseUrl,
  approvedViewports: [`${MACBOOK_AIR_15.width}x${MACBOOK_AIR_15.height}`, `${DESKTOP_COMPACT_HEIGHT.width}x${DESKTOP_COMPACT_HEIGHT.height}`],
  result: iterations.every((iteration) => iteration.passed && ["1440x932", "1366x641"].includes(iteration.viewport)) ? "passed" : "failed",
  iterations
};
fs.writeFileSync(path.join(outputRoot, "house-qa-report.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (report.result !== "passed") process.exitCode = 1;
