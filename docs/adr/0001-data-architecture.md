# ADR-0001 — FlowTracker v2 data architecture (local-first, sync-ready)

- Status: **superseded (2026-07-18) by [ADR-0003](0003-data-architecture-v3-unified-ledger.md)**
  — the income/expense model is replaced by a unified `Movement` ledger (income/expense/transfer)
  with integer money and derived balances. The `updatedAt`/tombstone substrate and the
  semantic-key rule defined here are **carried forward** by ADR-0003, not discarded. Preserved
  as history.
- Owner: lead agent; user approves scope
- Context: v1 stored a single implicit month in flat `flow-catcher.*` localStorage keys
  (`transactions`, `categories.v1`, `motion`, `density`). v2 requires multi-month data,
  **multiple profiles**, a clean migration, and an architecture that CAN synchronize across
  the user's own devices without a rewrite.

## Decision

Adopt a **local-first, repository-abstracted, sync-ready** data layer with pure selectors,
dependency-free (no new runtime libraries — honors the house-taste "no unnecessary libs").

### Domain model

```
Profile        { id, name, createdAt, updatedAt, currency, locale }
Category       { id, profileId, name, colorRole, iconKey, budget?, archived?, updatedAt, deletedAt? }
Transaction    { id, profileId, description, amount, type, behavior?, categoryId,
                 date (YYYY-MM-DD), note?, createdAt, updatedAt, deletedAt? }
Preferences    { profileId, motion, compact, startDayOfMonth, updatedAt }
```

- Every record carries `updatedAt` (ms) and soft-delete `deletedAt` (tombstone) — these are
  the substrate for sync (ADR-0002). Hard deletes never happen at the sync boundary.
- `colorRole`/`iconKey` are **semantic keys** resolved to identity tokens at render time, so
  a rebrand never rewrites stored data (decouples data from the frozen palette).

### Storage shape

One document per profile plus a registry:

```
flowtracker.v2.registry      -> { activeProfileId, profiles: Profile[], schemaVersion: 2 }
flowtracker.v2.profile.<id>  -> { transactions[], categories[], preferences, meta:{updatedAt} }
```

### Layers

1. **Repository** (`src/data/repository.ts`) — `StorageAdapter` interface
   (`load(key)/save(key,doc)/list()`); default `LocalStorageAdapter`. All persistence goes
   through this seam so ADR-0002 adapters slot in without touching UI.
2. **Selectors** (`src/data/selectors.ts`) — pure functions over a profile document:
   `monthKeyOf`, `transactionsForMonth`, `totals`, `byCategory`, `fixedVsFlexible`,
   `monthlyTrend`, `budgetPulse`. No React, unit-testable, single source of financial truth
   (removes the duplicated inline reduces scattered across v1 `App.tsx`).
3. **Store** (`src/state/store.ts`) — a tiny external store exposed via
   `useSyncExternalStore` (React 19 native), with a reducer of intents
   (`addTransaction`, `editTransaction`, `removeTransaction`, `upsertCategory`,
   `setPreference`, `switchProfile`, `createProfile`). Every mutation stamps `updatedAt`.
4. **Migration** (`src/data/migrate.ts`) — on boot, if `flow-catcher.*` v1 keys exist and no
   v2 registry, create a default profile "Personal", map v1 records (stamping `updatedAt`
   from date or now), and write v2. v1 keys are left intact (non-destructive) and a one-time
   toast explains the upgrade. Also accepts a v1 backup JSON in the importer.

## Consequences

- Multi-month and multi-profile become natural; reports can span real months instead of a
  single hard-coded July fixture.
- Financial logic is centralized and testable (fixes v1's repeated ad-hoc totals).
- The `updatedAt`/tombstone substrate makes ADR-0002 sync additive, not a rewrite.
- Cost: a migration path and a store seam to build in P5; no new dependencies.

## Alternatives rejected

- Keep flat keys + add month prefixes: cannot express profiles or sync cleanly.
- Adopt a state library (Zustand/Redux) or IndexedDB wrapper: unnecessary weight for this
  data size; `useSyncExternalStore` + localStorage suffices and honors the no-lib constant.
  (IndexedDB reconsidered only if a profile exceeds localStorage's ~5MB — noted, not now.)
