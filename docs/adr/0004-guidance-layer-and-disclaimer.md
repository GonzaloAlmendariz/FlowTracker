# ADR-0004 — Financial guidance layer (factual, not advice) + disclaimer

- Status: proposed (2026-07-18)
- Owner: lead agent; user approves scope (decision to enable "consejo", 2026-07-18)
- Relates to: [ADR-0003](0003-data-architecture-v3-unified-ledger.md) (the selectors this layer
  reads). Registered as a scope amendment in `docs/program-contract-v2.md` and
  `docs/product-brief-v2.md`.

## Context

The brief and program contract exclude **financial advice** (`product-brief-v2.md:66`,
`program-contract-v2.md:26`, `identity.json:32`). The user decided (2026-07-18) to enable a
**guidance layer** — budget and cash-flow help based on *their own* numbers (how much to save,
utilization, spending pace, debt-payoff order). This ADR draws the boundary so guidance never
becomes regulated financial or investment advice, and never weakens the local-first,
non-moralizing promise.

## Decision

Ship an **isolated guidance module** (`src/lib/guidance.ts`), separated from the facts, that
reads the pure selectors of ADR-0003 and emits **factual, non-directive** statements under a
persistent disclaimer. Guidance is a *reading* of the numbers, never an instruction and never
an investment recommendation.

### Framing rule — "factual, not advice" (mandatory guardrail)

Every guidance string obeys:

1. **Number first, verdict second.** State the figure, then the reading.
2. **Indicative, not imperative.** "Proyectas cerrar en −S/140", never "deberías recortar".
3. **Neutral options with their numeric impact**, never a ranking or an order to act.
4. **Zero investment.** Nothing about where to put savings, returns, crypto, or the market.
5. **Visible, persistent disclaimer:** *"Guía informativa basada en tus propios datos. No es
   asesoría financiera licenciada."*
6. **Word blacklist** enforced in the phrase engine: `deberías`, `te conviene`, `invierte`
   (and equivalents). A statement that would need one of these is not emitted.

### What the layer may compute (from ADR-0003 selectors)

- One-line KPIs: savings rate %, fixed/income ratio, **burn rate + runway** ("tu saldo cubre
  ~47 días"), income variability (CV), DTI, emergency-fund months of coverage.
- Month-vs-month vs. average comparison; **proactive budget** (projected close + "vas 20%
  sobre tu ritmo" with an expected-pace marker); ant-expenses (annualized drip);
  anomalies ("inusual para ti", never "innecesario").
- Subscription audit (all fixed items, annual sum, which rose).
- **What-if, both routes with numbers, neither marked "better":** goals ("si aportas S/X más,
  llegas el {fecha}"); card payoff (minimum vs. total; **avalanche vs. snowball** with each
  route's total interest and months).
- Emergency fund as a **derived goal** (`targetMode:"monthsOfExpenses"` → target = N × average
  monthly expense, recalculated automatically).

### Accessibility & reuse

Guidance renders through an accessible **KpiTile** (hand SVG + `sr-only` table + state by
text/icon, never color alone — brief invariant) and a **parameterized factual-phrase engine**.

## Consequences

- The user gets useful budget/cash-flow reading grounded in their own data, without the app
  crossing into regulated advice or investments.
- The disclaimer + blacklist + framing rule are testable (QA can assert the disclaimer renders
  and no blacklisted verb appears) — see the verification plan.
- Cost: one isolated module + the phrase engine + KpiTile; no new dependency; no external calls
  (guidance is computed on-device, honoring local-first).

## Explicitly out of scope (boundary protection)

Even with guidance enabled: **no** investment/securities/crypto/returns recommendations or
market prediction; **no** personalized tax optimization, credit scoring, or product ranking;
**no** bank integration/scraping (breaks local-first); **no** childish gamification
(streaks/badges). These stay excluded in `program-contract-v2.md`.
