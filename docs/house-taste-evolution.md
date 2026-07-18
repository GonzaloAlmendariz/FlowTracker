# Flow Catcher 1.1 — macOS-like house-taste evolution

Identity state: `approved` preview  
Identity version: `1.1.0`  
Manifest hash: `sha256:7dc104fa814e7f4221fa3b21ea3804e21a384a7cf4e8b762c16c8ab2ce3ac9cf`  
Runtime build: `local-vite-1.1.0-preview`  
House evidence root: `.identity-build/qa-house-preview/`

This addendum records the governed evolution requested on July 16, 2026. It does not supersede the fifteen original product iterations; it adds seven house-taste checks across the representative runtime. Release compilation and the independent audit remain gated on explicit human approval of the evolved freeze.

## Preserved identity

- Olive, cream, citron, and coral retain their original financial and brand meanings.
- The Catch mark and its rising/falling directional geometry remain canonical.
- The five-route finance information architecture, movement workflows, planning, reports, local persistence, backup/restore, responsive behavior, and product voice remain intact.
- Dense numbers retain a controlled monospaced data role; interface and reading text move to a native system stack.

## Adopted house patterns

1. `command-bar`: a three-zone material toolbar for period context, temporal navigation, and primary commands.
2. `period-pillbar`: a compact centered month control with current, disabled, hover, pressed, focus, and expanded states.
3. `master-switch`: 44×24 switches with a 20px knob and explicit on/off geometry.
4. `kpi-band`: four solid cream KPI tiles inside a quiet containing band, with 21px/900 tabular values.
5. `two-layer-iconography`: semantic aliases over a single governed Lucide-compatible implementation at 1.5px stroke.
6. `page-frame-motion`: separate body/header/toolbar timing with a reduced-motion equivalent.

The third-level icon-compressed sidebar is not applicable because Flow Catcher has only one navigation level. Field provenance is not applicable because the finance fields are local user records rather than inherited mode or preset values.

## Material and hierarchy rules

- Material is restricted to navigation and command chrome: the 240px rail, top command bar, period control, and compact bottom navigation.
- Financial cards, tables, charts, forms, and KPI tiles remain solid cream or mist surfaces for legibility.
- Shadows use cold olive/slate optical depth; corner radii distinguish controls, cards, panels, and overlays.
- The desktop rail has a 240px effective footprint: 12px outer inset, 216px material surface, and a 12px inner gutter before content.
- The responsive shell preserves full navigation at large text and uses the compact header/bottom navigation at 390px.

## Verification

The established application suites remain green:

- production build: passed;
- behavioral smoke: 26/26;
- accessibility smoke: 16/16, including keyboard focus recovery, chart equivalents, 320% text reflow, touch target size, AA critical contrast, and reduced motion;
- visual QA: 19/19 observations, zero runtime errors and zero page-level horizontal overflow.

The dedicated house QA passed seven representative iterations:

| Check | Route / viewport | Governed evidence |
| --- | --- | --- |
| 01 | Overview / 1440×1000 | Material command bar, exact 240px rail footprint, 34px period pill, KPI typography, solid data surfaces, 1.5px icon stroke |
| 02 | Overview / 1366×900 | Stable desktop shell, one visible primary Add command, no overflow |
| 03 | Movements / 1280×800 | Dense register and row actions remain readable, no overflow |
| 04 | Reports / 1024×768 | Charts and command chrome preserve the compact desktop hierarchy |
| 05 | Overview / 390×844 | 48×48 primary target, compact bottom navigation, no horizontal overflow |
| 06 | Settings / 1440×1000 | 44×24 switch geometry and correct 22px/2px knob positions |
| 07 | Overview / 1440×1000, reduced motion | PageFrame animation resolves to 1ms with no runtime error |

The machine-readable result is `.identity-build/qa-house-preview/house-qa-report.json`. This is preview evidence, not the release audit record.

## Gate status

`decision-macos-house-selected` is approved. `decision-macos-house-freeze` remains proposed until the product owner reviews the evolved runtime and explicitly approves freezing identity `1.1.0`. Once approved, the pipeline must recompute the frozen manifest hash, compile twice from clean roots, rerun every suite against the frozen build, promote release evidence, and perform the independent read-only identity audit.
