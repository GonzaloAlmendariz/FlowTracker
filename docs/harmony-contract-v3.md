# FlowTracker Harmony Contract v3 — dashboard composition

```
Contract: FlowTracker Harmony Contract
Version:  3.0.0                 Supersedes: 2.2.57 (briefs §8/§9 only)
Owner:    govern-visual-harmony        Ratified-by (tokens): create-app-identity + human gate
Baseline: identity 2.3.1 · sha256:0640e656…3d8 · tokens.css verified 2026-07-24
Status:   Mode A — directed 2026-07-24. Mode B pending the v3 build.
Mode:     A (direct)
```

## §0. What this contract does and does not change

Contract 2.2.57 reached **Mode B PASS** on every geometry metric it holds
(spacing-scale adherence 100%, tokenization 100%, type-scale adherence 100%, zero
magic values). That result is the reason this contract is an **evolution and not a
rewrite**: the base-4 ladder, the `--kit-layer-*` stacking ladder, the §7 governed
exceptions and every behavioural addendum (§11–§69 of v2) **remain in force
verbatim** and are inherited here by reference.

The diagnosis that motivates v3 is not geometric drift. It is **compositional
uniformity**: a perfectly tokenized system in which every region resolves to the
same rectangle, at the same elevation, at the same type weight, on a single content
column. Adherence was measured; hierarchy was not. v3 adds the missing dimension.

| Layer | v2 status | v3 action |
| --- | --- | --- |
| Spacing ladder 0–48 | PASS, 100% | KEEP; add one page-level step |
| Stacking ladder | PASS | KEEP verbatim |
| Governed exceptions §7 | PASS | KEEP; two promotions to ladder |
| Behavioural addenda §11–§69 | PASS | KEEP verbatim, all still binding |
| **Content grid** | single column | **REPLACE — 12-column dashboard grid** |
| **Type ceiling** | 28px display | **EXTEND — two dominant steps above it** |
| **Surface nesting** | undirected | **NEW — three-tier depth rule** |
| **Density regimes** | undirected | **NEW — two named regimes** |
| **Page composition** | undirected | **NEW — per-route skeletons (§V3.7)** |

Approved direction under which v3 is authored (human gate, Gonzalo, 2026-07-24):
**"dashboard cálido con color"** — the PDF's INICIO board governs the composition;
the eight PDF hexes are a fixed brand seed. Colour meaning stays with
`create-app-identity`; this contract governs geometry only.

---

## §V3.1 Grid contract — the twelve-column dashboard

**Root cause of the "grid of identical boxes" reading:** the v2 grid declares a
single content column with `auto-fit` KPI tracks. `auto-fit` cannot express
dominance — every child negotiates the same track width, so no region can be more
important than another. A dashboard requires *authored* spans.

| Element | Directive value | Rationale |
| --- | --- | --- |
| Base unit | `4px` | unchanged from v2 |
| Reference module | `8px`; major module `72px` | unchanged |
| **Content columns** | **12** | the smallest count divisible by 2, 3, 4 and 6 — every span in §V3.7 resolves without a fractional track |
| **Column gutter** | `--space-6` (24px) | one step below the section gutter, so columns read as *within* a section and sections as *between* |
| **Row gutter** | `--space-7` (32px) | preserves the v2 section-to-section rhythm |
| Content gutter (page edge) | `--space-7` (32px) | unchanged from v2 §1 |
| Content max | `--content-max: 1480px` | unchanged |
| Fixed rail — nav expanded | `--shell-nav-width: 208px` | unchanged, ratified v1.1.1 |
| Fixed rail — nav collapsed | `--shell-nav-collapsed: 64px` | unchanged |
| Fixed rail — analysis context | `--analysis-rail-width: 320px` | unchanged |
| **Grid collapse — 1180px** | 12 → 8 columns; every `span > 8` becomes full width | keeps a two-up composition alive on the compact desktop window |
| **Grid collapse — 900px** | 8 → 4 columns; hero spans stay full width | last two-up threshold |
| **Grid collapse — 640px** | 4 → 1 column, source order | v2 compact rules govern below this point |
| Approved windows | `1440×932` · `1366×641` | unchanged; both release windows must hold the 12-column grid |

**MUST:**

1. Every route region declares an **explicit span** on the 12-column grid. `auto-fit`
   and `auto-fill` are prohibited for page-level composition. They remain permitted
   *inside* a single region for homogeneous repeating children (a chip row, a legend).
2. Each screen has exactly **one dominant region** — a span of `≥ 7` columns, or a
   full-width hero — and it is the region that answers the screen's question.
   A screen with no dominant region is non-conformant.
3. No screen may place **more than three regions of equal span in sequence**. Three
   equal thirds is a governed pattern; four or more equal blocks is the uniformity
   failure this contract exists to remove.
4. Column edges resolve to a stable x-coordinate set. A region's span may change
   between breakpoints; its left edge may not drift off the column rail.

## §V3.2 Spacing scale — one page-level step added

The ladder is correct and stays. Dashboard composition needs one step above 48px to
separate *page regions* from *sections within a region*, without which the hero band
and the following content collapse into the same rhythm.

| Token | Value | Direct its use for |
| --- | --- | --- |
| `--space-1` … `--space-9` | 4 … 48 | **unchanged from v2 §2, all uses verbatim** |
| **`--space-10`** | **64px** | **[ADD]** page-region separation: hero band → content grid, and the top inset of the first region under the route header |

`64px` is already a v2 §7 governed exception (`16×4 = 8×8`, module-commensurate) used
for `--shell-nav-collapsed`. This directive **promotes it from exception to ladder
step**; it is not a new proportion entering the system.

**MUST:** no spacing value outside `--space-0..10` except the inherited §7 exceptions.

## §V3.3 Type scale — extend the ceiling, retire mono for money

Two failures, one cause. The scale tops out at `--text-display: 28px`, only 1.27×
above `--text-title: 22px`. A KPI value and a section heading therefore land within
one step of each other, and no figure on any screen can carry a screen. Separately,
financial values render in `--font-data` (monospace), which reads as a terminal
rather than as a consumer product.

| Token | Value | Direct its use for |
| --- | --- | --- |
| **`--text-hero`** | **46px** | **[ADD]** the single dominant figure per screen: carousel card balance, route-level headline metric. At most **one** per viewport. |
| **`--text-metric`** | **36px** | **[ADD]** primary KPI values in the hero band and dominant region |
| `--text-display` | 28px | KEEP — secondary metric values, route titles |
| `--text-title` | 22px | KEEP — panel titles, dialog titles |
| `--text-section` | 17px | KEEP — section headings, list-row emphasis |
| `--text-body` / `-medium` | 15px | KEEP |
| `--text-note` | 13px | KEEP — row metadata |
| `--text-foot` | 12px | KEEP — labels above values |
| `--text-micro` | 11px | KEEP — axis, eyebrow, legal |

Ratios: `11 · 12 · 13 · 15 · 17 · 22 · 28 · 36 · 46` — the added steps continue the
existing ~1.28 progression above 22px rather than inventing a second scale.

**MUST:**

1. Exactly **one** `--text-hero` occurrence per viewport. Two hero figures on one
   screen is a hierarchy failure, not a design choice.
2. A KPI **value** and its **label** are always separated by at least **three** scale
   steps (`--text-metric` / `--text-foot` = five steps; `--text-display` /
   `--text-foot` = four). Value and label within two steps is non-conformant.
