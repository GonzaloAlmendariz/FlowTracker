# FlowTracker product brief — v2 (full revamp)

Decision owner: user
Decision date: 2026-07-18 (direction), brief approval pending
Supersedes: `docs/historia/product-brief.md` (Flow Catcher v1.1.0, preserved as history)

## Product

FlowTracker is a personal-finance workbench that makes money entering and leaving
legible as a single, trackable movement — recorded, understood, and carried across
the person's own devices. It rebuilds the previous "Flow Catcher" app under a
**brand-new visual identity**, a **reworked data architecture** (multi-month,
profiles, migrations), and a **cross-device profile-sync** capability, while keeping
the calm, non-accounting-software experience that made the original work.

The name changes from *Flow Catcher* to **FlowTracker**: the emphasis shifts from
"catching" a moment to *tracking* a trajectory over time and across devices.

## Audience and jobs

Primary audience: an independent adult (or a household of trusted co-owners) managing
personal finances, who values clarity and craft and wants continuity between, e.g., a
work laptop and a home computer — without a spreadsheet or a bank dashboard.

Core jobs:

1. See balance, income, spending, and remaining monthly room at a glance.
2. Record an income or expense in seconds with a meaningful category and fixed/flexible behavior.
3. Understand category concentration, fixed-vs-flexible structure, and trends over months.
4. Personalize categories and budgets without losing a coherent icon language.
5. **Keep one or more profiles in sync across the person's own computers**, with the
   local-first, private feel preserved (no surveillance, no advice, no lock-in).
6. Trust that a rebrand/upgrade will not strand existing local data (v1 → v2 migration).

## Experience promise

"Track the shape of your money — across the computers you own." Precise, composed, quietly
confident, trustworthy. Not punitive, not childish, not bank-corporate, not an Apple imitation.

## Personality

Attributes: **precise, calm, confident, legible, continuous** (continuity = the new
sync/multi-device value). Anti-attributes: generic-SaaS, moralizing, neon-fintech,
childish-gamified, bank-corporate, surveillance-y, Apple-pastiche.

## Differentiation

A native-feeling, local-first finance workbench that turns inflow/outflow into one
calm trackable line and, uniquely, **follows you across your own devices without
handing your financial life to a bank or an ad platform**. Cross-device continuity as a
*privacy-preserving* feature is the wedge, not another cloud fintech dashboard.

## Constraints

- Desktop-only React web app. Runtime acceptance uses exactly two logical viewports:
  **1440×932** (15-inch MacBook Air) and **1366×641** (compact-height desktop).
- Adopt the ecosystem **macOS-like house-taste CONSTANTS** (4px grid, native type scale,
  cold six-level shadow, motion physics ≤420ms with reduced-motion, chrome economy,
  KPI discipline, five-layer mini-app anatomy). The revamp changes **brand variables**
  (hue, signal accent, module spectrum, isotype drawing, wordmark, palette names, voice),
  not these constants.
- WCAG 2.2 AA contrast, full keyboard operation, textual chart summaries, 320% text zoom,
  reduced motion.
- Color meanings stay separate: brand accent ≠ semantic status ≠ data-series color.
- **Privacy-first sync**: no third party sees plaintext financial data by default; the
  design must state its trust model explicitly. **No bank integration** (hard). Financial
  advice, multi-currency, and emoji iconography are **amended** by the 2026-07-18
  accountant-validated redesign — see "Scope amendments" below (guidance is factual/non-advice
  with a persistent disclaimer; FX is manual-only; emoji is optional with `aria-label`).
- Migration: existing `flow-catcher.*` localStorage data must be importable into v2.

## Prohibited directions

- Do not reuse the olive/cream Flow Catcher palette, its typewriter personality, or the
  "Catch" mark; this is a new direction, not an evolution.
- Do not imitate a specific artwork or another product's signature identity, and do not
  make any reference app the default aesthetic.
- Do not use neon fintech gradients, generic SaaS card grids, childish gamification, or
  bank-corporate blue-as-cliché.
- Do not rely on color alone for income, outflow, status, or chart meaning.
- Do not let a sync feature imply cloud surveillance or weaken the local-first promise.

## Scope amendments (v2 — accountant-validated redesign, 2026-07-18)

