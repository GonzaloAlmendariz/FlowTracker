# Canonical identity contract

Use one project-owned `identity.json` as the source of truth. Validate it against `../../schema/identity.schema.json` through `../../scripts/validate-identity.mjs`.

## Top-level structure

Keep these top-level keys in `snake_case`:

- `schema_version`: schema compatibility identifier.
- `identity`: stable identity id, name, mode, status, version, manifest hash, and ownership.
- `brief`: approved product and audience baseline.
- `strategy`: promise, positioning, personality, anti-attributes, principles, and success criteria.
- `evidence`: source records with stable ids, type, location, confidence, and findings.
- `decisions`: human or governed choices with rationale and evidence links.
- `territories`: creative alternatives and their evaluation.
- `direction`: selected territory, thesis, signatures, and selection conditions.
- `foundations`: primitive and semantic color, typography, spacing, geometry, elevation, focus, and responsive rules.
- `systems`: `brand`, `iconography`, `imagery`, `data_visualization`, `motion`, and `voice`.
- `architecture`: `navigation`, `layouts`, `surfaces`, and `component_recipes`.
- `platforms`: shared invariants and adaptations for each target.
- `governance`: ownership, exceptions, generated-file policy, deprecation, and review conditions.
- `verification`: required checks, fixtures, viewports, states, and acceptance rules.
- `outputs`: declared compiler targets and output ownership.
- `extensions`: namespaced project-specific data not modeled by the schema.

Do not invent alternate top-level containers. Add project-specific concepts under a stable namespaced `extensions` key.

## Identity lifecycle

Use only:

- `proposed`: actively drafted; no approval implied.
- `approved`: direction/system accepted but still mutable.
- `frozen`: approved contract ready for deterministic compilation and governed implementation.
- `deprecated`: retained for traceability but no longer active.

Use only `genesis`, `evolution`, or `reconstruction` for `identity.mode`.

## Canonical rule requirements

Give every consequential rule:

- a stable semantic name;
- a machine-readable value or recipe;
- scope and applicable states;
- rationale;
- evidence or decision identifiers;
- constraints and prohibited uses;
- platform adaptations when required.

Avoid raw values in downstream recipes when a semantic token exists. Separate structural color from semantic status and data-series color. Separate brand motion from functional motion. Define reduced-motion alternatives.

## Approval requirements

Record the three human gates as decisions:

1. Brief approval.
2. Territory selection.
3. Identity freeze.

Include decision owner, timestamp, rationale, selected/rejected options, evidence references, and conditions. An agent may prepare a decision record but may not impersonate its approver.

## Change rules

- Increment `identity.version` when canonical meaning changes and recompute `identity.manifest_hash` from the canonical representation.
- Deprecate replaced tokens and recipes with migration guidance.
- Preserve evidence and decisions; append superseding records instead of rewriting history.
- Re-run validation after any manifest edit.
- Reopen the freeze gate when a change affects concept, semantic meaning, component contracts, platform invariants, or required outputs.
