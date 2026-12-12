# FlowTracker — App Identity OS program contract (v2 · full revamp)

> Supersedes `docs/historia/program-contract.md` (Flow Catcher v1.1.0). The v1.1.0 identity,
> audit trail, and evidence remain preserved as historical provenance and are NOT edited.
> This contract governs a ground-up revamp to a **new** identity direction.

## Program

- Outcome: a complete revamp of the personal-finance app across three layers —
  (1) **branding**: a brand-new visual identity direction (new palette, typography,
  personality, logo), discarding the olive/cream "Flow Catcher" system;
  (2) **frontend**: reimplement every route/component/state under the new identity,
  with reworked data visualization;
  (3) **backend/data**: rebuild the local data architecture and design + evaluate a
  **profiles + cross-device synchronization** capability.
- Product rename: **Flow Catcher → FlowTracker** (denominative + wordmark change).
- Product root: `/Users/gonzaloalmendariz/Documents/FlowTracker`
- Canonical identity manifest: `identity.json` (current approved version `2.3.1`).
- Target platform: desktop-primary React web app. Runtime acceptance for the full product uses
  **1440×932** (15-inch MacBook Air logical viewport) and **1366×641**. A later human amendment
  authorizes a constrained phone capture companion; it is not a full mobile product target.
- In-scope phases: identity genesis (new direction) → deterministic compilation →
  data-architecture + sync design (ADR) → branded React rebuild + dataviz → runtime QA →
  independent read-only audit.
- Excluded work (unless promoted by an explicit human decision): shipping a production
  auth server, real banking/PSD2 integrations, app-store packaging, deployment. The sync
  capability is **designed and evaluated** first; any server implementation is a
  separately-approved follow-on.
- **Promoted by explicit human decision (2026-07-18, accountant-validated redesign):**
  **multi-currency** — promoted as **manual FX only** (user-typed, dated, labeled "estimada";
  no FX feed, no conversion engine); **financial guidance** — promoted as **factual,
  non-advice** budget/cash-flow reading with a persistent disclaimer and **zero investment
  recommendations** (ADR-0004). Still excluded: investment/market advice, tax optimization,
  credit scoring, bank integration/scraping. See ADR-0003, ADR-0004, and `product-brief-v2.md`
  "Scope amendments".
- **Scope sequence (2026-07-19):** compact/mobile support for the full application and its old
  viewport matrix are retired. A later explicit decision reopens only a capture companion for
  submitting encrypted drafts from a phone; full mobile analysis/navigation remains excluded.
- Main risks: identity novelty that sacrifices numeric legibility, trust, or accessibility;
  a rename/rebrand that strands existing local backups; a sync design that leaks personal
  financial data or weakens the local-first privacy promise; scope creep from "evaluate
  sync" into an unapproved backend build; drift between manifest, generated tokens, and
  runtime after the new freeze.

## Current program state (2026-07-19)

- Brief and territory gates are resolved; `flow-sculpture-house` is the selected direction.
- The FlowTracker rename, FT SVG, bundled Montserrat, optional emoji personalization, v3 ledger,
  eight-route desktop IA and deterministic compiled outputs are implemented and verified.
- `identity.json` is **approved**, not falsely marked frozen. A release-grade human freeze remains
  pending and does not invalidate preview/build evidence.
- Product navigation is `Inicio`, `Ingresos`, `Gastos`, `Cuentas`, `Crédito`, `Metas`, `Análisis`
  and `Ajustes`; Inicio owns the canonical `Tarjetas` and `Calendario` subtabs. Nested contracts and
  compatibility aliases are executable in `src/navigation.ts`.
- The internal Kit is absent from the product rail and Ajustes but is deliberately reachable through
  **Abrir Kit Visual** in the global command palette; destructive fixtures remain isolated at `#lab/data`.
- Reconciliation, recurrence, month close and synchronization remain specified but unpublished.

This current-state section supersedes earlier phase-language below when a historical gate or route
name conflicts with the implemented 2.3.1 snapshot.

## Sources of truth

- Product brief (new): `docs/product-brief-v2.md` (written this phase; brief gate).
- Data architecture ADRs: `docs/adr/0001` (superseded), `docs/adr/0002` (sync, unchanged),
  **`docs/adr/0003`** (v3 unified ledger — supersedes 0001), **`docs/adr/0004`** (guidance layer).
