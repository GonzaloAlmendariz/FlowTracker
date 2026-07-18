# Component state contract

Specify and verify applicable states for every interactive or data-bearing component.

## Interaction states

- `rest`: default affordance and hierarchy.
- `hover`: pointer-only enhancement; never the sole carrier of meaning.
- `focus_visible`: keyboard-visible focus with sufficient contrast and geometry.
- `active`: press/drag/in-progress physical feedback.
- `selected` or `current`: persistent semantic state distinct from hover.
- `disabled`: unavailable state with reason discoverable when needed.

## Async and data states

- `loading_initial`: preserve context and prevent false emptiness.
- `loading_incremental`: retain existing content and announce progress appropriately.
- `empty_first_use`: explain purpose and next action.
- `empty_filtered`: preserve filters and offer recovery.
- `success`: confirm result without blocking the next task.
- `warning`: communicate risk and available action.
- `error_recoverable`: identify what failed and how to retry or correct it.
- `error_terminal`: preserve useful context and provide escalation/export when applicable.
- `offline` or `stale`: distinguish unavailable network from invalid data.

## Content states

Test short, long, localized, missing, multiline, numeric, destructive, and permission-limited content. For data displays test zero, negative, extreme, sparse, dense, unknown, and special values.

## State evidence

For each component family record:

- recipe id and implementation path;
- supported variants and sizes;
- applicable states and how to reach them;
- keyboard and assistive-technology behavior;
- viewport/content fixtures;
- automated checks and runtime evidence;
- declared exceptions.

Do not claim a component complete from a static gallery that cannot exercise its behavior.
