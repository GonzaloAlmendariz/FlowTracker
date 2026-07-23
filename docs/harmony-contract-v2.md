# FlowTracker Harmony Contract

```
Contract: FlowTracker Harmony Contract
Version:  2.2.57                Supersedes: 2.2.56
Owner:    govern-visual-harmony        Ratified-by (tokens): create-app-identity + human gate
Baseline: identity 2.3.1 · sha256:0640e656…3d8 · generated tokens verified
Status:   directed + verified (desktop-only + absolute Visual Kit governance 2026-07-19; global Mode B PASS — see §12–69)
```

## §10. Mode B verdict (build 2026-07-18, against contract 2.0.0)

Deterministic census (`scan-spacing.mjs`) + runtime contrast audit. **Verdict: FAIL** —
the geometry-token directives (§8) landed (ladder intact, `--shell-nav-collapsed` emitted,
FT logo + per-section hue implemented and contrast-corrected), but the pre-existing
tokenization drift the contract requires remediating (§9 item 1) is not yet closed.

| Metric (target) | Measured | Status |
| --- | --- | --- |
| Spacing-scale adherence (≥95%) | 65% | FAIL |
| Tokenization rate (≥90%) | 55.7% | FAIL |
| Type-scale adherence (100%) | 55.6% | FAIL |
| Distinct magic values (≤4) | 102 (259 occ) | FAIL |
| Contrast (white/ink on section hue, AA) | fixed via `--section-on` per domain | PASS |

Top magic to remediate → nearest token: `34→--space-7`, `18→~--switch-knob/--space-4`,
`36→--toolbar-height`, `17→--text-section`, `26→--space-6`, `30→--space-7`, `42→--space-8`,
`15→--text-body`, `27→--space-6`, `52→--space-9`, `5→--space-1`, `9→--space-2`.

**Re-direction to `build-branded-react-app`:** run the §9 tokenization pass (convert the
census above to nearest ladder token or a §7 exception) before re-audit. The FT logo,
per-section governed hue, gradient rail, and rename are conformant and shipped.

Composition-geometry source of truth for the FlowTracker v2 revamp. `create-app-identity`
encodes the token directives (§8) into `identity.json`; `compile-app-identity` regenerates
`tokens.css`; `build-branded-react-app` implements the recipes (§4) and holds the rules (§3).
This contract governs **geometry only** — grid, spacing, alignment, proximity, repetition,
Gestalt, balance, hierarchy, tokenized geometry, Swiss discipline. Color meaning (the 8-color
governed palette, the gradient rail material, category tints), the FT logo, and voice belong to
`create-app-identity` / `audit-app-identity`, not here.

The revamp adds four surfaces the previous contract did not govern — the **INICIO card
carousel**, **category-tinted domain sections**, the **expandable icon rail** (bubble menu),
and the **light→dark gradient rail** (ASPECTO board). Their geometry is directed below; their
color/material is filed to `create-app-identity`.

---

## 1. Grid contract (principle 1)

Recovered from `tokens.css`. The app is a fixed-rail + single content-column desktop shell.

| Element | Directive value | Rationale |
| --- | --- | --- |
| Base unit | `4px` | every ladder step is a multiple of 4; content and major gaps land on the unit |
| Reference module | `8px` (2×base); major module `72px` (= 9×8 = 18×4) | card/section rhythm resolves to 8; wide fixed blocks to 72 |
| Fixed rail — nav (expanded) | `--shell-nav-width: 208px` | governed exception (§7), ratified v1.1.1 |
| Fixed rail — nav (collapsed) | `--shell-nav-collapsed: 64px` (= 16×4 = 8×8) **[ADD §8]** | icon-only bubble rail; module-commensurate |
| Fixed rail — analysis context | `--analysis-rail-width: 320px` | context column on Análisis |
| Content max | `--content-max: 1480px` | line-length / dashboard-width ceiling |
| Content margin | one repeated `--space-7` (32px) gutter on every route | shared edge across shell |
| Columns | single content column on the 8-module; KPI/section grids are `auto-fit` on an 8-multiple min-track | de-facto columns stay stable |
| Approved windows | `1440×932` MacBook Air 15-inch · `1366×641` compact-height desktop | these are the only release viewports; both preserve the desktop rail, command chrome and pointer hierarchy |
| Short-height rule | `max-height: 720px` (= 10×72 module) reduces rail vertical rhythm only | never converts the product into mobile navigation or a touch composition |

**MUST:** content-block left/right edges resolve to a stable x-coordinate set on the module;
the content gutter is identical on every route; rails render at their declared token widths.

## 2. Spacing scale (principle 2)

The single ladder. Recovered verbatim from `tokens.css` — **keep as-is** (§8 all `keep`).

| Token | Value | Direct its use for |
| --- | --- | --- |
| `--space-1` | 4px | icon insets, micro-gaps, hairline offsets, chip inner |
| `--space-2` | 8px | intra-control padding, label→value, badge inset |
| `--space-3` | 12px | list-row padding, control gaps, carousel peek inset |
| `--space-4` | 16px | card padding, standard element gap |
| `--space-5` | 20px | comfortable card / carousel-card padding |
| `--space-6` | 24px | section inner padding, group separation, tile gap |
| `--space-7` | 32px | section-to-section, content gutter |
| `--space-8` | 40px | major region separation |
| `--space-9` | 48px | page-level rhythm, hero/carousel block |

**MUST:** no spacing/sizing value outside this ladder except the §7 governed exceptions. A
proportion the ladder lacks is filed in §8, never improvised as a literal. The revamp's build
must convert the existing off-ladder census — `18, 26, 27, 30, 34, 35, 42, 50, 52px` — to the
nearest ladder token or a §7 exception (audit target §6).

## 3. Composition rules (principles 3–8)

- **Alignment (3):** every element in a region shares a reference edge; no content edge deviates
  > `1px` from its rail. The carousel's side info-panel aligns to the same top rail as the card
  stack. Category tint may color a surface but never shifts its content edge off the rail.
- **Proximity (4):** between-group gap ÷ within-group gap ≥ `1.5`; both are ladder tokens.
  Section padding (`--space-6`) > card padding (`--space-5`) > row padding (`--space-3`). Sub-nav
  items sit closer to their parent (`--space-1` indent step) than to the next nav group (`--space-4`).
- **Repetition (5):** each component type has exactly one padding, one radius, one internal rhythm
  wherever it appears; the shared primitive (`KpiTile`, `TransactionList` row, section shell,
  carousel card) carries it — callers never re-specify. All eight category sections share one
  section recipe; only the tint token differs.
- **Gestalt (6):** similarity encodes real relationships only — a category base color never doubles
  as a status color, and a status color never tints a category section. Grouping is carried by
  space + the category tint (closure), not by drawn boxes. Carousel cards read as one stack through
  consistent peek offset + radius.
- **Balance (7):** rail + content reads as framed, not crushed; the collapsed icon rail (64px) and
  the 1480px content never leave an accidentally empty half; the carousel's card stack (left) and
  info panel (right) are optically balanced, not 50/50-forced.
- **Hierarchy (8):** size, weight, color, space rank levels the same way; type steps only on the
  `--text-*` scale; a KPI value is `--text-title`, its label `--text-foot`, on every route.

## 4. Per-surface composition recipes → `build-branded-react-app`

One row per surface. Every cell is a token or a measurable rule.

| Surface | Padding | Internal gap | Radius | Alignment rail | Hierarchy step |
| --- | --- | --- | --- | --- | --- |
| Shell content region | `--space-7` gutter | `--space-7` section stack | — | content left rail | — |
| Domain section shell | `--space-6` | `--space-4` | `--radius-panel` | content left rail | header = `--text-section` |
| Card | `--space-5` | `--space-3` | `--radius-card` | card left rail | title = `--text-section` |
| **Carousel card (INICIO)** | `--space-5` | `--space-3` | `--radius-panel` | stack left rail; peek offset `--space-3` | balance = `--text-title`, label = `--text-foot` |
| **Carousel info panel** | `--space-6` | `--space-3` | `--radius-panel` | shares carousel top rail | metric = `--text-title`, caption = `--text-note` |
| Stat / KPI tile | `--space-4` | `--space-2` label→value | `--radius-card` | tile left rail | value = `--text-title`, label = `--text-foot` |
| List row | `--space-3` | `--space-2` icon→text | — | shared left rail | primary = `--text-body`, meta = `--text-note` |
| **Nav item (rail)** | `--space-2` (collapsed) / `--space-3` (expanded) | `--space-2` icon→label | `--radius-control` | rail left rail | label = `--text-body` |
| **Sub-nav item** | `--space-2` + `--space-1` indent | `--space-2` | `--radius-control` | indented rail | label = `--text-note` |
| Form field | `--space-3` | `--space-1` label→input | `--radius-control` | field left rail | label = `--text-note` |
| Dialog / overlay | `--space-6` | `--space-4` | `--radius-overlay` | dialog left rail | title = `--text-title` |
| **Analysis horizon control** | `--space-1` shell / `--space-3` option-x | `--space-1` | `--radius-round` | panel action rail | option = `--text-foot` |
| **Chart instrument** | `--space-5` host panel | `--space-2` legend→plot | `--radius-card` at host | plot shares panel rails | axis = `--text-micro`, legend = `--text-foot` |
| **Trend insight band** | `--space-3` y / `--space-4` x | `--space-1` label→value | `--radius-card` | three repeated columns | value = `--text-section`, label = `--text-micro` |
| **Trend detail table** | `--space-4` x | `--space-3` columns | `--radius-card` | shares plot left/right rail | cells = `--text-foot`, header = `--text-note` |
| **Compact section tabs** | `--space-1` shell / `--space-3` option-x | `--space-1` | `--radius-panel` shell / `--radius-control` option | content rail | option = `--text-foot`, target = 44px |
| **Compact “Más” menu** | `--space-2` shell / `--space-3` row-x | `--space-1` | `--radius-panel` shell / `--radius-control` row | anchored above bottom-nav fifth slot | row = `--text-note`, target = 44px |
| **Compact chrome action** | zero inner padding | `--space-1` search→add | `--radius-control` | top-chrome action rail; never overlays content | icon = `--kit-icon-sm`, target = 44px |
| **Compact panel header** | `--space-4` y / `--space-5` x | `--space-3` title→actions | panel owns radius | title above auto-fit actions at ≤520px | title = `--text-section`, target = toolbar |
| **Expense search instrument** | `--space-2` y / `--space-3` x | `--space-2` desktop / zero row gap compact | `--radius-control` | query and result count share one left rail | query = `--text-note`, count = `--text-micro` |
| **Field validation state** | existing field padding | `--space-1` field→message | `--radius-control` | message remains on the field rail | message = `--text-micro`, icon = `--space-3` |
| **Interactive month calendar** | `--space-1` cell gap / zero cell padding | `--stroke-signature` number→markers | `--radius-control` cell | seven equal columns on one month grid | day = `--text-note`, markers = `--space-1` |
| **Budget comparison instrument** | `--space-4` plot→detail | `--space-4` sections | panel owns radius | plot and exact rows share rails | KPI = `--text-section`, row = `--text-foot` |
| **Pattern instrument** | `--space-4` plot / heat shell | `--space-5` plot→heat | `--radius-card` heat shell | 8 three-hour bands above 24 hourly cells | axis = `--text-micro`, KPI = `--text-section` |
| **Inline destructive confirmation** | `--space-3` y / `--space-4` x | `--space-2` | parent owns lower radius | message rail then safe/destructive actions | title = `--text-note`, detail = `--text-micro` |
| **Operational inline form** | `--space-4` | `--space-3` | `--radius-card` | minmax field tracks then one action rail | label = `--text-micro`, control = `--text-note` |
| **Field feedback primitive** | inherits field padding | `--space-1` field→message | inherits control | adjacent message stays on owning field rail | message = `--text-micro`, focus = first invalid |
| **Portaled field overlay** | `--space-3` | `--space-1` grid/list rhythm | `--radius-card` | collision-aware to its trigger; clears dialog layer | content = `--text-note`, layer = `--kit-layer-picker` |
| **Emoji picker** | `--space-2` tab shell / `--space-3` body-x | `--space-1` grid rhythm | `--radius-card` | seven governed category columns above one roving glyph grid | heading = `--text-micro`, cell = glyph |
| **Optional time picker** | zero shell padding | `--space-2` between parts | `--radius-control` | hour · colon · minute · reserved clear target | value = `--text-body`, clear = 44px |
| **Movement category choice** | zero group padding | `--space-2` grid gap | control card owns radius | four desktop / three compact radio columns | label = `--text-micro`, target = module row |
| **Binary movement segment** | zero group padding | shared border or `--space-2` | existing control radius | two equal or content-width radio choices | label = `--text-micro`, target = toolbar/touch |

**MUST:** every value above is referenced as `var(--token)`; no numeric literal reproduces a
token value at a call site.

## 5. Swiss discipline (principle 10)

- Type from `--font-*` only; sizes from `--text-*` only.
- Space + category tint carry grouping; `1px` hairlines and the `2px` signature stroke are the
  only sanctioned structural marks; rounded borders (`--radius-*`) on every framed surface (ASPECTO:
  "todos los bordes redondeados; marcos con línea fina").
- Asymmetric-but-balanced: the carousel (card stack left, info right) and the rail+content shell are
  deliberate asymmetric compositions on a strong left reading axis.

## 6. Metrics the contract commits to (Mode B holds these)

| Metric | Target |
| --- | --- |
| Spacing-scale proportion adherence | ≥ 95% |
| Tokenization rate (`var()` vs literal) | ≥ 90% |
| Type-scale adherence | 100% |
| Distinct magic values (off-ladder, non-exception) | ≤ 4 |
| Alignment rails per audited region | content resolves to ≤ 3 shared edges |

## 7. Governed exceptions (not drift)

- `8px` module and its multiples (`64`, `72`, `320`, `1480`).
- `--shell-nav-width: 208px` — expanded rail. Owner: create-app-identity + human. Ratified v1.1.1.
- `--shell-nav-collapsed: 64px` — icon rail (pending ratification §8).
- `44px` — minimum tap target (accessibility).
- `1px` / `2px` — structural hairlines / signature stroke.
- `999px` (`--radius-round`) — pill/round.
- `220px` — ChartKit plot height. Owner: govern-visual-harmony. Reason: stable comparison
  geometry across month/semester/year while preserving a compact workbench; Recharts requires a
  numeric runtime height. Review when the analysis panel recipe changes.
- Visual Kit recipe aliases may name already-ratified values without extending the foundation
  ladder. The current adapters cover icon and brand marks; period/control/KPI/chrome heights;
  calendar, listbox, command and navigation popovers; expense-search and compact-action geometry;
  data rails and responsive content tracks;
  hero, carousel, skeleton and empty-state heights; reading/toast widths; material blur; and the
  invariant chart plot. The Kit also owns the purpose-named stacking ladder from local content
  through navigation, commands, dialogs, field pickers and toasts (§24). They MUST live once at
  the Kit boundary, use a purpose-bearing `--kit-*`
  name, and callers MUST consume the alias. Close proportions are derived from the base-4 ladder
  with `calc()`; a novel foundation value still requires §8 + identity approval.
- Recharts internal geometry pins: plot inset `8px`, Y-axis reservation `44px`, series stroke
  `2.5px`, active dot `4px`, grouped-bar gap `3px`, and donut `132px / 62% inner / 2° gap`.
  Owner: govern-visual-harmony. These are data-mark geometry, not layout spacing; they live once in
  `ChartKit`, never at call sites. Chart reveal consumes the Visual Kit `420ms` ceiling.

