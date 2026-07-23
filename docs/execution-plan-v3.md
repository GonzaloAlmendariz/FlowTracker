# FlowTracker v3 — execution plan (detailed, pre-approval)

- Status: **draft for approval** (2026-07-18) — no code is written until this is approved.
- Governs: [ADR-0003](adr/0003-data-architecture-v3-unified-ledger.md) (unified ledger),
  [ADR-0004](adr/0004-guidance-layer-and-disclaimer.md) (guidance). Source note:
  [redesign-note-accountant-validated-v2.md](redesign-note-accountant-validated-v2.md).
- Scope framing: `docs/product-brief-v2.md` "Scope amendments" + `docs/program-contract-v2.md`.

This plan turns the accountant-validated redesign into an executable sequence: **file order**,
**selector contracts**, and a **test checklist** per phase. It is grounded in the actual current
code (line references below are real), not the abstract note.

---

## 0. Decisions to confirm before Phase A

These change what I write on line one. Recommendations given; your call.

| # | Decision | Recommendation | Why it matters |
| --- | --- | --- | --- |
| D1 | **Unit-test runner** — none exists today (`package.json` has only `@playwright/test`). | **Add `vitest` as a dev-only devDependency.** Native Vite integration; runs pure `.ts` selectors with zero config. Not a *runtime* dep, so it honors "no new runtime deps"; unit-testing financial selectors is "with cause". | Without a runner, the core correctness tests (double-count, card cycle, earmark, rounding) can't run. The zero-dep alternative (`node:test` over compiled JS) is clumsier and slower to author. |
| D2 | **Money representation** | Store `amountMinor: number` (**integer**, e.g. céntimos) on records; a `Movement` has **no currency** — it inherits from the account/card it touches. Exponent from a tiny currency table (`PEN`→2, `USD`→2). | Foundational; retro-fitting later rewrites every record. Matches ADR-0003 §2. |
| D3 | **Legacy delete = point of no return** (Phase B deletes `src/types.ts` + `src/data.ts` and the inline `localStorage` in `App.tsx`). | Proceed — already authorized. I'll do it on a branch, behind the working importer, with a git checkpoint before the delete. | It's irreversible in-tree (recoverable via git). Reconfirm the moment, not the intent. |
| D4 | **Emoji input** (Phase D) — full native emoji picker vs. a curated starter set + free glyph field. | Free glyph text field + a small curated suggestion row (no picker library — no new dep). | "Emojis Apple completos" per the note; a picker library would add a runtime dep. |

If you approve D1–D4 as recommended, Phase A starts immediately.

---

## Conventions (hold across all phases)

- One data layer. No legacy imports after Phase B. No new **runtime** dependency.
- Money is integer minor units; format only at display (`formatMoney`). Never `float` math on amounts.
- Dates built at **local noon**: `new Date(`${iso}T12:00:00`)` — never `new Date('YYYY-MM-DD')`
  (parses UTC → shows a day early in UTC-5). Fixes the hardcoded `today = "2026-07-16"` in
  `TransactionDialog.tsx:14`.
- Colors/icons stay **semantic keys** (`colorRole`/`iconKey`); `emoji?` is an optional literal.
- Balances are **always derived** by selectors, never stored mutable fields.
- CSS in `src/styles.css` (no Tailwind/CSS-in-JS); reference tokens in `src/generated/tokens.css`,
  never raw hex. Accessibility first-class (every emoji `aria-label`, every chart an `sr-only` table).

---

## Phase A — Clean data foundation (no UI)

**Goal:** one correct data layer with the unified ledger, integer money, derived balances,
integrity at the store boundary, generalized merge, quarantine importer, and unit tests.
**No UI touched.** This is what you approve first; B–F build on it.

### File order (dependency order — build top to bottom)

1. **`src/data/money.ts`** *(new)* — integer-money + currency primitives. No deps.
2. **`src/data/dates.ts`** *(new)* — `todayISO()`, `localNoon(iso)`, `isValidISODate`, `monthKeyOf`.
3. **`src/data/model.ts`** *(rewrite from scratch)* — types, `SCHEMA_VERSION = 3`, entities, seeds.
4. **`src/data/selectors.ts`** *(rewrite)* — all pure selectors (contracts below).
5. **`src/data/validate.ts`** *(new)* — boundary validation + referential-integrity guards.
6. **`src/state/store.ts`** *(rewrite)* — intents per entity; every write goes through `validate`.
7. **`src/sync/merge.ts`** *(rewrite/generalize)* — per-array LWW, deterministic tie-break, schema guard.
8. **`src/data/repository.ts`** *(extend)* — `write` returns a quota result; cross-tab seam.
9. **`src/data/migrate.ts`** *(rewrite)* — best-effort importer **with quarantine**.
10. **`src/data/__tests__/*.test.ts`** *(new)* — the correctness suite (checklist below).

