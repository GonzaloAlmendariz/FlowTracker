# Scope lock — quality, integrity and aesthetic pass (2026-07-19)

## Outcome

Complete the eight-dimension pass requested in `goal-objective.md`: WCAG 2.1 AA,
AI-slop removal, theme coherence, dead-end repair, engine synchronization, the
mobile movement-registration form, token/primitive uniformity, and restrained
FlowTracker-specific aesthetic refinement under the approved identity.

## Canonical sources

- `identity.json` — FlowTracker 2.3.1, status `approved`, manifest hash
  `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`.
- `src/generated/tokens.css` and `.identity-build/generation-record.json`.
- `docs/program-contract-v2.md`, `docs/product-brief-v2.md`,
  `docs/historia/harmony-contract-v2.md`, and ADR-0003 through ADR-0006.
- The current working tree and live store/selectors are the implementation
  baseline. `HEAD` is not treated as the current product state.

## Baseline preservation

Every modification present before this pass is user-owned. At lock time:

- `git status --porcelain=v1 -z` SHA-256:
  `1a6f9fe73f8c4037e6bdce01e2fab998ed1d6cfb4c1a44ac8753db36ca06f09c`.
- tracked binary diff SHA-256:
  `178620bcd7d73ed7d28ddabfbe3dc50bf35a5d8208a49e792e6d3e24213c05d7`.
- tracked baseline: 55 files, 13,750 insertions, 2,365 deletions.

No pre-existing change may be reverted or normalized incidentally.

## Initial ownership and boundaries

The lead owns every write. Parallel auditors are read-only. Before each repair
wave, the exact files are appended to the repair ledger below and are limited
to evidence-backed UI, behavior-test, or QA-script surfaces.

Explicitly excluded unless a proven upstream inconsistency forces re-locking:

- `identity.json`, `src/generated/tokens.css`, generated brand assets, and the
  identity compiler;
- package manifests/lockfiles and new dependencies;
- data-schema redesign, sync protocol/backend publication, Cloudflare worker,
  migrations, and unrelated documentation;
- commits, pushes, releases, destructive data operations, and external side
  effects.

## Main risks

1. Core UI and styling files already contain extensive user work, so broad
   rewrites could erase intent.
2. Accessibility repairs can change focus order or overlay priority across
   multiple flows.
3. Token cleanup can alter geometry that is pinned by the identity/house QA.
4. Mobile form work must not imply a product-wide mobile-platform expansion;
   it is a constrained registration and 320px reflow requirement.

## Baseline evidence

- Identity validation: `VALID ... identity.json (evolution, version 2.3.1)`.
- `npm run build`: passed.
- `npm test`: 23 files / 203 tests passed.
- `npm run qa:a11y`: passed.
- `npm run qa:behavior`: passed.

These checks prove only their named assertions; they do not replace the
requested exhaustive runtime and static review.

## Required validation

At minimum after each wave: affected unit/behavior checks plus production
build. Final gate: identity validation, build, unit tests, accessibility,
behavior, house, Kit, visual, deep functional audit, runtime viewport/theme/
keyboard/reduced-motion inspection, harmony audit, and independent identity
audit.

## Stopping rule

Stop only when every in-scope dimension has direct evidence, all blocking and
major findings are repaired and rechecked, and the final independent verdict
permits completion. Re-lock before touching any excluded boundary or file not
named in the repair ledger.

## Repair ledger

### Wave 1 — persistence and prospective-document integrity

Finding boundary: `FT-DATA-01` and `FT-DATA-02` from the read-only engine
audit. A failed authoritative write must not become visible/broadcast as a
success, and restore/merge must reject structurally valid documents with live
referential violations.

Authorized files:

- `src/state/store.ts`
- `src/state/__tests__/store.test.ts`
- `src/data/repository.ts`
- `src/data/dexie.ts`
- `src/data/validate.ts`

No UI, model/schema, generated, dependency, identity, or collaboration-file
write is authorized in this wave. Minimum validation: affected store tests,
all data/state tests, production build, then behavior and deep audit. Stop and
re-lock if the repair needs a public model/schema change.

### Wave 2 — reliable feedback, accessible registration and QA truthfulness

