# FlowTracker — project guide (Claude Code + Codex)

FlowTracker is a **local-first personal-finance web app** (React 19 + Vite + TypeScript,
`es-PE` / PEN). It records income and expenses, distinguishes fixed vs. flexible spending,
personalizes categories/budgets, and shows composition and trends — without being
accounting software, a bank dashboard, or an Apple imitation. No server today; data lives
in the browser. A **profiles + cross-device sync** capability is being added (local-first,
privacy-preserving — see the ADRs).

## Current state

- Shipped identity: **Flow Catcher v1.1.0** (olive/cream), frozen and audited PASS.
- In progress: a **full v2 revamp** — new brand direction, **rename → FlowTracker**,
  rebuilt data architecture, and cross-device sync. Governing docs:
  - `docs/program-contract-v2.md` — orchestration contract (phases, gates, lanes)
  - `docs/product-brief-v2.md` — approved-direction brief (+ "Scope amendments")
  - `docs/territories-v2.md` — creative territories (territory gate **open**: awaiting selection)
  - `docs/adr/0001` (superseded), `0002-profiles-and-sync`, **`0003-data-architecture-v3-unified-ledger`**
    (unified ledger), **`0004-guidance-layer-and-disclaimer`**; `docs/execution-plan-v3.md`,
    `docs/redesign-note-accountant-validated-v2.md`.
- **v3 data rebuild — shipped on branch `feat/v3-data-foundation` (Phases A–F).** The UI now
  runs on a single clean data layer (`useSyncExternalStore`); the legacy `src/types.ts` +
  `src/data.ts` are deleted.
  - **Data (`src/data/`)**: unified `Movement` ledger (income/expense/**transfer**), integer
    minor-unit money, `SCHEMA_VERSION=3`, pure selectors (balances, card cycle, net worth,
    available-real, accrual-vs-cash, forecast, integrity), boundary validation, best-effort
    importer **with quarantine**. `src/sync/` LWW merge generalized over all arrays + schema
    guard. **37+ unit tests (vitest, `npm test`).**
  - **UI (`src/`)**: 6-domain nav — Resumen · **Ingresos · Gastos** · Cuentas · Crédito ·
    Ahorros · Análisis · Ajustes. View-models in `src/state/display.ts` + `src/state/views.ts`;
    domain sections in `src/components/Domains.tsx` (Cuentas/Crédito/Ahorros), `Flows.tsx`
    (Ingresos/Gastos), `Planner.tsx` (categorías+macrogrupos); shared `TransactionList.tsx`
    with payment badges (Débito {cuenta} / Crédito {tarjeta}); viz primitives in `KpiTile.tsx`
    (KpiTile/Sparkline/HourHeatMap/ProgressRing); emoji picker (`EmojiField.tsx`); guidance
    layer `src/lib/guidance.ts` (factual, disclaimer, no investment); profiles (single-owner
    shared view). **Crédito** shows each card's ledger — consumos (from Gastos, by statement)
    + pagos/adelantos (from Cuentas). Sections cross-reference by design.
  - **Still deferred:** identity **freeze** + emoji-rule ratification (via `create-app-identity`);
    the v1.1.0 `qa:behavior`/`qa:a11y` smokes still assert legacy storage/seed/backup and need a
    v3 rewrite; real multi-user sync stays designed-not-built (ADR-0002 gate not reopened).

## Agentic OS — skills

App-relevant skills are vendored in **`.claude/skills/`** (self-contained; the App Identity
OS validator + schema are in `.claude/scripts/` and `.claude/schema/`). Read a skill's
`SKILL.md` before that kind of task; several run as a workflow the skill describes.

| Skill | Use it when |
| --- | --- |
| `orchestrate-app-identity` | Coordinating a multi-phase identity program (≥2 of create/compile/build/audit). Start here for end-to-end identity→product work. |
| `create-app-identity` | Create/evolve/reconstruct the canonical `identity.json` — brief, territories, freeze. |
| `compile-app-identity` | Compile an approved `identity.json` → `tokens.css`, brand SVGs, reference docs, provenance. |
| `build-branded-react-app` | Implement or restyle the React app under the frozen identity. |
| `audit-app-identity` | Independent, read-only audit of identity vs. artifacts, code, and runtime. |
| `frontend-design` | Producing distinctive, production-grade frontend/UI. |
| `emil-design-eng` | UI polish, component design, animation/interaction craft. |
| `visual-ui-inspector` | Browser-based visual QA of the rendered UI (screenshots, real DOM). |

Excluded on purpose (other domains / other product): the Prosecnur, flonat/LaTeX, survey,
Loops-email, and AI-Q skills — do not use them here.

## Commands

```bash
npm run dev            # Vite dev server
npm run build          # tsc -b && vite build
npm run identity:compile   # regenerate identity artifacts
npm run qa:visual | qa:house | qa:a11y | qa:behavior

# Validate the identity manifest against the vendored schema:
cd .claude/skills/create-app-identity && node ../../scripts/validate-identity.mjs "$PWD/../../../identity.json"
```

## House rules

- Keep the App Identity OS phase boundaries: only `create-app-identity` sets identity
  direction; only `compile-app-identity` declares artifacts reproducible; only
  `build-branded-react-app` edits app UI; only `audit-app-identity` issues the verdict.
- Data stores **semantic keys** (`colorRole`/`iconKey`), never raw hex — a rebrand must not
  rewrite stored data.
- No new runtime dependencies without cause (the design system is dependency-free CSS/JS).
- Privacy: no plaintext financial data leaves the device by default; sync payloads are E2E-encrypted.
