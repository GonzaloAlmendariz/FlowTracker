# Artifact contract

Define one record per compiler run and one entry per output artifact.

## Run record

Record:

- contract version and generator name/version;
- canonical manifest path, `schema_version`, identity id/version/status, and `identity.manifest_hash`;
- selected target ids and platform parameters;
- invocation and relevant runtime/tool versions;
- start/end times as metadata excluded from reproducibility comparison;
- normalized output-root policy;
- overall result and exception identifiers.

## Artifact entry

Record:

- stable artifact id and target id;
- project-relative path;
- media type or format;
- source field identifiers;
- transformation or template version;
- generated/manual ownership;
- content digest and byte size;
- validation results;
- dependencies and license/provenance identifiers when applicable.

Keep machine-local absolute paths, credentials, and session identifiers out of persisted records.

## Ownership boundary

Choose one policy per output:

- `generated`: replace the entire file on every run.
- `generated_region`: replace only explicitly delimited regions.
- `manual_template`: copy once, then treat as human-owned; never claim later determinism.

Prefer fully generated outputs. Fail when an existing file contains unexplained edits inside a generated boundary. Never overwrite an unowned file without explicit migration authority.

## Target acceptance

Accept a target only when:

1. Input validation passes.
2. Every declared artifact exists and parses.
3. Cross-references resolve.
4. Target-specific checks pass.
5. The artifact inventory contains no undeclared file.
6. A clean rerun produces the same normalized digests.

Output a failure record for attempted targets that do not pass; do not leave them looking current.
