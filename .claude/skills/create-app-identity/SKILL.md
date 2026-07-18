---
name: create-app-identity
description: Create, evolve, or reconstruct a distinctive app identity from product strategy and evidence, ending in a human-approved canonical identity.json. Use for identity genesis, redesign direction, creative territories, design-system foundations, brand rules, or formalizing an existing app's implicit identity. Do not use merely to generate derivatives, implement React screens, coordinate multiple downstream phases, or audit an implementation.
---

# Create App Identity

Transform product truth into an explicit, executable identity. Produce decisions and a canonical manifest, not implementation code or generated platform bundles.

## Establish the mode

Choose exactly one mode:

- `genesis`: create an identity where no canonical system exists.
- `evolution`: intentionally change an existing approved identity while preserving useful equity.
- `reconstruction`: infer, reconcile, and formalize rules already implicit in product evidence.

Read [references/creative-workflow.md](references/creative-workflow.md) before creative work. Read [references/evidence-model.md](references/evidence-model.md) when source quality, confidence, contradictions, or inherited artifacts matter. Read [references/identity-contract.md](references/identity-contract.md) before editing the manifest. When the program declares the macOS-like house taste (the default for this user's ecosystem), read [references/macos-taste-baseline.md](references/macos-taste-baseline.md) before developing territories: taste constants are non-negotiable and territories vary only the brand variables it defines. When the deliverable includes an interactive brand manual, read [references/brand-book-pipeline.md](references/brand-book-pipeline.md) and start from the proven template in [assets/brand-book-template/](assets/brand-book-template/) (see its TEMPLATE-NOTES.md).

## Build the brief gate

1. Inspect product materials, representative flows, platform constraints, audience research, market context, accessibility needs, and existing assets.
2. Separate facts, interpretations, constraints, preferences, hypotheses, and prohibitions.
3. Define product purpose, audience, jobs, emotional outcome, differentiation, brand promise, personality, operating principles, platform targets, and success criteria.
4. Record evidence and uncertainty in the manifest rather than inventing certainty.
5. Obtain explicit human approval of the brief. Do not generate territories before this gate unless the user explicitly requests exploratory drafts; label those drafts unapproved.

## Develop creative territories

Produce 3–5 territories that differ in concept, not just palette or typeface. For every territory define:

- strategic thesis and product fit;
- visual metaphor and recognizable signature;
- brand, color, typography, shape, layout, iconography, imagery, data visualization, motion, and voice direction;
- representative application moments;
- accessibility and platform implications;
- risks, clichés avoided, operational cost, and disqualifying conditions;
- evidence links and confidence.

Evaluate all territories against the same brief-derived rubric. Do not average them into generic software styling. Present trade-offs and obtain a human selection, rejection, or explicit hybrid instruction.

## Define and freeze the system

Expand the selected direction into the top-level contracts `foundations`, `systems`, `architecture`, `platforms`, and `governance`. Specify semantic rules and boundaries, not isolated decoration. Cover all relevant states, including rest, hover, focus, active, disabled, loading, empty, success, warning, error, and reduced motion.

Start from [assets/identity.template.json](assets/identity.template.json) when no manifest exists. Preserve unknown extensions only under `extensions`.

Validate from the skill directory:

```bash
node ../../scripts/validate-identity.mjs /absolute/path/to/identity.json
```

The validator resolves `../../schema/identity.schema.json`; do not copy or fork the schema into a project.

Before setting `identity.status` to `frozen`:

1. Resolve all blocking decisions and contradictions.
2. Ensure every canonical rule has rationale or evidence.
3. Record the territory decision and identity approval in `decisions`.
4. Record explicit exceptions in `governance`, with owner and review condition.
5. Validate the final manifest.
6. Obtain human approval of the identity freeze.

Never claim approval based on agent judgment alone.

## Protect phase boundaries

- Do not generate production derivatives; route those to `compile-app-identity`.
- Do not edit React application code; route that to `build-branded-react-app`.
- Do not issue the formal implementation verdict; route that to `audit-app-identity`.
- Do not treat a reference app, trend, or fixture as the default aesthetic.
- Do not include secrets, licensed binary assets without permission, or user data in `identity.json`.

## Deliver

Return:

- selected mode and approved brief decision id;
- considered territories and selection rationale;
- absolute canonical `identity.json` path;
- validation command and result;
- identity status, `identity.version`, `identity.manifest_hash`, and approval evidence;
- unresolved non-blocking decisions, exceptions, and excluded work.

Stop when the manifest is schema-valid and human-approved at the requested status. If approval is pending, stop at `proposed` or `approved`; never silently mark it `frozen`.
