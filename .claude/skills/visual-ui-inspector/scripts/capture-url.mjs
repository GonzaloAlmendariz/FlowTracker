#!/usr/bin/env node
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const DEFAULT_VIEWPORTS = ["1440x1000", "390x844"];
const VIEWPORT_PROFILES = {
  "prosecnur-desktop": ["1710x1107", "1440x1000", "1280x800"],
};

function usage() {
  console.log(`Usage:
  node capture-url.mjs <url> [options]

Options:
  --out <dir>            Output directory. Default: /tmp/codex-ui-inspector
  --name <name>          Screenshot filename prefix. Default: capture
  --viewport <WxH>       Viewport. Can be repeated. Default: 1440x1000, 390x844
  --profile <name>       Viewport profile when no --viewport is passed. Options: prosecnur-desktop
  --selector <selector>  Wait for selector before capture.
  --wait-ms <ms>         Extra wait after load. Default: 250
  --full-page <bool>     Capture full page. Default: true
`);
}

function parseArgs(argv) {
  const args = {
    url: "",
    out: "/tmp/codex-ui-inspector",
    name: "capture",
    profile: "",
    viewports: [],
    selector: "",
    waitMs: 250,
    fullPage: true,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    }
    if (!args.url && !arg.startsWith("--")) {
      args.url = arg;
      continue;
    }
    if (arg === "--out") args.out = argv[++index] || args.out;
    else if (arg === "--name") args.name = argv[++index] || args.name;
    else if (arg === "--viewport") args.viewports.push(argv[++index]);
    else if (arg === "--profile") args.profile = argv[++index] || "";
    else if (arg === "--selector") args.selector = argv[++index] || "";
    else if (arg === "--wait-ms") args.waitMs = Number(argv[++index] || args.waitMs);
    else if (arg === "--full-page") args.fullPage = argv[++index] !== "false";
    else throw new Error(`Unknown argument: ${arg}`);
  }

  if (!args.url) {
    usage();
    process.exit(1);
  }

  if (args.profile && !VIEWPORT_PROFILES[args.profile]) {
    throw new Error(`Unknown profile "${args.profile}". Available profiles: ${Object.keys(VIEWPORT_PROFILES).join(", ")}`);
  }

  if (args.viewports.length === 0) {
    args.viewports = args.profile ? VIEWPORT_PROFILES[args.profile] : DEFAULT_VIEWPORTS;
  }

  return args;
}

function parseViewport(value) {
  const match = /^(\d+)x(\d+)$/i.exec(value || "");
  if (!match) throw new Error(`Invalid viewport "${value}". Use WIDTHxHEIGHT, e.g. 1440x1000.`);
  return { width: Number(match[1]), height: Number(match[2]), label: `${match[1]}x${match[2]}` };
}

function loadPlaywright() {
  const requireFromProject = createRequire(path.join(process.cwd(), "package.json"));
  try {
    return requireFromProject("@playwright/test");
  } catch (error) {
    throw new Error(
      `Could not resolve @playwright/test from ${process.cwd()}.\n` +
      `Install it as a dev dependency first, for example:\n` +
      `  pnpm add -D @playwright/test\n` +
      `  pnpm exec playwright install chromium\n\n` +
      `Original error: ${error.message}`,
    );
  }
}

const args = parseArgs(process.argv.slice(2));
const { chromium } = loadPlaywright();
const viewports = args.viewports.map(parseViewport);

await fs.mkdir(args.out, { recursive: true });

const browser = await chromium.launch();
const results = [];

try {
  for (const viewport of viewports) {
    const page = await browser.newPage({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 1,
    });

    await page.goto(args.url, { waitUntil: "domcontentloaded", timeout: 45_000 });
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    if (args.selector) {
      await page.waitForSelector(args.selector, { timeout: 15_000 });
    }
    if (args.waitMs > 0) {
      await page.waitForTimeout(args.waitMs);
    }

    const screenshotPath = path.join(args.out, `${args.name}-${viewport.label}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: args.fullPage });

    const summary = await page.evaluate(() => {
      const body = document.body;
      const doc = document.documentElement;
      const controls = Array.from(document.querySelectorAll("button, [role='button'], a, input, select, textarea"));
      const visibleControls = controls.filter((node) => {
        const rect = node.getBoundingClientRect();
        const style = window.getComputedStyle(node);
        return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
      });
      return {
        title: document.title,
        textLength: body?.innerText?.trim().length || 0,
        documentWidth: Math.max(body?.scrollWidth || 0, doc.scrollWidth || 0),
        documentHeight: Math.max(body?.scrollHeight || 0, doc.scrollHeight || 0),
        visibleControlCount: visibleControls.length,
      };
    });

    results.push({
      viewport: viewport.label,
      screenshotPath,
      ...summary,
    });

    await page.close();
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify({ url: args.url, results }, null, 2));
