# Audit rubric

Score coverage with evidence, not aesthetic preference.

## Strategy and decisions

- Brief, territory selection, and freeze decisions exist and identify human owners.
- Direction and signatures trace to product purpose, audience, constraints, and differentiation.
- Prohibited directions and unresolved conditions are respected.

## Foundations

- Semantic color, typography, spacing, geometry, elevation, focus, and responsive rules are complete for scoped surfaces.
- Structural, status, and data colors do not exchange meaning accidentally.
- Raw values do not bypass existing semantic tokens without governed exception.

## Systems

- Brand assets use canonical geometry and approved variants.
- Iconography uses consistent semantics, source, sizing, stroke/fill, and accessibility behavior.
- Imagery follows declared treatment, crop, attribution, and fallback rules.
- Data visualization preserves series/status meaning and accessible equivalents.
- Motion follows functional recipes and reduced-motion alternatives.
- Voice remains consistent in navigation, feedback, empty/error states, and high-stakes actions.

## Architecture and states

- Navigation hierarchy, layouts, surfaces, and component recipes match the manifest.
- Applicable rest, hover, focus, active, selected, disabled, loading, empty, success, warning, error, offline, and recovery states exist.
- Responsive transitions preserve task, context, and hierarchy.
- Platform adaptations preserve shared identity invariants.

## Accessibility

- Native semantics, names, descriptions, landmarks, reading order, and status announcements work.
- Keyboard paths, focus movement, overlays, and focus return work.
- Actual computed contrast, text zoom/reflow, target sizes, non-color meaning, charts, and reduced motion meet declared requirements.

## Compilation and provenance

- Generated outputs trace to the current `identity.version`, `identity.manifest_hash`, and declared generator/template versions.
- Artifact inventories, digests, ownership boundaries, and deterministic-rerun evidence exist.
- Manual edits do not occupy generated boundaries.
- Third-party assets have source and license provenance.

## Governance and documentation

- Documentation, tokens, code, and assets describe the same current rules.
- Exceptions are explicit, bounded, owned, justified, and reviewable.
- Deprecated values have migration paths and are absent from active surfaces unless allowed.

## Coverage rule

For every rubric item classify coverage as `proven`, `contradicted`, `incomplete`, `weak`, `missing`, or `not_applicable`. Require a rationale for `not_applicable`. Base the formal verdict on the weakest gate-relevant coverage, not an average score.
