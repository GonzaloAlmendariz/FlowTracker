# Grid system and spacing scale (principles 1–2)

The two structural principles. Everything else in this skill rests on them: alignment, proximity, rhythm, balance, and hierarchy are only legible when a grid and a spacing ladder exist for them to be legible *against*.

**Dual-use.** The definitions, thresholds, and worked examples below are what you **direct** the builders to produce (Mode A — encode them into the Harmony Contract and the token directives) *and* what you **audit** against (Mode B). A threshold you set here is the same threshold you later verify. Recover every concrete value from the app under governance; the numbers shown here are illustrations, never a template to impose.

---

## Principle 1 — Grid system

**Definition.** An invisible structure of columns, rows, gutters, and margins that decides *where* each element may sit. Elements align to shared invisible lines instead of floating at arbitrary coordinates.

- **Columns** — equal vertical divisions of the content width (12 is a common web default, but it is a default, not a law).
- **Gutters** — the fixed space between columns.
- **Margins** — the fixed space between content and the container/screen edge.
- **Rows / baseline** — the horizontal counterpart; a vertical rhythm elements snap to.

### Recover the app's actual grid contract first

Do not assume 12 columns, and do not assume any particular layout. Read the app's own contract from its `tokens.css` / `identity.json` and its shell CSS, and state it in one table before judging anything:

| Contract element | Where to read it | Example shape (illustrative) |
| --- | --- | --- |
| Reference module | background gradient / layout base unit | a square module, e.g. `72px` |
| Fixed rails | nav/side/context rail width tokens | e.g. a `240px` nav rail, a `320px` context rail |
| Content max width | content-max token | e.g. `1480px` |
| Margins / gutters | content padding + inter-column gap tokens | one repeated token each |
| Structural hairline | border tokens | e.g. `1px` structural rule |

Some apps use a fluid N-column grid; others use a **fixed-rail shell plus a reference module**. Recover whichever the app declares.

When the app declares a module, check it is commensurate with the base spacing unit — a module that is a whole multiple of the base is what makes "everything lands on the grid" possible (e.g. a `72px` module on an `8`-base is `9 × 8`; on a `4`-base, `18 × 4`). Then confirm whether real content — card edges, rail widths, section gaps — lands on multiples of the module or its sub-divisions, or merely floats near them.

### What to audit

1. **Discernibility** — can you state the grid contract in one table (above)? If not, the absence is the first, usually `major`, finding: *"no shared structure governs placement."*
2. **Rail obedience** — do the rails render at their declared widths at runtime? (If the app has a pixel-pin regression check, cross-check it; do not re-assert it.)
3. **Module adherence** — measure card and section left/right edges at a fixed viewport. Do they resolve to a consistent set of x-coordinates (columns), or a scatter? A scatter of near-but-not-equal edges is `alignment`/`grid` drift.
4. **Margin/gutter constancy** — is the content-edge margin the same on every route, and are inter-column gutters one repeated value? Varying margins per screen breaks the shared structure.
5. **Optical vs. mathematical grid** — hairlines, chamfers (`clip-path`), and borders can make an element sit visually one pixel off its box. Measure the *content* edge, not the border box, when deciding alignment.

### How to measure (runtime, via visual-ui-inspector)

- Capture the route at a fixed width (e.g. 1440). Collect `getBoundingClientRect().left` / `.right` for the primary content blocks. Cluster them: distinct clusters = the de-facto columns. Many singleton clusters = no real grid.
- Overlay the declared module (e.g. `72px`) mentally or with a debug outline and check whether block edges and major gaps fall on module lines or halves.
- Record the margin (content-left minus rail-right) and confirm it repeats across routes.

---

## Principle 2 — Spacing scale (multiples)

**Definition.** A single base unit, multiplied, that defines *every* padding, margin, gap, and separation — so no spacing decision is ever arbitrary ("is it 13 or 15?").

### Recover the declared ladder

Read the ladder live from the app's `tokens.css`; never hardcode a ladder into findings. Common shapes:

```
8-point:  8 · 16 · 24 · 32 · 40 · 48 · 64 · 96
base-4:   4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48   (finer; tunes small controls/icons)
```

A finer base-4 ladder is a deliberate choice when small controls and icons need `4px` tuning while `8/16/24` carry layout rhythm. The pass condition is that spacing values are **drawn from the app's declared ladder**, not that they match any external list.

### The three grades of a spacing value

The scanner (`scripts/scan-spacing.mjs`) sorts every `px` in a spacing/sizing declaration into exactly one grade. Judge by grade, never by raw count:

| Grade | Meaning | Severity posture |
| --- | --- | --- |
| **on-scale** | equals a `--space-*` step | healthy — the goal |
| **raw-tokenizable** | equals *some* token value (`--radius-*`, a control height, a `44` tap target…) but is written as a literal | `minor` hygiene: should be `var(--token)`; not a proportion defect |
| **magic** | matches no token and no scale step | the real defect — ad-hoc proportion |
| **exempt** | `0`, structural hairlines `1px`/`2px`, the grid module, documented pins | not a defect |

### Reading a spacing census

Hand-authored stylesheets typically mix a healthy on-scale core with a long magic-number tail. A census (regenerate with the scanner; values below are an *illustrative* shape, not any app's canon) usually separates into:

- **On-scale, high-frequency:** the layout skeleton sitting on the ladder — good.
- **Structural exempt:** `1px` borders/hairlines, a signature stroke, a `44px` tap target, the grid module.
- **Magic tail (the audit target):** off-ladder literals such as `5, 6, 7, 9, 11, 13, 14, 15, 17, 18, 22, 25, 26, 30, 34, 36…` — hand-tuned values that belong to no ladder.

A dense magic tail is common in hand-authored, especially brutalist-Swiss, identities, but it is exactly what erodes "everything lands on the grid." Treat it as **one systemic root finding** ("spacing improvised off-ladder across N declarations, adherence X%") with the top offenders enumerated — not as dozens of separate minors.

### Nearest-step repair suggestions

For each magic value the scanner proposes the nearest ladder step so repair is mechanical (example against a base-4 ladder):

```
5  → 4  (--space-1)          11 → 12 (--space-3)      18 → 16/20 (--space-4/5)
6  → 8  (--space-2)          13 → 12 (--space-3)      22 → 24 (--space-6)
7  → 8  (--space-2)          14 → 16 (--space-4)      25 → 24 (--space-6)
9  → 8  (--space-2)          15 → 16 (--space-4)      26 → 24 (--space-6)
17 → 16 (--space-4)          30 → 32 (--space-7)      34/35/36 → 32/40
```

Where a magic value collides with a *different* ladder (e.g. a value off the spacing scale that equals a type size, or a value pinned by a frozen regression check), flag it as **cross-ladder / governed**, not as free-choice spacing. Recommend, but do not apply — a scale change is `create-app-identity`'s call; a code fix is `build-branded-react-app`'s.

### Why it matters

A consistent ladder produces mathematically coherent proportion: gaps relate to each other by clean ratios, so the eye reads rhythm instead of noise. Off-ladder literals defeat every downstream principle — proximity groups become ambiguous, repetition breaks, hierarchy steps stop being distinguishable — because the differences between spacings stop being meaningful multiples.

### How to measure

- Run the scanner for the census, adherence %, and `file:line` offenders.
- At runtime, confirm a sampled offender is not overridden by a media query or `calc()` before reporting it (source truth ≠ rendered truth).
- Report the **spacing-scale adherence %** = `on-scale ÷ (on-scale + magic)` over spacing/sizing declarations, plus the raw-tokenizable count as a separate hygiene metric.