---

## §8. Builder brief A → `create-app-identity` (token directives)

```
KEEP  --space-0..9            0,4,8,12,16,20,24,32,40,48   ladder is correct; every recipe draws from it
KEEP  --text-*               display28…micro11             hierarchy scale sufficient; no new step needed
KEEP  --radius-control/card/panel/overlay/round             surface radii sufficient
KEEP  --shell-nav-width 208px  · --analysis-rail-width 320px · --content-max 1480px   rails correct

ADD   --shell-nav-collapsed   64px    §1 collapsed icon rail; = 16×4 = 8×8 module-commensurate;
                                       audit-hook: rail renders 64px collapsed / 208px expanded
```

Color/material directives the revamp needs but that are **create-app-identity's jurisdiction**
(filed here for coordination, not governed by this contract):

```
COLOR add   data-inicio          #839BA4   INICIO/home base (per PDF paleta)
COLOR change data-housing         #5F6A4A → #D5C96A   VIVIENDA citron (per PDF paleta)
COLOR add   category-tint mix     each category base @ ~8–12% over surface-paper (section tint)
MATERIAL add --gradient-rail      light→dark vertical gradient on the nav rail (ASPECTO board)
```

Only `--shell-nav-collapsed` is a geometry token this contract requires. Everything else geometry
is `keep` — the base-4 system shipped in the last three commits is sound.

## §9. Builder brief B → `build-branded-react-app` (implementation brief)

```
1. Consume tokens only: every spacing/sizing/type/radius value is var(--token); zero literals equal
   to a token. Convert the off-ladder census (18,26,27,30,34,35,42,50,52px) to nearest ladder token
   or an §7 exception. Target: ≤4 distinct magic values, ≥90% tokenization.
2. Implement §4 recipes verbatim per surface; the shared primitive owns the rhythm. All 8 category
   sections use ONE section recipe — only the tint token differs.
3. Hold §3: alignment rails, proximity ratio ≥1.5, one rhythm per repeated component, hierarchy on
   the type scale. Carousel: card stack + info panel share the top rail; peek offset = --space-3.
4. Rail: collapsed = --shell-nav-collapsed (64px, icon-only), expands to --shell-nav-width (208px)
   revealing labels + sub-nav; sub-nav indent = --space-1 step.
5. Respect §5 Swiss discipline and §7 exceptions; introduce no new magic value.
6. Deliver at contract 2.2.45 including §11 and §13–57; Mode B audits this build against it.
```

## §11. Analysis-instrument addendum (contract 2.1.0)

This addendum governs the owner-requested **Mes / Semestre / Año** views, chart polish and more
dynamic analysis tabs. It adds no identity token and does not reopen color, type, logo or motion
direction: the approved 2.1.0 manifest already carries every required semantic token.

### Temporal semantics (data and geometry move together)

- The horizon control MUST expose exactly **Mes · Semestre · Año** in one `--radius-round` shell.
  It is one named `radiogroup` with exactly one checked and tabbable option; selection persists
  while the user remains in Análisis, has visible focus and never depends on color alone.
- **Mes** resolves to every calendar day in the selected month; **Semestre** resolves to the six
  months ending at the selected month; **Año** resolves to the twelve months ending there.
- Empty days/months remain zero-value slots. Time may never visually compress by omitting quiet
  periods. Every total, peak, cumulative series, composition and adjacent sentence MUST use the
  same exact window.
- The selected horizon changes only data and labels; panel rails, plot height and insight-band
  geometry remain invariant, so the transition reads as continuity rather than layout shift.
- At both approved desktop windows, every Análisis tab MUST remain reachable from the indented
  desktop rail and the local Analysis tablist. The `641px` height baseline may compress vertical
  rhythm but cannot remove, clip or replace those four named tabs.
- Bottom navigation, compact topbars and bottom sheets are not product patterns. The desktop rail,
  pointer command chrome and dialog hierarchy remain invariant at both release windows.

### Chart and legend principles

- One shared `ChartKit` owns axes, grid, tooltip, legend, empty state, accessible table and chart
  motion. Callers provide semantic series and labels; they do not restyle chart internals.
- Income and outflow use their semantic tokens plus distinct legend labels. Critical values are
  repeated in the insight band/table; color is never the sole carrier.
- Initial chart reveal is capped at `--motion-chart` / 420ms. System reduced motion and the in-app
  motion preference both render the final state immediately. Horizon changes never block input.
- Donut is part-to-whole only and renders a truthful empty state at total zero — never a fabricated
  denominator. Tooltip and legend stay on the declared type/spacing ladders.

### Build brief amendment → `build-branded-react-app`

```
1. Implement one shared TrendRangeControl and render that same primitive in Análisis and #lab.
2. Derive every analysis artifact from one selected-month-anchored TrendWindow; preserve zero slots.
3. Keep chart geometry pins centralized in ChartKit and consume all CSS geometry through tokens.
4. Provide adjacent totals for entered amount, margin/savings rate and peak outflow at every horizon.
5. Keep a visible, tokenized detail table (period · entered · outflow · margin) below the chart so
   the workbench uses its vertical canvas productively and critical values remain pointer-independent.
6. Verify month, semester and year at exactly 1440×932 and 1366×641, then verify reduced motion.
```

## §12. Mode B verdict (build 2026-07-19, against contract 2.2.45)

Deterministic census after the foundation, call-site and structural-recipe waves. **Verdict: PASS.**
Every scanned layout literal is now either a foundation token, a base-4 calculation or one named
Visual Kit recipe. The census scanned 77 source files and found 1,159 governed geometry references,
zero on-scale literals duplicated at call sites and zero off-ladder magic occurrences.

| Metric (target) | Before this iteration | Current | Status |
| --- | ---: | ---: | --- |
| Spacing-scale adherence (≥95%) | 68.7% | **100%** | PASS |
| Tokenization rate (≥90%) | 59.8% | **100%** | PASS |
| Type-scale adherence (100%) | 55.6% | **100%** | PASS |
| Distinct magic values (≤4) | 107 | **0** | PASS |
| Magic occurrences | 301 | **0** | informational |

The original off-ladder hotspots and the later structural-width histogram are consumed through
foundation tokens, grid-derived calculations or the named Visual Kit recipes in §7. Wide rails
retain their intended semantics; none was coerced to `--space-9` to improve the score. The 53
remaining exempt occurrences are the contract's accepted zero/hairline/signature/tap-target/module
geometry and do not extend the spacing ladder.

Targeted runtime evidence is restricted to `1440×932` and `1366×641`; both render the desktop shell
without horizontal overflow, clipped commands or mobile chrome. Mes/Semestre/Año expose three
charts, three adjacent insights and the visible detail table; reduced motion resolves charts to
their final state. The complete matrix now contains 116 governed states, including explicit
Visual Kit catalog states, two annual-analysis states, portaled pickers, tooltip and composition
inspection, modal shortcut priority, the command palette, emoji/time/radiogroup keyboard behavior,
the carousel, exact-value equivalents, shaded navigation selection, identity provenance and the
contained emoji picker. Accessibility QA additionally verifies the shared
budget/card/goal progress primitive and verifies that internal Kit tooling is absent from the
global command palette. The Kit remains directly reviewable at `#lab`.

## §13. Calendar and remaining Analysis tabs addendum (contract 2.2.0)

This addendum closes the owner-requested professional pass across the existing calendar and every
Análisis tab. It introduces no dependency and no foundation token; all instruments are registered
through the existing Kit and the §7 recipe aliases.

### Calendar interaction and meaning

- The calendar MUST render the selected month as a seven-column grid and retain quiet leading /
  trailing dates only as non-interactive context. Exactly one in-month day owns `tabindex=0`.
- Arrow keys move one day / one week; Home and End move to the first / last in-month day. Focus or
  activation selects the day, sets `aria-selected`, and updates one `aria-live` detail sentence.
- Expense intensity may tint the cell, but payment, income and strong-spend markers plus the text
  sentence repeat all critical meaning. Today, selection and keyboard focus remain distinguishable.
- “Gasto fuerte” uses the actual daily budget allowance when a plan exists, otherwise 1.8× the
  observed daily average. The visible note names the basis; it is never an unexplained threshold.

### Presupuesto and Patrones instruments

- Presupuesto MUST lead with exactly three comparable summaries: monthly plan, consumed share and
  remaining amount. A grouped `BarDuo` compares **Usado / Plan** per macrogroup; exact rows repeat
  amount, percentage and remaining/overrun text. Annual fixed commitments remain adjacent context.
- Patrones MUST lead with peak hour, principal payment medium and expense-movement count. The daily
  instrument groups the plot into eight stable three-hour bands and preserves the 24-cell hourly
  strip for precise scanning and accessible table output.
- Payment-medium composition MUST use a donut only for positive part-to-whole values. Negative net
  media (refund offsets) are excluded from the donut denominator and disclosed in adjacent text;
  the UI may never render a negative slice or percentage.
- `BarDuo` belongs to `ChartKit` and is demonstrated in `#lab` alongside Area, Bar, LineDuo and
  DonutKit. It inherits the same tooltip, legend, accessible table, 420ms ceiling and reduced-motion
  behavior; feature callers cannot override internal geometry.

### Targeted verification

The 2026-07-19 runtime pass records: Presupuesto = 3 KPIs + 1 governed comparison chart; Patrones =
3 KPIs + 2 governed charts + 24 hourly cells; calendar = 31 interactive July days, exactly one
roving tab stop and one selected day, with ArrowRight moving the accessible detail from day 1 to
day 2. Both Analysis tabs hold exact 1440px and 390px body widths without page overflow; the
calendar holds the 1440px workbench. This targeted addendum passes, and the completed structural
classification now also satisfies the global §12 census.

## §14. Compact workbench and route-continuity addendum (contract 2.2.2)

This addendum governs the final professional pass discovered through 320px visual inspection. It
introduces no foundation token and keeps every proportion on the existing Kit ladder.

- Every route change, including direct hash navigation and browser history, MUST begin at the top
  of both the document and the desktop route scroller. A newly selected domain may never inherit
  an unrelated route's vertical position. This reset is immediate: global smooth-scroll behavior
  may not animate the old scroll offset through the incoming route or partially hide its heading.
- At ≤520px, a panel heading with multiple actions MUST stack title above an auto-fit action grid.
  Controls remain fully named, retain the toolbar height, and may not clip against the panel edge.
- The expense-search instrument uses one row at larger widths and a two-level compact composition:
  query first, live result count below, with its icon spanning both. Query matching covers text,
  category, fixed/flexible behavior, funding label, payment medium, date and amount; accents do not
  change matching. Empty results use search-specific guidance rather than the new-ledger message.
  The application and `#lab` MUST render the same shared `FlowSearch` primitive; the Kit may not
  substitute a visual approximation for this production instrument.
- Compact capture lives in the top chrome as a 44px named action beside command search. A floating
  action that overlays search, rows or another control is prohibited. Bottom navigation remains
  the direct four-domain + Más recipe from §11.
- System reduced motion and the in-app motion preference both bypass route opacity as well as
  transforms, chart reveals, staggers and delayed CSS transitions. Final state is immediate.

Targeted verification: House 2.1 passes at 1440, collapsed 1366, 1280, 1024, 390 and 320; the 320px
expense search is contained with a 180px query track and the compact capture target measures 44px.
Visual QA passes the then-current 47 route and governing-Kit states with zero horizontal overflow, zero
clipped interactive controls and zero runtime errors. Accessibility passes 320% text reflow and reduced motion;
behavior v3 passes search, create/edit/delete, categories, export, preferences and backup restore.

## §15. Living Kit compact-conformance addendum (contract 2.2.8)

The governing catalogue is production evidence and MUST meet the same layout and landmark quality
as the routes it directs.

- `#lab` owns one visible `main` landmark and one visible `h1`; catalogue chrome is not a semantic
  substitute for either.
- At ≤520px, catalogue specimens stack on one content rail. Fields, composed inputs, cards, preview
  navigation, temporal controls and feedback surfaces MUST shrink or reflow without an internal
  horizontal scroll region.
- Focusing or scrolling a specimen may never translate unrelated catalogue families laterally.
  `lab-scroll` must hold `scrollWidth ≤ clientWidth + 1px` and every visible interactive rect must
  remain inside the viewport.
- Production instruments shown in the catalogue, including `FlowSearch`, MUST be the shared React
  primitive rather than duplicated demonstration markup.
- Value-only financial charts (spend, plan, income and outflow) use the Kit's governed nice-step
  scale. Positive intervals start at zero; a real refund may extend the domain only to its exact
  negative value, without manufacturing a much larger negative tick or hiding the refund bar.
- Composition charts show a token-colored base ring from the first frame and begin their governed
  420ms sector reveal immediately; a library default delay that leaves only the center total visible
  is prohibited. Desktop, compact and Kit evidence must expose both a non-zero sector and the base
  ring before the chart is accepted.
- Grid-owned health tiles surrender their standalone minimum width to the parent grid so the pair
  remains fully visible on the compact Inicio rail.
- Compact Análisis navigation uses the shared `AnalysisTabs` primitive in the app and Kit. At
  ≤520px it forms a 2×2 grid of four 44px targets; horizontal tab clipping is prohibited. Each
  visible tablist uses one roving tab stop, Arrow keys plus Home/End, and controls the named active
  tabpanel.
- Invalid fields pair the semantic status color with an adjacent text message, `aria-invalid`,
  `aria-describedby` and focus on the first invalid control. A top summary may repeat errors but
  never replaces their field-level association; success specimens follow the same geometry.

Targeted verification: the 1440px and 320px Kit scenarios interact with `FlowSearch`, expose five
accessible chart equivalents, keep the catalogue rail contained, and report zero clipped controls,
runtime errors, page overflow or unexpected component-level horizontal overflow. The deterministic
census remains 100% / 100% / 100%, with zero magic occurrences.

## §16. Intrinsic Overview-height addendum (contract 2.2.5)

Inicio owns one scrollable route canvas; its cards may extend that canvas but MUST NOT be compressed
to the first viewport and hidden behind a paper-surface clip.

- `page-frame-body` remains the vertical scroll owner. `overview-grid` does not flex-shrink inside
  it, so both “El pulso reciente” and “Días clave” satisfy `scrollHeight ≤ clientHeight` while the
  route itself may scroll.
- The desktop analysis rail measures its rows from their content. Calendar legend, selected-day
  summary and the dynamic strong-spend rule remain inside the calendar border and visible.
- At the 1024px intermediate composition, the two Overview KPI tiles form a full-width band. The
  calendar and budget panels begin on the next shared row in two columns and align to their natural
  heights; KPI cards may not stretch to the calendar height.
- Visual QA treats hidden vertical overflow in the calendar or recent-movement paper surfaces as a
  failure and owns a scrolled 1024px evidence state for the band/row relationship.

## §17. Shared destructive-confirmation addendum (contract 2.2.6)

Removing a movement or financial instrument is one interaction family. The application and Living
Kit MUST render the same `InlineDeleteConfirmation` production primitive; route-specific copies may
explain domain rules, but may not fork its focus order, action hierarchy or geometry.

- The safe action is first in DOM and visual order and receives focus when the confirmation opens.
  Cancelling returns focus to the exact trigger. A successful removal moves focus to the relevant
  creation command; a blocked removal returns focus to its trigger with the reason still visible.
- The confirmation owns a named `role="group"`, an explicit question and adjacent consequence text.
  Transaction copy names permanent deletion; accounts disclose archive-versus-removal behavior;
  credit cards disclose the zero-debt rule and preservation of historical movements.
