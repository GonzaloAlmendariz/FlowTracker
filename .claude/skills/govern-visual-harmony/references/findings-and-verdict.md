# Findings, coverage, and verdict

How Mode B turns measurements into classified findings and one defensible verdict **against the Harmony Contract** this skill directs (see [harmony-contract.md](harmony-contract.md)). Mirrors the discipline of `audit-app-identity/references/evidence-verdicts.md`, specialized to compositional geometry. Stay read-only throughout; every finding also feeds back to Mode A as re-direction.

---

## Principle-drift taxonomy

Classify each finding by the principle it violates. One finding may list several affected principles, but name the **controlling** one first.

- `grid_drift` — elements do not sit on the module/rails; no discernible grid contract; margins/gutters vary per screen. (Principle 1)
- `scale_drift` — spacing/sizing values off the `--space-*` ladder (magic numbers). (Principle 2)
- `alignment_drift` — elements lack a shared reference edge; near-miss edges (1–3px). (Principle 3)
- `proximity_drift` — within-group and between-group spacing fail to encode relationship; ambiguous or inverted grouping. (Principle 4)
- `repetition_drift` — the same component type renders with different rhythm/padding/radius across instances. (Principle 5)
- `gestalt_drift` — a perception law misleads: false similarity, broken continuity, forced closure. (Principle 6)
- `balance_drift` — optical weight lopsided or accidentally empty. (Principle 7)
- `hierarchy_drift` — size/weight/color/space disagree on importance, or contradict reading order; off-scale type step. (Principle 8)
- `token_drift` — a value equals a token but is written as a literal (`raw-tokenizable`); a literal baked into data/props against the semantic-key rule. (Principle 9)
- `swiss_drift` — the composition contradicts the objective, grid-true discipline the identity claims; visible grid coexisting with a dense magic tail. (Principle 10, integrator)
- `contract_gap` — the app lacks a needed ladder step or a discernible grid contract at all (a `create-app-identity` root, not a code defect).

## Severity

Judge by user-perceptible impact, scope, frequency, and reversibility — never downgrade a systemic issue because each instance looks small.

- `blocking` — no discernible grid or scale governs a primary surface; hierarchy inverts the reading order of a core task; composition is unusable/illegible.
- `major` — systemic off-ladder spacing (adherence materially low) across a surface; a repeated component diverges everywhere; a region has no alignment rail; the visible grid is broadly contradicted (`swiss_drift`).
- `minor` — bounded inconsistency: a handful of magic values, one diverging instance, a single near-miss edge, `raw-tokenizable` literals where a token exists.
- `observation` — intended signature or context with no demonstrated violation (chamfers, signature strokes, the grid module, governed pins).

## The three failure grades (do not conflate)

From `scan-spacing.mjs` and runtime checks. Same number, very different findings:

1. **magic** — matches no token, no scale step → `scale_drift`, the real proportion defect.
2. **raw-tokenizable** — equals a token value, written as a literal → `token_drift`, hygiene only; proportion is correct.
3. **governed exception** — off-scale but documented/owned (a frozen runtime pin, a `44px` tap target, the grid module) → `observation`, **not** drift. Never report a governed exception as a defect.

## Root vs. symptom

One off-ladder gap or one missing shared edge typically surfaces across proximity, repetition, and hierarchy. File **one root finding**, list the affected principles and the affected instances for coverage, and do not multiply the count by re-filing the same root under each principle. Claim a common root only when evidence supports one controlling failure — not from correlation.

## Coverage matrix

One row per principle (1–10). Grade coverage with evidence, not preference.

```text
principle | controlling_baseline | evidence (static count / runtime @route,vp) | coverage | finding_ids | confidence
```

Coverage values: `proven`, `contradicted`, `incomplete`, `weak`, `missing`, `not_applicable`. A source grep with no match does not prove runtime absence when values may be overridden by media queries or `calc()`; confirm at runtime before grading `proven`.

## Metrics to report (objective spine of the verdict)

- **Spacing-scale adherence %** = `on-scale ÷ (on-scale + magic)` over spacing/sizing declarations.
- **Magic-number census** — distinct magic values, total occurrences, top offenders with `file:line`.
- **Raw-tokenizable count** — literals equal to a token (principle-9 hygiene).
- **Alignment rails** — distinct shared edges vs. singleton edges per audited region.
- **Proximity ratio** — between-group ÷ within-group gap for audited groups.
- **Repetition variance** — count of diverging instances of each repeated component.
- **Type-scale adherence** — font sizes on `--text-*` vs. off.

State the thresholds you used (from the reference files) so the verdict is reproducible.

## Verdict algorithm

Use only these four. Base the verdict on the **weakest gate-relevant coverage**, not an average.

- `FAIL` — any `blocking` finding, or `major` findings that defeat the requested gate (e.g. a pre-freeze geometry gate with systemic `scale_drift` and low adherence).
- `UNVERIFIABLE` — required scope contains `missing`/`weak`/materially `incomplete` evidence (runtime not reachable, routes not loadable) and no proven failure already forces `FAIL`. Never upgrade to `PASS` because nothing was observed.
- `PASS_WITH_EXCEPTIONS` — all non-excepted principles `proven`, and every exception is documented, bounded, owned, and does not conceal a blocking composition failure (e.g. a known magic tail scheduled for cleanup, recorded as an accepted exception).
- `PASS` — every in-scope principle `proven`, no `blocking`/`major` finding remains, adherence meets the stated threshold, and no exception is needed for the gate.

Do not treat undocumented drift as an exception. Do not let one green metric (high spacing adherence) prove an unmeasured principle (alignment, hierarchy).

## Report format

Return, in order:

1. **Scope** — token source, surfaces, routes, viewports, states, exclusions, and what was unverifiable.
2. **Recovered baseline** — the grid contract table and the spacing/type/radius ladders read from the app.
3. **Coverage matrix** — the 10-row table above.
4. **Metrics** — the objective spine (adherence %, census, ratios, rails).
5. **Findings** — ordered by severity; each with id, principle-drift class, severity, affected surfaces/instances, evidence (static + runtime), root-vs-symptom link, and a nearest-token / nearest-rail repair direction.
6. **Verdict** — one of the four, with the gate it was measured against.
7. **Hand-off** — owning phase per finding: `create-app-identity` (scale/grid contract), `build-branded-react-app` (code drift), `audit-app-identity` (brand/semantics/provenance/a11y). Apply nothing.

## Independence rule

Report the owner and repair direction; do not edit files, change `tokens.css`, restyle components, accept exceptions, or run generators during the audit. If the user later approves fixes, open a separate task and preserve this audit as the baseline.
