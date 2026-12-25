# ADR-0009 — Household member advances, the cash box, and the interpersonal position

- Status: proposed (2026-09-18)
- Owner: lead agent; the product owner approved the direction (household as a destination,
  contributions with an optional cap, alerts inside the app) on 2026-09-18.
- Relates to: [ADR-0005](0005-multi-user-workspaces-and-sync.md) (workspaces, privacy
  boundaries, the five mancomunado cases), [ADR-0003](0003-data-architecture-v3-unified-ledger.md)
  (unified ledger, referential integrity, currency inherited from the ledger touched),
  [ADR-0004](0004-guidance-layer-and-disclaimer.md) (the readings stay factual).

## Context

ADR-0005 named the case but never resolved it. Case 3 says a shared expense paid personally
"registra en el workspace compartido quién adelantó el dinero y cómo se divide", and the
privacy boundary says "una cuenta personal nunca se referencia desde un evento compartido"
(L46). Meanwhile ADR-0003 requires every movement to reference a live account or card, and
derives a movement's currency from the ledger it touches; `validateMovement` enforces exactly
that, with no third branch.

So a house expense paid with a member's own Yape, cash or card had nowhere to live: the shared
book cannot name the account it left, and cannot record an expense without naming something.
**No ADR resolved this.** The product owner's flow makes it the common case rather than an edge
one: most of their house spending is paid with his personal instruments, at places where a card
is not accepted, and the card is settled at the start of the next month.

Two further points came from him and shape the model: the contribution is a fixed amount one
member can give ("Rocco pone 500 y yo el resto", with the cap explicitly meant as protection
for a month somebody cannot give more), and what they owe each other **carries over** rather
than closing monthly.

## Decision

### 1. The cash box is the anchor

The shared profile holds one `Account` marked `liquidity: "caja"`, held by every member. A
house expense someone advanced is charged against it, and a second leg replenishes it in the
same write, so **its balance is always zero**. That invariant is the definition, not a
side effect.

`liquidity` carries the mark rather than `kind`, because `Account.kind` is a closed `z.enum`:
a new value there would make every older build reject documents it cannot read. `liquidity` is
not in the schema at all, so this costs no migration and `SCHEMA_VERSION` stays 3.

### 2. A shared leg names a `profileId`, never a personal ledger

The replenishing leg, the contribution leg and the settlement leg all identify the member by
their `profileId` used as an opaque handle. This is what satisfies L46 while still saying who
is owed. `refExists` already trusts a foreign leg and `legIs` already keeps it out of local
balances, so no validation changed.

This rule is easy to break and was broken three times during implementation, each time caught
by reading the stored JSON rather than the code: **any leg written into the shared book must
name a `profileId`, never an account or card of somebody's own.**

### 3. The private leg is asymmetric, because the economic fact is

Cash, Yape, Plin and debit **left the account today**, so the private leg is a transfer and the
balance drops now. A credit card took nothing out — it raised a debt — so the private leg stays
an ordinary `credit` expense carrying `advanceFor`. Any other shape would force `cardDebt`,
`cardCharges` and the whole Crédito domain to be rewritten.

`advanceFor` also keeps the advance out of the payer's own spending analysis: it is their
outflow, not their consumption. It stays fully present in `cardDebt`, `accountBalance` and cash
out, which is where it is real.

### 4. The position is cumulative, and it closes against the money the house holds

`householdPositions` derives, per member: what they advanced, what they contributed, their
share, what was settled, and the net. It is cumulative because the cycle crosses the month end
and settlements arrive late and partial; a monthly position would show a phantom debt every
31st and forget the remainder in silence.

The identity that governs it:

> **Σ positions = balance of the joint account + balance of the cash box** (and the box is 0)

What the house holds is exactly what it owes, or is owed. Two consequences were **forced by
this identity rather than chosen**: spending paid from the joint account counts in everybody's
share (leaving it out breaks the identity immediately), and income the house receives on its
own lowers what everybody must put in, because that money belongs to the members too.

### 5. The split rule is monthly, with an optional cap

`Preferences.householdSplitRule` holds an optional `capMinor` per member. A capped member pays
the **lesser** of their even share and their cap; the rest cover the remainder. The cap is a
ceiling, not a quota: a cheap month never charges it. Resolving it needs a loop, not one pass,
because freeing one member raises what the others owe and can push a second over their own cap.

The agreement lives in the month, not in each purchase. Modelling it per expense is what made
cents drift — eight expenses, eight roundings. A per-movement `split` still wins where one
purchase genuinely divides differently.

### 6. Settling is a transfer, never an expense

Paying a member back is not the house spending again: it already spent when they fronted it.
"Pagamos la tarjeta con lo de la cuenta común" is one act with two legs, exactly ADR-0005 case
4, and the month's spending must not move.

### 7. Lo pagado por encima de la parte pasa al depósito siguiente (2026-12-24)

Una compra de la casa mayor que la parte de quien la paga dejaba un excedente que se perdía de
vista al cerrar el ciclo. Gonzalo escogió que se descuente de sus próximos depósitos, uno tras
otro, hasta terminarse; quien lo prefiera registra la devolución.