- Desktop uses one message rail followed by intrinsic safe/destructive actions. At ≤520px, actions
  share two `minmax(0, 1fr)` tracks and wrap their labels; content-driven minimum widths may never
  create horizontal overflow. At high text zoom, the primitive becomes one column.
- The Living Kit keeps the production primitive open as a feedback specimen without stealing focus.
  Visual QA owns named Cuentas and Crédito states and accepts them only when exactly one primitive is
  visible and the active element is **Conservar**. Accessibility QA separately verifies safe focus
  and focus return for both financial-instrument routes.

## §18. Theme-material continuity addendum (contract 2.2.7)

Dark mode is an existing product state, not a separate visual identity. It introduces no new hue:
the identity's structural surface, ink and line tokens change theme while domain hues retain their
semantic role. Harmony governs the chrome composition and contrast continuity across that switch.

- The expanded/collapsed sidebar, compact topbar and compact bottom navigation MUST derive their
  material layers from the active theme's `surface-paper`, `surface-ice`, line and chrome tokens.
  A light-only white wash may never remain behind dark-mode ink.
- Navigation selection keeps the same geometry in both themes. At dark mode, small active labels
  use AA ink; the olive accent remains available as indicator or translucent grouping surface but
  may not become 11px text when its measured contrast is below 4.5:1.
- Chart geometry, reveal timing, semantic series colors, adjacent values and accessible tables are
  invariant across themes. Dark mode may change structural surfaces and grid lines only.
- Visual QA owns a dark desktop Resumen plus dark desktop/mobile Tendencias. Those states are
  accepted only when the active theme is confirmed as `dark`, the page and component rails remain
  contained, and every expected chart/table/donut equivalent is present.

Targeted verification: 41 total visual states pass. The three dark states report exact viewport
width, zero clipped controls, zero runtime errors and complete Analysis equivalents; desktop and
compact navigation retain readable theme-derived material surfaces.

## §19. Operational-form composition addendum (contract 2.2.8)

The existing account, card and savings workflows share one inline-form family. Creation, transfer,
payment and contribution states MUST use the same field/control geometry and may specialize only
their number of responsive tracks.

- Account transfers use two flexible account tracks, one governed amount track and one intrinsic
  action track on desktop. Card payments use one flexible account track, amount, quick-choice and
  action tracks. Both reduce to two columns at intermediate widths and one column at ≤520px.
- Inline action groups occupy the final grid track; content order may not strand a two-button group
  inside the preceding fixed field track. Every inline/category form is audited for
  `scrollWidth ≤ clientWidth + 1px`.
- A checkbox and its prose form one two-track field with the checkbox and label on the same vertical
  axis. The text may wrap without separating from or losing the control.
- The form surface keeps `--space-4` padding, `--space-3` gap and the existing field, Select,
  DateField and action primitives. No route may introduce a one-off field width.

Targeted verification: six additional form states cover account/card/goal creation on mobile,
account transfer and goal contribution on desktop, and card payment on mobile. All report exact
viewport width, zero internal or page overflow, zero clipped controls and zero runtime errors; the
goal checkbox input/label centers are identical. The complete visual matrix now holds 47 states.

## §20. Domain field-validation addendum (contract 2.2.9)

Operational forms MUST explain why they did not submit. Silent returns are prohibited across
Cuentas, Crédito and Ahorros; these routes reuse the Living Kit validation geometry already
governed in §4 and §15 rather than introducing a parallel error treatment.

- Every invalid control owns `aria-invalid="true"`, points through `aria-describedby` to one
  adjacent `.field-message.error`, and uses semantic error color plus text. On submit, focus moves
  to the first invalid control after React commits the state.
- A field clears its own stale message as the person edits it. Quick amount choices clear the
  amount error as part of the same activation; selecting a valid funding account clears the source
  error. Unrelated messages remain until their own field changes or the next successful submit.
- Account creation requires a name and a parseable opening balance. Transfers require distinct
  source/destination accounts and a positive amount.
- Card creation requires a name, a positive credit line, integer closing/payment days from 1–28,
  and a non-negative parseable opening debt. Card payments require a source account and positive
  amount.
- Goal creation requires a name and positive target; account-backed goals additionally require an
  account. Contributions require a positive amount and, for account-backed goals, a funding source.
- Error messages participate in the form grid's intrinsic height but never widen its track. The
  §19 desktop and compact reflow recipes remain invariant when one or several messages appear.

Targeted verification: six invalid-state scenes cover account/card/goal creation on mobile,
transfer and contribution on desktop, and card payment on mobile. Every scene reports at least one
invalid control, complete message association, focus on an invalid control, exact viewport width,
zero internal/page overflow, zero clipped controls and zero runtime errors. Accessibility QA
independently passes the same six domain flows; behavior QA confirms valid create/edit/delete,
export, preferences and backup operations remain intact. The complete visual matrix now holds 53
states. The deterministic census remains 60 files, 1,050 governed geometry references,
100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §21. Shared form-feedback addendum (contract 2.2.10)

`FieldError` and `focusFirstInvalid` are production Visual Kit primitives. Movement capture,
financial domains, income sources, planning categories and profiles MUST consume them directly;
duplicated field-message markup or route-local focus queries are prohibited. The Living Kit
renders the same `FieldError` primitive as its invalid-field specimen.

- Income-source create/edit, macrogroup create/edit, category create/edit and profile create/rename
  use the §20 association, clearing and first-invalid focus rules. An empty required name can never
  fail silently.
- Optional category and macrogroup plans accept an empty value or a non-negative parseable amount.
  Malformed or negative input remains visible, receives an adjacent message, and is never silently
  discarded as an absent plan.
- Editing and creation keep one feedback geometry. Error height may extend the owning row but may
  not move an action into an unrelated track or create component/page overflow.
- The shared primitive owns semantic markup only. Color, type, spacing, border and focus treatment
  remain in the generated-token/Kit CSS boundary, so feature callers cannot fork its appearance.

Targeted verification: accessibility QA passes all eight added create/edit flows with focus on the
invalid control and a resolvable `aria-describedby` target. Three visual states cover source and
category creation at 390×844 plus profile creation at 1440×1000; all report exact viewport width,
zero internal/page overflow, zero clipped controls, zero runtime errors and complete field
associations. The complete visual matrix now holds 56 states. The current deterministic census is
61 files, 1,050 governed geometry references, 100% / 100% / 100%, zero magic occurrences and 55
governed exemptions.

## §22. Planner destructive-safety and compact-focus addendum (contract 2.2.11)

Removing a category or macrogroup is part of the §17 destructive interaction family. Direct
mutation from the edit button is prohibited; Planner MUST consume the shared
`InlineDeleteConfirmation` production primitive shown by the Living Kit.

- **Conservar** remains first in DOM and visual order and receives initial focus. Cancelling returns
  focus to the exact category/macrogroup trigger; confirming a successful removal returns focus to
  the relevant creation command.
- Macrogroup copy states that categories and plans are preserved and become ungrouped. Category
  copy states the existing movement constraint; a blocked removal preserves the category, exposes
  the store alert and returns focus to its trigger.
- On compact routes, every focusable control uses the governed mobile-content reserve as its
  block-end scroll margin. A focused field or confirmation action may never sit underneath the
  fixed bottom navigation.
- Visual QA measures the active control against the actual bottom-navigation rectangle. It does not
  misclassify off-viewport controls in long lists, but fails any active control whose visible bounds
  intersect the fixed chrome.

Targeted verification: macrogroup confirmation at 1440×1000 and category confirmation at 390×844
both render exactly one shared confirmation with **Conservar** focused, zero overflow, zero clipped
controls, zero runtime errors and no focused control behind fixed chrome. Accessibility QA verifies
safe focus and exact focus return for both families. The complete visual matrix now holds 58
states. The deterministic census remains 61 files, 1,050 governed geometry references,
100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §23. Dataset-replacement safety addendum (contract 2.2.12)

Loading the complete demo, restoring a backup and resetting local data all replace the active
profile. They form one replacement family: every trigger MUST disclose replacement before mutation
and place the non-destructive action first. Demo/reset consume `InlineDeleteConfirmation`; backup
restore retains its specialized summary because it must name the inspected backup contents.

- Demo and reset triggers expose `aria-expanded` while their confirmation is open. **Conservar**
  receives initial focus; cancelling returns to the exact trigger; confirming performs the mutation
  once, closes the confirmation and returns focus to the still-valid trigger.
- Copy names the scope as the active profile's data and preferences. Demo identifies fictitious
  replacement data; reset identifies the initial local set. Neither action may look like an
  additive import.
- The narrow Settings rail uses a two-column action row with the question/detail spanning both
  tracks. Controls wrap within the rail and keep the same shared surface/status hierarchy; compact
  mode preserves both actions above fixed navigation.
- Automated fixtures must activate the confirm action explicitly. A test helper may not bypass the
  same replacement gate a person sees.

Targeted verification: demo replacement at 1440×1000 and local reset at 390×844 render one shared
confirmation with **Conservar** focused, exact viewport width, zero overflow, zero clipped controls,
zero runtime errors and no active control behind fixed chrome. Accessibility verifies safe focus
and return for demo replacement; behavior exercises both confirmed demo and reset operations plus
backup restoration. The complete visual matrix now holds 60 states. The deterministic census
remains 61 files, 1,050 governed geometry references, 100% / 100% / 100%, zero magic occurrences
and 55 governed exemptions.

## §24. Overlay-depth and DateField interaction addendum (contract 2.2.13)

Depth is part of compositional hierarchy and belongs to the Visual Kit. Raw `z-index` values at
component call sites are prohibited. The Kit owns this purpose-named stacking ladder:

| Layer | Kit alias | Value |
| --- | --- | ---: |
| Content / local overlay / chart interaction | `--kit-layer-content` / `--kit-layer-local-overlay` / `--kit-layer-chart-tooltip` | 1 / 2 / 3 |
| Carousel / topbar / sidebar | `--kit-layer-carousel-controls` / `--kit-layer-topbar-underlay` / `--kit-layer-sidebar` | 12 / 15 / 20 |
| Floating chrome | `--kit-layer-floating-topbar` / `--kit-layer-bottom-navigation` / `--kit-layer-kit-toolbar` | 25 / 30 / 40 |
| Navigation popovers | `--kit-layer-month-popover` / `--kit-layer-mobile-navigation` | 70 / 80 |
| Command surface | `--kit-layer-command-scrim` / `--kit-layer-command-panel` | 90 / 91 |
| Modal / field picker / transient feedback | `--kit-layer-dialog` / `--kit-layer-picker` / `--kit-layer-toast` | 100 / 110 / 120 |

- `DateField`, `Select` and `EmojiField` portals consume `--kit-layer-picker`: they MUST clear the
  movement-dialog scrim and remain below toasts. A field overlay may never render visibly while a
  parent backdrop intercepts its pointer input.
- The first `Escape` belongs to an open child picker. It closes only that picker and restores focus
  to its exact trigger; only a subsequent `Escape` may close the movement dialog. Select pointer
  activation likewise commits the option, closes its list and restores trigger focus.
- `DateField` renders a stable six-week, 42-cell Monday-first grid. Exactly one day owns
  `tabindex="0"`; opening places focus on the valid selected date or today when the external value
  is invalid. `aria-selected` and `aria-current="date"` remain independent.
- Arrow keys move by day/week; Home/End move to the start/end of the focused week; PageUp/PageDown
  move by month and Shift+PageUp/PageDown by year. Keyboard navigation keeps the active cell in the
  rendered month. Header buttons synchronize both view and roving date without stealing focus from
  the pressed header control.
- Previous/next controls name their target month, the visible month is a polite live label and the
  grid references that label. Calendar selection or `Escape` restores focus to the date trigger.

Targeted verification: the compact calendar state exposes 42 cells, one tab stop, one selected
date, one current date and an active gridcell. The compact grouped-select state exposes seven
options with the active option inside layer 110 above dialog layer 100. Both report exact viewport
width, zero page/component overflow, zero clipped controls, zero runtime errors and no active
control beneath fixed navigation. Accessibility QA verifies initial/roving focus, month navigation,
header focus retention, nested `Escape`, exact focus return and pointer selection. The complete
visual matrix holds 62 passing states. The deterministic census remains 61 files, 1,050 governed
geometry references, 100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §25. Global month-picker addendum (contract 2.2.14)

`MonthSelector` is the global temporal anchor for Resumen, Ingresos, Gastos and Análisis. Its
popover is one shared Visual Kit month grid; applications and the Kit specimen may not fork its
focus model, labels or geometry.

- The popover renders all 12 months in four equal columns and exactly one month owns
  `tabindex="0"`. Opening synchronizes the visible year with the selected period and focuses that
  selected month; the selected anchor uses `aria-selected` while the real current month separately
  uses `aria-current="date"`.
- ArrowLeft/Right move one month and ArrowUp/Down move one grid row (four months), crossing year
  boundaries when needed. Home/End move to the first/last month in the active row; PageUp/PageDown
  retain the focused month while changing year. Enter/Space commits the focused month.
- The visible year is a polite live label and names the grid. Previous/next year buttons name their
  exact target and retain focus after activation; changing the header year keeps one valid roving
  grid stop without redirecting focus unexpectedly.
- The external month-step buttons name their exact destination month, not only direction. The
  current-period recovery action names the month it will restore. `Escape` closes the popover and
  returns focus to the month trigger without changing the selected anchor.
- The grid consumes the existing month-popover Kit width, card radius, four-column recipe and
  `--kit-layer-month-popover`; it introduces no new foundation value or runtime dependency.

Targeted verification: compact Resumen exposes 12 month cells, one tab stop, one selected anchor,
one real current month and initial focus on Julio 2026. Accessibility QA verifies Arrow navigation,
keyboard and header year changes, header focus retention and exact `Escape` return. The complete
visual matrix holds 63 passing states with exact viewport width, no page/component overflow, no
clipped controls, no runtime errors and no active control behind fixed navigation. The deterministic
census remains 61 files, 1,050 governed geometry references, 100% / 100% / 100%, zero magic
occurrences and 55 governed exemptions.

## §26. Exact chart-reading and tooltip addendum (contract 2.2.15)

Chart axes and financial values serve different reading tasks and MUST use different formatters in
the shared `ChartKit`. An axis may abbreviate scale; a tooltip, legend, accessible table or spoken
summary may never discard stored cents.

- Cartesian axes use the locale-aware compact formatter with at most one fractional compact digit
  (for example `4.5 K`), preserving the governed 44px axis reservation. Tooltip, figure summary,
  donut total, legend and `.sr-only` table use exactly two financial decimals.
- Tooltip rows keep series label, unit and exact value on one line with tabular numerals. They remain
  inside the active viewport; forcing a no-wrap row that escapes compact panels is prohibited.
- Donut interaction uses `--kit-layer-chart-tooltip: 3`, above the center total's local layer 2.
  While a tooltip is active, the center total fades to zero opacity with `--motion-fast` and returns
  when the pointer leaves; competing value strings may never remain visually superimposed.
- The base ring, semantic sector colors, exact adjacent legend and accessible equivalent remain
  visible and synchronized. The tooltip is supplemental; no essential value is pointer-only.
- Reduced motion resolves the center-total visibility change immediately under the existing global
  motion rule. This addendum introduces no new chart library, geometry pin or data transformation.

