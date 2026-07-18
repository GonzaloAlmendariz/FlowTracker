# Visual QA

## Prepare the matrix

Choose representative routes from product risk, not convenience. Include identity-signature surfaces, dense workflows, forms, overlays, data displays, empty/error states, and at least one constrained viewport.

For every observation record:

- manifest `identity.version` and `identity.manifest_hash`;
- build or commit identifier;
- route and fixture/project/data state;
- viewport and device scale;
- theme/mode and motion preference;
- interaction/component state;
- expected rule or recipe id;
- evidence path and verdict.

## Inspect in this order

1. Launch the real runtime and confirm no console/runtime errors.
2. Verify application shell, navigation hierarchy, and primary task.
3. Verify spacing, density, alignment, type hierarchy, surfaces, and semantic color.
4. Exercise interactive and async states.
5. Traverse keyboard focus and overlays.
6. Toggle reduced motion and observe motion behavior.
7. Resize through required breakpoints and intermediate widths.
8. Stress long/localized content and data extremes.
9. Compare computed values to compiled tokens and recipes.
10. Capture only evidence that proves a named requirement.

## Classify findings

- `blocking`: task failure, inaccessible core path, broken layout, runtime error, or canonical identity contradiction.
- `major`: repeated drift, missing required state, serious responsive or hierarchy defect.
- `minor`: localized polish issue with no task/accessibility impact.
- `observation`: non-actionable context or future opportunity.

Fix controlling rules before scattered symptoms. Re-run the exact failing scenario and then the representative matrix.

## Avoid weak evidence

Do not use a single happy-path screenshot to prove responsive behavior, interaction, accessibility, or motion. Do not compare screenshots from different data states without labeling the difference. Do not accept visual similarity when computed semantics or behavior contradict the manifest.