3. Financial figures use the **interface family with `font-variant-numeric:
   tabular-nums`**, never the monospace family. `--font-data` is retained for
   identifiers, hashes, codes and technical metadata only.
4. Type steps only on `--text-*`. No literal font-size at any call site.

## §V3.4 Surface and depth — three tiers, strict nesting

**Root cause of "everything is the same box":** the app has surface tokens but no
rule stating which surface may contain which, so every region independently chose
`surface-paper` + `1px` border. Depth is a composition property; it is governed here.

| Tier | Role | Depth treatment | May contain |
| --- | --- | --- | --- |
| **T0 — canvas** | the page field | no border, no shadow; carries the background layering of §V3.5 | T1 only |
| **T1 — region** | a page region: hero band, section shell, panel | one structural surface + `--shadow-soft`; hairline border optional, never both a heavy border and a shadow | T2 and bare content |
| **T2 — object** | a discrete object inside a region: KPI tile, bank card, list row, chart host | tone or tint contrast against T1 + at most `--shadow-low`; a T2 that needs a border does not also carry a shadow | bare content only |

**MUST:**

1. **Maximum nesting depth is T2.** A card inside a card inside a card is prohibited.
   Where the content demands a third level, it is expressed by **space and tone**, not
   by a fourth framed surface.
2. A T1 region and the T2 objects inside it **may not share the same fill**. If they
   do, the border is doing all the work and the composition reads flat — the failure
   diagnosed in the 2.3.1 runtime.
3. `--shadow-medium`, `--shadow-high`, `--shadow-popover` are reserved for genuinely
   overlapping layers (dialog, popover, dragged card). A resting region may not use
   them. Inherited verbatim from the identity's elevation principle.
4. Hover lift stays at `translateY(-1px)` with `--shadow-medium`, returning in
   `--motion-fast`. Inherited from v2.

**Radius ladder — regraduated for the dashboard register.** The reference board's
surfaces are visibly softer than the current 14/16px pair, and the ASPECTO note is
explicit ("todos los bordes redondeados"). Radius is geometry and is directed here:

| Token | v2 value | v3 directive | Applies to |
| --- | ---: | ---: | --- |
| `--radius-control` | 10px | **10px — KEEP** | inputs, buttons, chips, nav items |
| `--radius-card` | 14px | **16px — CHANGE** | T2 objects: KPI tile, list-row host, chart host |
| `--radius-panel` | 16px | **20px — CHANGE** | T1 regions: section shells, panels |
| `--radius-overlay` | 20px | **24px — CHANGE** | dialogs, popovers, command panel |
| **`--radius-hero`** | — | **28px — ADD** | the bank card and the hero band only |
| `--radius-round` | 999px | KEEP | pills, avatars, round targets |

The ladder stays strictly ascending with T-tier: control < card(T2) < panel(T1) <
overlay < hero. A surface's radius now *encodes* its tier, which is the repetition
principle doing structural work.

## §V3.5 Background — the ASPECTO layering

The PDF's ASPECTO board directs "un degradado de claro a oscuro desde el lateral
izquierdo, una vista sutil". The 2.3.1 canvas is a single flat fill. Directed
composition (values are `create-app-identity`'s to ratify; the **layering geometry**
is directed here):

1. **Layer 0 — field.** The canvas token, full bleed.
2. **Layer 1 — lateral gradient.** A horizontal gradient anchored to the **left**
   edge, resolving to transparent by **`38%`** of the content width. It is a *field*
   effect: it must never coincide with a region boundary, and no region edge may be
   readable from the gradient alone.
3. **Layer 2 — rail material.** The navigation rail carries its own light→dark
   vertical gradient (v2 §8 `--gradient-rail`), distinct from layer 1 and not
   continuous with it.
4. **Layer 3 — regions.** T1 surfaces per §V3.4.

**MUST:** the background carries **no** structural information — no content edge, no
grouping, no state. Removing layers 1–2 entirely must leave the composition fully
legible. Total background contrast range stays within **6%** luminance so the field
never competes with T1 surfaces.

## §V3.6 Density regimes

Uniform padding across regions of different information density is the third cause of
the flat reading. Two named regimes, both drawn from the ladder:

| Regime | Region padding | Object padding | Row padding | Object gap | Direct it for |
| --- | --- | --- | --- | --- | --- |
| **Presentation** | `--space-7` | `--space-6` | `--space-4` | `--space-6` | hero band, dominant region, empty states, Metas, Inicio |
| **Working** | `--space-6` | `--space-4` | `--space-3` | `--space-4` | ledgers, tables, Gastos/Ingresos/Cuentas lists, Análisis instruments, Ajustes |

**MUST:**

1. A regime is chosen **per region** and applies to every descendant of that region.
   Two regimes may not interleave inside one region.
2. The v2 proximity rule survives inside both: between-group gap ÷ within-group gap
   `≥ 1.5`, both ladder tokens.
3. The v2 ordering survives inside both: region padding > object padding > row padding.

## §V3.7 Per-route composition skeletons

Binding page composition for the eight routes. Spans are 12-column; navigation and
route structure are **out of scope and unchanged**. `H` marks the dominant region.

| Route | Band 1 | Band 2 | Band 3 | Regime |
| --- | --- | --- | --- | --- |
| **Inicio · Tarjetas** | `H` bank-card carousel **7** + card detail **5** | KPI trio **4·4·4** | recent movements **7** + budget pulse **5** | Presentation |
| **Inicio · Calendario** | month calendar `H` **8** + selected-day detail **4** | day legend + key dates **12** | — | Presentation |
| **Ingresos** | `H` entered-vs-projected hero **12** (headline figure + inline trend) | source composition **5** + ledger **7** | — | Working |
| **Gastos** | KPI trio **4·4·4** | `H` ledger **8** + fixed-vs-flexible composition **4** | — | Working |
| **Cuentas** | `H` net-worth hero **7** + currency split **5** | account list **8** + liquidity close **4** | — | Working |
| **Crédito** | `H` card carousel **7** + cycle state **5** | statement consumos **7** + payments **5** | — | Presentation |
| **Metas** | `H` aggregate progress hero **12** | goal cards **4·4·4** (wrapping) | — | Presentation |
| **Análisis** | KPI band **3·3·3·3** | `H` primary instrument **8** + context rail **4** | secondary instruments **6·6** | Working |
| **Ajustes** | section index **4** + `H` active section **8** | — | — | Working |

**MUST:**

1. Every band's spans sum to 12 at the desktop windows.
2. The dominant region is the **first** meaningful region in DOM order on every route
   except Gastos and Análisis, where a KPI band legitimately precedes it.
3. Band 1 of every route sits `--space-10` below the route header; bands are separated
   by `--space-7`.
4. A route with a single band must fill its vertical canvas (standing user rule: every
   section fills the window; the v2 §16 intrinsic-height rules remain binding).

## §V3.8 Composition rules — inherited, with three additions

Principles 3–8 as directed in v2 §3 remain binding verbatim. Additions:

- **Alignment (3) +** column edges are the primary rail. A region's inner content
  aligns to its own left edge; a region may not visually align to a *neighbouring*
  region's inner content across a gutter.
- **Repetition (5) +** radius now encodes tier (§V3.4). Two surfaces at the same tier
  with different radii is non-conformant, and a radius may not be chosen for effect.