Targeted verification: compact Semestre Tendencias exposes six non-zero sectors plus the base ring,
activates a contained tooltip reading `Vivienda: S/ 6,600.00`, measures chart layer 3 above center
layer 2 and confirms the center total is hidden during the interaction. Accessibility QA finds exact
two-decimal cells in all three adjacent chart tables. The complete visual matrix holds 64 passing
states; the deterministic census remains 61 files, 1,050 governed geometry references,
100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §27. Modal command-shortcut priority addendum (contract 2.2.16)

The purpose-named layer ladder is also an interaction order. The command palette intentionally
lives below the movement dialog and MUST NOT be opened behind it by `⌘K` / `Ctrl+K`.

- While `.dialog-backdrop` exists, the global command shortcut prevents the browser default but
  performs no palette state change. The movement dialog retains its active control and remains the
  only rendered modal workflow.
- The palette may not solve this collision by rising above `--kit-layer-dialog`; command layers 90
  and 91 remain below modal layer 100. Context priority, not a layer escalation, is the contract.
- Outside a movement dialog, the same shortcut opens the palette and focuses its search input.
  Toggling it closed stores and restores the exact previously focused connected element.
- When a palette action opens a new movement dialog, deferred focus restoration yields to that new
  modal instead of stealing focus from its initial form field. Route/search actions retain their own
  existing focus contracts.

Targeted verification: the compact movement form receives `Ctrl+K` while its description field is
focused and reports one visible movement dialog, zero command panels and focus still inside the
dialog. Accessibility QA separately verifies palette opening/input focus outside the modal and exact
focus return when the shortcut closes it. Unit, behavior and the complete 65-state visual matrix
pass; the deterministic census remains 61 files, 1,050 governed geometry references,
100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §28. Command-palette motion integrity addendum (contract 2.2.17)

Motion may decorate a component's entry but may not overwrite the transform that establishes its
layout. The centered command panel owns a dedicated keyframe; reusing a generic transform-reset
animation is prohibited.

- Every frame of `command-settle-in` preserves `translateX(-50%)`. The entry adds only the existing
  `--space-2` vertical offset and a subtle scale transition, resolving through `--motion-panel` and
  `--ease-out` to the same centered base transform.
- At 390px, the command surface remains within the viewport during the animation, not only after
  it completes. A fixed panel that begins at `left: 50%` without its compensating translation is a
  failure even when page `scrollWidth` does not expose the fixed overflow.
- Search receives initial focus, exactly one command item is selected, and list/footer horizontal
  scroll widths remain within their client widths. The footer wraps its keyboard hints rather than
  widening the surface.
- The scrim/panel keep their named 90/91 layers. Reduced-motion preference skips the entry keyframe
  and renders the final centered state immediately.

Targeted verification samples the compact palette 50ms after opening: the panel is fully contained,
the search input is focused, one result is selected, list and footer are contained and layer 91 is
above scrim 90. The complete 66-state visual matrix passes without clipped interactive controls or
runtime errors; the deterministic census remains 61 files, 1,050 governed geometry references,
100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §29. Emoji-picker keyboard and compact-layout addendum (contract 2.2.18)

`EmojiField` is the shared personalization control for category groups, categories, income sources
and the Visual Kit specimen. Its categorized popover MUST remain one implementation; consumers may
not fork its grid, focus model or overlay depth.

- The 13 category tabs form one automatic-activation tablist with exactly one roving tab stop.
  Left/Right and Up/Down move between categories, Home/End reach the bounds, and focus remains on
  the active tab while its controlled panel updates.
- Category tabs use `--kit-emoji-tab-columns: 7` and wrap into two contained rows. An internally
  clipped horizontal category rail is prohibited: every category remains visible and no offscreen
  interactive child may inflate or escape the compact viewport.
- Each category panel exposes one `role="grid"` and exactly one roving `role="gridcell"`. Opening
  selects the group containing the stored glyph when available and focuses that glyph, otherwise
  the first glyph in the current group. Arrow keys follow the rendered grid columns; Home/End move
  within a row and Control+Home/End reach the first/last glyph.
- `aria-selected` carries stored-glyph selection independently from keyboard focus. Enter/Space or
  pointer activation commits the literal glyph, closes the popover and returns focus to its exact
  trigger. The optional text field references its visible label and accepts multi-code-point emoji
  sequences without wrapping a second interactive control inside an HTML label.
- The heading names the active category and reports its option count. The popover consumes the
  existing paper material, card radius, spacing ladder and `--kit-layer-picker`; it introduces no
  runtime dependency or new identity-foundation value.

Targeted verification: the compact Gastos category editor exposes 13 tabs, one selected/tabbable
tab, 30 visible Hogar cells, one grid tab stop and initial focus on the first cell. The popover is
fully contained with zero clipped controls or runtime errors. Accessibility QA verifies category
and glyph navigation, keyboard selection and exact focus return. The complete 67-state visual
matrix passes; the deterministic census is 61 files, 1,052 governed geometry references,
100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §30. Optional-time completion and recovery addendum (contract 2.2.19)

`TimeField` is the shared Visual Kit time control inside movement creation/editing. Optional means
reversible: after a person selects a time, the same control MUST offer a named way to restore the
empty state without discarding any other form input.

- Hour and minute triggers form one `role="group"` named by the owning field. Selecting either part
  completes a valid `HH:MM` value by supplying `00` for the missing counterpart. The standard minute
  list remains five-minute stepped while a valid imported off-step minute remains selectable.
- The compact recipe is `hour · colon · minute · clear`: both value tracks use `minmax(0, 1fr)` and
  the fourth track reserves `--kit-touch-target`. Reserving the clear track before selection prevents
  the controls from shifting when the optional recovery action appears.
- The clear action is disabled, visually hidden and removed from the tab sequence while the value is
  empty. With a value it exposes the exact time in its accessible name, clears both parts, then returns
  focus to the hour trigger instead of leaving focus on a control that has just hidden itself.
- Hour/minute lists remain the shared Radix-backed `Select`: one active option, collision-aware
  positioning and `--kit-layer-picker` above the movement dialog. The generic Select may accept a
  trigger ref for focus recovery but its public value/option semantics remain unchanged.
- The time clear button consumes existing surface, line, radius, motion and touch-target tokens. No
  new foundation value, runtime dependency or stored data shape is introduced.

Targeted verification: the compact movement form holds `09:00`, exposes the named clear action and
opens the 12-option minute list with `00` active at layer 110 above dialog layer 100. The page and
component widths remain contained with zero clipped controls or runtime errors. Accessibility QA
verifies automatic completion, empty-state recovery and exact focus return. The complete 68-state
visual matrix passes; the deterministic census is 61 files, 1,055 governed geometry references,
100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §31. Movement-category single-choice addendum (contract 2.2.20)

The category/source cards in `TransactionDialog` encode one value and MUST behave as one keyboard
choice, not as a sequence of unrelated buttons. Their existing semantic colors, icons, labels and
stored category IDs remain unchanged.

- The card container is a `radiogroup` named by the visible Categoría/Fuente legend. Every card is a
  `radio`; exactly one owns `aria-checked="true"`, the selected visual class and `tabindex="0"`.
  All other cards leave the sequential Tab order.
- ArrowLeft/Right move one card. ArrowUp/Down derive the visible column count from rendered row
  positions, so the same behavior follows four desktop columns and three compact columns without a
  duplicated breakpoint constant. Moving focus selects the destination immediately.
- Home/End reach the first/last card of the current rendered row; Control+Home/End reach the full
  group bounds. Pointer activation uses the same selection path and clears any category validation
  error. Focus always stays on the newly selected card.
- Switching Entrada/Salida replaces the available set and its selected anchor through the existing
  fallback rules. The group may never retain multiple tab stops or a stale checked category from the
  previous movement type.
- The radiogroup consumes the existing category-grid tracks, module-row target, focus halo, selected
  border and semantic icon treatment. It introduces no geometry value, dependency or data change.

Targeted verification: the compact movement form exposes 10 category radios, one checked/selected
radio and one tab stop; ArrowRight moves focus and selection from Alimentación to Recibos. The dialog
remains within the viewport with zero clipped controls or runtime errors. Accessibility QA verifies
the named radiogroup, checked/tabbable uniqueness and exact focus on the new selection. The complete
69-state visual matrix passes; the deterministic census remains 61 files, 1,055 governed geometry
references, 100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §32. Binary movement-segment semantics addendum (contract 2.2.21)

The Tipo de movimiento and Comportamiento segments are mutually exclusive choices. Their visual
materials remain distinct — the primary two-track switch and the quieter behavior pair — but both
MUST expose the same single-choice keyboard model.

- Each segment is a named `radiogroup` with two `radio` buttons, exactly one `aria-checked="true"`
  option and exactly one `tabindex="0"`. The movement group uses its existing visible-independent
  name; the behavior group references its visible legend.
- Arrow keys wrap between both options and select on focus. Home reaches the first option and End
  the second. Pointer activation follows the same setters; neither group adds a second Tab stop.
- Switching Entrada/Salida continues through `switchType`, so category/source fallback and field
  validation reset remain atomic with the semantic selection. Keyboard movement may not bypass that
  existing state transition.
- Behavior keeps the confirmation icon on the selected option while `aria-checked` supplies the
  non-visual state. Type keeps Entrada/Salida semantic color and icon differences; color never becomes
  the only selected-state carrier.
- The new `.behavior-options` wrapper inherits the former gap and flex-wrap recipe. No control width,
  spacing value, runtime dependency or persisted shape is introduced.

Targeted verification: the compact movement form switches Salida → Entrada → Salida by arrows, then
Flexible → Fijo. Both groups expose two radios, one checked option and one tab stop; focus ends on
Fijo with the existing visible halo. The viewport has zero clipped controls or runtime errors.
Accessibility and behavior QA both pass. The complete 70-state visual matrix passes; the deterministic
census remains 61 files, 1,055 governed geometry references, 100% / 100% / 100%, zero magic
occurrences and 55 governed exemptions.

## §33. Movement-deletion focus recovery addendum (contract 2.2.22)

An inline destructive confirmation owns focus before mutation and MUST also land focus on a stable,
meaningful control after the confirmed row disappears. Falling back to an element that exists only
on another route is prohibited.

- Cancelling retains the existing contract: close the confirmation and return to that row's exact
  delete trigger. Confirming first captures the next row, or previous row when the deleted row is
  last, before invoking the store mutation.
- Gastos prioritizes its persistent `#transaction-search` after confirmation so keyboard search and
  filtered-list workflows remain continuous. Routes without that search focus the captured adjacent
  row's stable edit action.
- If deletion empties the list, focus moves to its visible empty-state primary action. Only when the
  list has neither an adjacent row nor a local empty action may the global Add movement command be
  used as the final recovery target.
- Edit actions expose stable movement-derived IDs solely for focus restoration. These IDs do not
  encode financial content, change accessible names or alter the persisted movement model.
- Recovery runs after the confirming mutation renders; automated checks wait for the intended local
  target rather than accepting an earlier same-named global command during the render boundary.

Accessibility QA verifies cancellation to `Eliminar Alquiler de cochera` and confirmed deletion of
the only visible income to the local `Añadir movimiento` empty action. Behavior QA continues to
verify confirmed Gastos deletion returns to the search field and writes a tombstone. The existing
70-state visual matrix remains the governing visual evidence; this addendum introduces no new
geometry, material or visual state. The deterministic census remains 61 files, 1,055 governed
geometry references, 100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §34. Analysis-horizon radiogroup addendum (contract 2.2.23)

Mes, Semestre and Año are three mutually exclusive temporal scopes, not three independent commands.
The shared `TrendRangeControl` used by both Análisis and the Visual Kit MUST therefore expose one
single-choice interaction and data contract.

- The control is a named `radiogroup` with exactly three `radio` options, one
  `aria-checked="true"` option and one `tabindex="0"`. The existing visible title supplies its name;
  every option keeps its fuller accessible description of the represented temporal window.
- Arrow keys wrap through Mes → Semestre → Año and select on focus. Home reaches Mes and End reaches
  Año. Pointer activation follows the same controlled `onChange` path and adds no extra Tab stops.
- Changing the checked option updates the chart, its period label, adjacent insight band and visible
  exact-value detail table from the same selected-month-anchored `TrendWindow`. Geometry remains
  invariant across scopes and zero-value periods remain present.
- The application and `#lab` specimen consume the same implementation. A Gallery-only imitation,
  a separate keyboard model or a caller-owned restyle is non-conformant.
- This semantic correction changes no plot dimensions, spacing token, dependency, persisted shape or
  financial calculation. Existing ChartKit reduced-motion, exact-value and pointer-independent
  equivalents remain mandatory.

Targeted compact verification starts on Semestre, moves to Año with ArrowRight and confirms three
radios, one checked/tabbable option, exact focus on Año and twelve visible detail periods under the
updated chart. Accessibility QA confirms the same state transition. The complete 71-state visual
matrix passes; the deterministic census remains 61 files, 1,055 governed geometry references,
100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §35. Interactive chart-series legend addendum (contract 2.2.24)

Dual-series legends are comparison controls, not decorative labels. `LineDuo` and `BarDuo` MUST own
their visibility state inside the shared ChartKit so Análisis and the Visual Kit inherit the same
visual, keyboard and data-preservation behavior.

- Each legend is a named `group` with two 44px governed toggle targets. Every button exposes
  `aria-pressed`, an action-oriented accessible name and a semantic series marker; focus and state
  never depend on color alone.
- Activating a legend item hides or restores that rendered series, updates its pressed treatment and
  recalculates the financial Y-axis from the visible data. The interaction uses a native button, so
  pointer, Space and Enter share one state transition.
- At least one series remains visible. When only one is shown, its control is locked until the hidden
  series is restored; the locked accessible name explains the recovery instead of silently accepting
  an invalid empty comparison.
- Filtering affects only the visual comparison. The adjacent insight band and exact-value table keep
  the complete financial dataset, so a display preference cannot suppress auditability or exported
  meaning.
- Recharts remains the sole chart runtime and the existing `--motion-chart`/reduced-motion contract
  governs every redraw. No dependency, persisted preference, plot pin or business calculation is
  introduced.

Targeted compact verification hides Entra with Space, leaves Sale as the sole visible line, confirms
two named controls, one pressed and one locked state, keeps keyboard focus on the restoration action
and preserves all three exact-table columns. The screenshot is captured after the 420ms governed
motion ceiling, with zero overflow or runtime error. Accessibility QA passes. The complete 72-state
visual matrix passes; the deterministic census is 61 files, 1,058 governed geometry references,
100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §36. Money-card carousel semantics and containment addendum (contract 2.2.25)

The Overview money-card hero is one named carousel whose visual stack, selected financial detail and
compact announcement MUST always represent the same account or card.

- The containing section is labelled **Tarjetas y cuentas** and exposes `aria-roledescription` as a
  carousel. Every card is a numbered, named `group` with `aria-roledescription="diapositiva"`; exactly
  one slide remains exposed while visual neighbours stay hidden from the accessibility tree.
- The persistent status announces position, kind and user-facing name with `role="status"`, polite
  atomic updates. Detailed balances remain browsable but are not a second live region, preventing a
  single move from producing duplicate financial announcements.
- Previous/next controls name their destination. ArrowUp/ArrowDown wrap, Home selects the first item
  and End the last without moving focus from the control. Drag remains available only when motion is
  allowed and more than one item exists.
- A single-item carousel disables redundant movement controls and removes decorative pagination;
  dynamic item removal clamps selection before detail rendering so stale indices cannot blank or
  crash the hero.
- Both compact grid children and the selected detail own `min-width: 0`. Long currency/name content
  may reflow inside the 358px track but may not expand the carousel, clip its border or create an
  internal horizontal scroll range.

