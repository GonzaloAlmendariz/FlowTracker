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

## Amendment (2026-12-13) — where the borrowed money went

"Loan origination as an income event" stayed out of scope, and in practice that meant nobody
recorded it: Gonzalo registered a S/ 400 Yape loan, its installment showed up in the forecast,
and the S/ 350 never reached any account. The fix keeps the decision that receiving a loan is not
income, and records it the way a payment is recorded — as a transfer, this time **out of** the loan:

- The loan form asks *¿Dónde recibiste el dinero?* (an account in the loan's currency, or *No entró
  a ninguna cuenta* for an old loan already in the balances or one that paid a seller directly),
  plus *Monto que recibiste* when it differs from the balance. Editing a loan shows and corrects it.
- `store.upsertLoan(loan, received)` writes the loan and its disbursement in one commit (one undo);
  if the disbursement fails validation, neither is saved. `loanDisbursement(doc, loanId)` reads it.
- The disbursement does **not** touch `loanBalance` (it is already inside `openingBalanceMinor`);
  it only raises the receiving account, so net worth is unchanged by taking the loan.
- Validation (D15) still refuses money out of a card. Out of a loan it now accepts exactly one
  transfer per loan, into an account of this profile, and — when dated on or after the anchor —
  no larger than the opening balance, so money still cannot be created without debt behind it.
- Cost without a rate (Gonzalo, 2026-12-13, option 1 of two offered): the form asks *¿Qué sabes
  del costo?* — *El total a devolver* or *La tasa* — and shows only that field, so the cost can
  never be entered twice (interest accruing on top of a total that already includes it). In
  *total* mode the balance is the total to repay, no TEA is stored, and *Te prestaron* is the
  disbursement; the difference shows as *Devuelves de más*. No new field is stored: a loan with a
  TEA opens in *La tasa*, any other in *El total a devolver*.

## Amendment (2026-12-22) — missed installments are overdue

A loan with four unpaid installments only said when the next one was due. `overdueInstallments`
derives what is late: the due dates since the opening anchor (the anchor's own day excluded), minus
everything paid since, applied to the oldest first and never more than the balance. Nothing is stored.
It feeds the forecast (owed today), Inicio › Por resolver, the reminders and Deudas › Préstamos.
`loanPaidAhead` follows the same oldest-first rule, so one payment never covers two installments.
A loan whose past payments were never recorded reads as overdue: record them or move the anchor.

## Amendment (2026-12-25) — one payment, flexible days, and money already received

A review of the loan form found four gaps: a one-off debt had no form of its own,
the day stopped at 28 for no reason, every loan raised an account even when it was old, and a person
is repaid when possible, not on a bank's calendar. All new fields are optional; stored loans keep
their meaning and `SCHEMA_VERSION` stays at 3.

- `lenderKind` (`bank` by default, or `person`). **With a person nothing is ever overdue**: a day that
  passed unpaid stays pending and the forecast counts it today, so the available money does not jump.
- `schedule` replaces the monthly installment when present: one entry without amount is a single
  payment of the whole balance; entries with amounts are the days the person chose; empty means no
  date yet. `installmentMinor` is then 0. What is already covered is read from the balance
  (`loanSchedule`), oldest first, so *Ajustar saldo* counts too. It syncs as one group with the
  installment and its day: two devices never end up with a mix of both forms.
- `firstDueOn`: no monthly installment is due before it. The day accepts 1 to 31 and falls on the last
  day of shorter months.
- The form asks whether the money was just received or received before, with neither preselected.
  *Before* writes no disbursement; switching an existing loan to it removes the one it had.
- Money or payments dated before an account's opening balance are refused when that account has no
  saved balance point, because `accountBalance` would count them twice.
- A dollar debt is still received and paid in a dollar account. The forms offer to create it, and the
  soles-to-dollars transfer shows the exchange rate that results from both amounts.

## Amendment (2026-12-25, second) — a person's debt reads like a saving, and amounts may be unknown

Gonzalo's rule: a debt with a person works like a saving in reverse. You pay any amount whenever you can and
the app shows how much is paid and how much is pending. Scheduled days are an optional aid.

- With a person the form asks only for *Días de pago*: *Por definir* (`schedule: []`, the default) or
  *Programados*. The detail leads with the pending amount and the paid share of the total.
- `LoanDue.open`: a day whose amount is not known yet. It is shown everywhere a due date is shown, as
  *Por definir*, and it adds nothing to any sum or forecast. The reminder names the day, not a figure.
- `scheduleBaseMinor`: the balance when the days were scheduled. What was paid before covers none of them, and
  the days are always scheduled over what is still pending.
- `variable` and `installmentsOn` (by month, `YYYY-MM`): a bank installment that changes. `installmentMinor`
  is then the estimate, labelled as such, and the known months win.
- Paying an open day or a variable installment defines its amount (`definedPayment`), so the difference
  from the estimate is neither overdue nor paid ahead. *Otro monto* stays a partial payment.
  Once a month's amount is known, paying less is a partial payment too.
- `paidBy` names the payment that defined an amount. Deleting that payment leaves the day *Por definir* or the
  month estimated again, restoring it defines it again, and editing it changes the amount (`withPaymentsDefined`).
- All fields are optional and `SCHEMA_VERSION` stays at 3. The way of paying syncs as one group, but
  each due day and each known month carries its own mark, and `scheduleBaseMinor` follows whoever scheduled
  the days: a payment on one device and a new day on another are both kept.
