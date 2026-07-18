# Determinism and provenance

## Canonical digest

Compute the input digest from a canonical JSON representation: UTF-8, normalized line endings, stable object-key order, preserved array order, and normalized numeric representation. Exclude no manifest field unless the schema explicitly marks it volatile.

## Stable generation

- Pin generator/template versions.
- Sort filesystem discovery and unordered maps.
- Avoid random ids; derive stable ids from canonical identifiers.
- Keep timestamps, hostnames, and absolute paths outside compared content.
- Normalize SVG metadata, archive entry order, file permissions, and text endings when target tools permit.
- Record environment/tool versions that can affect rendering.
- Fail on network-derived mutable inputs unless pinned by immutable digest and provenance.

## Provenance chain

Maintain this chain for every derivative:

```text
identity.version + identity.manifest_hash + source fields + generator/template version + target parameters
→ artifact path + content digest + validations
```

For third-party inputs also record source, license, version, retrieval date, and immutable digest. Do not embed secrets or authentication details.

## Reproducibility test

1. Create two clean output roots.
2. Run the same target with identical manifest and parameters.
3. Remove only declared volatile metadata from comparison.
4. Compare relative path inventories.
5. Compare normalized contents and digests.
6. Investigate every difference.

Classify results:

- `reproducible`: inventories and normalized digests match.
- `reproducible_with_declared_volatility`: only contract-declared metadata differs.
- `non_reproducible`: any unexplained difference remains.

Do not use `reproducible_with_declared_volatility` to excuse visual, semantic, or binary-content drift.
