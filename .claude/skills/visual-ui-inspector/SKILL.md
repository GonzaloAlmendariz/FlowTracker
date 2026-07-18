---
name: visual-ui-inspector
description: Browser-based visual QA for frontend UI work. Use when Claude implements or reviews visual UI changes, redesigns, revamps, layout polish, responsive fixes, component styling, iconography, dashboards, forms, modals, menus, canvas-like screens, module-specific palettes, or any user-facing frontend where screenshots and real browser inspection are needed to verify that the interface actually renders correctly instead of relying only on static reasoning.
---

# Visual UI Inspector

Use real browser inspection as part of UI work. Do not rely only on TypeScript, unit tests, or mental rendering when the request is visual.

## Core Rule

For a meaningful UI revamp, layout change, component restyle, icon pass, responsive adjustment, or interaction polish:

1. Run the app or an isolated reproduction.
2. Open it with Playwright or an available browser automation tool.
3. Capture screenshots at the sizes that matter.
4. Inspect the screenshot and DOM for visible issues.
5. Iterate until the UI is legible, aligned, non-overlapping, and visually coherent.

Skip browser inspection only when the change is clearly non-visual, the app cannot be run locally, or a blocker outside the task prevents launch. State that limitation explicitly.

## Tool Choice

Prefer, in order:

1. A provided browser/Claude app browser tool, if available in the current session.
2. Project-local Playwright, installed as a development dependency.
3. A temporary Playwright install only after user approval.

For production apps, keep Playwright in `devDependencies`. Do not add it to runtime dependencies and do not import it from app code.

For Prosecnur, prefer the repo's own visual QA scripts before hand-rolling a
browser harness. `scripts/ui-quick-check.mjs` and `scripts/visual-qa.mjs` load
Playwright from `frontend/package.json` and know how to seed `.pulso` sessions.
Do not assume a separate `node_repl` or globally imported `playwright` package
has a Chromium browser installed.

## Playwright Setup

If a project does not already resolve `@playwright/test`:

```bash
pnpm add -D @playwright/test
pnpm exec playwright install chromium
```

Use the equivalent package manager for npm/yarn/bun. Prefer Chromium only unless cross-browser behavior is the task.

The browser binaries live in Playwright's local cache, not in the application bundle.

## Capture Workflow

Start the app with its normal dev command, usually:

```bash
pnpm dev
```

Then capture the relevant route from the project directory that has `@playwright/test` installed:

```bash
node ~/.claude/skills/visual-ui-inspector/scripts/capture-url.mjs \
  http://localhost:5173 \
  --out /tmp/codex-ui-inspector \
  --name screen
```

Use multiple viewports for responsive web surfaces:

```bash
node ~/.claude/skills/visual-ui-inspector/scripts/capture-url.mjs \
  http://localhost:5173 \
  --viewport 1440x1000 \
  --viewport 390x844 \
  --wait-ms 500
```

If the target is behind interaction, write a short Playwright script in the repo or a temporary file to click/type/navigate before screenshotting.

## Prosecnur Desktop Policy

When inspecting Prosecnur, treat it as a local desktop Electron/React app, not as a phone-responsive web app. Use desktop-only viewports unless the user explicitly asks for mobile/responsive behavior or the bug is specifically about a narrow viewport.

Default Prosecnur viewports:

- `1710x1107`: large local desktop working size.
- `1440x1000`: standard desktop baseline.
- `1280x800`: compact desktop.

Use the preset when the generic capture script is enough:

```bash
node ~/.claude/skills/visual-ui-inspector/scripts/capture-url.mjs \
  http://localhost:5173 \
  --profile prosecnur-desktop \
  --wait-ms 500
```

## Prosecnur Session Reuse

When checking a Prosecnur route with a real `.pulso` project, preserve the
loaded session. If `scripts/ui-quick-check.mjs --project ... --keep-servers`
prints a `url`, `api`, and `session`, reuse that browser state instead of
opening a fresh app with no project.

Manual Playwright scripts should mirror `ui-quick-check`:

```js
import { createRequire } from "node:module";
import path from "node:path";

const requireFromFrontend = createRequire(path.join(process.cwd(), "frontend", "package.json"));
const { chromium } = requireFromFrontend("@playwright/test");

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await context.addInitScript(({ sessionId, layoutPreset }) => {
  if (layoutPreset) window.localStorage.setItem("pulso.layoutPreset", layoutPreset);
  if (sessionId) window.localStorage.setItem("pulso.sessionId", sessionId);
}, { sessionId: "<quick-check-session>", layoutPreset: "auto" });
```

If using `node_repl`, add the repo's `frontend/node_modules` module directory
again after every `js_reset` before importing `@playwright/test`. Prefer the
repo helper script when the Node runtime cannot find a usable browser.

For Prosecnur visual findings, prioritize productive use of the available desktop height. Main work areas should fill the vertical canvas meaningfully without forced stretching, distorted panels, collage-like disorder, or large blank regions that do not support hierarchy, scanning, focus, or workflow clarity. Report when phone-sized checks were skipped because Prosecnur's target is desktop.

## Prosecnur Module Palette Policy

When inspecting Prosecnur, treat each module as a mini app with a dedicated
accent palette. Verify superficial module chrome against the active module's
tokens from `frontend/src/lib/modules.ts` and `frontend/src/app/theme.css`
(`MODULE_TONES`, `moduleChromeVars`, `--module-accent*`): top bars, centered
rails, selected nav states, icons, light tints, and empty-state accents.

Keep semantic colors separate. Success/positive, warning, danger/error/
destructive, and info states should use shared status tokens and non-color cues.
Chart/data/project palettes should not be mistaken for module chrome.

## Prosecnur Header Policy

Flag standalone introductory module headers as visual debt: large title plus
subtitle blocks that occupy a full row before the actual section rail or
workbench. Prosecnur modules should use compact command/context chrome,
centered section rails, contextual sidebars, document metadata, or content
labels instead of repeated page-title strips.

## What To Check

Always inspect:

- Screenshot is nonblank and the intended route rendered.
- Text does not overflow, clip, or overlap.
- Controls fit their containers at the actual component size.
- Icon strokes and fills remain legible at their rendered size.
- Hover/focus/selected/disabled states are coherent when relevant.
- Mobile and desktop layouts preserve hierarchy and spacing.
- For Prosecnur, desktop layouts use height coherently and avoid deformation, visual disorder, and purposeless blank space.
- For Prosecnur, module chrome respects the active module palette, while semantic status colors and data/chart palettes keep separate meanings.
- For Prosecnur, no unnecessary title/subtitle strip consumes the first row of the module before the real workbench.
- Scrollable panels, modals, and popovers are framed correctly.

For iconography, verify at every real usage size, not only the largest card size.

## Reporting

Report:

- Which URL and viewport(s) were inspected.
- Where screenshots were written.
- Concrete visual findings and fixes.
- Any verification that could not run and why.

Do not commit screenshots unless the user asks for artifacts or snapshot tests.
