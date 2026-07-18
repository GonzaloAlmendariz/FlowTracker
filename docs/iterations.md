# Fifteen-iteration evidence ledger

Identity: `1.0.0`  
Manifest hash: `sha256:8b56568e0516901bf221d9a1f6aa184c622d9285cc6f450f1c3a26f082653100`  
Runtime build: `local-vite-1.0.0`  
Final evidence root: `.identity-build/qa-release/`

Each iteration targeted one contract instead of applying a general polish pass. Baseline and final screenshots were captured from the real Vite runtime with Playwright.

## 01 — Shell and flow signature

- Invariant: one memorable cash-flow signature; decoration must not cross content.
- Evidence: `01-shell-signature.png`, 1440×1000, overview/default.
- Baseline finding: the descending line remained visible behind the balance numerals and comparison copy.
- Correction: the content block now owns an opaque-to-transparent olive protection field and action controls use an opaque field surface.
- Recheck: no line crosses copy, controls, labels, or focus regions; the asymmetric arrows remain recognizable. Passed.

## 02 — Logo and icon system

- Invariant: the original Catch mark must read at navigation size and icons must use a coherent professional line system.
- Evidence: `02-logo-icons.png`, 1440×1000, focused brand lockup; generated `flow-catcher-mark.svg` and `flow-catcher-lockup.svg`.
- Observation: rising olive and falling coral paths remain distinct around the central catch point at 29–35px; Lucide-compatible category/navigation icons render at 1.75px without emoji or mixed fill styles.
- Recheck: focus remains visible around the lockup and mark geometry remains legible in the compact header. Passed.

## 03 — Type and numeric hierarchy

- Invariant: typewriter character must feel professional and dense numeric content must remain scannable.
- Evidence: `03-type-numeric-hierarchy.png`, 1024×768, overview/default.
- Observation: monospaced display hierarchy, tabular numerals, small ledger labels, and sans-serif body text retain clear roles; 4-up metrics remain aligned before the declared compact transition.
- Recheck: no clipping, overlap, runtime error, or page-level horizontal overflow. Passed.

## 04 — Movement form and recoverable error

- Invariant: adding an expense or income requires complete validation, clear recovery, and complete focus behavior.
- Evidence: `04-movement-error-state.png`, 1440×1000, expense dialog/error; `qa:a11y` dialog checks; `qa:behavior` success checks.
- Observation: submit with missing data creates a field-specific alert while preserving values; category and fixed/flexible selections use icon, text, outline, and check mark.
- Recheck: initial focus enters description, Escape closes and returns focus, successful save produces a non-blocking status and the new row persists locally. Passed.

## 05 — Plan and category personalization

- Invariant: fixed/flexible structure, budgets, and category personalization must work without breaking icon governance.
- Evidence: `05-plan-personalization.png`, 1440×1000, plan with new-category form; behavior smoke `category-personalization`.
- Observation: category rows expose used/planned values and progress; the inline creation form preserves the ledger hierarchy.
- Recheck: creating “Mascotas” with a monthly plan adds a governed vector icon row. Passed.

## 06 — Reports and chart equivalence

- Invariant: charts must preserve direction and proportion while critical values remain available without color or pointer precision.
- Evidence: `06-reports-charts.png`, 1440×1000, reports/default; accessibility smoke `chart-equivalents`.
- Observation: income uses a solid line plus circular points/up label; outflow uses a dashed line plus square points/down label. The donut has labeled amount/percentage legend and center total.
- Recheck: two named chart images and a hidden trend data table are present; summary copy states income, outflow, and margin. Passed.

## 07 — Compact desktop reflow

- Invariant: medium windows preserve the primary task and transform analysis structurally rather than shrinking everything.
- Evidence: `07-responsive-compact.png`, 1024×768, transactions/default.
- Observation: shell and command row remain stable; transaction register stays dense and readable; analytical overview rail moves below the primary column.
- Recheck: width is exactly 1024px with no horizontal overflow or runtime errors. Passed.

## 08 — Mobile reflow

- Invariant: 390px touch layout must keep balance, add action, current route, and movement data reachable.
- Evidence: `08-responsive-mobile.png`, 390×844, overview/default.
- Baseline evidence issue: full-page capture visually repeated fixed navigation outside the real viewport; this was a screenshot-method artifact, not runtime layout.
- Correction: final evidence uses viewport captures; mobile gets a compact mark header, bottom navigation, 51px Add target, horizontal metric rail, and list-form transactions.
- Recheck: document and viewport widths both equal 390px; no overlap or page-level horizontal overflow. Passed.

## 09 — Mobile dialog, focus, and reduced motion

- Invariant: the dialog becomes a usable bottom sheet, manages focus, and removes spatial animation for reduced-motion users.
- Evidence: `09-mobile-dialog-focus.png`, 390×844, expense dialog/reduced motion; accessibility smoke `dialog-initial-focus`, `dialog-focus-return`, and `reduced-motion`.
- Observation: the sheet scrolls independently, key inputs and category grid fit the viewport, and selected state remains non-color-reliant.
- Recheck: animation duration is 1ms under reduced motion; focus enters, traps, dismisses with Escape, and returns to the opener. Passed.

## 10 — Empty/loading/error semantics and contrast

- Invariant: non-happy states must remain truthful, useful, and accessible; critical text pairs must meet AA.
- Evidence: `10a-state-empty.png`, `10b-state-error.png`, `10c-state-loading.png`; accessibility smoke `critical-contrast`.
- Baseline findings: empty-first-use still claimed June comparison and “2 fuentes”; cream on the initial outflow coral measured 4.15:1.
- Corrections: empty copy now removes comparisons, describes the first action, and replaces the insight with onboarding guidance. The canonical outflow token changed from `#B65F49` to `#AD533F`, identity advanced to `0.9.1`, and every derivative was recompiled.
- Recheck: critical ratios are ink/canvas 12.92, muted/canvas 4.86, paper/olive 6.25, paper/outflow 4.80, and danger/paper 5.78. Empty, error, loading, offline, zero, and over-plan fixtures preserve the same architecture. Passed.