- Identity schema: App Identity OS schema, resolved only through the installed validator.
- Existing evidence: the v1.1.0 frozen application + audit set (historical baseline),
  and the user's 2026-07-18 decisions: new branding direction, rename to FlowTracker,
  rebuild data architecture, and add profiles + cross-device sync.
- Decision authority: the user owns brief, territory, freeze, and sync-scope decisions.
  The lead agent owns reversible implementation choices and integration.

## Human gates

- Brief approval: **resolved** — the approved product meaning is encoded in identity 2.3.1 and
  `docs/application-core.md`.
- Territory selection: **resolved** — `flow-sculpture-house` is selected.
- Identity freeze: **pending human gate** — the manifest is approved and fully testable, but only
  the product owner may mark it frozen for release. Emoji personalization is already ratified as an
  optional literal data label with accessible text; the obsolete blanket prohibition is removed.
- Sync scope gate: **resolved 2026-07-19 → Cloudflare Worker + D1 E2E ciphertext relay.** The
  earlier Local-first + FileSync decision delivered reusable seams but cannot safely provide
  asynchronous two-person collaboration by itself. ADR-0006 authorizes the neutral relay/client
  implementation; creating Cloudflare resources or credentials remains a separate deployment gate.
  See ADR-0002, ADR-0005 and ADR-0006.

## Lanes

### Identity genesis / create-app-identity
- Objective: produce a distinctive NEW identity for FlowTracker; no reuse of olive/cream,
  Catch geometry, or typewriter personality except where independently re-justified.
- Can edit: `identity.json`, `docs/product-brief-v2.md`, `docs/territories-v2.md`.
- Excluded paths: `src/**`, generated outputs.
- Required output: schema-valid `identity.json`, new direction, sync-aware trust/privacy
  constraints, prepared freeze decision.
- Validation: installed identity validator.
- Stopping rule: manifest validates, freeze approved, every decision resolved.

### Deterministic compilation / compile-app-identity
- Objective: regenerate tokens, brand SVGs (new wordmark/mark), reference docs, provenance.
- Can edit: `scripts/compile-identity.mjs`, `src/generated/**`, `public/generated/**`,
  `docs/generated/**`, `.identity-build/**`.
- Excluded paths: `identity.json`, hand-written React.
- Stopping rule: targets parse, inventories match, double-run byte-identical, provenance recorded.

### Data architecture + sync design / lead + architecture skill
- Objective: redesign the local data model (multi-month, profiles, migrations), computed
  selectors, and a local-first sync architecture with a concrete recommendation + ADR.
- Can edit: `docs/adr/**`, and (in P5) `src/data/**`, `src/state/**`.
- Required output: ADR with options, trade-offs, chosen approach, privacy analysis, and a
  migration path from v1 `flow-catcher.*` localStorage keys.
- Stopping rule: ADR reviewed; sync-scope gate decided.

### React implementation / build-branded-react-app (+ dataviz, frontend-design, emil-design-eng)
- Objective: rebuild all routes/components/states under the new identity, new charts, new
  data layer, and profile UI, without regressing accessibility or financial correctness.
- Can edit: `src/**` (excluding generated), `public/**` (excluding generated), tests, QA scripts.
- Excluded paths: `identity.json`, generated outputs.
- Validation: typecheck/build, behavior + a11y smoke, keyboard path, two-window desktop runtime QA.
- Stopping rule: all flows work at 1440×932 and 1366×641; every state
  present; reduced motion + AA contrast; no blocking defect.

### Independent audit / audit-app-identity
- Objective: read-only verdict on the frozen v2 evidence set.
- Can edit: none. Report emitted after observations.
- Stopping rule: every rubric row has a defensible coverage classification and one verdict.

## Integration

- Dependency order: brief → territories (human select) → identity freeze (human) →
  compilation → [data-architecture + sync ADR ‖ component build waves] → QA → audit.
- Shared files owned by lead: `identity.json`, dependency manifests, lockfile, program
  contract, ADRs, iteration ledger.
- External side effects reserved to lead: dependency installation only. No deployment,
  publishing, account creation, or external data writes without an explicit human gate.
- Program stopping rule: new identity frozen with exact hash; compilation reproducible;
  data architecture rebuilt with a working migration; sync design delivered (and any
  implementation kept within the approved sync-scope gate); financial flows correct; new
  identity passes runtime evidence; independent audit returns a permissible verdict.
- Escalation: reopen genesis for missing meaning; compilation for derivative drift;
  data lane for model/sync drift; ask the user when a choice changes identity direction,
  product scope, sync scope, or freeze authority.
