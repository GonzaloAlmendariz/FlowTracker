# Scope lock — personal sync recovery and revocation

Date: 2026-07-22
Status: closed — passed locally and against the production relay
Iteration: phase 4 of the personal mobile-sync program

## Objective

Make the first personal-sync release safely reversible. The desktop owner must be able
to revoke the paired phone, delete the encrypted remote workspace and return to a local-only
state without deleting the local financial document.

## Baseline evidence

- The complete unit suite passes: 24 files and 219 tests.
- Wrangler + D1 local QA passes, including migrations, CORS, capabilities and opaque storage.
- Electron + phone + Wrangler + D1 QA passes, including automatic sync after reopening.
- The relay already supports admin-authorized workspace deletion.
- The controller has an unused local-only clear method; exposing it would leave an orphaned remote
  workspace and is therefore not an acceptable product recovery action.

## Files in scope

- `src/sync/personal/controller.ts`
- `src/components/PersonalSyncSettings.tsx`
- focused sync tests
- `scripts/electron-personal-sync-e2e.mjs`
- `scripts/cloudflare-local-e2e.mjs`
- `forge.config.cjs` only to make signed-package verification reproducible outside the
  macOS File Provider-backed workspace
- `docs/personal-sync-operations.md`
- `docs/sync-api-v1.md`
- `docs/adr/0006-cloudflare-d1-sync-relay.md`
- `package.json` only if an additional reproducible gate is needed

## Explicit exclusions

- No identity, design-token or unrelated application changes.
- No claim that the relay replaces a financial backup.
- No silent local clear while remote deletion is uncertain.
- No recovery password or home-grown password KDF.
- No shared-workspace member management.
- No key/capability rotation UI in this two-device personal release.

## Required behavior

- The destructive action uses the desktop admin capability to delete the remote workspace.
- Local sync keys/configuration are cleared only after remote deletion succeeds or the workspace is
  already absent.
- A network/server failure leaves local sync configuration intact and reports a recoverable error.
- The financial profile and movements remain on the desktop.
- The paired phone can no longer pull or push after revocation.
- A clear confirmation explains the local/remote effects before execution.
- The owner can activate a fresh workspace afterward with a new phone.

## Validation required before close

1. Relay deletion remains admin-only.
2. Real Electron UI revokes the workspace through Wrangler + D1.
3. D1 contains no workspace/events after deletion.
4. The phone receives a terminal remote-not-found error and retains its local document.
5. The desktop retains its movements and returns to the activation form.
6. Failure before confirmed remote deletion does not clear local sync state.
7. Complete unit, Worker, Electron, build and production-audit gates remain green.

## Stop rule

Stop when a tested owner-controlled revocation/reset path exists, the runbook distinguishes sync
from backup, failure behavior is fail-safe, and no remote or local-sync secret is left behind after
a successful reset.

## Close evidence

- Offline revocation preserved the local sync configuration and returned focus to the retry action.
- Online admin revocation removed all workspace and event rows from D1.
- Desktop and phone retained their local fictitious financial document after revocation.
- The old phone received `workspace-not-found` and could no longer synchronize.
- The desktop created a fresh workspace and a different pairing link, then removed it cleanly.
- Destructive confirmation focused the safe action first and passed screenshot inspection at the
  1440 × 900 Electron viewport.
- `npm audit` and `npm audit --omit=dev` reported zero vulnerabilities after scoped overrides for
  the latest stable Electron Forge toolchain.
- A package built outside the File Provider volume passed strict deep codesign verification before
  and after runtime smoke.
- The complete unit, Worker/D1 and Electron/device gates passed after the final changes.
- The remote D1 export restored into a clean local D1 with one workspace and three encrypted
  events, without exposing the fictitious note.
- Production revocation left zero workspaces, zero events and zero acks; the temporary provisioning
  secret was removed and `wrangler secret list` returned an empty list.