- Solo cuentan las compras. Un depósito mayor al previsto se queda en la cuenta común.
- También pasa lo comprado entre el depósito y el día acordado.
- Rige desde el ciclo que abre el 25 de diciembre de 2026: los anteriores tienen registros
  incompletos. No se guarda ningún dato: se calcula de los movimientos.

### 8. El presupuesto y el porcentaje cambian desde un ciclo (2026-12-24)

Un monto ajustado volvía al anterior al segundo ciclo y un porcentaje nuevo cambiaba los ciclos
cerrados. Gonzalo aprobó que lo decidido valga desde el ciclo elegido.

- Un monto vale «Desde enero» o «Solo enero». Apagar una partida vale solo en ese ciclo, porque
  hay compras que no tocan todos los meses. Retirarla la saca desde un ciclo.
- Un porcentaje vale desde el ciclo actual o el siguiente. Se propone el siguiente si alguien ya
  depositó o pasó un día acordado: si no, la casa pediría más que el total.
- Los campos nuevos son opcionales (`onlyThisCycle`, `onwardMinor`, `shareUntil`) y no se
  reescribe nada guardado. Una versión anterior de la app los conserva sin usarlos.
- Lo guardado antes vale en adelante desde el ciclo que abre el 25 de diciembre de 2026.

### 9. El saldo de un ciclo cerrado tiene un destino (2026-12-24)

El dinero que la casa no usó en un ciclo quedaba en la cuenta común sin que nadie lo decidiera.
Gonzalo aprobó decirlo al cerrar el ciclo, con tres destinos, y lo llamó «Saldo de enero».

- Es lo que entró a la cuenta común en ese ciclo menos lo que salió, sin los pagos pendientes ni
  lo que falta descontar. Lo de ciclos anteriores no se ofrece otra vez.
- «Conservar» es lo propuesto y no guarda nada. «Descontar del próximo depósito» lo reparte según
  lo que le tocaba a cada persona en ese ciclo, y va en los depósitos del ciclo actual, o del
  siguiente si alguien ya depositó. «Pasar a Ahorro» es una transferencia dentro de la casa.
- El destino se cambia mientras el descuento no se haya usado en un depósito.
- Se anuncia desde S/ 50.00 y desde el ciclo que abre el 25 de diciembre de 2026.
- Los campos nuevos son opcionales (`saldoCredit`, `saldoOf`). Una versión anterior de la app los
  conserva, pero muestra el depósito sin el descuento hasta que se actualiza.

### 10. Quien se une participa desde que entra (2026-12-25)

Con S/ 300.00 ya gastados, la persona que aceptaba la invitación veía un depósito previsto de
S/ 150.00. Gonzalo decidió que participe desde la fecha en que entra.

- Al aceptar la invitación se guarda el día y la hora en su acuerdo (`joinedOn`, `joinedAt`). Lo
  anterior se reparte entre quienes ya estaban. El mismo día decide la hora del registro.
- Un gasto va por su fecha y un pago pendiente, por su vencimiento. De un presupuesto, lo gastado
  antes es de quienes estaban y el resto se reparte.
- Las cuotas de una compra anterior siguen a cargo de quienes estaban, salvo que la compra tenga su
  propio reparto. Lo que pagó quien entra se reparte siempre.
- Una casa sin esa fecha calcula igual que antes. Tampoco se escribe para quien vuelve a una casa ni
  para quien ocupa un lugar que la casa ya le daba: los dos ya participaban.
- Restaurar una copia de antes del ingreso, de la casa o de todos los perfiles, conserva la fecha.
- Una versión anterior de la app reparte todo hasta que se actualiza. Si es la de quien entra, la fecha
  no se guarda y actualizar después no la agrega.

## Consequences

- Each act is recorded **from the book that knows the data that act needs**: the house expense
  and the contribution from the payer's personal profile, because only it knows their Yape,
  their card and their accounts. The shared book resolves what only it knows — which account is
  the joint one.
- The model survives sync without being redone: when the other member's private book is not on
  this device, the shared legs alone already make their position correct.
- `householdCoverage` and `householdCardId` are deprecated, not deleted: they asked only about a
  credit card inside the shared profile and therefore ignored cash, Yape and Plin — most of this
  household's spending. `householdSettlementCoverage` replaces the question.
- One silent failure had to be surfaced rather than prevented: a contribution recorded as
  ordinary income into the joint account lowers everybody's share, possibly to zero.
  `houseIncomeNotice` names it without deciding it is wrong, because a house can genuinely be
  paid.

## Explicitly out of scope

- **System notifications.** Due-date alerts live inside the app and the UI says so: if you do
  not open FlowTracker, there is no alert. A service worker and permissions are a separate step.
- **The other member writing from their own device.** That is the sync phase (ADR-0005/0006) and
  still waits on its human gate, including the v4 migration.
- **Deduplication when both record the same expense.** Mitigated later by idempotency on
  `linkId`; today a single device makes it unreachable.