Targeted compact verification focuses the next control and presses End. The seventh of seven slides
becomes **débito Ahorros dólares**, its status and slide name match, focus remains on the now-wrapping
next control, and exactly one slide is exposed. The test first caught a 12px intrinsic-width leak;
the governed track fix removes it with zero page or component overflow. Accessibility QA also covers
ArrowDown, End and Home. The complete 73-state visual matrix passes; the deterministic census remains
61 files, 1,058 governed geometry references, 100% / 100% / 100%, zero magic occurrences and 55
governed exemptions.

## §37. Interactive composition inspection addendum (contract 2.2.26)

The composition donut is both a part-to-whole graphic and a precise category reader. `DonutKit`
MUST own one inspection model shared by Análisis and the Visual Kit instead of relying on a
pointer-only tooltip.

- Every legend row is a native, 44px toggle button with an exact amount, percentage, semantic marker,
  `aria-pressed` and an action-oriented name. Hover/focus previews a segment; activation pins or
  clears it through the same state path.
- Previewed or pinned segments retain full opacity while every peer recedes. The active category,
  compact governed-axis amount and percentage replace the total in the centre; marker, text,
  percentage and pressed background ensure color is never the only carrier.
- The centre uses `fmtAxis` and `--text-section` so its reading stays inside the 132px donut. Exact
  currency remains visible in the active legend row and complete screen-reader table; compact display
  may never alter source values or the figure's exact accessible summary.
- Segment hover uses the same preview state as legend focus. Leaving an unpinned preview returns to
  total; a pinned selection survives pointer exit and focus movement until activated again.
- Sector opacity transitions use the Kit's fast motion and inherit global/in-app reduced motion. No
  new chart dependency, persistence field, colour role or plot geometry pin is introduced.

Targeted compact verification pins Vivienda with Space: one of six buttons is pressed, one sector is
emphasized, five are dimmed, the centre reads Vivienda / S/ 6.6 K / 74%, and all six exact table rows
remain. The focused row shows S/ 6,600.00 and the screenshot has zero overflow, clipping or runtime
error. Accessibility QA verifies pin, exact-row preservation, clear and return to total. The complete
74-state visual matrix passes; the deterministic census is 61 files, 1,065 governed geometry
references, 100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §38. Shared financial-progress track addendum (contract 2.2.27)

Budget use, credit utilization and savings completion are the same progress pattern. Every linear
track in Overview, Análisis, Planificación, Crédito and Ahorros MUST consume the shared
`ProgressTrack` primitive registered in the Visual Kit; a caller-owned decorative bar is
non-conformant.

- The track exposes `role="progressbar"`, a subject-specific accessible name, `aria-valuemin="0"`,
  `aria-valuemax="100"`, a bounded `aria-valuenow` and human-readable `aria-valuetext`. Adjacent
  exact amounts remain visible and are not replaced by the percentage.
- Negative/non-finite input resolves safely to zero. Visual fill and `aria-valuenow` clamp at 100,
  while `aria-valuetext`, nearby financial copy and `data-over` preserve the real over-plan or
  over-limit state; exceeding a plan may never be misreported as exactly 100%.
- Callers provide only the semantic label, percentage, governed color token and value text. Track
  height, surface, overflow containment and the `--motion-chart` width transition remain owned by
  the shared `.budget-track` recipe.
- Semantic color reinforces but never carries meaning alone: over-plan and over-limit callers keep
  explicit language, while goals and in-plan budgets retain their exact percentage/available copy.
- The Visual Kit includes a live budget specimen using the same component. The addendum introduces
  no dependency, persistence field, financial calculation, geometry value or new color role.

Accessibility QA finds every Overview progress track and verifies a non-empty name and value text,
the exact 0–100 range and a current value inside it. Build, behavior QA and 59 unit tests pass. The
complete 74-state visual matrix remains free of overflow, clipping and runtime errors; the
deterministic census is 62 files, 1,065 governed geometry references, 100% / 100% / 100%, zero magic
occurrences and 55 governed exemptions.

## §39. Row-action and decorative-glyph semantics addendum (contract 2.2.28)

Repeated financial rows MUST present one concise accessible reading. A decorative emoji may not
repeat an adjacent category, account, card, source or goal name, and related edit/delete commands
must expose their shared row context.

- Every editable transaction row wraps its edit and delete buttons in a named `group` whose name is
  **Acciones para [movimiento]**. The two buttons retain their exact action names, stable focus IDs
  and existing destructive confirmation/focus-recovery behavior.
- An inline emoji beside the same visible category/source/account/card/goal name is decorative and
  uses `aria-hidden="true"`; it keeps its existing color, size and layout. Meaningful standalone
  charts, brand marks, progress rings and profile identity remain named images.
- The desktop and compact profile initials explicitly expose `role="img"` and **Perfil local GA**;
  relying on `aria-label` on a generic span is prohibited.
- The skeleton loading surface is a named `status` with busy state and screen-reader copy. It may not
  become an unlabeled generic container while the local store initializes.
- These corrections add no visual selector, geometry, color, motion, dependency, persisted data or
  financial calculation. The same rendered pixels therefore remain governed by the existing Kit
  recipes and prior visual evidence.

Accessibility QA verifies two named avatar images, five hidden inline emojis with zero redundant
emoji images on Resumen, and one named two-button action group on the editable Ingresos row. Build,
behavior QA and 59 unit tests pass. The complete 74-state visual matrix remains applicable because
the change is semantic-only; the deterministic census remains 62 files, 1,065 governed geometry
references, 100% / 100% / 100%, zero magic occurrences and 55 governed exemptions.

## §40. Truthful linear-progress states addendum (contract 2.2.29)

A zero-value financial track MUST look empty. The former 2px minimum fill falsely suggested progress
for categories with 0% consumption and is prohibited in the shared `ProgressTrack` recipe.

- Fill width is the exact visual percentage clamped to 0–100. At zero the fill measures zero pixels;
  a caller may not add a minimum decorative sliver. Small positive percentages retain their true
  proportional width rather than being inflated for visibility.
- Over-plan and over-limit values fill the available track but preserve their unbounded value in
  `aria-valuetext`, adjacent copy and `data-over="true"`. Semantic outflow color reinforces the
  explicit **sobre el plan/línea** language.
- The Visual Kit progress specimen MUST show three canonical states from the same primitive: empty
  0%, normal 73% and over-plan 108%. These are documentation, geometry evidence and regression
  fixtures, not Gallery-only imitations.
- The governed track height, background, overflow containment and `--motion-chart` transition remain
  unchanged. Removing the raw 2px minimum reduces accepted geometry exceptions without adding a
  token, dependency, persisted preference or financial calculation.

Targeted 1440px Kit verification measures 0/1326px at 0%, 967.97/1326px at 73% and 1326/1326px at
108%; the third state exposes `aria-valuenow="100"`, `data-over="true"` and exact **108% utilizado,
sobre el plan** text. The new evidence is `.identity-build/qa/34a-visual-kit-progress-states.png`.
The complete 75-state visual matrix passes with zero overflow, clipping or runtime errors. Build and
accessibility QA pass; the deterministic census remains 62 files, 1,065 governed geometry
references, 100% / 100% / 100%, zero magic occurrences and 54 governed exemptions.

## §41. Analysis calculation-disclosure addendum (contract 2.2.30)

Every metric in Análisis → Lectura MUST explain its factual derivation without turning the reading
layer into advice. The shared `GuidanceItem` contract therefore owns a non-empty `formula` alongside
its label, value and descriptive interpretation.

- Each guidance card contains one native `<details>` disclosure named **Cómo se calcula [métrica]**.
  Its summary is a 44px governed target, remains keyboard-focusable and keeps focus while Enter or
  pointer activation opens/closes the formula.
- Formulas state the operands already used by pure selectors: account/savings/debt composition,
  income minus accrual, fixed expense ratio, liquid-balance runway, average-expense coverage,
  accrual/cash gap and card-statement share. They introduce no threshold, forecast or recommendation.
- The existing non-advice blacklist covers labels, values, details and formulas. The persistent
  licensed-guidance disclaimer remains visible above every card; an open disclosure may not hide it.
- The summary chevron turns 90 degrees through `--motion-fast`/`--ease-out`. System and in-app
  reduced-motion settings remove the transition. The global Kit focus/tap selectors include
  `<summary>`, so native browser-blue focus cannot form an unguided visual exception.
- The cards retain the existing auto-fill grid and panel rails. Disclosure spacing, type and border
  consume only existing tokens; no dependency, persisted state, selector calculation or financial
  data leaves the local device.

Targeted desktop verification exposes seven disclosures, opens exactly Patrimonio neto, keeps focus
on its 44px summary and renders **Cuentas + ahorros respaldados − deuda vigente de tarjetas.** The
scene `.identity-build/qa/35a-analysis-guidance-calculation.png` has zero overflow, clipping,
runtime errors or residual animation. Accessibility QA performs the same Enter open/close path;
59 unit tests require every emitted metric to include a formula and keep all formula text outside the
advice blacklist. The complete 76-state visual matrix passes. The deterministic census is 62 files,
1,069 governed geometry references, 100% / 100% / 100%, zero magic occurrences and 54 governed
exemptions.

## §42. Fixed-commitment composition addendum (contract 2.2.31)

Análisis → Presupuesto MUST show both the amount and relative weight of every fixed commitment. The
existing annual audit therefore consumes the shared `ProgressTrack` rather than remaining a flat
three-column ledger with unused visual space.

- Each fixed category keeps its exact monthly and annualized amounts and adds one named progressbar:
  **Peso de [categoría] en los compromisos fijos**. Its percentage is the category's monthly amount
  divided by the same-currency monthly fixed total; adjacent text repeats the exact percentage.
- Category semantic color differentiates bars while name, amount and percentage carry the same
  comparison without color. The rows preserve descending selector order and their shares must total
  approximately 100%, allowing only integer-rounding drift.
- The footer separates **Mensual fijo** from **Anual comprometido** in two tabular-number tracks.
  Annual remains the exact monthly total ×12; the two values may not be collapsed into one ambiguous
  label or duplicated by a selector error.
- The non-chart macrogroup list renders outside the deferred Recharts `Suspense` boundary. The
  chart-only fallback keeps `--kit-chart-plot-height`, while exact budget rows appear immediately;
  loading the chart may not push the fixed rail after a user has scrolled.
- At ≤900px the fixed rail follows the primary budget panel in document order. At 390px its header,
  three rows and totals remain reachable above the fixed bottom navigation without internal or page
  horizontal overflow. All spacing and widths consume the existing rail, track and ladder recipes.

Desktop evidence at 1024px and compact evidence
`.identity-build/qa/36a-analysis-budget-fixed-shares-mobile.png` both measure three named tracks at
68/24/8, **S/ 616.90** monthly and **S/ 7,402.80** annual. Accessibility QA independently verifies
the names, approximately 100% share total and distinct summary values. The complete 77-state visual
matrix passes with zero overflow, clipping or runtime error; build, behavior and 59 unit tests pass.
The deterministic census is 62 files, 1,073 governed geometry references, 100% / 100% / 100%, zero
magic occurrences and 54 governed exemptions.

## §43. Savings-goal portfolio summary addendum (contract 2.2.32)

Ahorros MUST close its existing goal list with one factual portfolio reading. The summary reuses the
same goal progress and target-date data already visible per row; it may not introduce a forecast,
recommendation, planning workflow or second source of truth.

- `GoalView` exposes the already-derived monthly amount as `monthlyNeededMinor` and formats its label
  from that value. The portfolio sums integer minor units directly; parsing a localized currency
  label or recomputing the amount in the component is non-conformant.
- The named **Síntesis de tus metas** region contains one definition list with exactly three facts:
  **Necesario al mes**, **Próxima fecha** and **Más avanzada**. Each fact pairs a prominent exact
  value with its subject or coverage detail; color is never required to understand it.
- Monthly need includes goals with a target date and remaining balance. The nearest fact selects the
  earliest ISO target date and renders a semantic `<time>`; the most-advanced fact selects the
  greatest existing progress percentage. Empty fallbacks remain explicit rather than fabricating a
  value.
- On desktop the summary is the panel's governed bottom rail, balancing the viewport-filling Ahorros
  surface while keeping goal rows first in document order. At ≤700px the three facts become one
  column in natural flow and remain reachable above the fixed navigation without horizontal
  overflow.
- Header, count chip and fact cards consume the existing surface, radius, spacing and type tokens.
  The addendum adds no dependency, persisted field, color role, animation or geometry exception.

Desktop evidence and the targeted compact scene
`.identity-build/qa/37a-savings-goal-summary-mobile.png` verify three facts, an exact PEN monthly
amount, one ISO date, a named advanced goal, document-order continuity, and zero overflow, clipping
or runtime error. Accessibility QA independently verifies the named region, definition labels,
non-empty facts, semantic date and percentage detail. The complete 78-state visual matrix passes;
build, behavior and 59 unit tests pass. The deterministic census is 62 files, 1,083 governed
geometry references, 100% / 100% / 100%, zero magic occurrences and 54 governed exemptions.

## §44. Per-currency account-liquidity addendum (contract 2.2.33)

Cuentas MUST aggregate its existing balance and **Disponible real** readings without ever mixing
currencies. The viewport-filling account panel closes with one factual liquidity region driven by a
pure, testable view model rather than leaving the account ledger visually and financially unresolved.

- `accountLiquidityViews` groups live account views by currency and derives account count, balance,
  real availability, the difference classified as **apartado o comprometido**, and the available
  percentage. For every currency, available + committed MUST reconcile exactly to balance in integer
  minor units.
- The named **Disponibilidad por moneda** region renders one card per currency. Each card repeats
  exact available and balance amounts, its account count, the exact committed amount and one shared
  `ProgressTrack` named **Disponibilidad real en [moneda]**; the accessible value text states the
  available percentage.
- Currency cards may never be combined into a converted headline or share one denominator. PEN and
  USD retain their own symbols, amounts, percentages and tracks. This preserves the selector
  invariant that financial aggregates are per currency.
- Cuentas and Ahorros share the `.portfolio-summary` header/bottom-rail recipe. Repetition of this
  geometry is governed: desktop anchors it after the ledger at the panel's lower rail, while ≤700px
  returns each summary to one-column natural flow above fixed navigation.
- The bars use the existing income semantic token to express usable balance; labels and exact values
  carry the comparison independently. The addendum adds no dependency, persistence field, currency
  conversion, advice, new color role or geometry exception.

Desktop evidence and the targeted compact scene
`.identity-build/qa/38a-account-liquidity-summary-mobile.png` verify two separate currencies, two
named tracks, exact amounts, committed detail, document-order continuity and zero overflow, clipping
or runtime error. Accessibility QA verifies names, 0–100 ranges and human-readable states. A pure
unit test fixes the per-currency reconciliation invariant. The complete 79-state visual matrix
passes; build, behavior and 60 unit tests pass. The deterministic census is 63 files, 1,091 governed
geometry references, 100% / 100% / 100%, zero magic occurrences and 54 governed exemptions.

## §45. Analysis monthly cash-journey addendum (contract 2.2.34)

The professional story of how a month starts with salary and consumes that money over time belongs
in **Análisis → Tendencias**. Resumen remains an executive snapshot; it may link to or summarize the
month, but it may not duplicate this complete analytical instrument.

- **Mes** is the default Tendencias horizon. The existing Mes · Semestre · Año radiogroup remains
  the only period control, with one checked and tabbable option; choosing another horizon preserves
  the same panel hierarchy and exact-window semantics governed by §11.