`src/sync/crypto.ts`, `src/sync/fileSync.ts`, `src/sync/adapter.ts` are **unchanged** (ADR-0002
holds; they operate on `ProfileDocument` opaquely).

### Money primitives — `src/data/money.ts`

```ts
export type Minor = number;                    // integer minor units; runtime-validated
export const EXPONENT: Record<string, number> = { PEN: 2, USD: 2 };
export const exponentOf = (currency: string): number => EXPONENT[currency] ?? 2;
export const toMinor = (major: number, currency: string): Minor;   // round half-up to integer
export const isValidMinor = (n: unknown): n is Minor;              // Number.isInteger && finite && > 0
export const addMinor = (a: Minor, b: Minor): Minor;              // integer add
export const formatMoney = (minor: Minor, currency: string, locale = "es-PE"): string;
export type CurrencyTotals = Record<string, Minor>;               // currency → summed minor; NEVER flattened
```

### Domain model — `src/data/model.ts` (entities per ADR-0003 §4)

`Movement` (discriminated `kind`), `Account`, `CreditCard`, `SavingsGoal`, `SavingsAllocation`,
`IncomeSource`, `Category`, `CategoryGroup`, `RecurringRule`, `Profile` (`+kind/linkedProfileIds`),
`Preferences` (`+manualFxRate/combinedCurrencyView`), `LedgerRef`. Every syncable record keeps
`id/updatedAt/deletedAt?`; visuals keep `colorRole/iconKey/emoji?`.

```
ProfileDocument = { profileId, movements[], accounts[], creditCards[], savingsGoals[],
  savingsAllocations[], incomeSources[], categories[], categoryGroups[], recurringRules[],
  preferences, meta:{ updatedAt, schemaVersion:3 } }
```

Seeds: PE starter set (Yape/Plin/efectivo accounts, recibos/pasaje/menú categories, Sueldo source).

### Selector contracts — `src/data/selectors.ts` (the heart)

Pure, React-free, tombstone-excluding. Transfers are **never** counted in P&L. Every money
aggregate is **per-currency** (`CurrencyTotals`), never a single flattened number.

**Ledger & accounts**
```ts
accountBalance(doc, accountId, asOf?): Minor
  // opening + income − debit expenses + transfers-in − transfers-out, single currency
balancesByCurrency(doc, asOf?): CurrencyTotals
availableReal(doc, accountId): Minor
  // balance − upcoming fixed commitments − earmarked reservations  (the most useful number)
```

**Cards (credit)**
```ts
statementCloseOf(dateISO, closingDay): string   // cycle id; a charge after the cut → NEXT statement
cardDebt(doc, cardId, asOf?, currency?): Minor   // accumulated debt in the consumed currency
cardDebtInLineCurrency(doc, cardId, asOf?): Minor | null // estimated combined debt in shared-line currency
currentStatementBalance(doc, cardId, today): Minor   // "pago de este mes"
nextStatementAccruing(doc, cardId, today): Minor     // "pago del próximo"
utilization(doc, cardId): number | null          // converted debt / one shared creditLimit (0..1+)
availableCredit(doc, cardId): Minor | null       // shared availability; null when manual FX is missing
nextDueDate(doc, cardId, today): string
```
*Advances need no new entity:* a `Movement{transfer}` payment dated before the due date lowers
debt + utilization instantly.

**Savings**
```ts
goalProgress(doc, goalId): { reservedMinor: Minor; targetMinor: Minor; percent: number }
earmarkedForAccount(doc, accountId): Minor
overcommittedSavings(doc): Array<{ accountId; earmarkedMinor; realBalanceMinor }>  // integrity
```

**Income / expense analytics**
```ts
movementsForMonth(doc, monthKey): Movement[]
totals(doc, monthKey): {
  incomeMinor: CurrencyTotals;
  expenseAccrualMinor: CurrencyTotals;   // devengado — includes credit purchases
  cashOutMinor: CurrencyTotals;          // caja — debit + card payments + contributions
  fixedMinor: CurrencyTotals; flexibleMinor: CurrencyTotals;
}                                        // transfers excluded from income/expense by construction
byCategory(doc, monthKey): Array<{ categoryId; amountMinor; currency }>
byGroup(doc, monthKey):    Array<{ groupId; amountMinor; currency }>
monthlyTrend(doc, months=6): Array<{ month; incomeMinor; expenseMinor; currency }>
budgetPulse(doc, monthKey): Array<{ categoryId; usedMinor; budgetMinor; percent; over }>
budgetPulseByGroup(doc, monthKey): Array<{ groupId; usedMinor; budgetMinor; percent; over }>
```