The user authorized a **clean data rebuild** and, after an accountant validation of the 6-domain
direction (Ingresos / Gastos / Crédito / Ahorros / Cuentas / Análisis), four decisions expand
the approved scope. Recorded here so the identity **freeze ratifies them** rather than meets
them by surprise. Governing docs: [ADR-0003](adr/0003-data-architecture-v3-unified-ledger.md)
(unified ledger, entities, integrity), [ADR-0004](adr/0004-guidance-layer-and-disclaimer.md)
(guidance layer). The frame stays: the app moves **closer to serious finance** (accounts, cards,
liabilities, transfers, net worth) while keeping the **legible, non-accounting feel** (one-line
KPIs, one simple movement on top of correct double-entry underneath).

1. **Emoji iconography — amends the "no emoji" rule.** Categories, macro-groups, income
   sources, accounts, and goals gain an optional literal `emoji?` alongside the governed
   semantic icon library. Emoji is stable across rebrand (not a stored hex) and every emoji
   carries an `aria-label`. **This is an identity-direction change: it is registered now
   (territory/freeze are open) and must be ratified in `identity.json` through
   `create-app-identity` at the freeze gate** — this brief does not itself freeze it.
2. **Multi-currency (manual FX only) — amends "multi-currency FX conversion excluded".** Each
   account holds one currency; balances never sum across currencies. An optional combined view
   uses a rate the user types, labeled **"estimada"**, frozen and dated — never automatic, no
   FX feed, no market data.
3. **Financial guidance — amends "no financial advice".** A guidance layer reads the user's own
   numbers for budget/cash-flow/debt reading, under a **persistent "no es asesoría licenciada"
   disclaimer**, indicative (not imperative) phrasing, and **zero investment recommendations**.
   Boundary and guardrails in ADR-0004.
4. **Multi-user workspaces — supersedes the single-owner shared view (2026-07-19).** Each
   installation may hold the person's own profile, explicitly shared personal profiles, and a
   common workspace co-owned by two people for joint accounts, savings, expenses, contributions
   and settlements. Person, device, workspace and membership are separate identities; each
   workspace is a distinct privacy and encryption boundary. ADR-0005 governs this amendment and
   reopens the ADR-0002 sync-scope gate.
5. **Desktop primary + capture companion — supersedes blanket mobile exclusion (2026-07-19).**
   Professional analysis and administration remain governed at 1440×932 and 1366×641. A narrowly
   scoped phone surface may capture encrypted, idempotent drafts offline and send them to an
   explicitly selected personal or shared workspace. This does not approve a full mobile version
   of FlowTracker; broader compact/mobile navigation requires another scope decision.

**Still out of scope (boundary held):** investment/securities/crypto/returns advice or market
prediction; personalized tax optimization, credit scoring, product ranking; bank
integration/scraping; childish gamification. Bank integration remains a hard exclusion.

## Success criteria

1. A first-time user identifies current balance and adds a transaction within 30 seconds.
2. The new mark/wordmark is recognizable at 24px, in monochrome, and across all routes.
3. Dashboard, transactions, plan, reports, settings, empty/error/loading, and both approved
   desktop windows share one coherent new identity.
4. Multi-month data and at least one additional profile work, with a clear, honest sync
   trust model and a working v1→v2 data migration.
5. The runtime passes 1440×932 and 1366×641, text zoom, keyboard use, and reduced motion
   with no blocking finding, and an independent audit permits release.

## Evidence and uncertainty

- Facts: v1.1.0 app exists, audited PASS; local-only; es-PE / PEN; 5 routes; localStorage keys.
- User decisions (2026-07-18): new brand direction; rename to FlowTracker; rebuild data
  architecture; add profiles + cross-device sync (explicitly "evaluate the possibility").
- User decisions (2026-07-18, accountant-validated redesign): **clean data rebuild**
  authorized (delete legacy `src/types.ts` + `src/data.ts`); 6 financial domains; unified
  ledger with transfers; and the original scope amendments (emoji, manual FX, guidance and the
  now-superseded single-owner shared profile). See ADR-0003 / ADR-0004 / ADR-0005.
- User decision (2026-07-19): FlowTracker is desktop-only; validate only a 15-inch MacBook Air
  logical viewport (1440×932) and 1366×641.
- User decision (2026-07-19, later amendment): real multi-user collaboration and a constrained
  phone capture companion are in scope; this supersedes the single-owner and blanket-mobile
  statements above where they conflict.
- Sync platform decision (2026-07-19): Cloudflare Worker + D1 as an E2E ciphertext relay for two
  people and up to 30 sync sessions/day; both are co-owners, phone submissions begin as drafts and
  recovery combines a recovery envelope with a second device. See ADR-0005 and ADR-0006.