- **Hierarchy (8) +** each screen ranks its regions **1-2-3** by span × type step ×
  tier. If two regions tie for rank 1, the screen has no dominant region and fails §V3.1.

## §V3.9 Metrics Mode B will hold

| Metric | Target |
| --- | --- |
| Spacing-scale adherence | 100% (no regression from v2) |
| Tokenization rate | 100% (no regression from v2) |
| Type-scale adherence | 100% |
| Distinct magic values | 0 |
| `auto-fit`/`auto-fill` at page level | 0 occurrences |
| Routes with exactly one dominant region | 8 / 8 |
| Maximum surface nesting depth | ≤ T2 on every route |
| `--text-hero` occurrences per viewport | ≤ 1 |
| Regions where value/label type gap < 3 steps | 0 |
| Monospace on a financial figure | 0 occurrences |

---

## §V3.10 Builder brief A → `create-app-identity` (token directives)

```
KEEP  --space-0..9          0,4,8,12,16,20,24,32,40,48    ladder correct; every recipe draws from it
KEEP  --shell-nav-width 208 · --shell-nav-collapsed 64 · --analysis-rail-width 320 · --content-max 1480
KEEP  --radius-control 10 · --radius-round 999
KEEP  --text-display 28 · --text-title 22 · --text-section 17 · --text-body 15
      · --text-note 13 · --text-foot 12 · --text-micro 11
KEEP  every --kit-layer-* stacking value and every v2 §7 governed exception

ADD   --space-10          64px    §V3.2 page-region separation; = 16×4 = 8×8;
                                   promotes the existing module exception to a ladder step
                                   audit-hook: hero band → content grid gap measures 64px

ADD   --text-metric       36px    §V3.3 primary KPI value; continues the 1.28 progression above 28
                                   audit-hook: KPI value/label gap ≥ 3 scale steps on every route
ADD   --text-hero         46px    §V3.3 the single dominant figure per screen
                                   audit-hook: ≤ 1 occurrence per viewport

CHANGE --radius-card      14px → 16px    §V3.4 T2 objects
CHANGE --radius-panel     16px → 20px    §V3.4 T1 regions
CHANGE --radius-overlay   20px → 24px    §V3.4 overlays
ADD    --radius-hero      28px           §V3.4 bank card and hero band only
                                   audit-hook: radius ascends strictly control<card<panel<overlay<hero

ADD   --grid-columns      12      §V3.1 content grid column count
ADD   --grid-gutter-x     var(--space-6)   §V3.1 column gutter
ADD   --grid-gutter-y     var(--space-7)   §V3.1 row gutter
                                   audit-hook: zero page-level auto-fit/auto-fill
```

Directives below are **filed for coordination only** — colour, material and
typographic *meaning* are `create-app-identity`'s jurisdiction, not this contract's:

```
TYPOGRAPHY  route financial figures to the interface family + tabular-nums;
            restrict --font-data to identifiers and technical metadata (§V3.3 MUST 3)
SURFACE     the three-tier surface set of §V3.4 needs distinct fills for T1 and T2
            in both themes; a shared fill breaks the depth rule
BACKGROUND  --gradient-lateral: left-anchored horizontal field gradient, resolving by
            38% of content width, ≤6% luminance range (§V3.5 layer 1)
BACKGROUND  --gradient-rail: retained from v2 §8, vertical, rail-only (§V3.5 layer 2)
COLOUR      the eight PDF hexes are a fixed seed; derived tints/shades/state ramps and
            the dark-theme mapping are create-app-identity's to author and approve
```

## §V3.11 Builder brief B → `build-branded-react-app` (implementation brief)

```
1.  Consume tokens only. Zero literals equal to a token value at any call site. The v2
    100%/100%/100% census may not regress; §V3.9 is measured against it.

2.  Replace page-level auto-fit/auto-fill with the §V3.1 twelve-column grid. Author the
    §V3.7 spans per route. Every band sums to 12; collapses at 1180 / 900 / 640.

3.  Hold §V3.4 surface tiers. Maximum nesting T2. A T1 region and its T2 children never
    share a fill. Radius encodes tier. Retire every resting use of --shadow-medium+.

4.  Apply §V3.6 density regimes per region — Presentation on Inicio/Crédito/Metas,
    Working on Ingresos/Gastos/Cuentas/Análisis/Ajustes. One regime per region.

5.  Implement the §V3.3 type contract: exactly one --text-hero per viewport, KPI
    value/label ≥ 3 scale steps, and no monospace on a financial figure anywhere.

6.  Implement §V3.5 background layering as a pure field effect. The composition must
    read identically with layers 1–2 removed.

7.  Every v2 addendum §11–§69 remains binding: calendar semantics, chart geometry pins,
    destructive-confirmation family, field validation, overlay depth ladder, month
    picker, command-palette priority, emoji picker, theme continuity, route-scroll
    reset, intrinsic Overview height. This is a visual rebuild, not a behavioural one —
    a regression in any of them is a v3 failure.

8.  Navigation is out of scope. src/navigation.ts, the eight routes, their nested hashes
    and their aliases are frozen for this contract.

9.  Extend the living catalog at #lab with the new tier/grid/type specimens so Mode B
    can audit them directly.

10. Deliver at contract 3.0.0. Mode B audits this build against §V3.9.
```

## §V3.12 Amendment — the shared-profile household band (contract v3.1)

A shared profile answers a different question than a personal one. On a personal
profile Inicio asks *what do I hold and what did I spend*; on a shared one the first
question is *what did the house cost, who put it in, and is it covered*. The standing
user rule for this region is a legibility bar, quoted: **«Mi pareja abre la app y en 10
segundos entiende en qué se fue la plata de la casa este mes, sin que yo le explique
nada.»** Everything below exists to make that measurable.

### Composition

| Route | Band 1 | Band 2 | Band 3 | Band 4 | Regime |
| --- | --- | --- | --- | --- | --- |
| **Inicio · Tarjetas · perfil `shared`** | `H` household band **12** | bank-card carousel **7** + card detail **5** | KPI trio **4·4·4** | recent movements **7** + budget pulse **5** | Presentation |

The personal-profile skeleton of §V3.7 is **unchanged**. This row applies only while the
active profile is `shared`; the household band is then Band 1 and the dominant region,
satisfying §V3.7 MUST 2 (dominant region first in DOM order — Inicio has no exception).
Every existing band keeps its spans and moves down one place.

**Recorded drift, not introduced here:** §V3.7 describes Inicio · Tarjetas as
`carousel 7 + card detail 5`, but the shipped route renders the carousel at **span 12**,
with the 7+5 split belonging to `recent movements + budget pulse`. The row above states
the route as it actually is. Reconciling §V3.7 with the shipped composition is a separate
correction and is deliberately NOT bundled into E4.

### The three readings, in rank order

Rank is span × type step × tier (§V3.8 Hierarchy 8+). The band carries exactly three
readings and ranks them, so a tie for rank 1 inside the band is non-conformant:

1. **What the house cost this month** — one headline figure at the band's top type step.
   It is the only figure at that step inside the band.
2. **Who put it in** — one cell per member: what they paid, what the split made theirs,
   and the net. The net is the only signed figure in the band.
3. **Whether the card is covered** — the due date and either "covered" or the exact gap.

### Capacity and cardinality

