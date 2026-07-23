# Design tokens and Swiss style (principles 9–10)

The two principles that make harmony *durable and intentional* rather than accidental. Tokens are how the system is written down; Swiss style is the aesthetic lineage that says why the grid-true look reads as "everything fits in perfect boxes."

**Dual-use.** Principle 9 is the hinge between the two builders: Mode A **directs** `create-app-identity` on which geometry tokens must exist (the token directives) and **directs** `build-branded-react-app` to consume them (`var()` not literals); Mode B **audits** that both held. Principle 10 is the integrator you both direct toward and grade against.

---

## Principle 9 — Design tokens

**Definition.** The formal documentation of every spacing, color, type, radius, motion, and geometry value as a reusable named variable, so design and code use the *same* values with no drift.

```
--space-xs: 4px    --space-sm: 8px    --space-md: 16px   …
```

### When the token system is already the source of truth

In a compiled identity, the generated `tokens.css` is **compiler output** — its header pins the identity version and manifest hash (`@generated …; do not edit`). That is the canonical ladder set: tokens exist and are governed. So principle 9 is often **not** "do tokens exist?" (they do) — it is "**does the code consume them, or bypass them with literals?**"

### What to audit

1. **Coverage** — every geometry decision (spacing, radius, control height, stroke, type) has a token to reference. Gaps in coverage force literals; a *missing* step (a real proportion the app needs that the ladder lacks) is a `create-app-identity` finding, not a code finding.
2. **Consumption** — source declarations use `var(--token)`, not the token's numeric value copied inline. A literal `16px` where `var(--space-4)` exists is `raw-tokenizable` drift (principle 9) even though the *proportion* is correct (principle 2 passes). Keep the two separate in the report: proportion can be right while tokenization is wrong.
3. **Provenance integrity** — `tokens.css` must be generated, not hand-edited. If it carries manual edits inside the generated boundary, that is `compiler`/`governance` drift — hand off to `audit-app-identity` / `compile-app-identity`; do not fix it here.
4. **Semantic-key rule (house rule).** Data stores semantic keys (`colorRole`/`iconKey`), never raw hex or raw px. A literal geometry value baked into stored data or component props (rather than resolved from a token at render) violates the house rule — flag it.
5. **One ladder per concern.** Spacing, radius, and type are separate ladders. A value that is on the type ladder but used as spacing (or vice-versa) is cross-ladder misuse — report it as such, not as a clean on-scale hit.

### How to measure

- The scanner already separates `on-scale`, `raw-tokenizable`, and `magic`. The **raw-tokenizable count is the principle-9 hygiene metric**: values that *equal* a token but are written as literals.
- Grep for the generated-file header to confirm `tokens.css` provenance is intact before trusting the ladder.
- Spot-check that shared primitives (a stat tile, a list row, a section shell) reference tokens rather than re-declaring numbers, since a literal in a shared primitive multiplies across every consumer.

---

## Principle 10 — Swiss style (International Typographic Style)

**Definition.** The mid-century movement that codified strict mathematical grids, sans-serif typography, objective/geometric composition, and asymmetric-but-balanced layout. It is the historical and aesthetic root of the "everything snaps into perfect boxes" feeling — and the direct ancestor of Material Design and grid-driven modern web UI.

### Swiss discipline, operationalized

Audit whether the composition *earns* the grid-true look, not just whether it declares tokens. Swiss style shows up as measurable habits:

| Swiss trait | What to check | Drift signal |
| --- | --- | --- |
| **Mathematical grid** | content and rails track the declared module and spacing ladder | edges/gaps floating off module and ladder |
| **Objective sans-serif type** | declared system/sans stacks (`--font-*`), mono for data | decorative/serif intrusions; type sizes off the `--text-*` scale |
| **Asymmetric balance** | rails + content weighted, not mirrored | accidental lopsidedness (principle 7) |
| **Geometric, flat composition** | hairline `1px` rules, `clip-path` chamfers, flat surfaces over ornament | gratuitous shadow/ornament substituting for structure |
| **Restraint / whitespace as structure** | space (from the ladder) does the grouping (principle 4) | boxes-in-boxes and heavy borders compensating for weak spacing |
| **Left-aligned, strong reading axis** | consistent left rail, continuity along it (principle 6) | centered blocks breaking the axis without reason |

### When the identity declares a Swiss/brutalist signature — read it correctly

Some identities are deliberately *brutalist-Swiss*: exposed hairlines, chamfered `clip-path` corners, uppercase display type with wide letter-spacing, a visible background grid. When the identity under governance declares such signatures, two consequences follow for the audit:

1. **Do not flag identity as drift.** The chamfers, the signature stroke width, the grid module, the letter-spacing are *intended signatures*, governed by `identity.json`. Report them as observations at most.
2. **Hold the discipline the style promises.** A style that *shows* its grid is held to a higher standard of grid adherence — a visible grid with content that floats off it is a sharper contradiction than in a soft, gridless design. Swiss style raises the bar it sets.

### The synthesis to state in the verdict

Harmony is the compound of: a **grid** (structure) + a **spacing ladder** (mathematical proportion) + **Gestalt** (why the eye reads it as ordered) + **repetition documented as tokens** (consistency) — all in the aesthetic lineage of **Swiss style**. Principle 10 is the integrator: it asks whether principles 1–9 add up to the objective, grid-true, mathematically-proportioned composition the identity claims — or whether the app merely gestures at the look while floating off its own structure.

### How to measure

- Confirm the type stack and sizes come from `--font-*` / `--text-*` (no off-scale font sizes, no unintended serif/decorative faces).
- Confirm space, not borders, carries most grouping — count how much legibility depends on drawn boxes vs. implied (closure/proximity) structure.
- Assemble the composite: if grid adherence, spacing adherence, tokenization, and hierarchy are each strong, principle 10 passes; if the visible grid coexists with a dense magic-number tail, the Swiss promise is contradicted — a `major` integrator finding even when each individual number looks small.
