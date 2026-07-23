# ADR-0003 — Data architecture v3: unified ledger, integer money, derived balances

- Status: proposed (2026-07-18)
- Owner: lead agent; user approves scope (clean-rebuild authorization, 2026-07-18)
- **Supersedes: [ADR-0001](0001-data-architecture.md)** (v2 income/expense model). ADR-0001 is
  preserved as history; its `updatedAt`/tombstone substrate and semantic-key rule are
  **carried forward** here, not discarded.
- **Depends on / keeps: [ADR-0002](0002-profiles-and-sync.md)** unchanged — local-first,
  FileSync, LWW merge, AES-GCM. This ADR redefines *what* records sync; it does not reopen
  the sync-scope gate.

## Context

ADR-0001 shipped a working v2 data layer (`src/data/`, `src/state/`, `src/sync/`) built and
unit-tested, but **no UI imports it**: `src/App.tsx` (794 lines, every screen inline) still
runs on a legacy layer — `src/types.ts` + `src/data.ts` fixtures with hardcoded PEN and inline
`localStorage`. Two data layers coexist; only the legacy one is wired.

The product is moving from 5 generic tabs to **6 financial domains** (Ingresos, Gastos,
Crédito, Ahorros, Cuentas, Análisis) that must talk to each other. Reviewed from an
accounting standpoint ([`docs/redesign-note-accountant-validated-v2.md`](../redesign-note-accountant-validated-v2.md)
working note), ADR-0001's flat
`income`/`expense` model has two load-bearing gaps:

1. **No transfers.** Paying a credit card, funding a savings goal, or moving money between
   accounts are **not expenses** — the expense already happened when the card was swiped.
   Recording both the purchase and the payment as expenses **double-counts** spending. This is
   the single most common defect in personal-finance apps.
2. **Float money.** Amounts as JS `number` (float) corrupt balances and break equality
   invariants (earmark ≤ balance, payment ≤ debt) by epsilon.

Because the presentation is near-greenfield and the v2 backend is disconnected, the user
**authorized a clean rebuild** (2026-07-18): consolidate to **one** data layer and delete the
legacy path. Migration stops being a hard constraint (see "Migration").

## Decision

Adopt **one data layer with a single unified ledger**, integer money, and fully derived
balances. Reuse ADR-0001's sync substrate and ADR-0002's merge/crypto unchanged.

### 1. Unified ledger — one `Movement` with a discriminated `kind`

Replace loose `income`/`expense` records with a single ledger:

```
Movement.kind = "income" | "expense" | "transfer"
```

- **income** — `+amount` into `accountId`, with `sourceId` and optional `categoryId`.
- **expense** — `amount` with `paymentMethod`: `debit` leaves `accountId`; `credit` raises the
  debt of `cardId`. Carries `categoryId` and `behavior` (`fixed`/`flexible`).
- **transfer** — two legs `from`/`to` (each a `LedgerRef` to account/card/savings). The
  movement that is **neither income nor expense**: card payment, savings funding, advance.

Correct double-entry **underneath**, legible **on top**: the UI shows one simple movement;
pure selectors derive which balance each leg touches. One `movements` array, one capture
dialog, one merge path. Selectors branch on `kind`, so a transfer is **never** counted as an
expense — written correct from the start, without the `else`-branch double-count of the
additive design.

**Cash vs. accrual, for free.** Splitting consumption (when you spent) from settlement (when
cash leaves the bank) yields two correct numbers: **accrual** ("how much did I spend this
month?" — includes credit purchases paid next month) and **cash** ("how much left my bank?" —
debit + card payments + contributions). This is what makes an app with credit cards useful.

### 2. Money as integers (minor units), never float

Every amount is stored as an **integer in minor units** (`amountMinor`, e.g. céntimos) plus a
per-currency exponent. Rounding happens only at display. This is a foundational decision —
cheap now, corrupting later — and it makes the equality invariants (earmark ≤ balance,
payment ≤ debt) exact.

