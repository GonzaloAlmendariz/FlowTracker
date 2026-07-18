# ADR-0002 — Profiles and cross-device synchronization

- Status: **accepted (2026-07-18)** — sync-scope gate resolved by the user to option **(b)
  Local-first + FileSync**. P5 builds the seam, LWW merge, AES-GCM crypto, and the
  FileSync/manual adapters. No operated server. Option (c) remains a documented follow-on.
- Owner: lead agent; user owns sync scope + trust-model approval
- Context: the user wants to "synchronize two apps from different computers with a profile
  system," while the product's core promise is **local-first and private** (no bank, no
  surveillance, no advice). Any sync must not betray that promise.

## Requirement restated

Let one person keep the same profile(s) consistent across *their own* computers, with a
trust model the user can understand and accept. Households (multi-user, one dataset) are a
later option, not this gate.

## Options evaluated

| Option | Transport | Backend needed | Privacy | Effort | Notes |
| --- | --- | --- | --- | --- | --- |
| A. Manual export/import | file | none | ★★★★★ | done | Not real sync; baseline only |
| B. User's own cloud folder | File System Access API → Dropbox/iCloud/Drive folder | none (their cloud) | ★★★★☆ | low | Chromium-only API; user controls the file |
| C. E2E-encrypted blob server | HTTPS to a minimal "ciphertext blob" store | tiny server | ★★★★★ | med | Server only ever sees AES-GCM ciphertext |
| D. BaaS (Supabase/Firebase) | managed API | managed | ★★★☆☆ | med | Accounts + provider trust; heavier |
| E. P2P WebRTC | direct device↔device | signaling only | ★★★★☆ | high | Both devices must be online together |
| F. CRDT lib (Automerge/Yjs) + relay | ws relay | relay | ★★★★☆ | high | Robust merge but adds a runtime dependency |

## Decision (recommended)

Build a **sync-ready abstraction now**, ship the zero-backend adapters, and reserve the
server adapter for an explicit gate:

1. **Merge strategy — dependency-free LWW + tombstones.** For a single user across their own
   devices, concurrent edits to the same record are rare. Merge per-record by newest
   `updatedAt`; deletes are tombstones (ADR-0001). This needs **no CRDT library** and is
   deterministic. (Automerge/Yjs — option F — is documented as the upgrade path if true
   concurrent multi-user editing is ever approved.)
2. **`SyncAdapter` seam** (`src/sync/adapter.ts`): `pull(): RemoteDoc | null` and
   `push(localDoc)`, plus a pure `merge(local, remote)` in `src/sync/merge.ts`. UI never
   knows which transport is active.
3. **Ship without a backend (this program):**
   - **Adapter B — FileSync** via File System Access API: the user picks a file inside their
     own Dropbox/iCloud/Drive folder; their existing cloud does the transport. Graceful
     fallback to manual export/import where the API is unavailable (Firefox/Safari).
   - Encryption helper (`src/sync/crypto.ts`): WebCrypto **AES-GCM**, key derived from a
     user passphrase via **PBKDF2** (or Argon2 if later added). All synced payloads are
     ciphertext; the passphrase never leaves the device.
4. **Reserve for the sync-scope gate — Adapter C (E2E blob server):** a minimal server that
   stores only opaque ciphertext keyed by an opaque profile id, with the passphrase-derived
   key held only on devices. This is the recommended "real" sync but is a separately-approved
   follow-on (needs hosting), so it is **designed, not built,** unless the user approves it.

## Trust model (stated explicitly, per the brief)

- Default: 100% local. Nothing leaves the device.
- FileSync (B): data lives in a file in the *user's own* cloud; optionally encrypted with the
  user's passphrase. FlowTracker sends nothing to any FlowTracker-operated server.
- E2E blob (C, if approved): the server stores ciphertext only; it cannot read balances,
  amounts, or categories. Losing the passphrase means losing access (documented trade-off).
- Never: plaintext financial data to any third party; no analytics on financial content.

## Consequences

- The user gets working cross-device continuity now (via their own cloud) with no new
  operated infrastructure and no weakening of the privacy promise.
- The abstraction makes a hosted E2E server a drop-in later without UI churn.
- Cost: adapter + crypto + merge code in P5; a passphrase UX; capability detection for the
  File System Access API. No runtime dependency added.

## Sync-scope gate — decision needed

- (a) **Design only** — deliver these ADRs; build no sync code in P5.
- (b) **Local-first + FileSync (recommended)** — build the seam, LWW merge, encryption, and
  the FileSync/manual adapters in P5. No operated server.
- (c) **Approve E2E blob server (C)** — additionally scope a hosted ciphertext store (needs
  hosting/ops the user provides).
