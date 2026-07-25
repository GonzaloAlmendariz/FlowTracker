# Program contract — FlowTracker visual rebuild v3 (2026-07-24)

Instantiated from `orchestrate-app-identity/references/orchestration-contract.md`.
Supersedes nothing; extends `docs/program-contract-v2.md` with a visual-layer program.

```text
PROGRAM
Outcome: Raise FlowTracker from an amateur-reading UI to a professional consumer
  finance product by rebuilding the visual system (tokens, background, surfaces,
  typography, elevation, component recipes) and recomposing the layouts of the
  eight product routes, under the approved identity direction.
Product root: /Users/gonzaloalmendariz/Documents/FlowTracker
Canonical identity manifest: identity.json (2.3.1 -> 3.0.0)
Target platforms: web (Vite/React 19), Electron desktop shell, desktop-compact
  and mobile-width viewports.
In-scope phases: govern-visual-harmony (A) -> create-app-identity ->
  compile-app-identity -> build-branded-react-app -> audit + govern-visual-harmony (B)
Excluded work: route architecture and navigation hierarchy (the eight routes and
  their nested hashes stay as-is), data layer, sync/collaboration, business logic,
  new runtime dependencies, release-grade human identity freeze.
Main risks: (1) 3,921-line styles.css rewrite regressing behavior/a11y/house pins;
  (2) token renames breaking the visual-kit catalog and QA scanners;
  (3) direction drift toward the reference dashboards instead of FlowTracker's own
  meaning; (4) contrast failures once colour is used at full strength.

SOURCES OF TRUTH
Product brief: "IDENTIDAD FLOWTRACKER/IDENTIDAD VISUAL/IDENTIDAD FLOWTRACKER.pdf"
  (INICIO / BARRA DE MENU / ASPECTO / PALETA DE COLORES) plus
  "IDENTIDAD FLOWTRACKER/IMAGENES REFERENCIALES/*" and docs/product-brief-v2.md.
Identity schema: .claude/schema/ (validated via .claude/scripts/validate-identity.mjs)
Existing evidence: docs/harmony-contract-v2.md, docs/audit-report.md,
  docs/house-taste-evolution.md, src/generated/tokens.css (2.3.1),
  runtime screenshots of #inicio / #gastos / #cuentas / #analisis with demo data.
Decision authority: Gonzalo (product owner).

HUMAN GATES
Brief approval owner and evidence: Gonzalo — approved 2026-07-24 in session; the
  identity PDF is the standing brief, no re-approval required.
Territory selection owner and evidence: Gonzalo — approved 2026-07-24 in session.
  Selected: "dashboard cálido con color" (PDF ref. INICIO) as the governing
  aesthetic, with the eight PDF hexes as a FIXED brand seed from which a full
  system (scales, tints, surfaces, borders, states, dark) is derived.
  Rejected: editorial quiet-luxury (PDF ref. ASPECTO) as the governing register,
  financial-grade dense, and any palette replacement.
  Scope selected: visual layer + per-screen layouts; navigation untouched.
Identity freeze owner, identity.version, identity.manifest_hash, and evidence:
  Gonzalo — pending. Recorded at the end of Phase 1 before compilation.

LANES
Lane / owner: single lane, lead-executed (no subagent delegation authorised).
Objective: as per PROGRAM outcome.
can_edit: yes
Exact owned paths:
  docs/harmony-contract-v3.md, docs/program-contract-v3-visual.md,
  identity.json, src/generated/tokens.css (compiler-written only),
  src/styles.css, src/App.tsx, src/components/**, src/state/display.ts,
  src/state/views.ts, src/visual-kit/**, public/** (brand assets)
Excluded paths:
  src/navigation.ts, src/data/**, src/sync/**, src/collaboration/**,
  worker/**, electron/**, package.json dependencies
Required inputs: identity PDF, reference images, current tokens, runtime evidence.
Required output: approved identity 3.0.0, deterministic tokens, rebuilt UI,
  passing gates, audit verdict.
Validation:
  npm test
  npm run build
  npm run qa:house
  npm run qa:a11y
  npm run qa:behavior
  npm run qa:kit
  npm run qa:visual
  embedded-browser inspection of the eight routes with demo data
Stopping rule: stop and escalate if a gate requires changing navigation, the data
  contract, or the fixed palette seed.

INTEGRATION
Dependency order: harmony contract -> identity 3.0.0 -> compile -> implement -> audit.
Shared files owned by lead: identity.json, src/styles.css, src/visual-kit/catalog.ts.
External side effects reserved to lead: none in scope (no publish, no deploy,
  no commit without explicit instruction).
Final audit command or procedure: audit-app-identity (read-only) plus
  govern-visual-harmony Mode B conformance verdict.
Program stopping rule: every in-scope phase has durable evidence and the audit
  verdict is PASS or PASS_WITH_EXCEPTIONS with owned, scoped exceptions.
```

## Direction summary (what "professional" means here)

Diagnosis of the 2.3.1 runtime, from screenshots of `#inicio`, `#gastos`,
`#cuentas`, `#analisis` at 1440x900 with demo data:

1. Uniform boxes — every panel is a white card, 1px border, same radius, no
   elevation contrast. Each screen reads as a grid of identical rectangles.
2. Flat background — the canvas is a single cream fill; the PDF's subtle
   left-to-right gradient ("ASPECTO") is absent.
3. No typographic scale in practice — weights and sizes are nearly uniform, and
   KPI figures use the monospace `--font-data`, reading as a terminal.
4. The palette is unused — eight category colours exist as tokens but surface
   only as 1px left borders; the product reads beige-grey.
5. The sidebar does not implement its own brief — no hover bubble, no gradient on
   the active item, misaligned logo and primary action.
6. Mixed iconography — emoji tiles next to line icons.
7. The bank card, the most distinctive element in the brief, is a flat gradient
   rectangle with no material treatment.
8. Inconsistent density — dead air in some panels, cramped rows in others.

The rebuild targets these eight, in that order of leverage.
