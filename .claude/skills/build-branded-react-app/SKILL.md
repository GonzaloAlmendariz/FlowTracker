---
name: build-branded-react-app
description: Build, redesign, or extend a React application under an approved identity.json, applying its tokens, navigation, layouts, surfaces, component recipes, motion, voice, and accessibility contracts. Use when the requested output is production React UI or a React identity studio governed by an existing identity. Do not use to create the identity itself, compile general platform artifacts, orchestrate a multi-phase program, or perform a read-only audit.
disable-model-invocation: true
---

# Build Branded React App

Implement a React product as an expression of an approved identity. Preserve the host repository's framework, architecture, conventions, and unrelated user work.

## Lock scope and inputs

1. Inspect repository instructions, current changes, package/runtime choices, routes, styling strategy, component ownership, tests, and launch commands.
2. Locate `identity.json` and validate it from this skill directory:

```bash
node ../../scripts/validate-identity.mjs /absolute/path/to/identity.json
```

3. Require `identity.status` to be `approved` or `frozen`. Prefer compiled outputs declared by `outputs`; never maintain a second hand-written token source.
4. Read [references/react-contract.md](references/react-contract.md), [references/component-state-contract.md](references/component-state-contract.md), and [references/accessibility-motion.md](references/accessibility-motion.md). When the identity declares the macOS-like house taste, also read [references/master-patterns.md](references/master-patterns.md): the eight canonical chrome recipes (command bar, centered pillbar, icon-compressed sidebar, master switch, KPI band, provenance, two-layer iconography, motion signatures) with their production-hardened traps — implement against those recipes, never re-derive the chrome ad hoc.
5. Define affected routes/components, intended files, excluded files, main risk, baseline checks, runtime scenarios, and a stopping rule.

If the manifest lacks a necessary design decision, stop and route it to `create-app-identity`. Do not improvise a new canonical rule in feature code.

## Implement in vertical slices

For each representative flow:

1. Map the route to `architecture.navigation`, `layouts`, and `surfaces`.
2. Map UI elements to `architecture.component_recipes` and semantic foundations.
3. Implement the complete state contract, not only the ideal state.
4. Use product/domain language from `systems.voice`.
5. Apply platform adaptations without breaking shared invariants.
6. Run the narrow static and behavioral checks.
7. Inspect the real rendered route at required viewports and states.
8. Record evidence before expanding to the next slice.

Prefer existing product primitives when they can satisfy the identity contract. Change shared components only when ownership and downstream impact are understood. Avoid decorative wrappers, arbitrary gradients, excess cards, emoji icons, or generic dashboard styling not justified by the manifest.

## Build an identity studio when requested

When the requested React output is an identity studio, use [assets/identity-studio-contract.json](assets/identity-studio-contract.json) as an information-architecture baseline. Keep the canonical manifest outside transient UI state. Make approval actions explicit, attributable, and reversible until freeze. Show evidence, rationale, dependencies, and validation status beside decisions.

Do not build a studio when the request is simply to implement the product UI.

## Verify product behavior

Follow [references/visual-qa.md](references/visual-qa.md). At minimum verify:

- representative routes and real product data/state;
- rest, hover, focus, active, disabled, loading, empty, success, warning, and error states where applicable;
- keyboard navigation, focus visibility, semantics, contrast, zoom, and reduced motion;
- declared desktop/mobile/window-size targets;
- long content, localization stress, and data density when relevant;
- no runtime errors or broken assets;
- parity between manifest/compiled tokens and computed UI values.

Use screenshots as evidence only when paired with route, viewport, state, `identity.version`, and `identity.manifest_hash`. Prefer behavior tests for interactions and runtime inspection for visual claims.

## Deliver

Report changed files, implemented routes/components/states, `identity.version`, `identity.manifest_hash`, checks and results, runtime QA matrix, screenshots or recordings, known exceptions, and excluded work.

Stop only when every scoped slice meets its state, accessibility, responsive, and visual acceptance rules. Do not issue the independent formal identity verdict; leave that to `audit-app-identity`.