### 3. Balances are always derived, never a stored mutable field

Account balance, card debt/utilization/available, savings progress, net worth — **all
computed** by pure selectors (`src/data/selectors.ts`) from opening balances + movements.
A stored balance desynchronizes at the first merge. Overdraft is **allowed but flagged**, not
prohibited. A `Movement` has **no currency of its own** — it inherits the currency of the
account/card it touches, so mixing currencies by accident is impossible.

### 4. Entities (`src/data/model.ts`, rewritten clean)

Every syncable record keeps `id` + `updatedAt` + `deletedAt?` (ADR-0001 substrate).
Colors/icons stay **semantic keys** (`colorRole`/`iconKey`) resolved at render — plus an
optional literal `emoji?` (see §6). Arrays live in `ProfileDocument`:

- **`Account`** (asset): `name`, `bankName?`, `kind` (`bank|wallet|cash`),
  `accountType`/`liquidity` (`sueldo|cts|detracciones|ahorro|wallet|efectivo`), `currency`,
  `openingBalance`, `openingAsOf`, `colorRole`, `iconKey`, `emoji?`.
- **`CreditCard`** (liability): `name`, `issuerName?`, consumption `currency`/`currencies`, one
  shared `creditLineCurrency` + `creditLimit`, `closingDay`, `dueDay`, and opening debt per
  currency. Charges, statements, and payments remain in the currency consumed; only shared-line
  utilization converts the independent debt lanes through the user's dated manual FX rate.
- **`SavingsGoal`**: `name`, `currency`, `targetAmount`, `targetMode` (`fixed|monthsOfExpenses`),
  `targetDate?`, `funding` (`earmark|backed`), `backingAccountId?`, `shared?`,
  `ownerProfileId?`, `participantProfileIds?`, `colorRole`, `iconKey`, `emoji?`.
- **`SavingsAllocation`** (earmark goals only): `goalId`, `amount` (+reserve / −release),
  `date`. **Moves no money** — a reservation over real balance.
- **`Movement`** (unified ledger): `kind`, `amountMinor`, `date`, `time?` (hour heatmap),
  `note?`, `paidBy?` + `split?` (shared profile), plus per-`kind` fields:
  - income → `accountId`, `sourceId`, `categoryId?`, `incomeKind`
    (`sueldo|grati|cts|utilidades|bono|otro`), `extraordinary?`, `grossAmount?`,
    `withholding?`.
  - expense → `paymentMethod`, `accountId?`/`cardId?`, `categoryId`, `behavior`,
    `recurringRuleId?`, `installments?{count,startMonth,interest?}`,
    `splits?[{categoryId,amount}]`, `refundOf?`, `reimbursable?`.
  - transfer → `from`, `to` (`LedgerRef{kind:"account"|"card"|"savings", id, profileId?}`),
    `amountToMinor?` (cross-currency, both legs entered manually), `goalId?`.
- **`IncomeSource`**: `name`, `colorRole?`, `iconKey?`, `emoji?`.
- **`Category`**: `name`, `groupId?`, `colorRole`, `iconKey`, `emoji?`, `budget?`, `sortOrder?`.
- **`CategoryGroup`** (macro-group): `name`, `colorRole`, `emoji?`, `budget?`, `sortOrder?`.
- **`RecurringRule`** (the *expectation*, separate from the *fact*): `label`, `type`, `amount`,
  `cadence`, `dueDay?` (with day = fixed-with-date; without = fixed-without-date),
  `categoryId?`/`sourceId?`, `paymentMethod?`, `accountId?`/`cardId?`, `startDate`, `endDate?`.
- **`Profile`** += `kind: "personal"|"shared"`, `linkedProfileIds?`.
- **`Preferences`** += `manualFxRate?` / `exchangeRates` (manual, dated, labeled "estimated"),
  `combinedCurrencyView?`.