## 11 — Durable personalization and preferences

- Invariant: browser-local product state must survive a full reload, including user-created categories and experience preferences.
- Evidence: behavior smoke `category-persistence`, `preference-persistence`, and `reset-local-data`.
- Baseline finding: transactions persisted, but custom categories lived only in React memory; motion and density applied only while Settings remained mounted.
- Corrections: custom category data is serialized without icon functions and rehydrated through the governed `Shapes` icon; preferences are owned by the application shell, stored independently, and applied across every route. Reset now clears custom categories and restores both preferences alongside the 10-row transaction fixture.
- Recheck: “Mascotas” with a S/260 plan survives reload; motion `off` and density `compact` survive reload; reset returns to zero custom categories, motion `on`, density `comfortable`, and 10 demonstration movements. Passed.

## 12 — Complete category customization

- Invariant: predetermined and user-created categories must be editable without losing governed iconography; destructive removal must be deliberate and safe.
- Evidence: `05b-category-editor.png`, 1440×1000, plan/category editor; behavior smoke `custom-category-edit`, `default-category-override`, and `custom-category-removal`.
- Observation: each row exposes a named edit command; the inline editor changes name and monthly plan while preserving the category icon. Only custom categories expose removal, and a custom category referenced by movements cannot be removed.
- Recheck: “Mascotas” becomes “Mascotas y cuidado” with a S/320 plan across reload; predetermined “Vivienda” becomes “Hogar” with a S/2,000 plan across reload; an unused custom category is removed only after explicit confirmation. Passed.

## 13 — Canonical 320% text reflow

- Invariant: no essential task may require horizontal page scrolling at the manifest's declared 320% text zoom.
- Evidence: `13-text-reflow-320.png`, 1440×1000, overview at a computed 51.2px root size; accessibility smoke `text-zoom-320` across all five routes; preserved failure evidence in `audit-round-3.md`.
- Baseline finding: the previous smoke check exercised only 200%. At the required 320%, min-content pressure expanded the analytical rail and document to 1585px against a 1440px viewport.
- Corrections: the shell detects true large-text mode without capping user scaling, converts the rail and every major content grid into vertical reflow, removes fixed-column pressure, wraps controls and ledger rows, and retains the full navigation and primary Add command.
- Recheck: Overview, Movements, Plan, Reports, and Settings each report a 51.2px root, 1440px document/viewport width, visible main content, visible Add command, and active high-text mode. Passed.

## 14 — Correctable movement ledger

- Invariant: a locally persisted finance register must let the user correct or remove an erroneous movement without resetting the entire product state.
- Evidence: `14a-movement-editor.png` and `14b-movement-delete-confirmation.png`, 1440×1000; behavior smoke `movement-edit-prefill`, `movement-edit-persistence`, `movement-delete-safeguard`, `movement-delete-cancel`, and `movement-delete-persistence`; accessibility smoke edit/delete focus checks.
- Baseline finding: movements supported creation, filtering, and persistence but exposed no correction or removal path.
- Corrections: row actions use governed Lucide pencil/trash icons; the existing modal recipe now supports prefilled edit mode for income and expense; updates replace the original id without duplication; removal uses an inline two-step safeguard that initially focuses “Conservar”. Cancel returns focus to the originating delete control, while confirmed removal returns focus to register search and recalculates every derived view.
- Recheck: description, amount, fixed/flexible behavior, and category persist after editing; cancel preserves the row; confirm removes it from both runtime and local storage; build, full behavior suite, focus checks, visual evidence, and responsive overflow checks pass. Passed.

## 15 — Portable, validated local backup

- Invariant: a browser-local finance product must let the owner preserve and recover the complete product state without requiring cloud scope or silently accepting malformed data.
- Evidence: `15a-local-backup-settings.png`, `15b-backup-restore-confirmation.png`, and `15c-backup-import-error.png`; behavior smoke `backup-export`, `backup-restore-safeguard`, `backup-restore-cancel`, `backup-restore-persistence`, and `backup-import-error`; accessibility smoke backup confirmation/error checks.
- Baseline finding: movements and preferences persisted locally, but there was no portable recovery path before reset, browser cleanup, or device migration.
- Corrections: Settings exports a schema-versioned JSON document carrying identity provenance, movements, category overrides, and preferences; import is capped at 1 MB, validates every record and governed category id, rejects duplicates and malformed values, and never imports arbitrary icon/color rules. A valid file is summarized before replacement with “Conservar datos actuales” focused first; cancel returns focus to the import trigger. Invalid JSON produces a named recoverable alert.
- Recheck: the exported file restores the edited housing plan plus motion/density preferences after an integral reset; cancel preserves current state; malformed JSON leaves state untouched; desktop confirmation and compact error layouts show no runtime error or page overflow. Passed.

## Final matrix result

All 19 final observations representing fifteen elaborated iterations report:

- zero runtime console/page errors;
- zero page-level horizontal overflow at 1440×1000, 1024×768, and 390×844;
- expected main route and state rendered;
- identity `1.0.0` and the frozen manifest hash attached to each evidence record;
- production build, 26 behavioral checks, 16 accessibility checks including backup recovery, edit/delete focus recovery, and five-route 320% reflow, visual QA, and deterministic double compilation passed.
