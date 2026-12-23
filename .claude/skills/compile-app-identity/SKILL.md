---
name: compile-app-identity
description: Validate an approved or frozen identity.json and compile it into reproducible tokens, assets, documentation, platform bundles, and provenance records. Use when canonical identity decisions already exist and the task is export, generation, synchronization, or packaging. Do not use to invent identity direction, implement application screens, coordinate an end-to-end program, or audit visual quality.
disable-model-invocation: true
---

# Compile App Identity

Compile canonical meaning into deterministic derivatives. Treat `identity.json` as read-only input and generated artifacts as replaceable outputs.

## Verify the input

1. Locate the canonical manifest and confirm `identity.status` is `approved` or `frozen`. Require `frozen` for release-grade output unless the user explicitly requests preview artifacts.
2. Run from this skill directory:

```bash
node ../../scripts/validate-identity.mjs /absolute/path/to/identity.json
```

3. Refuse compilation on schema errors, unresolved blocking decisions, or missing target declarations.
4. Read [references/artifact-contract.md](references/artifact-contract.md) and the target-specific sections of [references/platform-targets.md](references/platform-targets.md).
5. Read [references/determinism-and-provenance.md](references/determinism-and-provenance.md) before selecting output paths or generation metadata.

## Plan declared targets

Compile only targets declared in `outputs` or explicitly requested and then recorded upstream. Map inputs from `foundations`, `systems`, `architecture`, `platforms`, and `governance`; do not create new canonical rules while rendering them.

For each target freeze:

- target id, format, platform, generator version, and output root;
- exact source fields and transformation rules;
- generated/manual ownership boundary;
- validation and deterministic-rerun command;
- artifact inventory and provenance record location.

If a target needs meaning absent from the manifest, stop and route the decision to `create-app-identity`.

## Generate safely

1. Generate into a staging location when the environment supports it.
2. Normalize key ordering, numeric precision, line endings, encoding, timestamps, and file naming.
3. Preserve semantic names across formats. Sanitize only where a platform requires it and record the mapping.
4. Derive all variants from one canonical source definition; do not hand-maintain equivalent logos or token sets.
5. Mark generated files and never mix manual edits into their owned regions.
6. Emit the generation record defined in the artifact contract.
7. Replace outputs only after target validation succeeds.

Do not fetch fonts, icons, or licensed assets unless the user authorized that external action and their license/provenance can be recorded.

## Prove determinism

Run the same compilation twice from identical inputs in clean staging directories. Compare normalized inventories and content digests. A difference caused only by declared nondeterministic platform tooling must be isolated, explained, and reported; otherwise fail the target.

Validate:

- manifest schema and status;
- artifact syntax and target constraints;
- semantic token coverage and reference resolution;
- asset dimensions, view boxes, color modes, and naming where applicable;
- documentation links and generation metadata;
- absence of undeclared source values in generated outputs;
- byte or normalized-content equality across reruns.

## Deliver

Report `identity.version`, `identity.manifest_hash`, compiler version, targets, output paths, artifact digests, validation commands/results, deterministic-rerun result, skipped targets, and exceptions.

Stop only when every requested target has a provenance record and reproducibility evidence. Never declare generated artifacts canonical over `identity.json`.
