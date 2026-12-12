# Scope lock — local account/profile selection hub

Date: 2026-07-20

## Objective

Add the missing governed hub for choosing the local financial space before
entering FlowTracker, and make it directly reopenable from the active-profile
area of the shell.

## Semantic boundary

- In product copy the hub uses **espacio financiero** so it cannot be confused
  with bank accounts under the `Cuentas` domain.
- It selects the existing local `Profile` registry only. It adds no login,
  cloud account, collaboration, permission, sync, or new persistence model.
- It appears automatically when more than one local profile exists. With one
  profile, the app opens directly and the hub remains available from the rail.
- The hub is selection-only: profiles are presented as large, centered
  choices and it exposes no creation affordance.
- Profile creation lives only in `Ajustes · Perfiles`, through an anchored
  popover backed by `FlowStore.createProfile`. Selection continues through
  `FlowStore.switchProfile`; failed writes retain their current surface and
  expose recoverable feedback.

## Authorized files

- `src/App.tsx`
- `src/components/SettingsPrimitives.tsx`
- `src/components/ShellPrimitives.tsx`
- `src/components/Gallery.tsx`
- `src/styles.css`
- `src/visual-kit/catalog.ts`
- `src/visual-kit/components.ts`
- `scripts/accessibility-smoke.mjs`
- `scripts/behavior-smoke.mjs`
- `scripts/visual-kit-qa.mjs`
- `scripts/visual-qa.mjs`

The frozen `identity.json`, generated artifacts, schema, repository and store
are excluded.

## Risks and stopping rule

Primary risks are boot interception, focus return, accidental confusion with
bank accounts, duplicated creation affordances, popover focus, and silent
persistence failure. Stop only after single-profile entry, multi-profile boot
selection, manual reopen, Adjustments-only creation and failure recovery,
keyboard/focus, dark theme, reduced motion and governed desktop/reflow states
are verified without regressing the existing QA matrix.
