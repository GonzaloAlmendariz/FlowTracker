# Drift taxonomy

Classify each finding by its controlling boundary.

- `strategy_drift`: product expression contradicts the approved brief, direction, personality, or principles.
- `decision_drift`: implementation or documentation ignores a current approved decision.
- `token_drift`: raw, stale, duplicated, or semantically incorrect foundation value appears downstream.
- `asset_drift`: logo, icon, imagery, or platform asset diverges from canonical source or approved variant.
- `recipe_drift`: component anatomy, variant, state, or composition violates `architecture.component_recipes`.
- `navigation_drift`: hierarchy, wayfinding, routing posture, or primary-task emphasis diverges.
- `layout_drift`: density, regions, responsive reflow, or surface relationships diverge.
- `motion_drift`: timing, easing, origin, purpose, interruption, or reduced-motion behavior diverges.
- `voice_drift`: terminology, tone, feedback, or error/recovery copy diverges.
- `accessibility_drift`: semantics, focus, keyboard, contrast, reflow, non-color meaning, or assistive behavior violates the contract.
- `platform_drift`: adaptation changes shared meaning or fails target conventions declared in `platforms`.
- `compiler_drift`: generated output is stale, nondeterministic, hand-edited, or lacks current provenance.
- `documentation_drift`: manuals, examples, ADRs, or reference tables contradict the canonical manifest or runtime.
- `governance_drift`: exception, ownership, deprecation, or review process is absent or bypassed.
- `schema_drift`: manifest shape or extensions diverge from the shared schema contract.

## Severity

- `blocking`: prevents a core task, violates a release gate, causes serious accessibility harm, corrupts identity meaning, or invalidates provenance.
- `major`: repeated/systemic contradiction, missing required state, substantial responsive/platform failure, or high-cost future divergence.
- `minor`: bounded inconsistency with limited user or governance impact.
- `observation`: context with no demonstrated contract violation.

Determine severity from user impact, scope, frequency, reversibility, and gate effect. Do not downgrade a systemic issue because each instance looks visually small.

## Root versus symptom

Link repeated symptoms to one root finding when evidence supports a common controlling failure. Still list affected instances for coverage. Do not claim a root cause from correlation alone.
