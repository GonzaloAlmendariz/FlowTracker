# FlowTracker — agent entry point (Codex)

FlowTracker is a **local-first personal-finance web app** (React 19 + Vite + TypeScript,
`es-PE` / PEN). Full project context, current state, and house rules live in
[`CLAUDE.md`](CLAUDE.md) — read it first. The v2 revamp is governed by
`docs/program-contract-v2.md`, `docs/product-brief-v2.md`, `docs/territories-v2.md`, and
`docs/adr/`.

## Skills

App-relevant skills are vendored in **`.claude/skills/<name>/SKILL.md`** and are
self-contained (validator + schema in `.claude/scripts/` and `.claude/schema/`). Codex also
has these installed globally in `~/.codex/skills/`. Before starting a task of the matching
kind, open and follow the relevant `SKILL.md`:

| Skill | Use it when |
| --- | --- |
| `orchestrate-app-identity` | Coordinating a multi-phase identity program (≥2 of create/compile/build/audit). |
| `create-app-identity` | Create/evolve the canonical `identity.json` — brief, territories, freeze. |
| `compile-app-identity` | Compile an approved `identity.json` → tokens, brand SVGs, docs, provenance. |
| `build-branded-react-app` | Implement or restyle the React app under the frozen identity. |
| `audit-app-identity` | Independent, read-only audit of identity vs. artifacts, code, runtime. |
| `frontend-design` | Producing distinctive, production-grade frontend/UI. |
| `emil-design-eng` | UI polish, component design, animation/interaction craft. |
| `visual-ui-inspector` | Browser-based visual QA of the rendered UI. |
| `govern-visual-harmony` | Govern the composition-geometry layer across both builders. Mode A **directs** the Harmony Contract + token directives (`create-app-identity` encodes) + implementation brief (`build-branded-react-app` implements): grid, spacing scale, alignment, proximity, repetition, Gestalt, balance, hierarchy, tokens, Swiss style. Mode B **audits** conformance → verdict. Directs via binding contract; edits no file itself. |

Do **not** use unrelated skills here (Prosecnur, flonat/LaTeX, surveys, Loops email, AI-Q):
they belong to other products/domains.

## Validate the identity manifest

```bash
cd .claude/skills/create-app-identity
node ../../scripts/validate-identity.mjs "$(git rev-parse --show-toplevel)/identity.json"
```

## Guardrails

- Respect App Identity OS phase boundaries (see `CLAUDE.md`).
- Data stores semantic keys (`colorRole`/`iconKey`), never raw hex.
- No new runtime dependencies without cause; the design system is dependency-free CSS/JS.
- Privacy-first: no plaintext financial data leaves the device by default; sync is E2E-encrypted.
- Preserve unrelated user changes; make one focused change per iteration; validate before finishing.