**Net worth & forecast (enabled by the new model)**
```ts
netWorthByCurrency(doc, asOf?): CurrencyTotals   // Σ accounts + Σ backed savings − Σ card debt
cashFlowForecast(doc, fromDate, horizonDays): Array<{ date; label; amountMinor; kind }>
debtSchedule(doc): Array<{ cardId; dueDate; currentMinor; utilization; availableMinor }>
```

**Combined-currency view (manual FX)**
```ts
combinedTotal(totals: CurrencyTotals, prefs): { minor: Minor; base: string; estimated: true } | null
  // only when prefs.manualFxRate is set; labeled "estimada"; never automatic
```

### Store boundary + integrity — `src/data/validate.ts` + `src/state/store.ts`

Rewrite the store to intents per entity, each routing through `validate`:

- **movements:** `addMovement` (kind-discriminated union input), `editMovement`, `removeMovement`
  (tombstone), `restoreMovement` (trash/undo).
- **accounts:** `upsertAccount`, `archiveAccount` — *guard: account with live movements is
  archive-only, never hard-deleted*.
- **cards:** `upsertCard`, `removeCard` — *guard: `cardDebt ≠ 0` → delete blocked* (mirrors the
  existing `removeCategory` guard at `store.ts:136`).
- **savings:** `upsertGoal`, `allocateSavings` (*guard: `wouldOvercommit` → reject/flag*), `removeGoal`.
- **taxonomy:** `upsert/remove` for `incomeSources`, `categories`, `categoryGroups`,
  `recurringRules` with live-reference guards.
- **preferences:** `setPreference` (incl. `manualFxRate`, `combinedCurrencyView`).
- **profiles:** `createProfile`, `switchProfile`, `upsertProfile` (`kind`, `linkedProfileIds`).
- **undo:** keep `lastAction`; `undo()` reverts it. `mergeRemote`/`replaceActive` retained.

