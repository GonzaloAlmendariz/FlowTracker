# Audit — FlowTracker v3 visual rebuild (2026-07-25)

Two independent verdicts on the same build: an identity audit (`audit-app-identity`)
and a composition-geometry conformance audit (`govern-visual-harmony` Mode B).
Both are read-only. No generator, formatter or repair was run while auditing.

```text
SCOPE
Manifest:        identity.json 3.0.0 · sha256:f38f59fbd4bea61b86c9213b9ecfdf29c53df906349fa64522a7c885beb8ddc8
Status:          approved (release-grade human freeze deferred by decision)
Build:           local vite dev, commit a1b47cb, branch main
Contract:        Harmony Contract v3.0.0 (docs/harmony-contract-v3.md)
Surfaces:        8 routes / 14 subtabs, light and dark themes
Viewports:       1440x932 (release), 1366x641 (release), 1440x1400 (tall-window probe)
Fixtures:        full demo profile (#lab/data)
Exclusions:      sync/collaboration, worker, electron shell, mobile capture and
                 phone-pairing surfaces (excluded by the v3 program contract)
```

---

## A. Identity audit — verdict: **PASS_WITH_EXCEPTIONS**

### Coverage matrix

| Requirement | Controlling source | Evidence | Result |
| --- | --- | --- | --- |
| Manifest schema validity | `.claude/schema/identity.schema.json` | `validate-identity.mjs` → `VALID (evolution, 3.0.0)` | PASS |
| Manifest hash self-consistency | `extensions.manifest-hash-policy` | recomputed over the zeroed manifest, matches stored | PASS |
| Version/hash parity across mirrors + outputs | `governance.generated_file_policy` | validator parity checks | PASS |
| Generated artifacts match provenance | `.identity-build/generation-record.json` | 5/5 artifact digests match files on disk | PASS |
| Deterministic compilation | compile contract | two staging runs byte-identical | PASS |
| Documentation mirror parity | `governance.generated_file_policy.mirrors` | `identity-reference.md` reports 3.0.0 | PASS |
| Eight PDF seed hexes unaltered | `decision-flowtracker-visual-rebuild-v3` condition 1 | runtime token read: all 8 exact | PASS |
| Derived ramp present and reaching runtime | `foundations.color.usage_rules[2]` | 67 colour tokens resolve at runtime | PASS |
| Geometry tokens reach runtime | `foundations.geometry` | hero 46 / metric 36 / space-10 64 / radii 16·20·24·28 / grid 12 | PASS |
| Radius encodes surface tier | `foundations.geometry.rules[0]` | strictly ascending control<card<panel<overlay<hero | PASS |
| Monospace prohibited on money | `foundations.typography.families[1]` | one `--font-code` consumer, `.backup-note` (technical metadata) | PASS |
| Navigation frozen | program contract | `src/navigation.ts` unchanged; 8 routes, hashes and aliases intact | PASS |
| Behavioural addenda §11–§69 | Harmony 2.2.57 | behavior 39/39, a11y 111/111, visual 149/149, unit 224/224 | PASS |
| **Dark-theme AA for the `-strong` ramp** | `foundations.color.usage_rules[2]` | measured 3.14–3.52 against dark paper `#1E2127`; AA needs 4.5 | **FAIL** |
| §V3.7 per-route skeletons | Harmony v3 §V3.7 | 4 of 8 authored; 4 inherit grid + regime only | PARTIAL |
| Routes with exactly one dominant region | Harmony v3 §V3.9 | not measured | UNVERIFIED |
| Alignment rails ≤3 shared edges per region | Harmony v3 §V3.9 | not measured | UNVERIFIED |

### Findings

**F-01 · MAJOR · latent · semantic-drift · owner: `create-app-identity`**
The manifest states that `-strong` "is the AA-safe value for a hue-coloured figure
on paper". That is true in the light theme and false in the dark theme: every one
of the eight `-strong` values measures **3.14–3.52** against the dark
`surface-paper` `#1E2127`, below the 4.5 the rule claims. The ramp was derived and
contrast-checked against the light paper only, and darkening a hue toward black is
the wrong direction on a dark surface.

*Impact is latent, not live.* `-strong` is declared (`--section-strong` and the
eight per-domain values) but **no rule consumes it as a text colour**, so no
rendered text currently fails. The defect is in the authored system: a token whose
stated contract does not hold in one of the two shipped themes, waiting for the
first consumer to make it a real violation.

*Repair belongs to `create-app-identity`*: the ramp needs a theme-aware `-strong`
(lightened rather than darkened under `[data-theme="dark"]`), re-derived and
re-checked against both papers. Not applied here — the auditor does not repair.