- The monthly source series retains every calendar day, including zero-activity days, in
  chronological order. Its first salary is identified from semantic `incomeKind`; if none exists,
  the first income is an explicit fallback rather than a fabricated salary. The fictional demo
  fixture anchors **Planilla mensual** to day one only to make the governed state reproducible.
- The primary instrument compares daily **Entró** and **Salió**. A second shared `ChartKit` area
  chart uses the registered `step` curve to show the exact running balance after each day's income,
  expense and refund effects. Its accessible description states the exact starting and ending
  balances, and its hidden exact-value table includes all days in the selected month.
- The three adjacent facts are **Sueldo base** (or Primer ingreso), **Gastado** and **Saldo del mes**.
  The salary fact identifies its movement and semantic date; the balance fact exposes the same
  income − expense equation consumed by the chart. Values derive from integer minor units and may
  not be copied from formatted labels.
- Refunds are positive balance effects and net against outflow consistently in the trend facts,
  daily/cumulative series, composition donut, overview aggregates, CSV classification and
  transaction presentation. A refund may not appear once as income and again as negative expense,
  nor may composition disagree with the selected-window expense total.
- The visible exact table uses **Día · Entró · Salió · Saldo** in month mode. In document order the
  primary comparison precedes the balance/composition rail, which precedes the exact table. At the
  `1366×641` baseline that document order remains natural, page scroll owns vertical continuation
  and the exact table cannot overlap or clip the insight band.
- The step curve, chart description, motion and reduced-motion behavior are owned by `ChartKit` and
  demonstrated in the Visual Kit. The addendum adds no runtime dependency, persistence field, color
  role, advice, currency conversion or geometry exception.

Both approved desktop Tendencias windows verify **S/ 6,800.00** salary, **S/ 2,352.00** spent and
**S/ 5,348.00** ending demo balance, a 31-day step series and a 32-row visible table (header + every
day). Accessibility QA verifies the named summary, curve, description and both exact-value
equivalents; keyboard QA verifies the transition from Mes to Semestre without overflow. Historical
compact screenshots remain provenance only and are not release evidence after §46.

## §46. Desktop-only window contract addendum (contract 2.2.35)

The owner explicitly fixed FlowTracker as a **desktop-only** application on 2026-07-19. This
addendum supersedes every normative compact/mobile/touch clause in §§1–45. Historical screenshots
and text remain as provenance, never as current release requirements.

- The only approved logical viewports are **1440×932** (15-inch MacBook Air) and **1366×641**.
  Every visual iteration normalizes to one of these sizes and the report fails any other viewport.
- The desktop rail, desktop Add command, pointer command chrome, page workbench, tables and dialogs
  remain present at both sizes. Bottom navigation, **Más** popovers and bottom sheets are not target
  patterns. A hidden toolbar may replace the rail only in the verified 320% text-zoom accessibility
  reflow; it is not a viewport breakpoint or a second product navigation architecture.
- `641px` is a short desktop height, not a mobile state. At `max-height: 720px` (10×72 module), the
  rail reduces only vertical padding, nav gaps and row height. It preserves every route, all four
  Analysis tabs, Settings, Add and the profile surface.
- Page/document scroll is the only route scroll owner. `.trend-layout` owns natural height rather
  than a constrained flex remainder, so Análisis facts, charts and exact tables never overlap.
- The matrix includes explicit Mes, Semestre and Año states at the approved windows. Annual evidence
  verifies twelve months plus header, three named insights, three charts and the exact monthly table.
- Identity 2.2.0 compiles reproducibly with no token, palette, persistence or dependency expansion
  caused by this window decision.

## §47. Absolute Visual Kit governance addendum (contract 2.2.35)

The Visual Kit is the application's **absolute visual library**, not a detached gallery. Product
features may compose the library, but may not invent visual foundations, component geometry,
animation constants, chart rules, icons, states or recipes outside its governed boundary.

- `src/visual-kit/components.ts` is the public component boundary consumed by `App.tsx`;
  `src/visual-kit/charts.ts` preserves the lazy analytical chunk; `icons.ts` owns semantic icon
  access and `gallery.ts` preserves the lazy living-workbench boundary. Product-domain surfaces are
  exported from the same component boundary. Implementations may remain under `src/components/`,
  but the product shell cannot import them, icons or the Gallery around the Kit boundary.
- CSS tokens stay generated from `identity.json`. Runtime values that canvas, SVG or motion engines
  cannot reliably consume from CSS live once in `src/visual-kit/foundations.ts`. Chart geometry,
  carousel motion, calendar reveal, motion easing/durations and semantic data-series colors consume
  those named foundations; call sites may not own parallel constants.
- `src/visual-kit/catalog.ts` is the canonical ownership ledger. It currently registers **75 unique
  recipes across 7 families**, including every public component plus actual surfaces for Resumen,
  Ingresos, Gastos, Cuentas, Tarjetas, Metas, all five Analysis tabs and Ajustes. Every entry points
  to both a live or structurally exact Kit specimen and one real consuming product surface.
- The Kit removes Gallery-only imitations when a real application component exists. CardCarousel,
  OverviewCalendar, CommandPalette and TransactionDialog render their real shared implementations;
  analytical insight/table recipes use the same production classes and semantics.
- `#lab` is the explicit internal entry point to the searchable coverage ledger. It is absent from
  product navigation, Ajustes and `⌘K` / `Ctrl+K`; reviewers with the direct URL retain full access
  without turning design-system instrumentation into a normal product command.
- `npm run qa:kit` fails duplicate catalog IDs, missing specimens, uncatalogued public components,
  direct App imports around the Kit boundary, decentralised runtime geometry or raw hex in component
  implementations. Visual and accessibility QA separately verify 75 entries, 7 families, working
  search, no horizontal overflow, direct lab access and catalog-to-consumer navigation.
- Current Mode B census: **77 files · 1,159 governed geometry references · 100% spacing · 100%
  tokenization · 100% type scale · zero magic occurrences · 53 governed exemptions**.

## §48. Dual-checkpoint Kit propagation addendum (contract 2.2.36)

A Kit edit is complete only when it is visible through the shared executable primitive and reviewed
in product context. The catalogue is the inspection index; it is never a fork of the application.

- Every catalogue row MUST expose two separate destinations: its governed specimen and a named
  consumer link. The first opens `#lab/kit-[specimen]` without leaving the Kit; the second leaves the
  Kit and opens a real route. Search, keyboard focus and accessible names apply to both actions.
- `visualKitLiveTarget` owns the recipe-to-consumer relationship. Shared foundations default to
  Resumen; domain recipes open their named route; Analysis recipes deep-link to the canonical
  `#analisis/indicadores`, `/tendencias`, `/plan`, `/patrones-gasto` or `/reportes` workbench rather
  than merely opening the Analysis shell. Legacy aliases canonicalize before rendering.
- The product consumes the same public Kit boundary demonstrated by the specimen. Changing that
  implementation therefore propagates to its real consumer; copying a Gallery-only substitute to
  simulate a change is non-conformant.
- Verification is two-stage and desktop-only: inspect the specimen, then inspect at least one real
  consumer at **1440×932** and **1366×641**. Shared foundations or recipes used by several routes
  require the relevant visual matrix, not only the easiest consumer.
- `qa:kit` verifies that dual links and exact Analysis deep links remain wired. Visual QA verifies
  75 specimen links, 75 named consumer links, allowed destinations and target existence;
  accessibility QA follows the Patrones consumer link and requires the exact real tab to become
  selected in both Analysis tab controls.
- Analysis panels use the page frame as their sole vertical scroll owner. Panel bodies and the
  secondary rail grow in natural flow, so all six payment-medium legend rows remain inside their
  real Patrones panel at both approved windows.
- `visual-kit/icons.ts` is both the only semantic-icon import boundary and a named registry of all
  35 icon roles. `visual-kit/categoryVisual.ts` is the sole persisted-key resolver for category
  icon and color roles; product and display-model callers may not bypass it. The living specimen
  verifies one functional name per glyph, decorative SVG semantics and contained geometry at both
  approved windows.
- Current release evidence is a **116-state** visual matrix restricted to the two approved
  viewports. It includes both sizes for Indicadores, Tendencias, Plan, Patrones de gasto and
  Reportes, with no
  nested Analysis scroll owner, overflow, clipping or runtime error; the current build must keep
  all 116 states passing.

## §49. Executable product-primitives addendum (contract 2.2.37)

Generic product composition may not remain as private JSX recipes in the route shell. When the
same visual behavior is meaningful in the Kit and in more than one product surface, the executable
component belongs to the public Kit boundary.

- `ProductPrimitives.tsx` owns `PageIntro`, `LoadingView`, `MoneyMetric`, `SectionHeading`,
  `SettingRow` and `Toggle`. `App.tsx` consumes these through `visual-kit/components.ts` and may not
  redeclare local versions of them.
- The Living Kit renders those exact exports in `#lab/kit-product-primitives`; manual facsimiles are
  prohibited. The existing selection and feedback specimens likewise use the shared `Toggle` and
  `LoadingView` implementations.
- The catalog registers `MoneyMetric` and `SectionHeading` as first-class recipes and redirects
  page-intro, loading and preference ownership to the shared module. The governed ledger baseline
  is therefore **72 recipes across 7 families**, each retaining both specimen and consumer links.
- Propagation evidence covers three checkpoints at both approved windows: the shared primitive
  specimen, Resumen (route header, four money metrics and section headings) and Ajustes (route
  header, section headings, five preference rows and three switches). A change fails if any one of
  those checkpoints overflows, clips, errors or stops rendering the canonical component count.
- `qa:kit` rejects a return of these recipes to `App.tsx`. The 102-state visual matrix contains six
  dedicated checks for the Kit specimen and its Resumen/Ajustes consumers at **1440×932** and
  **1366×641**.

## §50. Analysis rail-selection simplification (contract 2.2.38)

The active Analysis subtab is communicated by one shaded surface. Connector lines and detached
active dots add a second, competing selection signal and are therefore non-conformant.

- `.nav-subtabs` MUST NOT generate a `::before` connector. `.nav-subtab.current` MUST NOT generate
  a marker pseudo-element. The selected row retains its tokenized mist background, stronger text
  weight, icon and `aria-selected=true` state; hover and focus-visible remain independently legible.
- The Kit's temporal-controls specimen MUST render the real rail variant of `AnalysisTabs` as well
  as the compact content variant. Both stay synchronized through the same selected value.
- Visual QA reads the pseudo-element content and the computed active background. It requires five
  named analytical tabs, one active tab, no connector, no active marker and a
  non-transparent shaded selection in
  the Kit and the real Analysis rail.
- The 102-state matrix adds the temporal Kit checkpoint at **1440×932** and **1366×641**; the real
  Patrones consumer is also re-inspected at both sizes with the same canonical recipe.

## §51. Shared feedback-primitives addendum (contract 2.2.39)

Route notices, transient confirmations and deferred-chart loading are global product states. They
must not be assembled independently in the shell, domain surfaces or Living Kit.

- `FeedbackPrimitives.tsx` owns `StatusBanner`, `ToastNotice` and `ChartLoading`; they are exported
  by `visual-kit/components.ts`. `App.tsx` and domain surfaces may provide copy, tone, icon and
  recovery callbacks, but may not reproduce their markup or state geometry.
- `StatusBanner` pairs info/error tone with `status`/`alert` semantics and a named optional recovery
  action. `ToastNotice` always exposes a named dismissal; an optional action receives its own auto
  column so it cannot collide with the message or close control. `ChartLoading` preserves the chart
  plot height and announces deferred content politely.
- The feedback Kit specimen renders the actual interactive toast, both banner tones and chart
  fallback before the taller empty/loading examples, so the changed primitives are visible at the
  initial checkpoint in both approved windows.
- The catalog baseline is **73 recipes across 7 families**. `qa:kit` rejects private toast/banner/
  chart-loading markup in `App.tsx` and private status-banner markup in domain surfaces.
- The **102-state** matrix checks the Kit feedback specimen at **1440×932** and **1366×641**, the
  recoverable error banner at both sizes and the real settings confirmation toast at both sizes;
  it requires exact roles, named actions, dismissal and contained geometry.

## §52. Governed analytical-panel structure (contract 2.2.40)

Financial panels and their header rails are a single product recipe. Their structure must be
executable from the Visual Kit rather than repeated as class-compatible JSX across routes.

- `ProductPrimitives.tsx` owns `DomainPanel` and `PanelHeading`; both are exported through
  `visual-kit/components.ts`. `DomainPanel` owns the canonical section surface and `PanelHeading`
  owns its direct header child, optional eyebrow, title hierarchy and trailing action slot.
- `App.tsx`, `Domains.tsx`, `Flows.tsx` and `Gallery.tsx` consume those components. Raw
  `<section className="domain-panel">` and `<header className="panel-head">` declarations in those
  consumers are non-conformant even when their resulting CSS would look identical.
- The Living Kit's exact analytical-table specimen renders the shared panel and heading. Its
  catalog ledger registers both recipes independently, establishing the checkpoint baseline of
  **74 recipes across 7 families**, with 74 specimen and 74 named consumer links.
- `qa:kit` verifies exported ownership, catalog coverage and the absence of private raw panel
  markup. Visual QA verifies a direct heading for every visible panel, zero orphan headings,
  contained geometry and no runtime error in the Kit, Tendencias and Cuentas.
- Propagation evidence covers the Kit specimen, four real Tendencias panels and the real Cuentas
  panel at **1440×932** and **1366×641**. The complete release matrix is therefore **104 states**,
  all restricted to those two desktop windows.
- This structural extraction changes no CSS, generated token, persistence field, visual meaning or
  runtime dependency. The Mode B census remains **73 files · 1,146 governed geometry references ·
  100% spacing · 100% tokenization · 100% type scale · zero magic · 52 exemptions**.

## §53. Executable monthly-story instruments (contract 2.2.41)

The salary→spending→balance story is a product instrument, not a set of reusable class names. Its
adjacent facts and pointer-independent exact values must share one implementation between the
Living Kit and the real Tendencias workbench.

- `AnalysisPrimitives.tsx` owns `AnalysisInsightBand` and `AnalysisExactTable`; both are exported
  through `visual-kit/components.ts`. The first owns the three-fact icon/label/value/detail rhythm;
  the second owns the named table, four-column header and row/result emphasis semantics.
- `App.tsx` supplies the derived Mes/Semestre/Año values and animated numbers to those primitives.
  `Gallery.tsx` supplies deterministic specimen data to the same exports. Neither file may recreate
  `.trend-insights`, `.trend-detail-rows` or `.trend-detail-row` markup directly.
- The catalog's **Banda de hallazgos** and **Tabla exacta** entries point to their executable owners;
  the ledger at this checkpoint remains **74 recipes across 7 families**, each with both inspection
  and real consumer destinations.
- Kit QA rejects private markup. Visual QA requires one three-item band and one four-column,
  four-row specimen in `#lab/kit-analysis`, plus one three-item band and the 32-row month table in
  real Tendencias, at both **1440×932** and **1366×641**.
- The 104-state matrix at this checkpoint already owns those four bidirectional checkpoints, so no
  redundant state is added. The extraction preserves the visual result, exact
  salary/spend/balance semantics,
  reduced-motion behavior, CSS and all generated identity artifacts.
- Mode B census at this checkpoint: **74 files · 1,146 governed geometry references · 100%
  spacing · 100% tokenization · 100% type scale · zero magic · 52 exemptions**.

