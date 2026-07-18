# Phase routing

Use this matrix before planning work. Select the narrowest owning skill for each deliverable.

| User intent or current state | Owning skill | Required input | Terminal output |
| --- | --- | --- | --- |
| Define an identity from a brief | `create-app-identity` | Approved brief | Approved `identity.json` |
| Reconcile a partial or inherited identity | `create-app-identity` | Existing evidence and decision authority | Approved evolved/reconstructed `identity.json` |
| Produce tokens, assets, docs, or platform bundles | `compile-app-identity` | Approved, schema-valid `identity.json` | Reproducible generated artifacts |
| Build or restyle a React product | `build-branded-react-app` | Approved `identity.json`; compiled outputs when available | Working React surfaces plus QA evidence |
| Assess identity quality or drift | `audit-app-identity` | Manifest, artifacts, code, runtime evidence | Read-only verdict and findings |

## Use orchestration only for a program

Use `orchestrate-app-identity` when two or more rows are in scope, when phase ordering matters, or when multiple owners require explicit handoffs. For one row, invoke its owning skill directly.

## Resolve ambiguous requests

- Treat “create the brand and build the app” as create → compile → build → audit.
- Treat “make this app feel coherent” as audit first only when diagnosis is requested; use create/evolve → compile → build → audit when change is explicitly requested.
- Treat “export the approved identity” as compile only.
- Treat “review the implementation” as audit only.
- Treat “fix audit findings” as a new routed change request; the auditor remains read-only.
- Treat “copy this reference” as evidence gathering, never as permission to clone protected or irrelevant aesthetics.

## Enforce phase ownership

- Only creation may choose identity strategy or canonical visual rules.
- Only compilation may declare generated derivatives reproducible.
- Only React implementation may alter application UI code.
- Only audit may issue the formal identity verdict.
- Only the lead may approve cross-phase contract changes, external effects, or exception acceptance.

If a phase lacks its required input, return to the upstream owner. Never fabricate approval, provenance, runtime evidence, `identity.version`, or `identity.manifest_hash`.