**F-02 · MINOR · governed-exception candidate · owner: `build-branded-react-app`**
Five distinct magic values (six occurrences) remain in `src/styles.css`:
`300px`, `430px`, `680px`, `180px`, `92px` at lines 3792, 3829, 3834, 3885, 3918.
All sit in the mobile-capture and phone-pairing surfaces and all predate this
program (`git blame` → 2026-07-23). Harmony §V3.9 requires zero. These surfaces are
excluded by the v3 program contract, so this is an accepted, bounded exception
rather than new drift — but it is undocumented in `governance`, and an undocumented
exception is not an exception. It is registered below.

**F-03 · MINOR · incomplete-implementation · owner: `build-branded-react-app`**
§V3.7 authored per-route skeletons for Inicio, Gastos, Análisis and Ajustes.
Ingresos, Cuentas, Crédito and Metas inherit the twelve-column grid and the density
regime but their bands were never authored to the declared spans, and were not
verified region by region.

**F-04 · INFORMATIONAL · lifecycle**
`identity.status` is `approved`, not `frozen`. This is intended and recorded in the
v3 decision conditions; release-grade output would require the human freeze gate.

### Accepted exceptions

| Id | Exception | Owner | Scope | Review condition |
| --- | --- | --- | --- | --- |
| E-01 | Five pre-existing magic values in the mobile-capture / phone-pairing surfaces | build-branded-react-app | `src/styles.css` 3792, 3829, 3834, 3885, 3918 | Closes when those surfaces enter a governed program; blocks any claim of a clean §V3.9 census |

### Evidence gaps

- Dominant-region count and alignment-rail count per region were not measured; the
  §V3.7 skeletons were implemented and reviewed visually, not instrumented.
- Dark-theme contrast was measured for the hue ramp only, not for every ink/surface
  pairing in the theme.
- `qa:a11y` passes 111 checks and does **not** cover the hue-ramp-on-dark-paper
  pairing that produced F-01. A green accessibility gate did not prove this claim.

### Why not PASS, and why not FAIL

Not `PASS`: F-01 is a real defect against a stated manifest rule, and E-01 was
undocumented until this audit.

Not `FAIL`: F-01 is latent — no rendered surface violates AA today, because nothing
consumes the token. No blocking or major *user-facing* requirement is violated, and
every proven requirement in the matrix holds.

**Verdict: PASS_WITH_EXCEPTIONS.** Accepting it requires accepting E-01 and
scheduling F-01 before any consumer of `-strong` ships.

---

## B. Harmony Mode B — verdict: **PASS_WITH_EXCEPTIONS**

Contract under test: Harmony Contract v3.0.0, metrics §V3.9.

### Deterministic census

`scan-spacing.mjs --tokens src/generated/tokens.css --scan "src/styles.css,src"` —
110 files, 1,869 `var()` references.

| Metric (§V3.9 target) | Measured | Status |
| --- | --- | --- |
| Spacing-scale adherence (100%) | 99.7% | FAIL — E-01 only |
| Tokenization rate (100%) | 99.7% | FAIL — E-01 only |
| On-scale literals duplicated at call sites (0) | 0 | PASS |
| Distinct magic values (0) | 5 | FAIL — E-01 only |
| Magic occurrences | 6 | informational |
| Governed exemptions | 80 | informational |

Every failing occurrence is E-01. Excluding the surfaces the program contract
excludes, the census is 100% / 100% / 0.

### Runtime conformance

Measured across eight routes with the demo profile at 1440×932:

| Metric (§V3.9 target) | Measured | Status |
| --- | --- | --- |
| Page-level `auto-fit`/`auto-fill` (0) | 0 on every route | PASS |
| `--text-hero` per viewport (≤1) | max 1 | PASS |
| Maximum surface nesting (≤T2) | 1 | PASS |
| KPI value/label gap <3 steps (0 regions) | 0 | PASS |
| Subtabs reaching their canvas | 13 of 14 | PASS_WITH_EXCEPTIONS |
| Routes scrolling when content fits | 0 | PASS |

**Source-hygiene note (not a metric failure):** two page-level `auto-fit`
declarations survive in source — `.kpi-row` (3017) and `.domain-kpis` (3026) — and
are overridden later by explicit column counts. Runtime is conformant on every
route, so the behavioural rule holds, but the prohibited pattern is still written
down. Repair owner: `build-branded-react-app`.

**Inicio · Tarjetas** does not reach the bottom of a 1400px window. Four
compositions were built and measured; the three that filled it (stretched rows,
stretched panels, hero-absorbs-surplus) each read worse, the last one reopening the
gap between the bands. Contiguous bands at content height is a directed decision,
recorded in commit `03704e6`, not drift.

### Re-direction

- `create-app-identity` — F-01: author a theme-aware `-strong`.
- `build-branded-react-app` — F-02/E-01 tokenization when those surfaces are in
  scope; F-03 authored spans for Ingresos, Cuentas, Crédito, Metas; remove the two
  dead `auto-fit` declarations.
- `govern-visual-harmony` Mode A — instrument the two unmeasured §V3.9 metrics
  (dominant-region count, alignment rails) so the next Mode B is not partly
  unverified.
