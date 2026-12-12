# FlowTracker v3 — dependency candidates (reserve)

- Status: **fully promoted** (2026-07-18) — all candidates adopted, each styled/typed to our
  contracts, 0 vulns. Data tier: **C1 Zod** (`src/data/schema.ts` boundary schema), **C2 date-fns**
  (`src/data/format.ts` es-locale labels), **C3 Dexie** (`src/data/dexie.ts` durable IndexedDB
  mirror; localStorage stays the sync source of truth). UI tier: C4 Radix (Select + Popover),
  C5 Motion, C6 cmdk, and **C7 Recharts** (out-of-band, charts). Decision record below is retained
  for provenance. Original line follows.
  Promoted so far (styled with our tokens, 0 vulns, gates re-run): **C5 · Motion** (route
  transitions + Reveal/Stagger/AnimatedNumber, respects reduced-motion), **C4 · Radix Select**
  (accessible listbox replacing the custom Select — typeahead/focus/ARIA, zero styles imported),
  **C6 · cmdk** (⌘K palette to jump between domains + actions), the rest of **C4 · Radix Popover**
  (DateField + EmojiField popovers), and **C7 · Recharts** (added out-of-band, owner-requested:
  the in-house SVG charts were too basic and fixed-width; Recharts gives composable, responsive
  full-period charts with axes/grid/tooltip, styled entirely with our tokens). Still reserve:
  C1 Zod, C2 date-fns, C3 Dexie/PGlite.
- Governs the "more professional / more sophisticated finance app" direction discussed with the
  product owner. Six candidates, in two tiers: **data foundation** and **UI**.
- Honors the standing house rules:
  - *"No new runtime dependencies without cause"* — each entry states its **cause** explicitly.
  - Identity is **governed and frozen** — every UI candidate is **headless/unstyled**, so it adds
    behavior and accessibility without importing any competing visual system. Nothing here should
    trip `audit-app-identity` or `govern-visual-harmony` as drift.
  - Data stores **semantic keys** and **integer minor-unit money** — no candidate changes that.

---

## Why these six

The v3 data layer already ships a clean unified `Movement` ledger, pure selectors, boundary
validation, a quarantine importer, and an LWW sync merge. These candidates raise the ceiling from
"solid personal tracker" to "professional-grade finance app" **without rewriting that foundation** —
they harden the boundaries (validation), replace hand-rolled logic (dates), scale the store
(persistence), and lift the interaction floor (headless UI + motion + command palette).

---

## Tier 1 — Data foundation

| # | Candidate | Cause (why it earns a runtime dep) | Touches |
| --- | --- | --- | --- |
| C1 | **Zod** | The importer already has boundary validation + quarantine. Zod makes that **typed and declarative**: one schema drives parse-at-the-boundary on import and the sync schema-guard, and infers the TS types instead of duplicating them. Highest leverage per line. | `src/data/` boundary validation, importer, `src/sync/` schema guard |
| C2 | **date-fns** (`+ locale/es`) | Statement cycles, accrual-vs-cash, and forecast are date arithmetic today. `date-fns` is tree-shakeable (import only what's used), locale-aware for `es-PE`, and removes an entire class of manual off-by-one/timezone bugs (see the "local noon" convention). | Card-cycle + accrual + forecast selectors |
| C3 | **Dexie.js** *(or PGlite)* | The ledger lives in browser storage; as movement volume grows it needs a real transactional store. **Dexie** (IndexedDB, incremental, low risk) is the pragmatic step. **PGlite** (Postgres in WASM) is the ambitious step — real SQL window functions for analytical selectors — adopt only if the analytics demand it. | Persistence layer under `useSyncExternalStore` |

## Tier 2 — UI (all headless — no visual system imported)

| # | Candidate | Cause (why it earns a runtime dep) | Touches |
| --- | --- | --- | --- |
| C4 | **Radix UI Primitives** | Accessible dialog / popover / dropdown / tabs / tooltip / **select** with focus-trap, keyboard, and ARIA solved. Lets us honor the "no native browser controls" rule with an accessible custom `<select>` we style entirely with our own tokens. Zero styles imported. | Menus, dialogs, selects across sections |
| C5 | **Motion** (formerly Framer Motion) | The interaction polish that makes the app feel premium — section transitions, KPI/number changes, ProgressRing. Aligns with the vendored `emil-design-eng` craft standard. Respects `prefers-reduced-motion`. | KPI tiles, section changes, viz primitives |
| C6 | **cmdk** | A ⌘K command palette to jump between the 6 domains and fire actions — a hallmark of a professional app. Headless; styled with our tokens. | New global palette; nav/actions surface |

---

## Promotion checklist (per candidate, when it moves out of reserve)

Adopt **one at a time**, never as a batch:

1. **State the cause** in the commit and confirm it still holds (rules above).
2. **Add as the right kind of dep** — `dependencies` for runtime (C1–C6 are runtime), never bundle a
   dev tool as runtime.
3. **Bundle-cost check** — record the added gzip weight; tree-shake (esp. `date-fns`, Radix — import
   per-primitive, not the barrel).
4. **UI candidates only** — implement styled purely with `--space-*` / `--radius-*` / identity tokens,
   then re-run the identity + harmony gates (`audit-app-identity`, `govern-visual-harmony`) to confirm
   **no drift**.
5. **Data candidates only** — keep semantic keys + integer minor-unit money intact; add/adjust vitest
   coverage for the boundary the dep now owns.

## Suggested order (if/when promoted)

`Zod` → `date-fns` → (`Radix` ∥ `Motion`) → `Dexie`/`PGlite` → `cmdk`.

Rationale: validation and dates are pure-logic wins that de-risk everything downstream; Radix + Motion
raise the UI floor with no data risk; persistence is the biggest architectural change (do it once the
boundaries are typed); the command palette lands last, on top of a settled nav.
