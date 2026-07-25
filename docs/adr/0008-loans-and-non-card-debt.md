# ADR-0008 — Loans and non-card debt

- Status: proposed (2026-07-25)
- Owner: lead agent; user approves scope (decision to cover non-card debt, 2026-07-25)
- Relates to: [ADR-0003](0003-data-architecture-v3-unified-ledger.md) (unified ledger, ledger
  refs, integer money), [ADR-0004](0004-guidance-layer-and-disclaimer.md) (the cost readings
  stay factual, never advice).

## Context

FlowTracker models exactly one kind of debt: the credit card. `netWorthByCurrency` subtracts
card debt and nothing else. A user with a vehicle loan, a mortgage, a personal loan, or money
owed to a relative sees a **net worth that is too high**, and no surface in the app knows the
obligation exists — it is invisible to the balance sheet, to the cash forecast, and to every
debt reading we added in Crédito.

This is not a missing view; it is a missing entity. Card debt is *revolving* (a limit, a
statement cycle, utilization), whereas a loan is *amortizing* (a fixed installment, a term, a
declining balance). Forcing a loan into `CreditCard` would corrupt utilization, statement
balances and the installment machinery, all of which assume a credit line.

## Decision

Introduce a first-class **`Loan`** entity alongside `Account` and `CreditCard`, paid through
the existing transfer mechanism, and count it in net worth.

### Entity

```ts
interface Loan extends Versioned {
  name: string;
  lenderName?: string;
  currency: string;
  openingBalanceMinor: Minor;   // outstanding at openingAsOf — the anchor
  openingAsOf: string;
  annualRatePercent?: number;   // TEA; optional, same treatment as cards
  installmentMinor: Minor;      // agreed monthly payment
  dueDay: number;               // 1..31
  termMonths?: number;          // omitted for open-ended debt (e.g. owed to family)
  colorRole: ColorRole; iconKey: IconKey; emoji?: string; archived?: boolean;
}
```

`LedgerRefKind` gains `"loan"`, so a payment is an ordinary **transfer** from an account to the
loan — the same shape that already pays a card. No new payment concept is invented.

### Balance is derived, never stored (ADR-0003 invariant)

`loanBalance(doc, loanId, asOf)` walks month by month from `openingAsOf`:

1. accrue one month of interest on the running balance (from the TEA, compounded monthly —
   `monthlyRateFromAnnual`, shared with the card cost reading);
2. subtract the payments actually recorded in that month.

Without a TEA no interest accrues and the balance is simply `opening − payments`. **Interest
accrues on the balance, not on the schedule**: a missed payment therefore grows the debt, which
is the honest behaviour. The projected schedule (what you *will* pay) is a separate, clearly
labelled reading — never mixed into the recorded balance.

### Net worth

`netWorthByCurrency` subtracts each loan's outstanding balance, per currency, exactly as it
already subtracts card debt. This is the correction that motivated the ADR.

### Cash forecast

A loan's next installment is a known, dated obligation, so it joins `knownCashForecast`
alongside card dues and dated recurring rules.

### Placement

Crédito becomes the section for **everything you owe**: `Resumen` (cards) · `Compromisos`
(installments) · `Préstamos` (loans). The route id stays `tarjetas` for data and identity
compatibility, as the navigation contract already allows.

## Consequences

- `SCHEMA_VERSION` stays **3**. `loans` is a new optional array; `documentSchema` uses
  `z.looseObject` and the importer defaults a missing array to `[]`, so existing profiles and
  backups stay valid without a migration.
- `SYNC_ARRAYS` gains `"loans"`, so LWW merge and pruning cover it generically (ADR-0002).
- Deleting a loan with a non-zero balance is refused, mirroring the card rule: the debt would
  silently vanish from net worth.
- A loan is **not** an account: it never holds spendable money and never appears in
  `availableReal`, `liquidBalancesByCurrency`, or as a funding source for an expense.

## Explicitly out of scope

- Loan origination as an income event (receiving the borrowed money is an ordinary income or
  transfer the user records themselves).
- Variable rates, grace periods, insurance, and prepayment penalties. The reading states the
  assumptions it makes and stops where the data stops, per ADR-0004.
- Being owed money by others — that is `reimbursable` ("me lo deben"), already informational
  and deliberately excluded from net worth.
