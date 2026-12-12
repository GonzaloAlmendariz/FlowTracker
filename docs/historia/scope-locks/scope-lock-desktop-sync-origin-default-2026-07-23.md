# Scope lock — desktop sync origin default

- Date: 2026-07-23
- Status: closed — default and override builds plus isolated Electron sync passed
- Trigger: the real development window showed `relay-not-configured` after pressing
  **Preparar mi teléfono**.

## Intended outcome

Every normal FlowTracker build and development launch uses the published private Worker origin by
default, while QA and local relay commands can still override it explicitly. The Electron
development launcher must not reuse an existing FlowTracker Vite server if that server was compiled
for a different sync origin.

## Evidence and cause

- The running window is `node_modules/electron/.../Electron .`, launched by
  `FlowTracker-dev.command`, not the installed `/Applications/FlowTracker.app`.
- The current `dist/index.html` lacks the production Worker in `connect-src`.
- The installed app archive contains both the exact Worker origin and the correct CSP.
- `scripts/electron-dev.mjs` currently identifies a reusable server only by title and Vite client,
  without checking its configured sync origin.
- `vite.config.ts` emits an empty sync origin when `FLOWTRACKER_SYNC_ORIGIN` is absent.

## Allowed files

- `vite.config.ts`
- `scripts/electron-dev.mjs`
- focused tests or QA assertions for the sync-origin build contract
- `docs/personal-sync-operations.md`
- this scope lock

## Excluded

- financial data and `~/Library/Application Support/FlowTracker`
- sync protocol, encryption, D1 schema and Worker behavior
- UI layout and visual identity
- the currently running Electron process
- unrelated product files

## Main risk

Accidentally weakening the exact-origin/CSP boundary or breaking local QA overrides.

## Baseline

- Screenshot/runtime: `relay-not-configured`.
- Installed archive: production origin present.
- Worktree before repair: clean on `main` at `2f8f04d`.

## Minimum validation

1. focused test for default and explicit override;
2. `npm test`;
3. build without the environment variable and inspect `dist/index.html`;
4. build with a local override and inspect `dist/index.html`;
5. Electron sync E2E with isolated profile;
6. package/smoke or exact installed-archive verification if repackaged;
7. `git diff --check`.

## Stopping rule

Stop when default and override builds are both exact, the isolated Electron sync E2E passes, and the
real user profile has not been opened, reset or modified by automation.

## Closure evidence

- Focused build-contract tests: 3 passed.
- Full unit suite: 26 files / 224 tests passed.
- Default build CSP: exact published Worker origin present.
- Explicit QA build CSP: exact `http://127.0.0.1:8787` override present.
- Running Vite HTML: published Worker origin present after config restart.
- Electron sync E2E: QR, phone capture, desktop reopen, revocation and ciphertext checks passed.
- Production Worker health: `200`, protocol `1`.
- Real profile automation: none.