| Fixture | Members | Required behaviour |
| --- | --- | --- |
| `0` | profile not `shared` | The band is **not rendered**. No empty state, no placeholder: a house question on a personal profile is noise, not an empty value. |
| `1` | unreachable by construction | `SettingsPrimitives` requires ≥2 linked profiles to create a `shared` profile. The band must still render without error if data is hand-edited. |
| `few` | 2–4 | Member cells share one governed axis: equal widths, `--space-4` between them. This is the designed case. |
| `many` | ≥5 | The band's **outer frame does not grow or shift**. The member row is the single overflow owner and wraps to further lines at `--space-4` row gap; every member stays reachable without horizontal scroll. |

Governed axis: the band's outer box (full 12 span, intrinsic height). Intrinsic axes:
each member cell's height. Tolerance: 0 px on the outer axis across all four fixtures.

### MUST

1. Band 1 sits `--space-10` below the route header and is separated from Band 2 by
   `--space-7`, per §V3.7 MUST 3. No new spacing value is introduced.
2. Every value comes from the existing ladder (§V3.2) and grid (§V3.1). **This amendment
   requires no new token** — see the directive below.
3. The band is one surface at a single tier (§V3.4); member cells are not nested
   surfaces, so the strict-nesting rule is not engaged.
4. An uncovered month states the gap as a figure. "No alcanza" without the number is
   non-conformant: the bar is understanding, not alarm.
5. Money that nobody attributed is shown as its own line, never folded into a member's
   share — the composition must not imply an attribution the data does not carry.

### Builder brief A → `create-app-identity`

**No token directive.** The 12-column grid, the `--space-*` ladder and the type steps
already express this band. Introducing a household-specific spacing or width token would
add a governed value with no second use, which §V3.2 forbids. `identity.json` needs no
change for E4; the human-approval gate is therefore not engaged by this amendment.

### Builder brief B → `build-branded-react-app`

1. Render the band only when the active profile is `shared`; derive members from
   `linkedProfileIds` (already wired for the movement dialog in commit `6a5c468`).
2. Read `householdMonth` and `householdCoverage` from `src/data/selectors.ts`. **Compute
   nothing in the component**: any figure recomputed in the view can drift from Crédito,
   which is exactly what those selectors were composed to prevent.
3. Place it as Band 1 of `.overview-main`, above the carousel, at full width.
4. Satisfy the four cardinality fixtures above; the member row owns the overflow.
5. Verify at the desktop windows and at the §V3.1 collapse breakpoints (1180 / 900 /
   640), and at `data-text-zoom="high"`, where §V3.7's stacking already applies.

### Metrics Mode B will hold

- Outer-frame delta across `0/1/few/many`: **0 px**.
- Spacing values off the ladder inside the band: **0**.
- Regions tied for rank 1 inside the band: **0**.
- Exterior void inside the band with no owner: **0 px**.

## §V3.13 Amendment — the Household route (contract v3.2)

Identity 3.1.0 makes Household a destination of its own, present only while a shared
profile is active. The product owner's reason is quoted because it is the acceptance
test: **«aún no se siente como su propio elemento o feature»**. A band hanging off
another route cannot carry a feature; a destination with its own bands can.

### What happens to §V3.12

**The household band MOVES.** It is no longer Band 1 of Inicio; it becomes Band 1 of
Hogar · Resumen, unchanged in its three ranked readings, its cardinality fixtures and
its metrics. Inicio returns to the §V3.7 personal skeleton on every profile.

This is not tidiness. Identity 3.1.0's navigation principle forbids duplicating a
navigation level, and leaving the same three readings on Inicio while a destination
exists for them is exactly that duplication: two places claiming the same answer, free
to disagree. §V3.12 therefore stays binding as the **recipe** for the band and is
superseded only in its **placement**.

### Composition

| Route | Band 1 | Band 2 | Band 3 | Regime |
| --- | --- | --- | --- | --- |
| **Hogar · Resumen** | `H` household band **12** (the §V3.12 region, moved intact) | coverage detail **7** + the month's house spending **5** | — | Presentation |
| **Hogar · Reparto** | `H` per-member ledger **8** + the split in force **4** | attributed against unattributed **12** | — | Working |
| **Hogar · Aportes** | `H` contributions ledger **8** + agreed against actual **4** | — | — | Working |

### MUST

1. §V3.7 MUST 1–4 apply verbatim: spans sum to 12, the dominant region is first in DOM
   order, Band 1 sits `--space-10` below the route header with `--space-7` between
   bands, and **Aportes, having a single band, fills its vertical canvas** — the
   standing user rule that every section fills the window is binding here.
2. Each tab has exactly one rank-1 region. Three tabs that each led with the same
   headline figure would be three copies of one screen; only Resumen carries the
   month's cost at the headline type step.
3. Hogar introduces **no new surface tier, no new radius and no new spacing value**.
   Like §V3.12, it composes from the existing ladder and the 12-column grid.
4. No region of Hogar may offer a task another route owns (identity 3.1.0 navigation
   rule). Concretely: no movement form, no account balance list, no statement
   mechanics. Aportes may *record a contribution*, because no other route can — the
   cross-profile leg is its own act, not an expense.
5. The route is absent, not empty, on a personal profile — same rule as §V3.12's `0`
   fixture, now applied to the whole destination.

### Cardinality

Inherits §V3.12's `0/1/few/many` table for the member row. Two additions:

| Fixture | Condition | Required behaviour |
| --- | --- | --- |
| `0` contributions | nobody has deposited yet | Aportes states the agreed contribution and that nothing is recorded yet. It does not show an empty table frame, and it does not invent a zero as if it were measured. |
| `0` attributed spending | a month where no expense names who paid | Resumen shows the cost and says plainly that nothing is attributed yet, instead of a split of zeros that reads as agreement. |

### Builder brief A → `create-app-identity`

**No token directive.** Identity 3.1.0 already carries the destination, its order, its
hash and its tabs. Geometry needs nothing new; a Household-only spacing or width token
would be a governed value with a single use, which §V3.2 forbids.

### Builder brief B → `build-branded-react-app`

1. Add the route and its three tabs to `src/navigation.ts`, present only while the
   active profile is `shared`, canonical hash `hogar`.
2. Move the `HouseholdBand` render out of `Overview` into Hogar · Resumen. Delete the
   Inicio placement rather than hiding it behind a flag: two placements is the
   duplication rule 4 forbids.
3. Keep reading `householdMonth`, `householdCoverage`, `householdCardId` and
   `householdCommonAccountId`; compute nothing in the components.
4. Aportes calls `store.addContribution()`; it is the only screen that may.
5. Verify each tab at the §V3.1 collapse breakpoints and at `data-text-zoom="high"`,
   and verify the route is absent on a personal profile.

### Metrics Mode B will hold

- Routes rendering the household band: **exactly 1**.
- Tabs with more than one rank-1 region: **0**.
- New spacing, radius or tier values introduced by Hogar: **0**.
- Outer-frame delta of the band across `0/1/few/many`: **0 px**, as §V3.12.

## §V3.14 Amendment — the personal margin band, and two notices (contract v3.3)

Three regions shipped after §V3.13 and need declaring. Two of them are *notices*, a shape
this contract had not governed before, and the rule they need is mostly about restraint.

### The personal margin band — Inicio, personal profile

| Route | Band 1 | Band 2 | Band 3 | Regime |
| --- | --- | --- | --- | --- |
| **Inicio · Tarjetas · personal profile that shares a house** | `H` margin band **12** | bank-card carousel **12** | recent movements **7** + budget pulse **5** | Presentation |

