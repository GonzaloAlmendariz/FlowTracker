# Evidence and verdicts

## Evidence strength

Prefer direct, current, reproducible evidence:

1. Runtime observation at a named route, fixture, viewport, and state.
2. Source or generated artifact tied to the inspected build.
3. Passing/failing check whose assertions cover the named requirement.
4. Canonical manifest field, decision, provenance record, or accepted exception.
5. Documentation or stakeholder statement, used only within its authority.

A screenshot proves only visible state at its captured conditions. A unit test proves only its assertions. A search with no match does not prove runtime absence when values may be generated or transformed.

## Coverage matrix

Record one row per requirement:

```text
requirement_id | controlling_source | scope | evidence | coverage | finding_ids | notes
```

Use these coverage values:

- `proven`: direct evidence covers the required scope.
- `contradicted`: direct evidence demonstrates violation.
- `incomplete`: only part of the required scope is implemented or inspected.
- `weak`: evidence is indirect, stale, or not sufficiently scoped.
- `missing`: required evidence is absent.
- `not_applicable`: requirement is demonstrably outside scope.

## Verdict algorithm

Issue `FAIL` when any blocking finding exists, or when major findings defeat the requested gate. Issue `UNVERIFIABLE` when required scope contains `missing`, `weak`, or materially `incomplete` evidence and no proven failure already determines `FAIL`.

Issue `PASS_WITH_EXCEPTIONS` only when all non-excepted requirements are `proven` and each exception:

- already exists in `governance.exceptions` or is explicitly accepted by the authorized owner;
- has bounded scope and rationale;
- names an owner and review/expiry condition;
- does not conceal a blocking accessibility, safety, legal, or provenance failure.

Issue `PASS` only when every in-scope requirement is `proven`, no blocking/major finding remains, and no exception is needed for the gate.

## Independence rule

Report recommended owner and repair direction, but do not edit files, regenerate outputs, accept exceptions, or change the manifest during the audit. If the user later requests fixes, start a separate task and preserve the original audit as baseline evidence.
