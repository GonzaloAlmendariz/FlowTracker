# The Harmony Contract (Mode A — direction template)

The binding governing document this skill authors and maintains. It is the composition-geometry source of truth that **`create-app-identity`** encodes into `identity.json` and **`build-branded-react-app`** implements. Treat it like a program/architecture contract: versioned, owned, and obeyed by the phases it governs. This file is the template — fill each section with concrete, measurable direction **recovered from the app under governance**, then emit the two builder briefs at the end. Every value shown below is illustrative; no product's numbers are a template to impose.

Two rules govern every entry:

- **Measurable or it is not a rule.** Every directive must be something Mode B can later audit (a token, a ratio, a rail, a count). Prose preferences are not directives.
- **Composition only.** Grid, spacing, alignment, proximity, rhythm, balance, hierarchy, tokenized geometry, Swiss discipline. Never color meaning, voice, logo, or imagery — those are `create-app-identity` / `audit-app-identity`.

```
Contract: <App> Harmony Contract
Version:  <semver>            Supersedes: <prev|none>
Owner:    govern-visual-harmony        Ratified-by (tokens): create-app-identity + human gate
Baseline: identity <version> · tokens.css <sha256>
Status:   draft | directed | built | audited
```

---

## 1. Grid contract (principle 1) — *directive*

State the invisible structure both builders must produce. Recover from `tokens.css`; propose additions with rationale. Fill the values from the app; the right column shows an *illustrative* shape only.

| Element | Directive value (recover) | Example shape | Rationale |
| --- | --- | --- | --- |
| Reference module | `<token>` | e.g. `72px` (= 9×8 = 18×4) | commensurate with base unit; content and major gaps land on module/half |
| Fixed rails | `<rail tokens>` | e.g. `240px` nav, `320px` context | fixed wayfinding / context columns |
| Content max | `<token>` | e.g. `1480px` | line-length ceiling |
| Content margin | `<one repeated token across every route>` | — | shared edge |
| Column count / gutter | `<n cols × gutter token>` or "single content column on module" | — | de-facto columns must be stable |
| Breakpoints | `<list>` | — | rail collapse order preserves the axis |

**MUST:** content-block left/right edges resolve to a stable set of x-coordinates on the module; margins are identical on every route; the rails render at their declared widths.

## 2. Spacing scale (principle 2) — *directive*

The single ladder every gap, padding, and margin draws from. Recover the app's ladder from `tokens.css`; the mapping below is an illustrative base-4 example:

| Token | Value (illustrative) | Direct its use for |
| --- | --- | --- |
| `--space-1` | 4px | icon insets, micro-gaps, hairline offsets |
| `--space-2` | 8px | intra-control padding, tight label→value |
| `--space-3` | 12px | list-row padding, control gaps |
| `--space-4` | 16px | card padding, standard element gap |
| `--space-5` | 20px | comfortable card padding |
| `--space-6` | 24px | section inner padding, group separation |
| `--space-7` | 32px | section-to-section |
| `--space-8` | 40px | major region separation |
| `--space-9` | 48px | page-level rhythm |

**MUST:** no spacing/sizing value outside the app's declared ladder except the governed exceptions in §7. Where a real proportion is needed that the ladder lacks, do **not** improvise a literal — file a token directive in §8 so `create-app-identity` adds the step.

## 3. Composition rules (principles 3–8) — *directive*

MUST-level statements, each auditable by Mode B. Fill the bracketed thresholds; defaults shown.

- **Alignment (3):** every element in a region shares a reference edge; no content edge deviates > `1px` from its rail. Chamfers (`clip-path`) may break the *visual* box but the *content* edge stays on the rail.
- **Proximity (4):** between-group gap ÷ within-group gap ≥ `1.5`; both gaps are ladder tokens. Section padding > row padding.
- **Repetition (5):** each component type has exactly one padding, one radius, one internal rhythm wherever it appears; the shared primitive carries it, callers do not re-specify.
- **Gestalt (6):** similarity encodes real relationships only (no status color reused as category); content tracks the implied continuity lines of the grid module; grouping is carried by space/alignment (closure), not by drawn boxes.
- **Balance (7):** optical weight distributed on purpose; the rail/content composition reads as framed, not crushed; no accidentally empty half.
- **Hierarchy (8):** size, weight, color, and space rank levels the *same* way; type steps only on the declared `--text-*` scale; a given level looks identical across routes.

## 4. Element catalog — the app's kit (directive)

The catalog of UI/UX element types **this app** needs, each with its composition recipe. Do not start from a fixed component checklist — **identify** the catalog first, then specify it.

**4a. Identify the catalog (discovery, not a checklist).** Derive the element set from the app itself:

- **Domain & data** — what the app records/shows dictates its elements (a finance app needs money fields, statement rows, category pickers; a chat app needs message bubbles, composers). Read the routes, the data model, and the primitives that already exist.
- **Interactions** — every action the user takes implies an element (create → button + form; filter → control; navigate → tabs/nav; rate → scale). List the verbs, then the elements they need.
- **States** — for each element, which of the state matrix (§3 / `component-state-contract`) actually applies. Not every element has every state.
- **Right-size** — include only what the product uses; a catalog padded with elements the app never renders is drift, not thoroughness.

Record the identified catalog as the kit inventory (element type · variants · applicable states · owning primitive/path).

**4b. Recipe per catalogued element.** For each element in the identified catalog, one row — every cell a token or a measurable rule. The rows below are an *illustrative* shape; fill from the app's discovered catalog and its real primitives.

| Element (from the catalog) | Padding | Internal gap | Radius | Alignment rail | Hierarchy step |
| --- | --- | --- | --- | --- | --- |
| Section shell | `--space-6` | `--space-4` | `--radius-panel` | content left rail | header = `--text-section` |
| Card | `--space-5` | `--space-3` | `--radius-card` | card left rail | title = `--text-section` |
| Stat / metric tile | `--space-4` | `--space-2` label→value | `--radius-card` | tile left rail | value = `--text-title`, label = `--text-foot` |
| List row | `--space-3` | `--space-2` icon→text | — | shared left rail | primary = `--text-body`, meta = `--text-note` |
| Form field | `--space-3` | `--space-1` label→input | `--radius-control` | field left rail | label = `--text-note` |
| Dialog / overlay | `--space-6` | `--space-4` | `--radius-overlay` | dialog left rail | title = `--text-title` |

**MUST:** every value is referenced as `var(--token)`; no numeric literal reproduces a token value at a call site. The catalog is realized **within the app's complete visual identity** (its color/type/motion come from `identity.json`; this contract governs the geometry/composition of each element, not its brand).

**4c. Living kit route.** Direct `build-branded-react-app` to expose the catalog as a **component gallery route** — each catalogued element rendered in its real, interactive states (not a static poster). This is the kit made visible and the primary Mode B evidence surface.

## 5. Swiss discipline (principle 10) — *directive*

- Type from the declared font tokens (`--font-*`) only; sizes from `--text-*` only.
- Space, not borders, carries grouping; hairline `1px` rules and any declared `clip-path` chamfers are the sanctioned structural marks; the signature stroke width for the brand mark.
- Asymmetric-but-balanced layout; strong reading axis; when a grid module is visible, content actually lands on it.

## 6. Metrics the contract commits to (Mode B will hold these)

| Metric | Target |
| --- | --- |
| Spacing-scale proportion adherence | ≥ `<95%>` |
| Tokenization rate (`var()` vs literal) | ≥ `<90%>` |
| Type-scale adherence | `100%` |
| Distinct magic values | ≤ `<threshold>` |
| Alignment rails per audited region | content resolves to ≤ `<n>` shared edges |

## 7. Governed exceptions (not drift)

Enumerate every off-ladder value that is *allowed*, with owner and reason. Mode B reports these as observations, never findings.

- The grid module and its multiples.
- `44px` — minimum tap target (accessibility).
- `1px` / `2px` — structural hairlines / signature stroke.
- Any frozen runtime pin (e.g. a pixel-pin regression check) — owner + review date.

---

## Builder brief A → `create-app-identity` (token directives)

Emit as a change request it ratifies, encodes into `identity.json`, and human-approves. You propose and justify; you do not edit the manifest.

```
For each geometry token the contract requires:
  token:        --space-* | --grid-* | --content-* | --radius-* | rail width
  value:        <px>
  rationale:    which principle / recipe requires it
  action:       keep | add | change | deprecate
  audit-hook:   how Mode B verifies it downstream
```

State explicitly which existing tokens are sufficient (keep) and which the composition needs that do not yet exist (add) — e.g. a missing intermediate step forcing a magic literal today.

## Builder brief B → `build-branded-react-app` (implementation brief)

Emit as binding implementation requirements it executes inside its own gate.

```
1. Consume tokens only: every spacing/sizing/type/radius value is var(--token); zero literals equal to a token.
2. Implement §4 recipes verbatim per surface; the shared primitive owns the rhythm.
3. Hold §3 rules: alignment rails, proximity ratio ≥ threshold, one rhythm per repeated component, hierarchy stepped on the type scale.
4. Respect §5 Swiss discipline and §7 exceptions; introduce no new magic value.
5. Deliver at the contract version; Mode B audits this build against it.
```

## Governance

- The contract is versioned; a build satisfies exactly one contract version.
- Mode B audits against the version the build claims; findings re-open Mode A.
- Direction never bypasses phase gates: token values are ratified by `create-app-identity` + human approval; UI is implemented by `build-branded-react-app`; `tokens.css` is regenerated by `compile-app-identity`. This skill owns the contract and its verification, not the edits.