It is Band 1 and the dominant region for the same reason the household band is on a shared
profile: for somebody who shares a house, what is left after the house is the first honest
figure of the month, and the salary alone reads higher than the truth.

**MUST:** it renders **only** when the profile belongs to a household. On a personal profile
with no house the salary already reads true, and a band restating it is noise, not reassurance.
Its three parts (in, to the house, everything else) are one governed row that wraps; the
headline figure is the only one at the display step, exactly as §V3.12 rules the household band.

### Notices — a governed shape, deliberately quiet

A notice is a single paragraph inside the section it concerns. Two exist: the house-income
warning in Hogar · Aportes, and the reach limit under the due dates.

**MUST:**

1. A notice is **never its own band and never its own surface**. It lives inside the region it
   is about, because a notice that needs its own place in the composition is not a notice — it
   is a feature that has not been designed yet.
2. At most **one** notice per region. A second one means the region is doing two jobs.
3. A notice states what happened, why it matters, and what could be done, in that order, and
   **does not decide** that anything is wrong. The house-income one exists precisely because a
   house can genuinely be paid.
4. It carries **no colour of alarm**. Both use the neutral surface and the muted ink; the
   overdue marker in the dues list is a rule and a weight, never red.
5. A limit the product cannot escape is stated **in the interface**, not only in the docs — the
   alerts say that nothing arrives while the app is closed.

### Metrics Mode B will hold

- Notices rendered as their own band or surface: **0**.
- Notices per region: **≤ 1**.
- Margin bands on a profile with no household: **0**.
- New spacing, radius or tier values introduced by any of the three: **0**.

### Drift corrected while writing this

§V3.13 declares Band 2 of Hogar · Resumen as `coverage detail 7 + the month's house spending 5`.
The implementation had stacked three full-width regions instead, which pushes the month's
composition below the fold and works against the ten-second bar. The code was brought back to
the contract rather than the contract to the code: measured at the desktop window, Band 1 spans
953 px and Band 2 sits as 546 + 383 on one line, with no horizontal scroll.

---

## §V3.15 Enmienda — el perfil compartido es complementario, no una variante (contrato v3.2)

- Estado: **dirección de Modo A, pendiente de la puerta humana** de
  `create-app-identity` para lo que toca `architecture.navigation`.
- Origen: dirección del dueño del producto, 2026-09-19, textual — «en el perfil de la
  casa las protagonistas no son las tarjetas… hay que repensar por completo el perfil
  de hogar para que sea un perfil **complementario que se comunica** con los perfiles
  asociados a ella».

### El principio que ordena el resto

Un perfil personal responde **«cuánto tengo y en qué se me va»**. La casa no es esa
pregunta con otros datos: su materia prima es **la relación entre los perfiles
asociados**. Todo lo que se descubrió por separado ya lo dice —Crédito ahí es «con qué
medio de quién se pagó»; el patrimonio «es de sus miembros, no de la casa»; los
aportes, las posiciones y el reparto sólo existen porque hay dos personas—, así que
esto no introduce una idea nueva: la nombra y la vuelve exigible.

**Regla de protagonista (vinculante).** En un perfil compartido, la región dominante
de cada ruta debe responder una pregunta **sobre la relación**, no sobre un
instrumento. Un componente cuyo tema es un instrumento —una tarjeta, una cuenta— no
puede ocupar la posición dominante.

**Evidencia que la motiva, medida el 2026-09-19:** el carrusel de Inicio en el perfil
compartido muestra **un (1) elemento** («1 / 1»), con flechas de anterior y siguiente
que no llevan a ninguna parte, y presenta la cuenta común vestida de tarjeta de
plástico («DÉBITO · •••• •••• •••• 0001»). Un componente para hojear varios
instrumentos, mostrando uno, con la metáfora equivocada.

### Catálogo de elementos del perfil compartido

Anclado en los selectores que existen hoy, para que ningún esqueleto pida un dato que
la casa no puede producir:

| Elemento | Lectura que lo sostiene | Pregunta que responde |
| --- | --- | --- |
| Posiciones | `householdPositions` | quién está arriba y quién abajo, acumulado |
| Reparto del mes | `householdMonth` + `householdShares` | qué le toca poner a cada uno |
| Aportes | `householdContributions` | qué entró de verdad a la cuenta común |
| Cobertura | `householdSettlementCoverage` | si la casa puede devolver lo adelantado |
| Medios | `householdMedia` | con qué se pagó y de quién es |
| Vencimientos | `upcomingHouseholdDues` | qué viene y qué venció sin registrar |
| Composición | `byCategory` | en qué se fue la plata de la casa |
| Aviso de ingreso | `houseIncomeNotice` | un abono mal clasificado como ingreso |

### Esqueletos por ruta — perfil compartido

Sustituyen a §V3.7 **sólo cuando el perfil activo es `shared`**. `H` marca la región
dominante.

| Ruta | Banda 1 | Banda 2 | Regime |
| --- | --- | --- | --- |
| **Inicio** | `H` posiciones de los miembros **12** | vencimientos **7** + composición **5** | Presentation |
| **Hogar · Resumen** | `H` banda de la casa **12** | cobertura **7** + composición **5** | Presentation |
| **Hogar · Reparto** | `H` reparto con su regla **12** | — | Working |
| **Hogar · Aportes** | `H` aportes del mes **7** + aviso/acciones **5** | — | Working |
| **Ingresos** | `H` abonos a la cuenta común **12** | — | Working |
| **Gastos** | `H` libro de la casa **8** + composición **4** | — | Working |
| **Cuentas** | `H` la cuenta común **7** + por cobrar **5** | — | Working |
| **Crédito** | `H` medios usados este mes **7** + quién cobra **5** | — | Presentation |
| **Metas** | `H` progreso conjunto **12** | metas **4·4·4** | Presentation |

**MUST añadidos:**

1. **Ningún carrusel de instrumentos en posición dominante** en un perfil compartido.
   Inicio no hojea cuentas: muestra cómo están entre ellos.
2. **Una casa no rellena con ceros.** Donde la casa no tiene el dato, la región se
   sustituye por su pregunta equivalente o se retira; no se muestra la casilla en cero.
3. **Cardinalidad 0, regla general** (elevada desde §V3.12, que sólo la exigía para la
   banda): **un hijo de rejilla no se renderiza cuando su contenido no se renderiza.**
   Cuando una pareja pierde un miembro, el superviviente toma la fila. Métrica: cero
   celdas de rejilla vacías en todas las rutas, en los cuatro fixtures.

### Decisión que NO tomo aquí y le corresponde a él

Con las posiciones como protagonista de **Inicio**, la pestaña **Hogar · Resumen**
pasa a responder casi lo mismo. Las salidas son tres y ninguna es técnica:

- **(a)** Inicio queda como la vista de la casa y las tres pestañas de Hogar se
  absorben en ella;
- **(b)** Inicio da la lectura de diez segundos y Hogar conserva el detalle;
- **(c)** en un perfil compartido no hay Inicio, y Hogar es la entrada.

Requiere cambiar `architecture.navigation`, así que va a `create-app-identity` con su
puerta humana. **No se improvisa desde la implementación.**

### Builder brief A → `create-app-identity`

