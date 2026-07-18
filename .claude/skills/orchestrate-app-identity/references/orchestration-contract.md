# Orchestration contract

Instantiate this contract before multi-phase execution or delegation.

```text
PROGRAM
Outcome:
Product root:
Canonical identity manifest:
Target platforms:
In-scope phases:
Excluded work:
Main risks:

SOURCES OF TRUTH
Product brief:
Identity schema:
Existing evidence:
Decision authority:

HUMAN GATES
Brief approval owner and evidence:
Territory selection owner and evidence:
Identity freeze owner, identity.version, identity.manifest_hash, and evidence:

LANES
Lane / owner:
Objective:
can_edit:
Exact owned paths:
Excluded paths:
Required inputs:
Required output:
Validation:
Stopping rule:

INTEGRATION
Dependency order:
Shared files owned by lead:
External side effects reserved to lead:
Final audit command or procedure:
Program stopping rule:
```

## Delegation rules

Give every worker the complete lane block plus the immutable sources of truth. Permit no more than one writer per path. Keep shared manifests, schemas, lockfiles, and cross-platform indexes under one owner. Ask workers to return status, changed paths, evidence, risks, and follow-ups.

Parallelize research, independent platform targets, component families, or read-only reviews only when their contracts do not overlap. Serialize identity decisions, schema migrations, manifest freeze, integration, and final audit.

## Gate evidence

Accept a gate only with durable evidence:

- Brief: approved version, decision owner, date, and unresolved assumptions.
- Territory: evaluated alternatives, selected direction, rejected trade-offs, and decision owner.
- Freeze: schema validation result, `identity.version`, `identity.manifest_hash`, approvals, and exception register.
- Compilation: input/output digests, generation manifest, deterministic rerun result, and artifact inventory.
- Implementation: code checks, accessibility evidence, representative screenshots or recordings, viewport/state matrix, and runtime observations.
- Audit: complete scope, finding identifiers, severity, evidence locations, and one formal verdict.

Do not accept a prose assertion, an unreviewed screenshot, or a passing narrow test as proof of a broader gate.
