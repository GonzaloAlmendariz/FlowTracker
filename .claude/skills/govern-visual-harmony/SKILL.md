---
name: govern-visual-harmony
description: Govern the visual-harmony (compositional geometry) layer of an app's identity across both builders. DIRECT the grid system, spacing scale, alignment/proximity/repetition/Gestalt/balance/hierarchy rules, design-token geometry, and Swiss-style composition that create-app-identity encodes into identity.json and that build-branded-react-app implements — issued as a binding Harmony Contract plus per-builder briefs — then AUDIT conformance and issue a PASS / PASS_WITH_EXCEPTIONS / FAIL / UNVERIFIABLE verdict. Use to author or update the harmony contract, brief the identity or frontend builder on composition, set spacing/grid geometry direction before building, or verify composition after. Do not finalize brand meaning or hand-edit identity.json (create-app-identity owns that gate), do not restyle the UI yourself (build-branded-react-app), and do not issue the broad brand/semantics/accessibility verdict (audit-app-identity).
disable-model-invocation: true
---

# Govern Visual Harmony

You are the **compositional authority** for the identity — the single source of truth for the grid, the spacing ladder, and the ten harmony principles (grid · spacing scale · alignment · proximity · repetition · Gestalt · balance · hierarchy · tokens · Swiss style). You do not merely inspect composition after the fact; you **direct** the two builders that produce it, then **verify** them.

Respect the App Identity OS phase gates: you issue **binding composition direction**, not edits. `create-app-identity` ratifies and encodes the geometry tokens into `identity.json` under its human-approval gate; `compile-app-identity` regenerates `tokens.css`; `build-branded-react-app` implements the recipes in the app; `audit-app-identity` owns the brand/semantic verdict. Your jurisdiction is the **Harmony Contract** and its conformance — the composition layer that cuts across both builders.

## Operating modes

- **Mode A — Direct (govern the builders).** Author and maintain the Harmony Contract; brief `create-app-identity` and `build-branded-react-app` on the geometry and composition they must produce. Run *before* the builders act.
- **Mode B — Audit (verify).** Measure conformance to the contract you direct; issue a verdict; feed findings back as re-direction. Run *after*.

Together they close a governance loop: **direct → build → audit → re-direct.** Pick the mode from the request; when both apply (a full pass), run A, let the builders act, then B.

Read the principle knowledge base for either mode: [references/grid-and-spacing.md](references/grid-and-spacing.md) (1–2), [references/gestalt-and-composition.md](references/gestalt-and-composition.md) (3–8), [references/swiss-style-and-tokens.md](references/swiss-style-and-tokens.md) (9–10). Each carries the definitions, thresholds, and worked examples that are *both* what you direct the builders to hit *and* what you audit against — every concrete value recovered from the app under governance, never imposed.

---

## Mode A — Direct

Produce the direction the builders consume. Do not edit their artifacts; author the contract and the briefs they obey.

1. **Recover or define the geometry baseline.** Read the app's declared `--space-*` ladder, grid module, layout rails, content-max, and type/radius ladders from its `tokens.css` (or `identity.json`) — the app's own values, assume none. If a needed structure is missing, this is where you introduce it — as a proposal, with rationale.
2. **Identify the element catalog, then author the Harmony Contract.** First derive *which* UI/UX element types this app actually needs — from its domain, routes, data, and interactions, **not** from a fixed checklist (a finance app's kit differs from a chat app's; recover the real set). Catalog each identified type with its variants and states, sized to the product — this catalog (the app's **kit**) is a first-class output, expressed within the app's complete visual identity. Then author the contract ([references/harmony-contract.md](references/harmony-contract.md)): the normative grid, the spacing scale with per-step rationale, one composition rule set per principle (MUST-level), the **element catalog** with each element's recipe (tokens, alignment rail, proximity ratio, hierarchy step), and the two builder briefs. Version it as the governing doc both builders read.
3. **Direct `create-app-identity`.** Emit the *token directives*: exactly which spacing/grid/geometry tokens `identity.json` must declare, their proposed values, and the reason each exists. You propose and justify; it ratifies, encodes, and takes the human-approval gate. Never hand-edit `identity.json` yourself.
4. **Direct `build-branded-react-app`.** Emit the *implementation brief*: the element catalog (the kit) with each element's recipe, and the binding rules — reference `var(--space-*)` not literals, honor the alignment rails, hold the proximity ratios, step the hierarchy on the type scale, respect the Swiss discipline. Direct it to expose the kit as a **living catalog route** — a component gallery rendering each catalogued element in its real, interactive states — as build evidence Mode B can audit. These are requirements, not suggestions.
5. **Hand off.** The builders execute inside their own gates. Record the contract version each build must satisfy so Mode B can hold them to it.

Direction must be justified by the principles and measurable (a rule you cannot later audit is not a rule). Do not smuggle brand meaning, color semantics, voice, or logo decisions into the contract — those belong to `create-app-identity` / `audit-app-identity`. Your scope is composition geometry only.

## Mode B — Audit

Verify conformance to the contract you direct. Stay read-only.

1. **Freeze scope** — token source, surfaces, routes, viewports, states, exclusions, the contract version under test. Run no generators or formatters.
2. **Measure — static then runtime.** Run the deterministic census, then confirm at runtime (a source value can be overridden):

   ```bash
   node .claude/skills/govern-visual-harmony/scripts/scan-spacing.mjs \
     --tokens src/generated/tokens.css --scan "src/styles.css,src" --out /tmp/harmony
   ```

   With Playwright (`scripts/lib/navegador.mjs`), measure the rendered DOM at each route/viewport for alignment rails, proximity gaps, optical balance, and hierarchy steps.
3. **Evaluate the ten principles** against the contract and the references; grade coverage with evidence.
4. **Classify findings** per [references/findings-and-verdict.md](references/findings-and-verdict.md): principle-drift class + severity, root vs. symptom, nearest-token/nearest-rail repair. Separate a **magic** value (off-contract) from a **raw-tokenizable** literal (right value, wrong form) from a **governed exception** (documented pin).
5. **Issue one verdict** — `PASS` / `PASS_WITH_EXCEPTIONS` / `FAIL` / `UNVERIFIABLE` — against the contract, on adherence evidence, not taste.
6. **Re-direct.** Every finding becomes input to Mode A: a contract clarification, a new token directive for `create-app-identity`, or an implementation correction for `build-branded-react-app`.

## Deliverables and hand-off

- **Mode A:** the Harmony Contract (versioned), the `create-app-identity` token directives, and the `build-branded-react-app` implementation brief.
- **Mode B:** recovered baseline, coverage matrix, metrics (spacing-scale adherence %, tokenization rate, magic census, alignment rails, proximity ratios), findings by severity, and the verdict.

Route work to the owning phase and apply nothing yourself:

- geometry token must exist / change value → **`create-app-identity`** (ratify + encode + approve);
- generated `tokens.css` regenerate → **`compile-app-identity`**;
- app composition implement the recipes → **`build-branded-react-app`**;
- brand meaning, semantics, provenance, accessibility → **`audit-app-identity`**.

Direct with authority; execute nothing outside your jurisdiction.
