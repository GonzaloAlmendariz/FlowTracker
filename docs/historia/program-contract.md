# Flow Catcher — App Identity OS program contract

## Program

- Outcome: evolve the frozen Flow Catcher identity into the App Identity OS macOS-like house taste while preserving its olive/cream brand, Catch geometry, directional cash-flow language, financial behavior, and compact/mobile usability.
- Product root: `/Users/gonzaloalmendariz/Documents/FlowTracker`
- Canonical identity manifest: `identity.json`
- Target platforms: responsive React web app; desktop-first with a complete compact/mobile adaptation.
- In-scope phases: identity evolution, deterministic recompilation, branded React redesign, runtime visual QA, and independent read-only audit.
- Excluded work: authentication, banking integrations, cloud persistence, multi-currency conversion, financial advice, deployment, native mobile packaging.
- Main risks: material chrome spreading into dense data surfaces; native typography erasing Flow Catcher's editorial character; an over-wide navigation rail hiding first-viewport data; macOS-like styling becoming an Apple imitation instead of a portable house taste; post-freeze drift between manifest, generated tokens, and runtime.

## Sources of truth

- Product brief: `docs/historia/product-brief.md`
- Identity schema: App Identity OS schema `1.0.0`, resolved only through the installed validator.
- Existing evidence: the originating product request, the complete frozen `1.0.0` application and evidence set, and the user's July 16, 2026 instruction to read the orchestrator and React builder and adjust the app to the macOS-like house style.
- Decision authority: the user owns brief, territory, and freeze decisions. The lead agent owns reversible implementation choices and integration.

## Human gates

- Brief approval: approved by the user in the originating request; evidence `evidence-user-brief` / decision `decision-brief-approved`.
- Territory selection: the user explicitly requested a hybrid of professional typewriter minimalism, olive/cream, geometric/Picasso-like lines, and up/down arrows; evidence `evidence-user-brief` / decision `decision-territory-selected`.
- Identity freeze: approved explicitly by the user with “Apruebo” on July 16, 2026; evidence `evidence-freeze-approval` / decision `decision-freeze-approved`. `identity.status` is `frozen`, version `1.0.0`, with manifest hash `sha256:8b56568e0516901bf221d9a1f6aa184c622d9285cc6f450f1c3a26f082653100`.
- House-taste evolution: the user explicitly requested the macOS-like house style; evidence `evidence-macos-house-request` / decision `decision-macos-house-selected`. The evolved manifest validates at `approved` version `1.1.0`, hash `sha256:7dc104fa814e7f4221fa3b21ea3804e21a384a7cf4e8b762c16c8ab2ce3ac9cf`; `decision-macos-house-freeze` remains proposed until the evolved runtime is reviewed. Preview compilation and implementation may use the approved manifest, but release compilation and the final audit require the superseding freeze.

## Lanes

### Identity evolution / create-app-identity

- Objective: preserve Flow Catcher brand equity while adopting the non-negotiable house-taste constants from `macos-taste-baseline.md` and the eight master patterns.
- Can edit: `identity.json`, `docs/historia/product-brief.md`, `docs/historia/territories.md`.
- Excluded paths: `src/**`, `public/generated/**`.
- Required inputs: frozen `1.0.0` identity, current runtime evidence, explicit house-taste request, and schema `1.0.0`.
- Required output: schema-valid `identity.json` in evolution mode at approved version `1.1.0`, with the superseding freeze decision prepared for human review after representative runtime proof.
- Validation: installed `validate-identity.mjs`.
- Stopping rule: manifest validates, the freeze decision is approved, and every identity decision is resolved.

### Deterministic compilation / compile-app-identity

- Objective: render preview house-taste web tokens, canonical SVG brand assets, reference documentation, and provenance from the evolved approved manifest, then repeat as release-grade after freeze.
- Can edit: `scripts/compile-identity.mjs`, `src/generated/**`, `public/generated/**`, `docs/generated/**`, `.identity-build/**`.
- Excluded paths: `identity.json`, manual React components.
- Required input: validated approved `identity.json` for preview output; validated frozen `identity.json` for release-grade output.
- Required output: declared artifacts, artifact inventory, clean double-run equality.
- Validation: compiler check plus two clean output roots and digest comparison.
- Stopping rule: every requested target parses, inventories match, and provenance is recorded.

### React implementation / build-branded-react-app

- Objective: apply command chrome, compact navigation, KPI band, switch geometry, two-layer iconography, native typography, cold shadows/materials, and PageFrame motion across the five routes without changing financial behavior.
- Can edit: app scaffold, `src/**` excluding generated files, `public/**` excluding generated files, tests and QA scripts.
- Excluded paths: `identity.json`, generated outputs.
- Required inputs: validated approved manifest and preview compiled outputs for the review build; frozen manifest and release compiled outputs for the release candidate.
- Required output: working responsive application with complete interaction/data states and local persistence.
- Validation: typecheck/build, behavioral smoke checks, keyboard path, responsive runtime inspection.
- Stopping rule: all scoped flows work at 1440×1000, 1366×900, 1280×800, 1024×768, and 390×844; every adopted master pattern has complete applicable states, reduced motion, AA contrast, and no blocking defect.

### Independent audit / audit-app-identity

- Objective: inspect the frozen evidence set without writing or repairing.
- Can edit: none during the audit; report is emitted only after observations are complete.
- Excluded paths: all product, manifest, and generated files.
- Required inputs: identity, compiled provenance, source revision, runtime fixtures, screenshots.
- Required output: evidence matrix, findings, and one formal verdict.
- Validation: read-only schema, build, artifact, source, accessibility, and runtime evidence review.
- Stopping rule: every scoped rubric row has a defensible coverage classification.

## Integration

- Dependency order: RECON → explicit house-taste decision → evolved approved identity → preview compilation → React build waves → behavioral/accessibility/visual QA → human freeze → release compilation → independent audit.
- Shared files owned by lead: `identity.json`, dependency manifests, lockfile, program contract, iteration ledger.
- External side effects reserved to lead: dependency installation only. No deployment, publishing, account access, banking access, external data writes, or inferred Git publication; this repository has no baseline `HEAD`, so the local program uses durable evidence files and a source snapshot instead of fabricating an atomic history.
- Manifest hash procedure: SHA-256 over stable-key JSON with every `manifest_hash` parity field omitted to avoid self-reference; compiled provenance separately records the full canonical input digest.
- Final audit procedure: freeze the inspected build identifier; run validation and build read-only; verify provenance; inspect runtime at declared viewports/states; write `docs/historia/audit-report.md` only after the read-only audit concludes.
- Program stopping rule: the evolved identity is frozen with exact hash, compilation is reproducible, scoped financial flows remain intact, the declared macOS-like patterns pass runtime evidence, and the independent audit returns a permissible release verdict.
- Escalation path: reopen identity genesis for missing meaning; compilation for derivative/provenance drift; React implementation for runtime drift; ask the user only when a choice changes identity direction, product scope, or freeze authority.
