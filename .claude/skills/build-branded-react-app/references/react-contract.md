# React implementation contract

## Respect the host

Inspect before choosing patterns:

- React and router versions;
- build tool and runtime boundary;
- server/client rendering model;
- styling and token strategy;
- component library and accessibility primitives;
- state, data fetching, forms, validation, localization, testing, and visual-preview conventions;
- repository instructions and active user changes.

Extend established patterns unless the request explicitly includes architecture migration. Do not replace dependencies solely to fit a preferred stack.

## Map the manifest

| Manifest area | React responsibility |
| --- | --- |
| `foundations` | Consume compiled semantic tokens and responsive rules |
| `systems.brand` | Render approved marks and brand moments |
| `systems.iconography` | Use semantic icon mapping and declared sizes/strokes |
| `systems.imagery` | Enforce treatment, crop, loading, and attribution rules |
| `systems.data_visualization` | Preserve semantic series/status separation and accessible alternatives |
| `systems.motion` | Implement functional timing, easing, origin, and reduced alternatives |
| `systems.voice` | Apply labels, feedback, errors, and tone |
| `architecture.navigation` | Preserve hierarchy, orientation, and wayfinding behavior |
| `architecture.layouts` | Implement shell, regions, density, and responsive reflow |
| `architecture.surfaces` | Apply material, boundary, elevation, and grouping rules |
| `architecture.component_recipes` | Implement anatomy, variants, states, and composition |
| `platforms` | Adapt interaction and chrome without changing shared meaning |

Do not import the complete manifest into every component. Expose typed, semantic adapters close to the design-system boundary.

## Component boundaries

- Keep tokens primitive and recipes semantic.
- Keep product/domain components separate from reusable UI primitives.
- Prefer composition to large variant matrices.
- Keep visual state derived from semantic props, not arbitrary class strings.
- Preserve DOM semantics before adding ARIA.
- Use stable ids and labels for form/control relationships.
- Avoid hidden global styles and feature-local raw identity values.

## Responsive behavior

Implement declared layout transitions as structural changes, not proportional shrinking. Define what reflows, wraps, collapses, overlays, scrolls, truncates, or becomes progressive disclosure. Preserve primary action and context at constrained sizes.

For desktop or Electron products, test realistic window bounds and resizable intermediate widths, not only phone breakpoints.

## Error and loading boundaries

Keep loading, empty, failure, offline, permission, and recovery states within the same information architecture. Avoid generic spinners or messages when the identity contract defines product-specific feedback.
