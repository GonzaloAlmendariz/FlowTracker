# Scope lock — personal sync in Electron

Date: 2026-07-22
Status: closed — passed locally and against the production relay
Iteration: phase 3 of the personal mobile-sync program

## Objective

Make the packaged FlowTracker desktop app use the same deployed HTTPS origin as the
phone PWA and Cloudflare sync relay. The phone pairing link must be a public HTTPS
link, and the desktop renderer must be able to synchronize automatically without
weakening the web build's same-origin boundary.

## Baseline evidence

- The complete unit suite passes: 24 files and 213 tests.
- `npm run build:site` passes.
- `npm run qa:cloudflare-local` passes against Wrangler, local D1 and static assets.
- A real Electron renderer probe reports `location.origin === "flowtracker://app"`.
- The same probe sends `Origin: flowtracker://app` on a cross-origin fetch to the
  local relay.
- The current pairing link is incorrectly derived from `window.location.href`, so a
  packaged desktop app produces an unusable `flowtracker://app/...` phone link.
- The current relay validation rejects the configured HTTPS deployment from Electron.

## Files in scope

- `src/sync/personal/controller.ts`
- `src/components/PersonalSyncSettings.tsx`
- `src/vite-env.d.ts`
- focused tests under `src/sync/personal/__tests__/`
- `vite.config.ts`
- `index.html`
- `electron/main.cjs`
- `worker/wrangler.example.jsonc`
- focused Worker protocol tests
- `scripts/electron-personal-sync-e2e.mjs`
- `package.json` and `package-lock.json` only when required for scripts
- `docs/personal-sync-operations.md`
- `docs/sync-api-v1.md`
- a focused ADR for the desktop-to-relay trust boundary if required

## Explicit exclusions

- No changes to `identity.json`, generated identity artifacts or design tokens.
- No redesign of unrelated settings or navigation surfaces.
- No shared-profile synchronization.
- No server-side decryption or plaintext financial storage.
- No wildcard network access such as `connect-src https:` or permissive CORS.
- No new runtime dependency.
- No unrelated Electron packaging or signing changes.

## Security and product constraints

- The web/PWA build remains same-origin only.
- A desktop production build may connect only to the exact HTTPS origin compiled
  through `FLOWTRACKER_SYNC_ORIGIN`.
- Missing or invalid desktop sync configuration must fail closed with a useful
  message.
- CSP must authorize only that exact compiled origin.
- The relay may allow only its own origin and the exact Electron origin
  `flowtracker://app`.
- Pairing links are built from the relay/PWA origin, never from the desktop custom
  scheme.
- Automatic synchronization on app startup, reconnect and foregrounding remains
  active and must be exercised by an integration test.

## Risks

- A broad desktop allowlist could let compromised renderer code exfiltrate financial
  ciphertext or capability tokens.
- A CSP/config mismatch could make a correctly deployed relay appear offline.
- An Electron custom-scheme origin can behave differently from an HTTP origin unless
  measured in the real runtime.
- A pairing URL containing `flowtracker://` cannot be opened by the phone browser.

## Validation required before close

1. Focused URL-policy and pairing-link tests.
2. Complete unit suite.
3. Production web build with same-origin policy.
4. Production Electron build with one exact HTTPS sync origin and matching CSP.
5. Real Electron-to-Wrangler/D1 test proving:
   - the renderer origin is `flowtracker://app`;
   - preflight/requests are accepted only for that origin;
   - activation produces an HTTPS phone link;
   - encrypted relay data contains no fictitious plaintext;
   - closing and reopening Electron triggers synchronization automatically.
6. Existing Electron smoke test.
7. Existing Cloudflare local end-to-end test.

## Stop rule

Stop this iteration when the packaged desktop origin can pair and automatically
synchronize through the realistic local Cloudflare stack using one exact configured
HTTPS origin, all existing gates remain green, and the remaining remote-only
validation is documented for the deployed Worker.

## Close evidence

- 24 test files / 219 tests passed.
- The web build remained same-origin and the Electron build injected one exact relay in CSP.
- Real Electron requests reported `Origin: flowtracker://app`.
- `qa:electron-sync` passed against Wrangler + D1 with a clean phone context.
- A phone-created expense converged automatically after Electron was closed and reopened.
- The phone link used the relay/PWA URL, not the Electron scheme.
- D1 contained ciphertext without the fictitious expense text.
- The packaged `.app` opened through `flowtracker://app` and passed runtime smoke.
- The same integration passed against
  `https://flowtracker-private.flowtracker-gonzalo.workers.dev`: a phone-created expense converged
  automatically after the packaged renderer was closed and reopened.
- A macOS arm64 package compiled for that exact origin passed strict deep codesign verification,
  runtime smoke and a second signature verification.