Ningún token nuevo. Lo que se pide encoder es de navegación, no de geometría: que
`architecture.navigation` admita **destinos y títulos dependientes del `kind` del
perfil**, que hoy son únicos —el subtítulo «Deuda, utilización, cuotas y pagos» se lee
igual en la casa— y son el primer bloqueo para que las rutas hablen como la casa.

### Builder brief B → `build-branded-react-app`

Implementar los esqueletos de la tabla bajo el `kind` del perfil activo, respetando
los tres MUST. Reusar los componentes existentes de Hogar; no crear primitivas nuevas
mientras una existente satisfaga la lectura. La regla de cardinalidad 0 es general:
revisar los siete envoltorios `span-*` de `App.tsx`, no sólo el reparado.

### Métricas que Modo B sostendrá

- Celdas de rejilla vacías: **0**, en todas las rutas y los cuatro fixtures.
- Rieles derechos por región: **1**.
- Región dominante de cada ruta compartida: responde una pregunta sobre la relación.
- Ningún componente cuyo tema sea un instrumento en posición dominante.

---

## §V3.16 — MUST 2 cumplido, y la regla que lo mantiene (2026-09-19)

El MUST 2 de §V3.15 («ninguna sección afirma un cero sobre la nada») está
**cumplido y medido** en toda la app, no sólo en el hogar.

| Población | Antes | Después |
| --- | --- | --- |
| Perfil personal vacío · 7 rutas + 9 pestañas de Análisis | 101 | **0** |
| Perfil compartido vacío · 8 rutas + 9 pestañas | 16 | **0** |
| Demo completa · 7 rutas + 9 pestañas | 3 | **3** (ciertos) |

Los tres restantes son de una tarjeta real sin deuda en el ciclo: la tarjeta
existe, y cero es su valor cierto. **Ése es exactamente el límite de la regla.**

### La regla, enunciada para poder auditarla

> **Una cifra afirma un hecho.** Cuando el hecho no existe —no hay cuenta, no hay
> registro, no hay un mes cerrado con que comparar— la pantalla lo dice con `—` y
> explica qué falta. Cuando el hecho existe y su valor es cero, se imprime el cero.

Dos formas de aplicarla, y la elección no es de gusto:

1. **Por celda** — la cifra se vuelve `—` y el detalle dice qué falta. Se usa
   cuando el resto de la sección sí tiene algo que decir. Un día sin movimientos
   pero con saldo arrastrado raya sus flujos y **conserva** su saldo.
2. **Por sección** — la sección no se renderiza (cardinalidad 0, §V3.12) o se
   reemplaza por su estado vacío. Se usa cuando la sección entera no afirma nada:
   una tabla cuyos periodos están todos vacíos imprimiría sólo su propio eje.

La convención vive en `src/data/money.ts` como `factOr(existe, cifra)` y `NO_FIGURE`,
junto a `formatMoney`, porque la raya es **cómo se muestra una cifra ausente**.

### Cómo se audita (Modo B)

Contar, en cada ruta y con perfil vacío, los nodos de texto **visibles** que
coincidan con `/S\/\s*0[.,]00/`, excluyendo los subárboles `.sr-only`. La
exclusión no es cosmética: la tabla accesible de un gráfico es su equivalente
textual, y si el gráfico se dibuja, la tabla dice la verdad al decir cero. Contar
sin excluirla da 446 donde hay 87, y manda a reparar lo que no está roto.

El umbral es **0 en perfil vacío**. Un cero superviviente debe estar justificado
por escrito como el de la tarjeta sin deuda: el hecho existe y cero es su valor.

## §V3.17 Enmienda — la navegación por tarea (contrato 4.0.0)

```
Contract: FlowTracker Harmony Contract
Version:  4.0.0                 Amends: 3.x — levanta §V3.11 punto 8 («Navigation is out of scope»)
Owner:    govern-visual-harmony        Ratified-by (tokens): create-app-identity + human gate
Baseline: identity 4.0.0 · sha256:fdf57af7…12f2 · decision-task-based-architecture-2026-09-22
Status:   Mode A — dirigido 2026-09-22. Mode B pendiente del build de la fase F3.
```

Gonzalo, 2026-09-22: *«las tabs principales están abajo, como las apps
profesionales»*. La identidad 4.0.0 ya fija el QUÉ —cinco destinos, Más,
Análisis repartido, todo toque abre un detalle—. Esta enmienda fija el CÓMO se
compone, en valores que Mode B pueda medir. Nada aquí decide significado,
color semántico ni voz.

**Qué se retira.** §V3.11 punto 8 deja de regir: `src/navigation.ts` se
reescribe bajo esta enmienda. Los esqueletos de §V3.7 para Ingresos, Gastos,
Cuentas, Crédito, Metas y Análisis quedan como históricos; los que valen son
los de §V3.17.6. Todo lo demás de v3 —rejilla de 12, escalera, tiers de
superficie, tipografía, §V3.16— sigue vinculante.

### §V3.17.1 Catálogo de elementos

| Elemento | Familia (grupo de equivalencia) | Ejes gobernados | Ejes intrínsecos | Dueño del desborde |
| --- | --- | --- | --- | --- |
| **Barra de destinos** (teléfono) | 5 ranuras, una activa | alto, borde inferior, rieles x de las ranuras | ancho de la ranura activa (crece con su nombre) | ninguno: nunca desborda (MUST 3) |
| **Barra Más** | 2–4 ranuras | ancho = el de la barra de destinos, borde inferior | — | ninguno |
| **Pestañas segmentadas** | 2–4 segmentos iguales | alto, ancho total = columna de contenido | — | la propia fila, deslizable, si un día hubiera >4 |
| **Bloque** | bloques de un mismo esqueleto | padding, pila interna, alto dentro de una fila | alto entre filas distintas | la pantalla |
| **Fila de categoría** | todas las filas de una lista | riel del ícono, riel del monto (borde derecho), riel de la barra | alto (el nombre puede ocupar 2 líneas) | la página |
| **Fila de pago** | todas las filas de próximos pagos | riel de fecha (`--kit-data-rail`), riel del monto | alto | la página |
| **Banda de deuda** | 3 cifras iguales | tercios iguales (patrón gobernado §V3.1 MUST 3) | — | — |
| **Detalle** | hoja (teléfono) / panel (escritorio) | ancho, cabecera | alto del cuerpo | el cuerpo del detalle, único scroller |

### §V3.17.2 Barra de destinos y barra Más (teléfono, < 760 px)

| Medida | Valor | Por qué |
| --- | --- | --- |
| Alto de la barra | `--kit-touch-nav-height: 64px` (= `--space-10`) | 44 de objetivo + 2×`--space-2`; en la escalera, no un número nuevo |
| Separación de los bordes | `--space-3` a cada lado; abajo `max(--space-2, env(safe-area-inset-bottom))` | flota como material, respeta el indicador de inicio del iPhone |
| Radio | `--radius-round` | una sola pieza, se lee como mando y no como panel |
| Ranuras | 5, en `grid-template-columns` con la activa en `minmax(auto, 2fr)` y las demás `1fr` | la activa muestra su nombre sin cortarlo; las demás, ícono |
| Ícono | `--kit-icon-lg` (20 px), trazo 1.5 px | regla de iconografía de la identidad |
| Nombre de la activa | `--text-foot` 600; a < 360 px, `--text-micro` | «Movimientos» debe caber entero a 320 px |
| Objetivo táctil | ≥ `--kit-touch-target` (44 px) por ranura | WCAG 2.5.8 y la regla del kit |
| Capa | `--kit-layer-bottom-navigation` (30) | ya existe; debajo de popovers y diálogos |
| Reserva del contenido | `padding-bottom` = alto + separación inferior + `--space-4` | el último elemento nunca queda bajo la barra |

