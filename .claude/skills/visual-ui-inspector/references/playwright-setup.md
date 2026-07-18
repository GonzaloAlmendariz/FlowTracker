# Playwright Setup Notes

Use Playwright for development and QA only.

## Dependency Placement

Add to `devDependencies`:

```bash
pnpm add -D @playwright/test
```

Avoid adding Playwright to runtime dependencies. Do not import Playwright from application source.

## Browser Install

Install only Chromium unless the task requires browser comparison:

```bash
pnpm exec playwright install chromium
```

Playwright browser binaries are cached locally, commonly under `~/Library/Caches/ms-playwright` on macOS.

## Common Checks

```bash
node -e "import('@playwright/test').then((m) => console.log(Boolean(m.chromium)))"
pnpm exec playwright --version
```

## Prosecnur Runtime

Inside `prosecnur-app`, prefer the frontend dev dependency already used by the
repo QA scripts:

```js
import { createRequire } from "node:module";
import path from "node:path";

const requireFromFrontend = createRequire(path.join(process.cwd(), "frontend", "package.json"));
const { chromium } = requireFromFrontend("@playwright/test");
```

For `.pulso` project checks, reuse the session opened by
`scripts/ui-quick-check.mjs --project ... --keep-servers`:

```js
await context.addInitScript(({ sessionId, layoutPreset }) => {
  if (layoutPreset) window.localStorage.setItem("pulso.layoutPreset", layoutPreset);
  if (sessionId) window.localStorage.setItem("pulso.sessionId", sessionId);
}, { sessionId: "<quick-check-session>", layoutPreset: "auto" });
```

This avoids the common failure where a separate Node or `node_repl` runtime has
no Chromium installed, or where a browser tab opens without the loaded project.

## Typical Local Flow

1. Start the app dev server.
2. Capture screenshots at the relevant project viewports.
3. Inspect output images manually or through the browser automation screenshot returned to Claude.
4. Fix visible issues.
5. Re-capture before final response.

For Prosecnur, use desktop-only viewports by default. Prefer the `prosecnur-desktop` capture profile instead of phone-sized checks unless the user explicitly asks for mobile/responsive behavior.