## §54. Canonical navigation and identity propagation addendum (contract 2.2.42)

Navigation selection, Kit provenance and short-height overlay containment are one governed release
checkpoint. A visual rule is complete only when its exact Kit specimen and real product consumer
agree at both approved desktop windows.

- Product navigation uses the canonical routes `tarjetas`, `metas`, `analisis/indicadores`,
  `/tendencias`, `/plan`, `/patrones-gasto` and `/reportes`. The legacy aliases `credito`, `ahorros`,
  `lectura`, `presupuesto` and `patrones` may be accepted only as compatibility inputs; they MUST
  canonicalize before route state, selected labels, Kit destinations or analytics are exposed.
- A selected parent rail item and a selected child Analysis tab use one sufficient signal: their
  tokenized shaded surface plus the existing weight, icon and semantic current/selected state.
  Neither selection may render an active point, detached line, rail connector or marker
  pseudo-element. Focus-visible and hover remain separate, non-persistent interaction states.
- `SectionTabs.tsx` is the public executable owner for local Gastos, Análisis and Ajustes tabs and is
  exported through `visual-kit/components.ts`. Its addition establishes **75 recipes across 7
  families**, each retaining a governed specimen and one named real consumer destination.
- `#lab/kit-navigation` renders the exact shaded parent-selection recipe and the real
  `AnalysisTabs` child-selection primitive with the explicit “solo sombreado” rule. The real
  `#analisis/indicadores` route is the propagation consumer. Visual QA inspects both surfaces at
  **1440×932** and **1366×641** and reads computed pseudo-element content and background state.
- `identity.json` version **2.3.1** and manifest hash
  `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8` are the only identity
  provenance source. The build exposes them to `visual-kit/foundations.ts`; the Living Kit header
  and the internal `#lab/data` identity card consume those shared values. Product Ajustes MUST NOT
  expose internal identity metadata. Hard-coded identity versions in product or Gallery markup are
  non-conformant.
- Demo-data controls are development tooling, not a financial preference. They live only at
  `#lab/data` through `LabDataTools`; Ajustes remains a product surface and may expose only product
  persistence and backup state, never internal identity metadata or a demo loader.
- Análisis exposes five canonical professional workbenches, including Reportes with summary KPIs,
  an exact preview table and local CSV export. Its month cash journey continues to foreground
  opening salary, cumulative spending and resulting balance, with pointer-independent values.
- The emoji picker body derives its compact maximum from the governed popover-body token and spacing
  ladder. The exact Kit picker and its real category-field consumer MUST remain fully contained in
  the `1366×641` window as well as the MacBook Air window; clipping a final row or escaping the
  viewport fails propagation.
- Release evidence at this checkpoint is **112/112 visual states**, restricted to `1440×932` and
  `1366×641`, plus passing Kit, accessibility, behavior, house, unit and production-build gates.
  The Mode B census at this checkpoint is **77 files · 2,375 declarations · 1,156 governed
  geometry references · 100%
  spacing · 100% tokenization · 100% type scale · zero magic occurrences · 53 governed
  exemptions**.

## §55. Executable report-preview addendum (contract 2.2.43)

The Reportes preview is one analytical instrument, including its factual columns and empty state.
Product export logic may supply its data, but cannot own a second table implementation.

- `AnalysisPrimitives.tsx` owns `AnalysisReportPreview` and its `AnalysisReportRow` contract; the
  component is exported through `visual-kit/components.ts`. It owns the scope note, five-column
  semantic table, accessible caption, numeric amount column and empty-report state.
- `App.tsx` maps the selected month's local movements into the shared rows and retains CSV creation
  as product behavior. It MUST NOT declare `.report-table-wrap` or `<table className="report-table">`
  markup. The component receives rendered labels and amounts, so no persistence schema, currency
  semantics or local-first boundary changes.
- The catalog's **Vista previa de reporte** recipe points to the dedicated
  `#lab/kit-analysis-report` specimen and its named real consumer `#analisis/reportes`. The Kit
  renders deterministic income and expense rows through the exact same component; a structurally
  similar Gallery table is non-conformant.
- Dedicated visual evidence at **1440×932** and **1366×641** requires exactly one preview, one scope
  note, five headers, three Kit rows and a contained captioned table. The real consumer requires the
  same structure with all eleven demo movements, no horizontal overflow, no clipped interaction and
  no runtime error.
- Current release evidence is **116/116 visual states** over only the two approved desktop windows.
  Kit QA, build and 77 unit tests pass. Current Mode B census: **77 files · 2,377 declarations ·
  1,159 governed geometry references · 100% spacing · 100% tokenization · 100% type scale · zero
  magic occurrences · 53 governed exemptions**.

## §56. Canonical identity and internal-tool boundary addendum (contract 2.2.44)

- Identity 2.3.1 resolves the active FT/SVG, bundled Montserrat, optional emoji and 420ms motion
  rules; Flow Catcher references in earlier checkpoints are historical provenance, not runtime
  instructions.
- Every declared output and verification check is `verified`/`passed` under manifest hash
  `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`.
- The Kit and fixture loader remain inspectable through explicit `#lab` and `#lab/data` URLs only.
  They MUST NOT appear in the product rail, Ajustes or the global command palette.
- Current product names and hashes are those in §54. Earlier `Crédito`, `Ahorros`, `Lectura`,
  `Presupuesto` and `Patrones` wording records the checkpoint where it was measured and MUST NOT be
  interpreted as current navigation.
- The current release matrix remains 116 states at 1440×932 and 1366×641; unit, build, behavior,
  accessibility, Kit and house gates are required alongside it.

## §57. Complete report instrument and owner-directed Command-K access (contract 2.2.45)

The report header, export action and preview form one executable product instrument. The Living Kit
is also the owner's explicit manual review destination, so §56's command-palette exclusion is
superseded: internal fixture loading remains URL-only, while the governed Kit MUST be reachable from
the global command palette.

- `AnalysisPrimitives.tsx` owns `AnalysisReportInstrument`. It composes the canonical `DomainPanel`,
  direct `PanelHeading`, named **Exportar CSV** action and `AnalysisReportPreview`. `App.tsx` supplies
  local report rows and the `exportCsv` callback only; it MUST NOT declare the report panel, heading,
  export button or table markup privately.
- The catalog's **Reporte y exportación** and **Vista previa de reporte** entries point to executable
  owners and the dedicated `#lab/kit-analysis-report` specimen. Their named consumer is
  `#analisis/reportes`. The Kit renders one enabled export command with deterministic rows; the
  product preserves its local Blob download behavior and eleven current-month rows.
- Visual QA requires one instrument, one direct heading, one nested preview, one uniquely named and
  enabled export command, five headers and contained geometry in both directions at **1440×932** and
  **1366×641**. The final 116-state matrix runs against an immutable production snapshot so a
  development-server identity recompilation cannot detach controls during measurement.
- `CommandPalette.tsx` exposes exactly one searchable **Abrir Kit Visual** item through its public
  `onOpenKit` contract. The product opens `#lab`; the Gallery specimen closes its own palette without
  creating a second Kit. `qa:kit` fails if the prop, command copy, product wiring or specimen wiring
  disappears. Accessibility QA searches for the item, activates it and requires the 75-entry catalog.
- Canonical identity is **2.3.1** with manifest hash
  `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`. Current release evidence
  is **116/116 visual states** over only the two approved desktop windows, plus passing identity,
  Kit, accessibility, build and 77-unit-test gates. Current Mode B census: **77 files · 2,377
  declarations · 1,159 governed geometry references · 100% spacing · 100% tokenization · 100% type
  scale · zero magic occurrences · 53 governed exemptions**.

## §58. Final internal-tool boundary correction (contract 2.2.46)

The report-instrument composition and evidence in §57 remain binding. Its command-palette clause is
superseded: the Living Kit is an internal inspection surface, not a product task, and is reachable
only through the explicit `#lab` URL. Fixture loading remains isolated at `#lab/data`.

- `CommandPalette.tsx`, `App.tsx` and its Gallery specimen MUST NOT expose an `onOpenKit` contract or
  an **Abrir Kit Visual** command. `⌘K` contains only user-facing financial actions.
- `qa:kit` requires the direct `#lab` route and absence of command-palette wiring. Accessibility QA
  closes the palette, then navigates to `#lab` directly and verifies the governed 75-entry catalog.
- This correction restores the approved product/internal boundary from §56 and matches the executed
  navigation plan. It changes no report primitive, visual token, layout geometry or persistence rule.

## §59. Owner-directed Visual Kit doorway (contract 2.2.47)

The owner's explicit product instruction supersedes only the Command-K exclusion in §58. The Living
Kit is the absolute review library for every rendered component and therefore MUST remain manually
reachable from the application's global doorway. The internal data-fixture loader remains isolated.

- `CommandPalette.tsx` exposes exactly one searchable **Abrir Kit Visual** item through its public
  `onOpenKit` contract. `App.tsx` opens canonical `#lab`; the Gallery specimen consumes the same
  command component without creating a nested laboratory.
- `qa:kit` verifies the public prop, command copy, product wiring, Gallery wiring and canonical route.
  Accessibility QA searches and activates the command, then requires the governed catalog with all
  **75 recipes across 7 families**, one specimen link and one live-consumer link per recipe.
- This owner doorway does not expose fixture loading, identity mutation or financial data. `#lab/data`
  remains URL-only, while every Kit change continues to require evidence in its exact specimen and a
  named product consumer at both approved desktop windows.

## §60. Executable Analysis Plan instruments (contract 2.2.48)

Analysis · Plan is governed as one professional comparison workspace, not private page markup. Its
used-versus-plan reading and fixed-commitment projection are exact Visual Kit instruments composed
side by side at the approved desktop widths.

- `AnalysisPrimitives.tsx` owns `AnalysisBudgetInstrument`, `AnalysisBudgetRow`,
  `AnalysisFixedCommitments` and `AnalysisFixedCommitmentRow`; all are exported through
  `visual-kit/components.ts`. The first owns its panel heading, comparison-chart slot, group rows,
  progress semantics and empty state. The second owns monthly/annual rows, proportional progress,
  exact totals and its empty state.
- `App.tsx` supplies local selector results, formatted values and the governed `BarDuo` only. It MUST
  NOT declare `.budget-analysis-chart`, `.group-budget-list`, `.fixed-audit` or `.fixed-row` markup.
  The catalog recipes **Presupuesto comparado** and **Compromisos fijos** point to the dedicated
  `#lab/kit-analysis-plan` specimen and named consumer `#analisis/plan`.
- The Kit specimen reproduces the real `domain-cols with-rail` composition, showing comparison and
  projection together rather than stacking disconnected imitations. Visual QA requires one of each
  instrument, two direct headings, three deterministic rows per instrument, six progress tracks, one
  exact chart, two projected totals and contained geometry. The real consumer requires the same
  owners and structure with every local macrogroup and commitment.
- Release evidence is **118/118 visual states** across only **1440×932** and **1366×641**, plus
  **90/90 accessibility**, **27/27 behavior**, **8/8 house**, production build, Kit QA and 77 unit
  tests. Current Mode B census: **77 files · 2,377 declarations · 1,159 governed geometry references
  · 100% spacing · 100% tokenization · 100% type scale · zero magic occurrences · 53 governed
  exemptions**. Canonical identity remains **2.3.1** at
  `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`.

## §61. Executable spending-pattern workspace (contract 2.2.49)

Analysis · Spending patterns is one governed workspace joining time-of-day rhythm and payment-medium
composition. The app supplies local series; the Visual Kit owns the full reading structure.

- `AnalysisPrimitives.tsx` owns `AnalysisPatternsInstrument` and exports it through
  `visual-kit/components.ts`. It composes two canonical `DomainPanel` surfaces: hourly bar-chart slot
  plus exact 24-hour heat map, and payment-medium chart slot plus governed refund note or empty state.
- `App.tsx` MUST NOT declare `.pattern-hour-body`, `.pattern-medium-body` or `.chart-note` markup.
  The catalog recipe **Patrones por hora y medio** points to `#lab/kit-analysis-patterns`; its named
  consumer is `#analisis/patrones-gasto`. The exact Kit specimen uses the same component, Chart Kit
  primitives and `domain-cols with-rail` composition as the product.
- Dedicated evidence at **1440×932** and **1366×641** requires one workspace, two panels, two direct
  headings, one hourly chart, one medium chart, one 24-cell heat map, three exact data tables, a
  contained legend and no nested vertical scroll. The Kit fixes three deterministic medium rows and
  one refund note; the product keeps every positive local medium and its net-refund explanation.
- Current release evidence is **120/120 visual states** across only the approved desktop windows,
  plus **90/90 accessibility**, **27/27 behavior**, **8/8 house**, production build, Kit QA and 77
  unit tests. The §60 Mode B census remains current because this composition adds no CSS geometry:
  **77 files · 2,377 declarations · 1,159 governed geometry references · 100% spacing · 100%
  tokenization · 100% type scale · zero magic occurrences · 53 governed exemptions**.

## §62. Executable trends workspace and cumulative monthly journey (contract 2.2.50)

Analysis · Tendencias is one governed instrument for month, semester and year. Its monthly state
MUST explain how available income is progressively spent; a one-day salary spike followed by zeroes
is not a conformant representation of the owner's requested salary-to-balance story.

- `AnalysisPrimitives.tsx` owns `AnalysisTrendsInstrument` and exports it through
  `visual-kit/components.ts`. It composes the canonical main trend panel, range-control slot,
  `AnalysisInsightBand`, cumulative rail, composition rail and `AnalysisExactTable`; `App.tsx`
  supplies local selectors, chart series, formatted values and Chart Kit instances only.
- In **Mes**, the main `LineDuo` plots **Ingreso acumulado** against **Gasto acumulado**. Its three
  exact findings are **Sueldo base**, **Gastado** and **Saldo del mes**; the secondary step chart and
  day table preserve the same resulting balance. In **Semestre** and **Año**, the main chart retains
  raw monthly entry and outflow so period-to-period variation remains legible.
- The catalog recipes **Recorrido financiero mensual** and **Semestre y año** point to
  `#lab/kit-analysis-trends`; their named consumer is `#analisis/tendencias`. The Kit renders Mes,
  Semestre and Año through the exact owner and waits for the governed chart transition before visual
  capture. A parallel `.trend-layout`, `.trend-panel-head` or `.trend-panel-body` implementation in
  `App.tsx` is non-conformant.
- Dedicated evidence at **1440×932** and **1366×641** requires one instrument, four direct panels and
  headings, three charts with exact hidden tables, one three-item insight band, three operable range
  radios, one visible exact-detail table, a contained composition legend and no overflow or runtime
  error. Monthly controls also verify the accessible **Ingreso acumulado** series name.
- Current release evidence is **122/122 visual states** across only the approved desktop windows,
  plus **90/90 accessibility**, **27/27 behavior**, **8/8 house**, production build, Kit QA and 77
  unit tests. Fresh Mode B census: **77 files · 2,377 declarations · 1,159 governed geometry
  references · 100% spacing · 100% tokenization · 100% type scale · zero magic occurrences · 53
  governed exemptions**. Canonical identity remains **2.3.1** at
  `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`.

## §63. Canonical Inicio/Crédito architecture and exact financial calendar (contract 2.2.51)

The owner-directed public architecture separates the monthly starting point from the credit-debt
domain. `Inicio` owns the synchronized `Tarjetas` and `Calendario` subtabs; the former top-level
`Tarjetas` destination is now `Crédito`. Internal route ids remain stable only for data and identity
compatibility, never as public labels.