**Barra Más.** Sale de la barra de destinos hacia arriba: mismo ancho y mismos
márgenes laterales, borde inferior a `--space-2` sobre el borde superior de la
barra, radio `--radius-panel`, ranuras de ícono **y** nombre en columnas iguales
(2–4), alto de ranura 64 px. Movimiento: `translateY(calc(100% + --space-2))` →
`0` con opacidad 0 → 1 en `--motion-panel`, `ease-out`; con movimiento reducido,
sólo opacidad en `--motion-instant`. Sin velo oscuro (es una barra, no una hoja):
un captador transparente de toques cierra al tocar fuera. Capa
`--kit-layer-mobile-navigation` (80). Cierra con elegir, tocar fuera, «atrás» y Esc;
el foco vuelve a la ranura Más.

**Barra superior (teléfono).** Conserva marca, Añadir movimiento y cambio de
espacio; pierde los destinos. Alto `--kit-chrome-compact-height` (52 px).

**Escritorio.** No hay barra inferior. El riel de `--shell-nav-width` lista los
cinco destinos y, bajo un separador, los de Más sin esconderlos.

### §V3.17.3 Pestañas segmentadas

Bajo el título de la página, a `--space-3` de él, a todo el ancho de la columna de
contenido. Alto visual `--kit-action-visual` (36 px) con objetivo de 44 px; radio
`--radius-control`; segmentos de ancho igual (2–4). El segmento activo es una
superficie elevada dentro del carril, nunca sólo un color de texto. No son
pegajosas: el título y sus pestañas se van con la página. Nunca vuelven a la
barra inferior.

### §V3.17.4 Bloque, filas y banda

**Bloque** — una superficie de tier card, entera como UN botón o enlace:

```
┌────────────────────────────────┐  padding --space-4 (teléfono) / --space-5
│ ETIQUETA            (text-foot)│
│ S/ 2,352.00   (kit-kpi-value,  │  --space-2 entre etiqueta y cifra
│               tope por largo)  │
│ ▲ 12% · vs. S/ 2,100 al día 10 │  --space-1; flecha 16 px + TEXTO + color
│ de agosto            (text-note)│
│                  Ver detalle › │  --space-3; alineado al borde derecho
└────────────────────────────────┘
```

La línea de referencia es obligatoria. Sin hecho con qué comparar, dice por qué
con `—` (§V3.16). El color nunca va solo: flecha para la dirección, palabra para
el juicio, color de estado como tercer canal.

**Fila de categoría** — `grid-template-columns: var(--space-8) 1fr auto`:

```
[ícono 32] Comida                          S/ 80.00   ← riel del monto: borde derecho común
           ███████████░░░░░┆┆┆┆┆                      ← barra: columnas 2–3, alto --space-2
           de S/ 400 · Bien ✓ · S/ 50 al día 10 de ago.   (text-foot)
```

- La barra usa `--space-2` de alto y `--radius-round`. El relleno es lo registrado. Lo **previsto pendiente** es un tramo de sólo borde (1 px, mismo tono, sin relleno) a continuación. Sin presupuesto, la barra se mide contra la categoría mayor de la lista y lo dice.
- El ritmo se escribe siempre como palabra con ícono: `Bien` ✓ · `Se pasará` ! · `Pasado` ▲.
- Alto mínimo 44 px, `padding-block: --space-3`, separador de 1 px `--color-line-subtle`. La fila entera abre su detalle.

**Fila de pago** — riel de fecha de `--kit-data-rail` (día + «en N días»), nombre
y tipo, monto al riel derecho. Lo vencido lo dice en texto («venció hace 3 días»).

**Banda de deuda** — el total arriba en `--kit-kpi-value-size`; debajo, tres
cifras en tercios iguales (este mes · el próximo · más adelante) con su etiqueta
encima. Toda la banda es un enlace a Deudas.

### §V3.17.5 Detalle

| | Teléfono (< 760 px) | Escritorio |
| --- | --- | --- |
| Forma | hoja a alto completo (`100dvh`) | panel lateral derecho, alto completo |
| Ancho | el visor | `--kit-detail-panel-width: 480px` (60×8, en el módulo) |
| Cabecera | 52 px: «atrás» (44 px) + título + acción | 58 px: título + cerrar |
| Movimiento | entra desde la derecha, `--motion-panel` | entra desde la derecha, `--motion-panel` |
| Velo | ninguno (cubre todo) | velo de `--kit-layer-command-scrim`, clic cierra |
| Desborde | el cuerpo es el ÚNICO scroller | ídem |
| Capa | `--kit-layer-dialog` | ídem |

El cuerpo apila, con `--space-5` entre regiones: la frase de conclusión
(`--text-section`), el gráfico (`--kit-chart-plot-height`, barras o líneas), la
lista y las acciones de edición. El hash cambia al abrir, «atrás» cierra y el
foco vuelve a quien lo abrió.

### §V3.17.6 Esqueletos por ruta (rejilla de 12, §V3.1)

| Ruta | Escritorio | Teléfono (1 columna, en este orden) |
| --- | --- | --- |
| Inicio | fila 1: selector de ciclo + lente, span 12 · fila 2: **Por categoría span 7 (dominante)** / columna span 5 con Próximos pagos y Cuánto debes · fila 3: Últimos movimientos span 12 | selector · por categoría · próximos pagos · cuánto debes · últimos |
| Movimientos | filtros span 12 · **lista span 12 (dominante)** | filtros (chips deslizables) · lista |
| Plan › Presupuesto | **lista span 8 (dominante)** / resumen del ciclo span 4 | resumen · lista |
| Deudas › Tarjetas | banda de deuda span 12 · **lista de tarjetas span 7** / fechas que vienen span 5 | banda · tarjetas · fechas |
| Más (sólo teléfono) | — (el riel ya lista sus destinos) | la barra Más; sin página propia |

### §V3.17.7 MUST

1. **Cinco y sólo cinco** ranuras en la barra de destinos, en los dos perfiles.
2. Ninguna ranura corta su nombre a 320, 375, 390 ni 430 px (`scrollWidth ≤ clientWidth`).
3. La barra nunca desborda: la suma de las ranuras cabe en su ancho a 320 px.
4. El último contenido de cada ruta, con la página al fondo, queda a ≥ `--space-4` sobre el borde superior de la barra.
5. **Ninguna cifra muerta.** Todo Bloque, `.kpi-tile` y fila de lista es `button` o `a` con nombre accesible.
6. Todo Bloque trae su línea de referencia, o `—` con el motivo.
7. En una lista, el borde derecho de los montos coincide en todas las filas (tolerancia 0.5 px), y el borde izquierdo de la barra coincide con el del nombre.
8. Toda barra lleva su cifra escrita en la misma fila o en la siguiente.
9. El detalle tiene un solo scroller, hash propio, y devuelve el foco.
10. Con movimiento reducido, ni la barra Más ni el detalle se desplazan: sólo aparecen.

### §V3.17.8 Builder brief A → `create-app-identity`

