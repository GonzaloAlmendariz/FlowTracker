---
name: audit-app-identity
description: Perform an independent read-only audit of an app identity across identity.json, compiled artifacts, source code, runtime UI, accessibility, governance, and provenance, ending in PASS, PASS_WITH_EXCEPTIONS, FAIL, or UNVERIFIABLE. Use for design-system compliance reviews, drift detection, release gates, identity debt assessments, or verifying an implementation. Do not use to create, compile, implement, or repair the identity unless a separate change request is approved.
disable-model-invocation: true
---

# Audit App Identity

Issue an evidence-backed verdict without modifying the product. Keep diagnosis independent from repair.

## Freeze audit scope

1. Record the identity manifest, requested surfaces/platforms, artifact roots, code revision, runtime build, fixtures, viewports, states, and exclusions.
2. Preserve the current state; do not run generators, formatters, migrations, or update commands.
3. Validate the manifest from this skill directory:

```bash
node ../../scripts/validate-identity.mjs /absolute/path/to/identity.json
```

4. Read [references/audit-rubric.md](references/audit-rubric.md), [references/drift-taxonomy.md](references/drift-taxonomy.md), and [references/evidence-verdicts.md](references/evidence-verdicts.md). When the identity declares the macOS-like house taste, use the constants tables in `~/.claude/skills/create-app-identity/references/macos-taste-baseline.md` as the drift baseline (taste constants are cross-app invariants; only brand variables may differ per app).
5. Build a requirement-to-evidence matrix before drawing conclusions.

If runtime, fixtures, or authoritative inputs are unavailable, continue every safe read-only check and mark affected requirements unverified.

## Trace the identity chain

Audit in source-of-truth order:

1. Product brief and approved decisions.
2. Canonical `identity.json` and lifecycle status.
3. Generated artifacts and provenance records.
4. Application source and semantic consumption.
5. Runtime behavior across representative scenarios.
6. Documentation and governance mirrors.

For each requirement, cite the controlling manifest field or decision, inspected evidence, scope, observed result, and confidence. Distinguish absence of contradiction from positive proof.

## Evaluate independently

Check strategy-to-system coherence, semantic foundations, brand assets, iconography, imagery, data visualization, motion, voice, navigation, layouts, surfaces, component states, platform adaptations, accessibility, responsive behavior, compiler provenance, documentation parity, and exception governance.

Use tests, lint, screenshots, and manifests only after confirming what they cover. Do not use a narrow green check to prove a broader identity claim. Exercise the actual runtime for claims about rendering, behavior, motion, focus, or responsive layout.

Assign every finding:

- stable id and severity;
- controlling source and drift class;
- affected surfaces and user impact;
- direct evidence and reproduction steps;
- confidence and verification status;
- recommended owning phase, without applying the repair.

## Issue one verdict

Use only:

- `PASS`: every in-scope requirement is proven and no unaccepted finding remains.
- `PASS_WITH_EXCEPTIONS`: requirements are proven except for explicit, bounded, owned, and accepted governance exceptions that do not defeat the requested gate.
- `FAIL`: evidence proves one or more blocking or major requirements are violated.
- `UNVERIFIABLE`: missing, conflicting, inaccessible, or too-weak evidence prevents a defensible verdict for the requested scope.

Do not convert `UNVERIFIABLE` to `PASS` because no defect was observed. Do not treat undocumented drift as an exception.

## Deliver the audit

Return scope, `identity.version`, `identity.manifest_hash`, build identifier, coverage matrix, findings ordered by severity, drift summary, accepted exceptions, evidence gaps, commands/checks, runtime matrix, and the formal verdict.

Recommend repairs by owning phase:

- identity meaning or missing rule → `create-app-identity`;
- generated derivative/provenance → `compile-app-identity`;
- React implementation → `build-branded-react-app`;
- cross-phase program → `orchestrate-app-identity`.

Stop after the verdict and recommendations. Make no repair unless the user approves a separate change task with its own scope and validation.
