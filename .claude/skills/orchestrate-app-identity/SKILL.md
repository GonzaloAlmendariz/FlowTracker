---
name: orchestrate-app-identity
description: Orchestrate a multi-phase app-identity program across research, identity creation, deterministic compilation, React implementation, and independent audit. Use when a request spans at least two App Identity OS phases, needs coordinated lanes or human approval gates, or asks for an end-to-end identity-to-product workflow. Do not use for a single creation, compilation, React implementation, or audit phase.
disable-model-invocation: true
---

# Orchestrate App Identity

Coordinate the App Identity OS without absorbing the responsibilities of its specialist skills. Preserve one canonical `identity.json`, explicit approvals, and evidence-backed handoffs.

## Route the request

1. Read [references/routing.md](references/routing.md). For the wave-production method that phases delegate work with (recon → creative freeze → parallel fragment writers → deterministic assembly → adversarial audit; gap-audit build waves; embedded-browser QA traps), read [references/production-playbook.md](references/production-playbook.md).
2. Classify requested phases and confirm that at least two are in scope.
3. Identify the product root, canonical manifest path, target platforms, runtime constraints, existing evidence, and requested deliverables.
4. Record assumptions only when reversible. Stop for a human decision when identity direction or product scope would materially change.
5. Build a phase plan with outputs, owners, dependencies, gates, validations, and a stopping rule.

Route each phase exclusively:

- Invoke `create-app-identity` to produce or evolve an approved `identity.json`.
- Invoke `compile-app-identity` to generate deterministic derivatives from an approved manifest.
- Invoke `build-branded-react-app` to implement or revise a React application governed by the manifest.
- Invoke `audit-app-identity` after implementation, or whenever an independent read-only verdict is required.

These skills are manual-only in this repository. If you cannot invoke one, open `.claude/skills/<name>/SKILL.md` and follow it.

Never ask a downstream phase to silently repair an upstream contract. Reopen the controlling phase and record the decision.

## Freeze the program contract

Before writes or delegation, read and instantiate [references/orchestration-contract.md](references/orchestration-contract.md). Include:

- requested outcome and excluded work;
- canonical inputs and sources of truth;
- exact owned paths for every writer;
- required human gates: brief approval, territory selection, identity freeze;
- validation commands and evidence locations;
- external side effects reserved to the lead;
- stopping rule and escalation path.

Keep one lead accountable for shared contracts, integration, user decisions, and the final audit. Parallelize only independent, non-overlapping work. Do not delegate undefined contracts, shared manifest edits, credentials, destructive actions, or publication.

## Execute phase gates

### 1. Brief gate

Require an explicit brief baseline before creative production. Capture product, audience, jobs, context, constraints, accessibility, platforms, differentiation, prohibited directions, and success criteria. Mark missing facts and confidence; do not disguise assumptions as evidence.

### 2. Territory gate

Require genuinely distinct creative territories with the same evaluation rubric. Present trade-offs and trace each proposal to the brief. Obtain a human selection or an explicit instruction to hybridize before system definition.

### 3. Freeze gate

Require a schema-valid `identity.json`, resolved blocking decisions, provenance for canonical rules, and recorded approval. Freeze `identity.version` and `identity.manifest_hash` before compilation and implementation.

### 4. Compilation gate

Require deterministic outputs, a generation manifest, input digest, generator version, and no unexplained manual edits in generated files.

### 5. Implementation gate

Require representative routes and component states, accessibility checks, reduced-motion behavior, responsive evidence, and runtime visual QA.

### 6. Audit gate

Run `audit-app-identity` independently and preserve its verdict. Treat `FAIL` and `UNVERIFIABLE` as incomplete. Accept `PASS_WITH_EXCEPTIONS` only when every exception has an owner, rationale, scope, and review condition.

## Control iteration

Run one focused iteration per failing contract:

1. State the failed invariant and controlling source.
2. Route the correction to the owning phase.
3. Change only the affected contract or implementation surface.
4. Re-run the narrow check, then the phase gate.
5. Append evidence and decide whether the stopping rule is met.

Do not optimize for visual novelty at the expense of product meaning, accessibility, platform fit, or maintainability. Do not make any reference product the default aesthetic.

## Complete the program

Report:

- phase status and approved decisions;
- canonical manifest path, `identity.version`, and `identity.manifest_hash`;
- generated artifact inventory;
- implementation surfaces and runtime evidence;
- final audit verdict and exception register;
- commands executed, results, remaining risks, and intentionally excluded work.

Stop only when every in-scope phase has its required evidence and the audit verdict permits completion.