Sin directivas de token para `identity.json`: la geometría nueva vive en tokens de
kit del constructor y todos sus valores están en el módulo (64 = `--space-10`,
480 = 60×8). La única regla semántica —cinco destinos, Más ascendente, todo toque
abre un detalle— ya está ratificada en la identidad 4.0.0. Si Mode B encuentra
que 480 px no aloja el gráfico a 1366 px, la directiva vuelve aquí.

### §V3.17.9 Builder brief B → `build-branded-react-app`

```
1.  Tokens de kit nuevos en styles.css: --kit-touch-nav-height: var(--space-10);
    --kit-detail-panel-width: 480px. Retirar --kit-touch-subtabs-height y
    --kit-mobile-content-reserve cuando las subpestañas dejen el pie.
2.  Barra de destinos y barra Más según §V3.17.2; IconMore (tres puntos, 1.5 px)
    se dibuja en src/visual-kit/icons.ts con los demás.
3.  Pestañas segmentadas según §V3.17.3, sobre SectionTabs; nunca en el pie.
4.  Block, CategoryRow, PaymentRow y DebtBand como primitivas del kit, con sus
    fixtures 0/1/pocos/muchos en #lab.
5.  DetailSheet según §V3.17.5, con hash propio y devolución de foco.
6.  Esqueletos de §V3.17.6; una región dominante por pantalla (§V3.1 MUST 2).
7.  Actualizar los gates que fijan la navegación vieja (phone-qa, visual-qa,
    accessibility-smoke, house-qa, cobertura, navigation.test) y añadir los
    MUST 1–10 como comprobaciones. Quitar el arreglo y ver cada gate en rojo.
8.  Entregar contra el contrato 4.0.0. Mode B audita contra §V3.17.10.
```

### §V3.17.10 Métricas que Mode B sostendrá

| Métrica | Umbral |
| --- | --- |
| Ranuras en la barra de destinos, por perfil | = 5 |
| Nombres cortados en la barra a 320/375/390/430 | 0 |
| Cifras o filas sin rol interactivo en rutas nuevas | 0 |
| Bloques sin línea de referencia ni `—` justificado | 0 |
| Deriva del riel de montos dentro de una lista | ≤ 0.5 px |
| Solapes del contenido final con la barra | 0 |
| Scrollers dentro de un detalle | = 1 |
| Desplazamiento de la barra Más o del detalle con movimiento reducido | 0 px |

## §V3.18 Enmienda — panel lateral desde el avatar y botón flotante (contrato 4.1.0)

```
Contract: FlowTracker Harmony Contract
Version:  4.1.0                 Amends: §V3.17.2 (barra de destinos y barra Más), §V3.17.7 MUST 1–3
Baseline: identity 4.1.0 · sha256:4ffb511f…e438 · decision-drawer-and-floating-add-2026-09-22
Status:   Mode A — dirigido 2026-09-22. Mode B pendiente del build de F3.
```

Gonzalo mostró cómo lo resuelve X: *«los elementos están en un comprimido al
lado y los tabs principales abajo»*. La barra Más de §V3.17.2 se retira. Todo lo
demás de §V3.17 sigue vinculante.

### Barra de destinos (teléfono, < 760 px) — reemplaza §V3.17.2

| Medida | Valor | Por qué |
| --- | --- | --- |
| Lugares | **4**, columnas iguales (`repeat(4, 1fr)`) | Inicio, Movimientos, Plan, Deudas; sólo ícono, así que la repetición es exacta |
| Alto | `--kit-touch-nav-height` (64 px) | sin cambio |
| Forma | flotante, `--space-3` a los lados, abajo `max(--space-2, env(safe-area-inset-bottom))`, `--radius-round` | sin cambio |
| Ícono | `--space-6` (24 px); trazo 1.5 px en reposo, **2 px** el activo | sin rótulo visible, el ícono es la lectura entera y necesita más cuerpo que los 20 del riel |
| Indicador del activo | píldora de 56 × 32 px (14·4 × 8·4), `--radius-round`, tras el ícono | la diferencia es de FORMA, no sólo de color (condición de la identidad) |
| Nombre | sólo accesible (`aria-label`), más `aria-current="page"` en el activo | pedido explícito: «estos últimos como íconos» |
| Objetivo táctil | la columna entera, ≥ 44 × 44 | WCAG 2.5.8 |

### Botón flotante de Añadir

| Medida | Valor |
| --- | --- |
| Tamaño | 56 × 56 px (14·4), `--radius-round`, ícono `IconAdd` de 24 px |
| Posición | fija; derecha `--space-4`; abajo, el borde superior de la barra + `--space-3` |
| Capa | `--kit-layer-floating-add: 31`, justo sobre la barra (30) y bajo los popovers |
| Superficie | la del botón primario de la identidad, con `--shadow-high` |
| Reserva | el `padding-bottom` del contenido suma barra + separación + botón + `--space-3`; ninguna última fila queda bajo el botón |
| Con un detalle o un diálogo abierto | no se muestra |

### Panel lateral del avatar

| Medida | Valor | Por qué |
| --- | --- | --- |
| Origen | el avatar, arriba a la izquierda de la barra superior | el lugar conocido del perfil y del cambio de espacio |
| Ancho | `min(calc(100vw - --space-10), 320px)` | deja 64 px de la pantalla a la vista, así se lee como algo que se abrió sobre ella |
| Alto | `100dvh`, respeta las zonas seguras superior e inferior | |
| Cabecera | avatar 48 px, nombre (`--text-section` 620), debajo el cambio de espacio como segmentado Personal / Casa | lo que antes abría el avatar sigue aquí, arriba |
| Filas | 52 px de alto, ícono de 24 + nombre `--text-section` 600, `--space-4` entre ícono y nombre | objetivo ≥ 44, lectura de lista |
| Pie | separador de 1 px y luego Ajustes, anclado abajo (`margin-top: auto`) | como Settings en la referencia |
| Velo | `color-mix(ink-primary 40 %)`; tocarlo cierra | |
| Movimiento | `translateX(-100%) → 0` en `--motion-panel`, `ease-out`; con movimiento reducido, sólo opacidad | |
| Cierre | elegir, velo, «atrás», Esc, o arrastrar a la izquierda (el arrastre tiene su alternativa de un toque: el velo) | WCAG 2.5.7 |
| Capa | `--kit-layer-mobile-navigation` (80) | |
| Foco | al abrir, al nombre; atrapado; al cerrar, vuelve al avatar | |

### Barra superior (teléfono)

Avatar a la izquierda (abre el panel), marca al centro, nada a la derecha: Añadir
bajó al botón flotante y el cambio de espacio vive en el panel. Alto
`--kit-chrome-compact-height` (52 px).

### MUST 1–3 de §V3.17.7, reemplazados

1. **Cuatro y sólo cuatro** lugares en la barra de destinos, en los dos perfiles.
2. Cada lugar tiene nombre accesible; el activo lleva `aria-current="page"` y el indicador de forma.
3. La barra nunca desborda a 320 px, y el botón flotante nunca tapa la última fila de una ruta (medido con la página al fondo).

### Builder brief B → `build-branded-react-app` (adenda)

```
1.  --kit-layer-floating-add: 31 en styles.css.
2.  La barra de 4 íconos, el botón flotante y el panel del avatar según §V3.18;
    el ProfileHub que hoy abre el avatar pasa a ser la cabecera del panel.
3.  Gates: 4 lugares, nombres accesibles, indicador del activo, botón que no
    tapa, panel con foco atrapado y cierre por velo/Esc/atrás.
```
