# Perception and order (principles 3–8)

Principles 1–2 build the structure. These six decide whether the eye *reads* that structure as ordered. They are perceptual, so audit them at **runtime on the rendered DOM** — measured bounding boxes and computed styles — not from source guesses.

For each principle: what it is, how to measure it, the threshold that separates pass from drift, and how it typically shows up in practice.

**Dual-use.** Each threshold is both a *directive* (Mode A — the proximity ratio, alignment tolerance, and hierarchy step you write into the Harmony Contract for `build-branded-react-app` to implement) and an *audit rule* (Mode B — what you measure on the rendered DOM). Direct with the number; verify with the same number.

---

## Principle 3 — Alignment

**Definition.** No element is placed "by eye." Every element shares a reference line — left, right, center, or a grid column — with others. Alignment is what makes separated elements feel connected (Robin Williams, *The Non-Designer's Design Book*).

**Measure.** At a fixed viewport, collect `getBoundingClientRect().left` (and `.right`, `.top`) for siblings in a region. Cluster the coordinates with a small tolerance (≤ 1px). Each cluster is a shared edge; singletons are unaligned elements.

**Threshold.**
- Pass: siblings resolve to a small set of shared edges; text and controls in a block share one left rail.
- `minor`: one element off a shared edge by 2–4px (usually a forgotten padding).
- `major`: a region has no dominant edge — every child starts at its own x.

**Watch for the near-miss.** Edges that differ by 1–3px are worse than obvious misalignment: the eye senses wrongness without locating it. A `clip-path` chamfer or a border can shift the *visual* edge off the *box* edge — measure the content, and note when a chamfer intentionally breaks the rail (when the identity declares chamfered corners via `clip-path`, the chamfer is a signature, but the content edge must still align).

---

## Principle 4 — Proximity

**Definition.** Related elements are grouped closer; unrelated elements are pushed apart. Space itself communicates relationship and hierarchy (Gestalt law of proximity).

**Measure.** For a list/section, measure the vertical gap *within* a group (label→value, icon→text) versus the gap *between* groups (row→row, section→section). Compute the ratio.

**Threshold.**
- Pass: between-group gap is clearly larger than within-group gap — a legible ratio (commonly ≥ 1.5×), and both gaps are drawn from the spacing ladder.
- `minor`: the ratio is present but thin (< 1.3×) — grouping is ambiguous.
- `major`: within- and between-group gaps are equal or inverted — the layout reads as one undifferentiated field, or worse, groups the wrong things.

**In practice.** In a list primitive, a stat/KPI tile, and section shells, check that the label→value gap is tighter than the row→row gap, and that section padding exceeds row padding. Proximity is the cheapest hierarchy signal; when it fights the spacing ladder (a magic gap inside a group larger than the on-scale gap between groups), report it under both principle 4 and principle 2.

---

## Principle 5 — Repetition and consistency

**Definition.** The same spacing, sizes, and styles recur across the interface, creating visual rhythm — the eye starts predicting where each kind of element will be. This is the basis of a design system.

**Measure.** Sample the same component type across routes (every card, every KPI tile, every section header). Compare their padding, gap, radius, and control height. Divergence in a repeated element is the defect.

**Threshold.**
- Pass: a given component type has one padding, one radius, one internal rhythm everywhere it appears.
- `minor`: one instance diverges (a card with `20px` padding where the rest use `24px`).
- `major`: the same component renders with several different rhythms across routes — the "system" is nominal, not real.

**In practice.** Where several sections share primitives (a stat tile, a list row, a section shell), verify the shared primitive actually carries the spacing, rather than each caller re-specifying its own — repeated literals at call sites are how repetition rots. Cross-reference with the raw-tokenizable count from the scanner.

---

## Principle 6 — Gestalt laws of perception

The psychological laws that explain *why* an arrangement feels ordered. Audit each as a lens; a layout can obey the grid yet still fight perception.

- **Proximity** — grouping by distance (see principle 4).
- **Similarity** — elements sharing color/shape/size read as related. Audit: do same-type items look the same, and do different-type items look different? Misuse = two unrelated things share a style and imply a false group (e.g. a status color reused as a category color — cross-check with `audit-app-identity`'s semantic tokens).
- **Continuity** — the eye follows lines and aligned sequences. Audit: does the reading path flow along the grid rails, or do stray alignments pull it sideways?
- **Closure** — the mind completes implied shapes; a bounded region can be implied by aligned edges and whitespace without a drawn box. Audit: are groupings implied cleanly, or does the layout need heavy borders to be legible (a sign proximity/alignment are failing)?
- **Symmetry / Prägnanz** — the eye prefers the simplest, most balanced reading. Audit: are symmetric elements perceived as one balanced unit, or does an odd offset break the unit?

**Threshold.** Gestalt findings are usually `minor`/`observation` unless a law is actively misleading (a false-similarity group, a broken continuity that hides the primary action) — those escalate to `major`.

**In practice.** A visible background grid and hairline borders lean on *continuity* and *closure* to imply structure without heavy chrome — verify content actually tracks those implied lines. Iconography and category colors lean on *similarity* — verify category color/icon pairs stay consistent so similarity encodes real relationships.

---

## Principle 7 — Visual balance

**Definition.** Optical weight distributed so no region feels heavier than the composition intends.

- **Symmetric** — mirrored about an axis; formal, ordered, calm.
- **Asymmetric** — weight balanced without mirroring; dynamic, modern. (Swiss layouts are typically asymmetric-but-balanced.)

**Measure.** Approximate optical weight per region from area × contrast × density (a large dark KPI number outweighs a pale caption of the same box size). At a fixed viewport, compare the visual mass of left/right and top/bottom halves. A large empty quadrant opposite a dense one is intentional asymmetry only if it reads as balanced, not as an accident.

**Threshold.**
- Pass: weight is distributed on purpose; the eye rests where the design intends.
- `minor`: a region is mildly lopsided (one rail overloaded).
- `major`: a screen collapses to one corner, or a full-bleed empty half reads as a bug.

**In practice.** When a layout brackets a content column between fixed rails, verify the center holds enough weight that the rails frame rather than crush it, and that dense metric bands are counter-weighted by breathing room, not stacked into one heavy block.

---

## Principle 8 — Visual hierarchy

**Definition.** Size, weight, color, and spacing together guide the order in which the eye traverses the screen — and they must agree. Hierarchy rides on the grid and the spacing ladder so it is consistent across every screen, not re-invented per page.

**Measure.** Identify the intended reading order for a screen (primary metric → section → detail → caption). Read the actual `font-size`, `font-weight`, `color` (contrast), and surrounding space at each level. Check that all four signals rank the levels the *same* way.

**Threshold.**
- Pass: each level steps consistently in size/weight/space; the app's declared type scale (e.g. `display / title / section / body / note / foot / micro`) is used in order; the same level looks identical across routes.
- `minor`: one signal disagrees (a caption heavier than its body, a section header the same size as body).
- `major`: no clear primary element, or the visual order contradicts the intended reading order (the eye lands on a caption first).

**In practice.** Verify the primary metric band reads as the top of the hierarchy on the landing view, that section headers step down consistently across routes, and that hierarchy is carried by the declared type scale rather than one-off font sizes. A one-off size (e.g. a runtime `21px` metric where the scale offers `22`) is both a hierarchy inconsistency and a type-ladder drift — report the root once, note both effects.

---

## Cross-principle rule

These six interact. A single root cause (one off-ladder gap, one missing shared edge) often surfaces as several symptoms across proximity, repetition, and hierarchy. Trace symptoms to the controlling geometry failure and file **one root finding** with the affected principles listed, per `findings-and-verdict.md`. Do not inflate the count by filing the same root under six headings.