- Canonical hashes are `#inicio/tarjetas`, `#inicio/calendario` and `#credito`. Legacy `#overview`,
  `#inicio` and `#tarjetas` inputs MUST canonicalize without breaking history or bookmarks. Parent
  and child selection remain shading-only: no dot, connector or active accent line is conformant.
- `OverviewCalendar.tsx` owns `FinancialCalendarInstrument` and exports it through
  `visual-kit/components.ts`. The dedicated `#lab/kit-calendar` specimen and the named real consumer
  `#inicio/calendario` render the exact same instrument: one canonical `DomainPanel`, direct
  `PanelHeading`, seven-column calendar, 42 cells, selected-day summary, financial legend and roving
  keyboard focus. A Gallery imitation or a second product calendar implementation is non-conformant.
- The semantic icon registry owns **37 functions**. `IconCard` is reserved for `Inicio · Tarjetas`
  and card semantics; `IconDebt` is reserved for the public `Crédito` destination and debt semantics.
  The product rail, synchronized section tabs, Command-K and category resolution consume these icons
  only through the Visual Kit boundary. `Abrir Kit Visual` remains the single owner doorway in
  Command-K, while fixture loading remains isolated at `#lab/data`.
- Every recipe keeps both a dedicated Kit specimen and a named live consumer. Current release
  evidence is **126/126 visual states** across only **1440×932** and **1366×641**, plus **92/92
  accessibility**, **27/27 behavior**, **10/10 house**, production build, identity validation,
  governed Kit QA and **80 unit tests**. Fresh Mode B census: **77 files · 2,391 declarations ·
  1,166 governed geometry references · 100% spacing · 100% tokenization · 100% type scale · zero
  magic occurrences · 53 governed exemptions**. Canonical identity remains **2.3.1** at
  `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`.

## §64. Exact Inicio instruments and shading-only navigation hardening (contract 2.2.52)

Inicio's budget pulse and recent activity are governed library instruments, not private route
markup. The owner's shading-only rule also excludes a passive vertical hairline: indentation may
communicate hierarchy, but neither selection nor grouping may reintroduce the rejected dot-and-line
motif.

- `OverviewPrimitives.tsx` owns `OverviewBudgetInstrument`, `OverviewBudgetRow` and
  `OverviewRecentActivity`; all are exported through `visual-kit/components.ts`. `App.tsx` supplies
  computed local rows, transactions and callbacks only. It MUST NOT declare `.budget-pulse`,
  `.budget-item`, `.recent-section` or the recent-list heading markup privately.
- Catalog recipes **Pulso de presupuesto** and **Actividad reciente** point to the dedicated
  `#lab/kit-overview` specimen and named consumer `#inicio/tarjetas`. The specimen composes the exact
  owners in the real overview geometry, with three budget rows, three progress semantics, five recent
  movements and one named **Ver gastos** action at both approved desktop windows.
- `.nav-subtabs` uses governed indentation with no inline-start border. Runtime QA measures pseudo
  connectors, active markers and computed border width; all must be absent while parent and child
  shaded surfaces remain present. This clause strengthens §63 and supersedes any historical wording
  that permits a structural navigation hairline.
- Current release evidence is **128/128 visual states** across only **1440×932** and **1366×641**,
  plus **92/92 accessibility**, **27/27 behavior**, **10/10 house**, production build, identity
  validation, governed Kit QA and **80 unit tests**. Fresh Mode B census: **78 files · 2,393
  declarations · 1,167 governed geometry references · 100% spacing · 100% tokenization · 100% type
  scale · zero magic occurrences · 53 governed exemptions**. Canonical identity remains **2.3.1** at
  `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`.

## §65. Complete Indicators workspace (contract 2.2.53)

Analysis · Indicators is governed as one executable workspace joining a dynamic summary band with
its factual and auditable reading. Individual KPI and disclosure primitives are insufficient if the
product still privately composes the tab around them.

- `AnalysisPrimitives.tsx` owns `AnalysisIndicatorsInstrument`. It composes one `.domain-kpis` band,
  the canonical `DomainPanel`, a direct `PanelHeading` and `AnalysisGuidance`; it is exported through
  `visual-kit/components.ts`. `App.tsx` supplies local KPI nodes and the calculated guidance model
  only, and MUST NOT render `AnalysisGuidance`, `DomainPanel` or `PanelHeading` directly.
- The catalog recipe **Indicadores financieros** points to the dedicated
  `#lab/kit-analysis-guidance` specimen and named consumer `#analisis/indicadores`. The Kit specimen
  renders five deterministic KPIs, five formulas and one open derivation; the real consumer renders
  all available local KPI summaries and seven current guidance formulas without an imitation layer.
- Dedicated checks at **1440×932** and **1366×641** require exactly one workspace, one KPI band, one
  guidance panel with one direct heading, complete disclosures, a named disclaimer and contained
  geometry. Runtime accessibility retains keyboard-operable derivations and visible formulas.
- Current release evidence remains **128/128 visual states** across only **1440×932** and
  **1366×641**, plus **92/92 accessibility**, **27/27 behavior**, **10/10 house**, production build,
  identity validation, governed Kit QA and **80 unit tests**. Fresh Mode B census remains **78 files ·
  2,393 declarations · 1,167 governed geometry references · 100% spacing · 100% tokenization · 100%
  type scale · zero magic occurrences · 53 governed exemptions**. Canonical identity remains
  **2.3.1** at `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`.

## §66. Complete KPI workspaces across Analysis (contract 2.2.54)

The dynamic summary band and the analytical instrument below it form one governed workspace in
every complete Analysis tab. A tab is non-conformant if `App.tsx` privately recreates
`.domain-kpis`, if its Kit specimen omits the summary band, or if either checkpoint uses different
composition geometry.

- `AnalysisPrimitives.tsx` owns and publicly exports `AnalysisKpiWorkspace`. It composes one direct
  `.domain-kpis` band above its child instrument. `AnalysisIndicatorsInstrument` consumes that same
  owner, while `App.tsx` uses it for `.analysis-plan-workspace`, `.analysis-patterns-workspace` and
  `.analysis-report-workspace`; neither the app nor Gallery may render raw `.domain-kpis` markup.
- The dedicated specimens `#lab/kit-analysis-plan`, `#lab/kit-analysis-patterns` and
  `#lab/kit-analysis-report` render the exact workspace used respectively by `#analisis/plan`,
  `#analisis/patrones-gasto` and `#analisis/reportes`. Plan requires three KPIs plus budget and fixed
  commitments; Patterns requires three KPIs plus hourly rhythm, 24-hour heat map and payment-medium
  composition; Reports requires four KPIs plus the canonical preview and named CSV export.
- The Visual Kit catalog names `AnalysisKpiWorkspace` in all four affected Analysis recipes. Runtime
  checks at **1440×932** and **1366×641** require exactly one workspace and one direct KPI band per
  checkpoint, **3 / 3 / 4** KPI tiles for Plan / Patterns / Reports, contained charts and tables, no
  nested scroll owner and no runtime errors.
- Inicio retains the separation mandated by §63–64: its four `MoneyMetric` consumers belong to
  `Inicio · Calendario`; `Inicio · Tarjetas` instead owns the exact carousel/activity/budget
  composition. QA measures those two subtab geometries independently, so an obsolete KPI band cannot
  be reintroduced merely to satisfy a historical overview assertion.
- Current release evidence is **128/128 visual states** across only **1440×932** and **1366×641**,
  plus **92/92 accessibility**, **28/28 behavior**, **13/13 house**, production build, identity
  validation, governed Kit QA and **80 unit tests**. Fresh Mode B census remains **78 files · 2,393
  declarations · 1,167 governed geometry references · 100% spacing · 100% tokenization · 100% type
  scale · zero magic occurrences · 53 governed exemptions**. Canonical identity remains **2.3.1** at
  `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`.

## §67. Exact local-profile manager (contract 2.2.55)

`Ajustes · Perfiles` is a governed, interactive library instrument rather than private route markup.
Its visual structure, validation states and focus behavior must propagate from the Kit while local
profile mutations remain product data operations.

- `SettingsPrimitives.tsx` owns `ProfilesInstrument`, `ProfileInstrumentItem` and its callback
  contract for create, switch and rename. It composes the canonical section heading, create form,
  profile rows, active/switch states, rename form and field-error associations, and is publicly
  exported through `visual-kit/components.ts`.
- `App.tsx` supplies registry profiles, the active id and store callbacks only. It MUST NOT define a
  second profiles panel or render `.profile-list`, `.profile-row` or `.profile-rename` directly.
  Product mutations continue to stay local-first; the visual primitive neither owns nor exports
  financial/profile data.
- The catalog recipe **Perfiles locales** points to the dedicated, manually reviewable
  `#lab/kit-settings-profiles` specimen and named consumer `#settings/perfiles`. The specimen renders
  three deterministic rows, one active profile, two switch actions and three rename actions; the
  product renders the same instrument against the current registry.
- Dedicated checks at **1440×932** and **1366×641** require one contained instrument, one direct
  heading, exactly one active row, one rename action per row, switch actions for every inactive row
  and no unintended open form. Existing accessibility checks continue to exercise empty create and
  rename validation, error association and invalid-field focus in the real consumer.
- Current release evidence is **132/132 visual states** across only **1440×932** and **1366×641**,
  plus **92/92 accessibility**, **28/28 behavior**, **13/13 house**, production build, identity
  validation, governed Kit QA and **80 unit tests**. Fresh Mode B census is **79 files · 2,393
  declarations · 1,167 governed geometry references · 100% spacing · 100% tokenization · 100% type
  scale · zero magic occurrences · 53 governed exemptions**. Canonical identity remains **2.3.1** at
  `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`.

## §68. Exact local data-resilience workspace (contract 2.2.56)

`Ajustes · Datos y respaldo` is a complete Kit workspace covering the reversible and destructive
states of local data stewardship. Product code owns parsing and mutation; it does not privately draw
export, restore, error or reset controls.

- `SettingsPrimitives.tsx` owns and publicly exports generic `DataResilienceWorkspace<T>`,
  `BackupInspection<T>` and their callback contract. The workspace composes one backup surface,
  export and file-selection actions, inspected restore confirmation, recoverable import error,
  reset control and `InlineDeleteConfirmation`, preserving safe initial focus and return focus.
- `App.tsx` supplies `readBackupFile`, active-movement count and callbacks for export, restore and
  reset only. It MUST NOT render `.backup-section`, `.backup-actions`, `.backup-error`,
  `.backup-confirm` or `.danger-row` directly. Financial payloads remain local and never enter the
  Visual Kit specimen; the generic instrument receives opaque data through callbacks.
- The catalog recipe **Respaldo y restauración** points to the manually reviewable
  `#lab/kit-settings-data` specimen and named consumer `#settings/datos-respaldo`. The specimen uses
  one deterministic inspected backup with **23 movements** and exposes the safe restore action; the
  real consumer starts neutral and renders the same workspace against validated local files.
- Dedicated checks at **1440×932** and **1366×641** require one workspace, one direct heading, one
  export action, one restore trigger, one JSON file input and one reset trigger with contained
  geometry. Additional scenarios verify restore confirmation, invalid-file alert with named close,
  reset confirmation and safe focus independently.
- Current release evidence is **136/136 visual states** across only **1440×932** and **1366×641**,
  plus **92/92 accessibility**, **28/28 behavior**, **13/13 house**, production build, identity
  validation, governed Kit QA and **80 unit tests**. Fresh Mode B census remains **79 files · 2,393
  declarations · 1,167 governed geometry references · 100% spacing · 100% tokenization · 100% type
  scale · zero magic occurrences · 53 governed exemptions**. Canonical identity remains **2.3.1** at
  `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`.

## §69. Monthly expense-budget hierarchy (contract 2.2.57)

`Gastos · Presupuesto` MUST read as one causal allocation instrument rather than a stack of equal
cards. Its document and visual order are binding: monthly ceiling → category allocation →
subcategory detail. The existing exact-minor-unit calculations, PEN scope and edit callbacks remain
the source of financial truth; this addendum changes composition, not persistence or arithmetic.

- The monthly general budget is the first and dominant surface. It uses the `--text-title` money
  step, exposes assigned, consumed, available and use as exact text, and keeps its edit action in the
  same header rail. The unset state remains compact at the top and MUST NOT stretch to fill the
  available workbench.
- A part-to-whole allocation map immediately follows the general budget. Every non-zero category
  and the unassigned remainder occupy one proportional segment; the exact legend names each segment
  and amount so neither area nor color is the only carrier. An over-allocation state keeps the real
  category total and explicit excess copy rather than clamping the financial meaning.
- Category distribution begins under one named level-two header. Categories are numbered on a
  stable reading axis and own one elevated summary row; their subcategories live in a quieter nested
  region with a visible heading, exact item count and shared inset rail. Subcategory rows use a
  smaller type step, flatter surface and tighter rhythm than their parent category.
- All three levels preserve the same four facts and shared `ProgressTrack`, but hierarchy MUST be
  encoded simultaneously by type, surface, spacing and indentation. The general, category and
  subcategory treatments may not collapse back to one interchangeable card recipe.
- Only the existing spacing, type, radius, color, shadow and motion tokens may be consumed. Dynamic
  segment proportions and semantic category-color variables are data-visualization inputs, not new
  geometry or palette tokens. No dependency, model field, generated artifact or identity change is
  introduced.
- The real consumer and the `ExpenseBudgetPlanner` Visual Kit specimen are the same component. The
  specimen MUST provide a deterministic distributed state; the product MUST additionally prove the
  unset state and an editable subcategory state.
- Runtime gates are **1440×932** and **1366×641**: the monthly surface starts above category detail,
  hierarchy labels and exact money remain legible, the allocation map stays contained, editing does
  not shift controls outside the panel, and the route has no horizontal overflow, clipping or
  runtime errors.

**Builder brief.** Consume existing tokens only; keep the shared primitive responsible for level
rhythm; preserve DOM reading order, names, progress semantics and callbacks; introduce no private
copy of the component in the gallery. Mode B reopens principles 1–10 for this surface after the
implementation and both runtime captures exist.

**Mode B evidence (2026-07-19): PASS.** The 1440×932 and 1366×641 consumer captures contain one
monthly overview, one exact allocation map and one category distribution in strict vertical order,
with identical left/right rails and zero route or component overflow. The demo state renders five
category segments plus its exact six-row legend, five categories, ten subcategories and sixteen
matching `ProgressTrack` instances. Runtime type steps are 22px general/distribution, 17px category
and 15px subcategory; the category-to-child rhythm is 16px while sibling subcategory rows use 8px.
The compact-height distribution begins at y=559, keeping level two visible without displacing the
general budget from the top. The deterministic census reports **80 files · 2,565 declarations ·
1,266 governed geometry references · 100% spacing · 100% tokenization · 100% type scale · zero
magic occurrences · 53 governed exemptions**. Build, **104/104** unit tests, **29/29** behavior
checks, accessibility, Kit QA, **13/13** house checks and the complete **136/136** visual matrix pass;
no generated artifact, token or identity manifest changed for this addendum.

## Governance

- Versioned; the current build targets contract 2.2.57. The §10 verdict remains preserved evidence
  against 2.0.0; §12 is the current Mode B verdict. Future geometry changes reopen the census and
  return any new structural-width finding to Mode A classification before repair.
- Token values ratified by `create-app-identity` + human approval; `tokens.css` regenerated by
  `compile-app-identity`; UI implemented by `build-branded-react-app`. This skill owns the contract
  and its verification (Mode B), never the edits.