```
ProfileDocument = { profileId, movements[], accounts[], creditCards[], savingsGoals[],
  savingsAllocations[], incomeSources[], categories[], categoryGroups[], recurringRules[],
  preferences, meta }
```

Schema is versioned (`SCHEMA_VERSION = 3`) for sync/import.

### 5. Integrity at the store boundary (correctness, not polish)

Enforced in `src/state/store.ts` before any write:

- **Hard validation:** `amountMinor` a finite integer `> 0` (sign comes from `kind`; today the
  store accepts `NaN`/negatives); valid date built at **local noon** — never
  `new Date('YYYY-MM-DD')` (parses UTC → shows a day early in UTC-5).
- **Referential integrity:** every movement references a live account/card/category; an
  account with movements is **archive-only**; a card with non-zero debt is **delete-blocked**
  (the pattern already exists in `removeCategory`).
- **Never sum different currencies:** selectors return per-currency; a combined total exists
  only with an **explicit, frozen, dated** manual rate (changing it never rewrites the past).
- **Fund integrity:** earmark reservations over an account cannot exceed its real balance →
  selectors expose `availableReal` and `overcommittedSavings`; card payment ≤ debt.
- **No silent data loss:** migration with **quarantine** (unmapped records are reported, not
  dropped); **visible trash + restore** (tombstones already exist); **undo** of the last
  action; **localStorage quota failure surfaced**, not swallowed; cross-tab sync via
  `BroadcastChannel`.

### 6. Emoji field — identity-direction dependency

Categories/groups/sources/accounts/goals gain an optional literal `emoji?` glyph. This
**amends the identity "no emoji iconography" rule** (`identity.json:32`, `product-brief-v2.md`).
The emoji is stable across rebrand (it is not a stored hex), so it does not break the
"store semantic keys, never raw palette" rule. Every emoji must carry an `aria-label`.
**This is a data-model provision; the identity ratification happens at the freeze gate via
`create-app-identity`** — recorded in the product brief, not decided here.

## Consequences

- Transfers make the totals honest; card payment and savings funding stop double-counting.
- Accrual-vs-cash and net-worth-over-time become natural derivations of the same ledger.
- Integer money + derived balances make the sync merge safe (no float drift, no stored-balance
  desync). ADR-0002's LWW applies per-array unchanged.
- Cost: a from-scratch `model.ts`/`selectors.ts`/`store.ts`, a best-effort importer, and the
  integrity block in Phase A. No new runtime dependency (honors the no-lib constant).
- **Governance:** this expands approved scope (see `docs/program-contract-v2.md` and
  `docs/product-brief-v2.md`) — multi-currency (manual FX only), emojis, and a guidance layer
  ([ADR-0004](0004-guidance-layer-and-disclaimer.md)). Registered before the freeze.

## Alternatives rejected

- **Extend ADR-0001 additively** (add a `transfer` type onto the existing model): keeps the
  legacy layer alive, threads transfers through an `income`/`expense` reducer whose `else`
  branch already miscounts, and preserves float money. The user authorized a clean rebuild
  precisely to avoid patching.
- **Full ledger UI (debit/credit lines exposed):** correct but turns a calm finance app into
  accounting software — violates the brief. Double-entry stays underneath; the UI stays one
  simple movement.
- **A state/DB library (Zustand, IndexedDB wrapper, CRDT):** unnecessary weight;
  `useSyncExternalStore` + localStorage + LWW suffices (ADR-0001/0002 constant). IndexedDB
  remains the documented upgrade if a profile outgrows localStorage (the `StorageAdapter` seam
  already allows it).

## Migration (best-effort; no longer a hard requirement)

Since the rebuild is authorized, migration stops conditioning the design. A **best-effort
importer** (`src/data/migrate.ts`) reads prior v1/v2 data and maps it to the new model (legacy
movements → `Movement` under a "General" `Account` on debit). Anything that does not map
cleanly is **quarantined and reported**, never silently discarded (today `migrate` filters
silently). Starting clean is acceptable; the correct model wins over preserving old data.
