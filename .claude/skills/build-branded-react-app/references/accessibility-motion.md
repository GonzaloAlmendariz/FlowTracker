# Accessibility and motion

## Accessibility baseline

- Use native elements and landmarks before ARIA.
- Preserve logical reading, focus, and tab order across responsive layouts and overlays.
- Provide programmatic names, descriptions, errors, and status announcements.
- Keep focus visible and unobscured.
- Meet the contrast requirements declared in `verification`; test actual computed pairs and states.
- Support text zoom/reflow and avoid essential meaning encoded by color alone.
- Provide keyboard equivalents for pointer, drag, hover, and gesture behavior.
- Preserve target size and spacing appropriate to the declared platforms.
- Label charts and provide equivalent summaries or tables for critical data.

## Motion contract

Use motion to explain origin, destination, hierarchy, continuity, causality, or completion. Map every animation to a `systems.motion` recipe. Avoid ornamental motion with no product purpose.

For each motion define trigger, affected properties, duration, easing, spatial origin, interruption behavior, and reduced-motion alternative. Prefer compositor-friendly properties when they preserve the intended behavior. Never animate in a way that blocks input or hides essential state.

## Reduced motion

Honor platform/user preference without requiring a reload. Replace large translation, parallax, zoom, repeated ambient movement, or spatial disorientation with instant state changes, opacity, or minimal transforms as declared. Preserve information and feedback rather than disabling all transitions blindly.

## Overlay and focus behavior

For dialogs, drawers, popovers, and menus:

- move focus intentionally on open;
- constrain or manage focus according to modality;
- support Escape and documented dismissal behavior;
- return focus to the logical origin;
- prevent background interaction only when modal;
- preserve scroll and responsive geometry;
- ensure animation does not delay accessibility state changes.
