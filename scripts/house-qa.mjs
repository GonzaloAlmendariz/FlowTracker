#!/usr/bin/env node

import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const baseUrl = process.argv[2] || "http://127.0.0.1:4173";
const outputRoot = path.resolve(process.argv[3] || ".identity-build/qa-house-preview");
fs.mkdirSync(outputRoot, { recursive: true });

const identity = {
  version: "1.1.0",
  manifestHash: "sha256:7dc104fa814e7f4221fa3b21ea3804e21a384a7cf4e8b762c16c8ab2ce3ac9cf",
  build: "local-vite-1.1.0-preview"
};

const browser = await chromium.launch({ headless: true });
const iterations = [];

async function inspect({ id, name, route, viewport, reducedMotion = false, houseChecks = false }) {
  const context = await browser.newContext({ viewport, reducedMotion: reducedMotion ? "reduce" : "no-preference" });
  const page = await context.newPage();
  const runtimeErrors = [];
  page.on("pageerror", (error) => runtimeErrors.push(error.message));
  page.on("console", (message) => message.type() === "error" && runtimeErrors.push(message.text()));
  await page.goto(`${baseUrl}/#${route}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(280);

  const measurements = await page.evaluate(({ checkHouse, reduce }) => {
    const pick = (selector) => document.querySelector(selector);
    const css = (selector) => {
      const node = pick(selector);
      return node ? getComputedStyle(node) : null;
    };
    const rect = (selector) => pick(selector)?.getBoundingClientRect() ?? null;
    const topbar = css(".topbar");
    const sidebarRect = rect(".sidebar");
    const main = css(".main-content");
    const period = css(".period-pill.current");
    const metric = css(".metric > strong");
    const paper = css(".paper-section");
    const pageFrame = css(".page-frame-body");
    const transactionSvg = css(".transaction-icon svg");
    const toggles = [...document.querySelectorAll(".toggle")].map((node) => {
      const knob = node.querySelector("span");
      return {
        state: node.getAttribute("aria-checked"),
        width: node.getBoundingClientRect().width,
        height: node.getBoundingClientRect().height,
        knobLeft: knob ? Number.parseFloat(getComputedStyle(knob).left) : null
      };
    });
    const mobileAdd = rect(".mobile-add");
    const bottomNav = css(".bottom-nav");
    const commandAdds = [...document.querySelectorAll('button[aria-label="Añadir movimiento"]')]
      .filter((node) => getComputedStyle(node).display !== "none").length;

    return {
      title: document.title,
      h1: pick("h1")?.textContent?.trim() ?? "",
      mainVisible: Boolean(rect("main")?.width),
      bodyWidth: document.body.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
      checkHouse,
      topbar: topbar && {
        display: topbar.display,
        borderRadius: topbar.borderRadius,
        backdropFilter: topbar.backdropFilter || topbar.webkitBackdropFilter
      },
      sidebar: sidebarRect && { x: sidebarRect.x, width: sidebarRect.width, right: sidebarRect.right },
      mainMarginLeft: main?.marginLeft ?? null,
      period: period && { height: period.height, active: pick(".period-pill.current")?.getAttribute("aria-current") },
      disabledPeriods: document.querySelectorAll(".period-pill:disabled").length,
      metric: metric && { fontSize: metric.fontSize, fontWeight: metric.fontWeight },
      paperBackdropFilter: paper?.backdropFilter ?? null,
      transactionStrokeWidth: transactionSvg?.strokeWidth ?? null,
      toggles,
      pageFrameDuration: pageFrame?.animationDuration ?? null,
      reducedMotion: reduce,
      mobileAdd: mobileAdd && { width: mobileAdd.width, height: mobileAdd.height },
      bottomNavDisplay: bottomNav?.display ?? null,
      commandAdds
    };
  }, { checkHouse: houseChecks, reduce: reducedMotion });

  const assertions = {
    renders: measurements.mainVisible && measurements.h1.length > 0,
    noHorizontalOverflow: measurements.bodyWidth <= measurements.viewportWidth + 1,
    noRuntimeErrors: runtimeErrors.length === 0,
    singleVisibleAddCommand: measurements.commandAdds === 1
  };

  if (houseChecks) {
    Object.assign(assertions, {
      materialCommandBar: measurements.topbar?.display === "grid"
        && Number.parseFloat(measurements.topbar.borderRadius) >= 16
        && measurements.topbar.backdropFilter !== "none",
      railFootprint240: measurements.sidebar?.x === 12
        && measurements.sidebar?.width === 216
        && measurements.sidebar?.right === 228
        && measurements.mainMarginLeft === "240px",
      periodControl: measurements.period?.height === "34px"
        && measurements.period.active === "date"
        && measurements.disabledPeriods === 2,
      kpiBand: measurements.metric?.fontSize === "21px"
        && Number.parseInt(measurements.metric.fontWeight, 10) >= 800,
      solidDataSurface: !measurements.paperBackdropFilter || measurements.paperBackdropFilter === "none",
      twoLayerIconography: Number.parseFloat(measurements.transactionStrokeWidth) === 1.5
    });
  }

  if (route === "settings") {
    Object.assign(assertions, {
      masterSwitchGeometry: measurements.toggles.length >= 2
        && measurements.toggles.every((item) => item.width === 44 && item.height === 24),
      masterSwitchStatePosition: measurements.toggles.some((item) => item.state === "true" && item.knobLeft === 22)
        && measurements.toggles.some((item) => item.state === "false" && item.knobLeft === 2)
    });
  }

  if (viewport.width === 390) {
    Object.assign(assertions, {
      compactNavigation: measurements.bottomNavDisplay === "grid",
      compactPrimaryTarget: Number(measurements.mobileAdd?.width) >= 44 && Number(measurements.mobileAdd?.height) >= 44
    });
  }

  if (reducedMotion) {
    const duration = Number.parseFloat(measurements.pageFrameDuration || "0");
    assertions.reducedMotion = Number.isFinite(duration) && duration <= 0.001;
  }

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

await inspect({ id: "01", name: "overview-1440-house", route: "overview", viewport: { width: 1440, height: 1000 }, houseChecks: true });
await inspect({ id: "02", name: "overview-1366", route: "overview", viewport: { width: 1366, height: 900 } });
await inspect({ id: "03", name: "transactions-1280", route: "transactions", viewport: { width: 1280, height: 800 } });
await inspect({ id: "04", name: "reports-1024", route: "reports", viewport: { width: 1024, height: 768 } });
await inspect({ id: "05", name: "overview-390", route: "overview", viewport: { width: 390, height: 844 } });
await inspect({ id: "06", name: "settings-switches", route: "settings", viewport: { width: 1440, height: 1000 } });
await inspect({ id: "07", name: "reduced-motion", route: "overview", viewport: { width: 1440, height: 1000 }, reducedMotion: true });

await browser.close();

const report = {
  build: identity.build,
  baseUrl,
  result: iterations.every((iteration) => iteration.passed) ? "passed" : "failed",
  iterations
};
fs.writeFileSync(path.join(outputRoot, "house-qa-report.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (report.result !== "passed") process.exitCode = 1;
