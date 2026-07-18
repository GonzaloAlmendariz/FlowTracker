# Platform targets

Load only the sections needed for declared outputs.

## Web and React tokens

Generate semantic CSS custom properties plus typed mappings when requested. Preserve cascade intent, color-space notation, font fallbacks, motion units, and responsive rules. Emit no component CSS that invents relationships absent from `architecture.component_recipes`.

Validate CSS syntax, duplicate names, unresolved references, contrast-critical pairs declared in `verification`, and typed/runtime parity.

## Native platform assets

Generate platform-required app icon, splash, installer, and package variants from canonical brand geometry and declared safe areas. Keep the canonical vector source separate from raster/package derivatives. Respect platform masks and transparency requirements.

Validate dimensions, scale factors, alpha behavior, color profile, package naming, and manifest references. Treat platform conventions as adaptations, not identity redesign.

## Brand assets

Generate declared logo lockups, monochrome/reversed variants, responsive marks, and export formats from one canonical geometry description. Preserve view boxes and safe-area metadata. Do not synthesize unapproved lockups.

Validate SVG structure, ids, external references, text conversion policy, raster dimensions, and visual parity at minimum sizes.

## Documentation

Generate reference tables, usage examples, provenance, and do/don't rules from the manifest. Clearly distinguish canonical rules from illustrative examples. Link each generated section to its source field or stable id.

Validate anchors, asset references, token values, target inventories, `identity.version`, and `identity.manifest_hash`. Documentation must not describe exceptions as unresolved after governance closes them.

## Design-tool exchange

Export variables, styles, or component metadata only through a declared exchange format. Preserve semantic hierarchy and modes. Record lossy mappings and unsupported features; never promote a design-tool copy to source of truth.

## Office, email, and other adapters

Compile only declared, testable subsets. Map typography fallbacks, color limitations, and layout constraints explicitly. Report approximations as target exceptions with acceptance criteria.