Finding boundary: the mobile/runtime audit reproduced false-success feedback
after a failed save, disappearing recovery, a clipped date picker, undersized
phone targets, 320% text overflow, and unnamed chart figures. The baseline
visual/deep scripts also target the wrong account subtab. This wave may change
only interaction contracts and the assertions that exercise them; it does not
introduce the unpublished phone companion, recurrence manager, workspace UI,
or any new data model.

Authorized files:

- `src/App.tsx`
- `src/components/TransactionDialog.tsx`
- `src/components/TransactionList.tsx`
- `src/components/FeedbackPrimitives.tsx`
- `src/components/ChartKit.tsx`
- `src/components/DateField.tsx`
- `src/components/Flows.tsx`
- `src/components/Gallery.tsx`
- `src/components/Planner.tsx`
- `src/components/SettingsPrimitives.tsx`
- `src/styles.css`
- `scripts/accessibility-smoke.mjs`
- `scripts/visual-qa.mjs`
- `scripts/deep-functional-audit.mjs`
- `scripts/mobile-registration-qa.mjs`

Minimum validation: build, unit tests, accessibility and behavior smoke,
targeted 320/390px registration (validation, durable success, forced storage
failure, touch geometry, date-popover collision and 320% zoom), then the
corrected deep and visual scenarios.

### Wave 3 — semantic/theme coherence and useful spatial composition

Finding boundary: source totals use a different month definition than the
visible ledger; fixed/flexible terminology drifts; unpublished shared and
recurrence promises create false affordances; dark semantic foregrounds fail
contrast; app CSS overrides the approved focus token; and Ingresos/Metas leave
large unstructured voids at the contract desktop viewports. This wave may
clarify or remove unsupported controls and recompose existing content, but may
not invent sync, recurrence-management, or filler data.

Authorized files:

- `src/App.tsx`
- `src/components/Flows.tsx`
- `src/components/Domains.tsx`
- `src/components/EmojiField.tsx`
- `src/components/TransactionDialog.tsx`
- `src/components/TransactionList.tsx`
- `src/components/Gallery.tsx`
- `src/navigation.ts`
- `src/styles.css`
- `scripts/accessibility-smoke.mjs`
- `scripts/behavior-smoke.mjs`
- `scripts/visual-qa.mjs`

The approved identity manifest and generated tokens remain frozen. Dark-mode
runtime fixes therefore derive readable foregrounds from existing semantic
tokens and the active ink token; they do not introduce a second uncompiled
palette. Minimum validation: scanner, build/unit/a11y/behavior/house/Kit,
contract desktop screenshots in both themes, and visual regression.

### Wave 4 — complete mutation-result handling and independent visual findings

Finding boundary: the final integrity review found remaining forms and
confirmations that discarded their local UI state after a rejected durable
write. The independent identity/harmony gate also reproduced dark-mode text
contrast failures beyond the original mobile samples and identified active
type literals not covered by the scanner. This wave closes those exact
boundaries without changing the frozen manifest or generated artifacts.

Authorized files:

- `src/App.tsx`
- `src/components/Domains.tsx`
- `src/components/Flows.tsx`
- `src/components/Gallery.tsx`
- `src/components/Planner.tsx`
- `src/components/SettingsPrimitives.tsx`
- `src/styles.css`

Minimum validation: build, unit tests, accessibility/behavior/deep/mobile
runtime checks, literal typography inspection, contrast sweep, scanner, and
independent re-audit.

### Wave 5 — unpublish recurrence side effects

Finding boundary: recurrence is specified but unpublished in the v2 program
contract. The final identity audit found boot-time auto-posting and forecast /
availability effects still active after the creation affordance was removed.
This wave disables public financial side effects while preserving historical
rule and occurrence metadata for compatibility and backup integrity.

Authorized files:

- `src/App.tsx`
- `src/components/Gallery.tsx`
- `src/components/TransactionDialog.tsx`
- `src/components/TransactionList.tsx`
- `src/data/selectors.ts`
- `src/data/__tests__/timeseries.test.ts`
- `src/data/__tests__/recurrence.test.ts`
- `src/state/store.ts`

Minimum validation: affected unit tests, build, deep/behavior/a11y, runtime
forecast and account-balance inspection, then independent re-audit.