`validate(input, doc)` enforces (fixes today's gaps — `store.ts:70` accepts `NaN`/negatives):
- `amountMinor` finite **integer > 0** (sign comes from `kind`).
- date valid + built at **local noon**.
- every referenced account/card/category/source is **live**.
- currency inherited from the touched account/card (never on the movement).
- returns `{ ok, errors[], quarantine? }`; the store never writes an invalid record.

### Sync merge — `src/sync/merge.ts` (generalize + fix)

- Generalize `mergeById` across **all ten arrays** (today only `transactions`+`categories`,
  `merge.ts:38-39`).
- **Deterministic tie-break:** on equal `updatedAt`, delete wins; else the larger `id` wins →
  makes `merge(a,b) === merge(b,a)` (today it silently keeps local, `merge.ts:23-27` — not commutative).
- **`schemaVersion` guard:** if `remote.meta.schemaVersion !== local`, do not blind-merge — reconcile
  or skip (today it ignores the remote version, `merge.ts:48` → would drop new fields).
- `pruneTombstones` over all arrays (today two, `merge.ts:57-59`).

### Repository — `src/data/repository.ts` (extend)

- `write(key, value): { ok: boolean; quota?: boolean }` so the store can **surface a quota failure**
  instead of the current silent swallow (`repository.ts:21-27`).
- Cross-tab: expose a `BroadcastChannel("flowtracker")` seam (store subscribes) — same-device tabs
  stay in sync.

### Migration — `src/data/migrate.ts` (best-effort + quarantine)

- `MigrationResult += quarantined: Array<{ raw; reason }>` — unmapped records are **reported, not
  dropped** (today `.filter(...)` discards silently, `migrate.ts:142`).
- Map v1 `Transaction` → `Movement` under a synthetic `Account "General"` on `debit`.
- Correct model wins over preserving old data; starting clean is acceptable (ADR-0003).

### Phase A test checklist (`src/data/__tests__/`, runner per D1)

- [ ] **No double-count:** credit purchase + card payment → expense counted **once** (accrual);
      cash drops only on payment; debt rises then falls.
- [ ] **Card cycle:** a charge after `closingDay` lands in the **next** statement (`statementCloseOf`).
- [ ] **Advance:** a transfer dated before due date lowers `utilization` immediately.
- [ ] **Earmark integrity:** reservation ≤ real balance; `overcommittedSavings` flags a breach.
- [ ] **Transfers invisible to P&L:** `totals` income/expense unaffected by any transfer.
- [ ] **Accrual vs. cash:** the two differ exactly by unpaid credit purchases.
- [ ] **Integer money / rounding:** no float drift; `toMinor`/`formatMoney` round-trip; equality invariants exact.
- [ ] **Per-currency:** `balancesByCurrency` never sums PEN+USD; `combinedTotal` only with manual rate.
- [ ] **Net worth:** accounts + backed savings − card debt, per currency.
- [ ] **Merge:** `mergeById` commutative under `updatedAt` ties; schemaVersion guard holds; tombstones survive.
- [ ] **Validation:** store rejects `NaN`/negative/zero/dead-ref; quarantine captures unmapped import rows.
- [ ] **Build:** `npm run build` (tsc -b) green.

---

## Phase B — Delete legacy, wire UI to the store

**Files:** delete `src/types.ts`, `src/data.ts`; remove inline `localStorage` in `App.tsx`
(`App.tsx:31,32,128-185`). Add `src/state/useStore.ts` (`useSyncExternalStore` hook). `App.tsx`
reads the snapshot and calls store intents.

- Rewire `TransactionDialog.tsx` off `../types` (`:3`) and off resolved `category.icon`/`category.color`
  (`:143,147`) onto store `Category` (`iconKey`/`colorRole`) — add `src/lib/categoryVisual.ts`
  (`iconComponentFor(iconKey)`, `glyphFor(emoji?, iconKey)`). Replace hardcoded `today` (`:14`) with
  `todayISO()`.
- **Verify:** app boots on the store, existing importer maps prior data, all current screens render.
  QA: `npm run build`, `qa:behavior`, `qa:a11y`.

## Phase C — 6-section navigation

Build **Crédito**, **Cuentas**, **Ahorros**; expand **Análisis**; keep Ingresos/Gastos.
Reuse `Charts.tsx` (`DonutChart`/`TrendChart`). Extend `TransactionDialog` with `paymentMethod`,
account/card picker, and `time?`. Each card = 4–5 derived numbers (legible, not a bank portal).
New charts: accrual-vs-cash, spending pace + projection, hour heatmap (`time?`), goal progress,
debt evolution, utilization history, **net worth over time**. Every chart carries an `sr-only` table.

## Phase D — Categories: emojis + macro-groups

Emoji field on category/group/source/account/goal (free glyph + curated suggestions, no picker
lib); `CategoryGroup` with color-by-group; `aria-label` on every emoji. **Gate:** the identity
"no emoji" amendment is ratified in `identity.json` via `create-app-identity` at the freeze
(recorded in `product-brief-v2.md`) — this phase consumes that ratification, it doesn't grant it.

## Phase E — Guidance layer + disclaimer (ADR-0004)

`src/lib/guidance.ts` (isolated), the factual-phrase engine, word blacklist, persistent
"no es asesoría licenciada" disclaimer, accessible `KpiTile`. **Zero** investment output.
Tests assert the disclaimer renders and no blacklisted verb is emitted.

## Phase F — Shared profile (single-owner) + joint goals

`Profile.kind:"shared"` + `linkedProfileIds`; joint goals via `linkedProfileIds`; `paidBy` + `split`
per movement; Splitwise-lite settlement that posts the balancing transfer. 100% local; does **not**
reopen the ADR-0002 sync-scope gate.

---

## End-to-end verification (per redesign note §Verificación)

1. Selector tests first (double-count, card cycle, earmark) — Phase A.
2. Importer: prior data → new model without crashes; transfers invisible to composition/trend.
3. Runtime (visual-ui-inspector): walk the 6 sections; credit purchase shows in Crédito + Análisis;
   pay card → cash drops, expense does not rise; create goal → available-real adjusts; toggle
   per-currency vs. combined-with-manual-rate.
4. House QA: `npm run build`, `qa:a11y | qa:house | qa:behavior`.
5. Disclaimer present; no investment recommendations.

---

## Dependency order (what blocks what)

```
A (data foundation + tests)  ──►  B (delete legacy + wire UI)  ──►  C (6 sections)
                                                                     │
                                            D (emojis) ◄── freeze ratifies emoji rule
                                            E (guidance)   ─ independent of D
                                            F (shared)     ─ after C
```

A is the gate. Approve §0 (D1–D4) and I start with `src/data/money.ts`.
