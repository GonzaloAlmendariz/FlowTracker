/* El ciclo de la casa en una sola lectura (Gonzalo, 2026-09-26).
 *
 * Lo que la casa quiere saber al abrir: cuánto queda de cada partida, cuánto
 * pone cada uno el día del abono y qué viene. Todo sale de lecturas que ya
 * existen —el plan del ciclo, el reparto con tope, los aportes—; lo nuevo es la
 * REGLA del abono que acordaron:
 *
 *   «Lo adelantado se descuenta del abono, cada quien paga su tarjeta y la casa
 *    nunca paga tarjetas.»
 *
 * Así que el abono de cada persona es su parte del plan menos lo que ya puso de
 * su bolsillo DESDE EL ABONO ANTERIOR. Lo que adelanta después del día del
 * abono no se pierde ni tiene que cuadrar dentro del mes: queda a su favor para
 * el siguiente. Tampoco se pierde lo que pagó por encima de su parte: pasa de un
 * ciclo al otro hasta terminarse. El presupuesto, en cambio, va por la fecha del gasto: la comida
 * del 5 cuenta en la bolsa del ciclo del 5, la haya pagado quien sea.
 *
 * Una cuota (la lavadora en tres) pesa lo de SU ciclo en las dos cuentas: en la
 * partida y en lo adelantado, porque la tarjeta también se la cobra de a una. */
import { memoByDoc } from "./memo";
import { addDays, addMonths, compareISO, daysBetween, financialMonthKeyOf, financialMonthRange, isWithinRange, todayISO, type FinancialMonthRange } from "./dates";
import type { Minor } from "./money";
import { splitMinor } from "./money";
import type { Account, ExpenseMovement, Movement, ProfileDocument, Split, TransferMovement } from "./model";
import {
  householdAgreementsOf,
  householdCashBoxId,
  householdCommonAccountId,
  householdContributions,
  householdCyclePlan,
  householdDueInCycle,
  householdFunding,
  cuotaPeople,
  houseJoinsOf,
  isLive,
  shareOut,
  splitWeights,
  monthsBetweenKeys,
  quotaInDepositOn,
  accountBalance,
  checkpointAt,
  movementCurrency,
  confirmedRecurrenceDates,
  isUndatedRule,
  skippedBy,
  duesFloor,
  type HouseholdCyclePlan,
  type HouseholdPlanReading,
  type KnownCashEvent
} from "./selectors";

export type PartidaKind = "bolsa" | "fecha" | "cuota";

export interface Partida {
  key: string;
  line: HouseholdPlanReading;
  kind: PartidaKind;
  label: string;
  glyph?: string;
  categoryId?: string;
  plannedMinor: Minor;
  spentMinor: Minor;
  /** Bolsa: lo que queda. Con fecha: lo que falta pagar (0 si ya se pagó). */
  remainingMinor: Minor;
  included: boolean;
  estimated: boolean;
  dueOn?: string;
  /** Con fecha: ya se registró su pago en el ciclo. */
  paid: boolean;
  /** Fecha del pago dentro del ciclo. Una cuota no la tiene: su gasto es la
   *  compra (la cama, el 17 oct.), que cae en otro ciclo, y decir «Pagado el
   *  17 oct.» en el ciclo del 25 nov. confundía la compra con la cuota. */
  paidOn?: string;
  /** Sólo cuotas: la compra entera de la que sale, para decir de dónde viene
   *  la cifra (S/ 400.07 de S/ 2,000.35 en 5) junto a la fila de la compra. */
  purchase?: { amountMinor: Minor; date: string };
  payers: string[];
  movementIds: string[];
  spread?: { index: number; count: number };
}

export interface CycleEvent {
  date: string;
  kind: "abono" | "pago" | "cierre";
  label: string;
  glyph?: string;
  /** Para el color: la categoría de la partida, o el integrante del abono. */
  categoryId?: string;
  profileId?: string;
  done?: boolean;
}

/** La parte de alguien en una cuota de la casa. No es aporte: el aporte sostiene
 *  la casa y la cuota paga una compra que termina (Gonzalo, 2026-12-23: «hay que
 *  separar bien lo que se aporta a la casa de las cuotas»). */
export interface AporteCuota {
  key: string;
  label: string;
  amountMinor: Minor;
  /** Lo ya puesto de esa parte: entera si la pagó directo; si va en el depósito,
   *  sólo cuando el depósito llegó. */
  putMinor: Minor;
  index: number;
  count: number;
  /** `directo`: la pagó con su tarjeta. `deposito`: va dentro de su depósito. */
  via: "directo" | "deposito";
}

export interface AbonoMember {
  profileId: string;
  /** El día acordado de su abono en este ciclo, si lo declaró. */
  dueOn?: string;
  /** Su parte del plan, ya con el tope aplicado. */
  shareMinor: Minor;
  /** Lo que puso de su bolsillo en gastos de la casa desde el abono anterior. */
  advancedMinor: Minor;
  /** Lo que la casa ya le devolvió en esa misma ventana. */
  returnedMinor: Minor;
  /** Lo que ya depositó en la cuenta común en este ciclo. */
  depositedMinor: Minor;
  /** Lo que le falta depositar: parte − adelantado + devuelto − depositado. */
  toDepositMinor: Minor;
  /** Lo que se anuncia como «Falta». Es `toDepositMinor` mientras el depósito
   *  está por llegar; con el ciclo cerrado, o pasado su día y ya depositado algo,
   *  es 0: aportar menos de lo previsto no es deberle a la casa (Gonzalo, 2026-12-22). */
  pendingMinor: Minor;
  /** Lo que puso por encima de su parte en este ciclo, en compras y en depósitos. */
  overMinor: Minor;
  /** El excedente en compras del ciclo anterior: baja el depósito de éste. */
  carriedMinor: Minor;
  /** El excedente en compras de este ciclo: baja el depósito del siguiente. Un
   *  depósito mayor al previsto no entra: se queda en la cuenta común. */
  carryOutMinor: Minor;
  /** Lo que baja su depósito por el saldo de un ciclo cerrado. */
  saldoMinor: Minor;
  /** De qué ciclos cerrados viene ese saldo. */
  saldoFrom: string[];
  /** Lo adelantado DESPUÉS del día del abono y hasta el siguiente, que lo descuenta. */
  nextCreditMinor: Minor;
  /** Cuotas con reparto propio que pagó con su tarjeta: la parte de los demás,
   *  que la casa le devuelve en efectivo desde la cuenta común. */
  owedBackMinor: Minor;
  /** Lo que la casa todavía le debe por esas cuotas, sumando ciclos
   *  anteriores y descontando lo que ya le devolvió. */
  owedBackPendingMinor: Minor;
  /** Lo devuelto sin decir qué gasto era, ya sin la parte que cubrió cuotas. */
  unlinkedReturns: { date: string; amountMinor: Minor }[];
  owedBackItems: { movementId: string; label: string; amountMinor: Minor }[];
  /** Pagó una cuota con su tarjeta y su propia parte va en su depósito. */
  ownInDeposit: boolean;
  /** Su parte de las cuotas de este ciclo. */
  cuotas: AporteCuota[];
  /** Lo que puso, partido en tres que suman `depositado + adelantado − devuelto`:
   *  el aporte a la casa, su parte de las cuotas y los gastos que pagó. */
  aporteMinor: Minor;
  cuotasPutMinor: Minor;
  gastosMinor: Minor;
}

export interface HouseCycle {
  cycle: string;
  range: FinancialMonthRange;
  today: string;
  /** Día del ciclo (1..days) y su largo, para la marca de «hoy». */
  day: number;
  days: number;
  plan: HouseholdCyclePlan;
  partidas: Partida[];
  plannedMinor: Minor;
  /** Lo que se reparte: el plan, o lo gastado si el ciclo no tiene plan. */
  targetMinor: Minor;
  spentMinor: Minor;
  unplannedMinor: Minor;
  events: CycleEvent[];
  members: AbonoMember[];
  /** Saldo de la cuenta común hoy. */
  commonBalanceMinor: Minor;
  /** El último día en que la cuenta común tuvo un movimiento anotado o se
   *  cuadró con el banco. Sin cuenta común, ausente. */
  commonLastActivity?: string;
  currency: string;
  /** La parte de cada integrante en cada cuota del ciclo, en su orden. Solo si
   *  alguien se unió a la casa después. */
  cuotaShares?: Minor[][];
}

/** Desde cuándo la cuenta común empezó otra vez. Un ajuste de saldo no cuenta. */
const restartPoint = (account: Account | undefined, asOf: string) => checkpointAt(account?.checkpoints?.filter((cp) => !cp.adjust), asOf);

const signed = (m: ExpenseMovement) => (m.refundOf ? -m.amountMinor : m.amountMinor);

/** Un gasto que alguien pagó de su bolsillo de una vez, sin cuotas repartidas por ciclo. */
const isLoosePurchase = (m: Movement, cashBoxId?: string): m is ExpenseMovement =>
  m.kind === "expense" && m.linkId != null && m.accountId === cashBoxId && !m.refundOf && (m.householdSpread?.count ?? 0) < 2;

/** Lo que alguien pagó fuera del presupuesto antes de que entrara nadie más. No se
 *  descuenta de su depósito: ese monto no está en lo que se reúne entre todos, y
 *  descontarlo lo terminaba cubriendo quien entró después. Lo que la casa ya le
 *  devolvió sigue igual. Vale desde el ciclo en que entra la otra persona. */
const ownBeforeJoin = (doc: ProfileDocument, cycle: string, members: string[], currency: string): Set<string> => {
  const joins = [...houseJoinsOf(doc, members).values()].map((join) => join.on);
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  if (!joins.some((on) => compareISO(on, financialMonthRange(cycle, startDay).endDate) <= 0)) return new Set();
  const cashBoxId = householdCashBoxId(doc);
  const returned = new Set(doc.movements.flatMap((m) => (isLive(m) && m.kind === "transfer" && m.returnOf ? [m.returnOf] : [])));
  const unplanned = new Map<string, Set<string>>();
  const unplannedIn = (of: string) => {
    const plan = unplanned.has(of) ? undefined : householdCyclePlan(doc, of, currency);
    if (plan) unplanned.set(of, new Set(plan.plannedMinor > 0 ? plan.unplanned.map((row) => row.movementId) : []));
    return unplanned.get(of)!;
  };
  const own = new Set(doc.movements.filter((m) => isLive(m) && isLoosePurchase(m, cashBoxId) && !returned.has(m.linkId!)
    && cuotaPeople(doc, members, m, cycle).length === 1 && unplannedIn(financialMonthKeyOf(m.date, startDay)).has(m.id)).map((m) => m.id));
  for (const m of doc.movements) if (m.kind === "expense" && m.refundOf && own.has(m.refundOf)) own.add(m.id);
  return own;
};

export const isSaldoTransfer = (m: Movement): m is TransferMovement & { saldoOf: string } => isLive(m) && m.kind === "transfer" && m.saldoOf != null;

/** Lo que se le descuenta a alguien por el saldo de ciclos cerrados. Si otro
 *  aparato pasó ese mismo saldo a Ahorro, manda el movimiento: el dinero ya no
 *  está en la cuenta común. */
export const saldoCreditsOf = (doc: ProfileDocument, profileId: string): { closed: string; cycle: string; amountMinor: Minor }[] => {
  const entries = Object.entries((doc.householdAgreements ?? []).find((row) => isLive(row) && row.profileId === profileId && row.saldoCredit)?.saldoCredit ?? {});
  if (!entries.length) return [];
  const saved = new Set(doc.movements.filter(isSaldoTransfer).map((m) => m.saldoOf));
  return entries.filter(([closed, credit]) => credit.amountMinor > 0 && !saved.has(closed)).map(([closed, credit]) => ({ closed, ...credit }));
};

/** Desde qué ciclo se descuenta el excedente en compras. Los anteriores tienen
 *  registros incompletos (Gonzalo, 2026-12-23) y bajarían un depósito sin motivo. */
const EXCEDENTE_DESDE = "2026-12-25";

const readHouseCycle = (
  doc: ProfileDocument,
  cycle: string,
  members: string[],
  asOf = todayISO(),
  currency = "PEN"
): HouseCycle => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const range = financialMonthRange(cycle, startDay);
  const plan = householdCyclePlan(doc, cycle, currency);
  const funding = householdFunding(doc, cycle, members, currency);
  const categories = new Map((doc.categories ?? []).filter(isLive).map((c) => [c.id, c]));
  const movements = new Map(doc.movements.filter(isLive).map((m) => [m.id, m]));
  const days = daysBetween(range.startDate, range.endDate) + 1;
  const clampedToday = compareISO(asOf, range.startDate) < 0 ? range.startDate : compareISO(asOf, range.endDate) > 0 ? range.endDate : asOf;
  const day = daysBetween(range.startDate, clampedToday) + 1;

  const partidas: Partida[] = plan.lines.map((line) => {
    const kind: PartidaKind = line.kind === "cuota" ? "cuota" : line.kind === "asignado" ? "bolsa" : "fecha";
    const ids = line.movementIds ?? [];
    const found = ids.map((id) => movements.get(id)).filter((m): m is ExpenseMovement => m?.kind === "expense");
    const payers = [...new Set(found.map((m) => m.paidBy).filter((id): id is string => Boolean(id)))];
    const paidOn = kind === "cuota" ? undefined : found.map((m) => m.date).sort(compareISO).at(-1);
    const bought = kind === "cuota" ? found[0] : undefined;
    /* Un pago devuelto entero se hizo: no vuelve a quedar pendiente, igual que en el libro personal. */
    const paid = kind !== "bolsa" && (line.actualMinor > 0 || (kind === "fecha" && found.some((m) => !m.refundOf)));
    const remainingMinor = kind === "bolsa" ? line.plannedMinor - line.actualMinor : paid ? 0 : line.plannedMinor;
    return {
      key: line.lineId ?? line.ruleId ?? line.movementId ?? line.label,
      line,
      kind,
      label: line.label,
      glyph: line.categoryId ? categories.get(line.categoryId)?.emoji : undefined,
      categoryId: line.categoryId,
      plannedMinor: line.plannedMinor,
      spentMinor: line.actualMinor,
      remainingMinor,
      included: line.included,
      estimated: Boolean(line.estimated),
      dueOn: line.dueOn,
      paid,
      paidOn,
      purchase: bought ? { amountMinor: signed(bought), date: bought.date } : undefined,
      payers: kind === "cuota" && line.payerProfileId ? [line.payerProfileId] : payers,
      movementIds: ids,
      spread: line.spread
    };
  });

  /* El abono, persona por persona. La ventana de lo adelantado va del abono
     anterior (excluido) al de este ciclo (incluido). Sin día acordado, la
     ventana es el ciclo entero: no hay otra fecha que la cierre. */
  const agreements = householdAgreementsOf(doc);
  const cashBoxId = householdCashBoxId(doc);
  const previousCycle = financialMonthKeyOf(addDays(range.startDate, -1), startDay);
  const contributions = householdContributions(doc, cycle, members, currency);

  /* La parte de cada quien en una cuota con reparto propio, con la MISMA
     división que usa el reparto del ciclo (`householdPlanShares`). Sin reparto
     propio la cuota sigue el acuerdo general y se descuenta entera del abono. */
  const ownSplitPart = (m: ExpenseMovement, cuota: Minor, profileId: string, ofCycle: string): { mine: Minor; others: Minor } | undefined => {
    /* Su parte va en su depósito: la casa le devuelve la cuota entera. */
    if (quotaInDepositOn(m, ofCycle)) return { mine: 0, others: cuota };
    if (!m.split || !members.includes(profileId)) return undefined;
    const people = cuotaPeople(doc, members, m, ofCycle);
    const mine = shareOut(cuota, splitWeights(m.split, people))[people.indexOf(profileId)] ?? 0;
    return { mine, others: cuota - mine };
  };

  /* Retomar la cuenta común desde el saldo del banco es empezar de cero
     (Gonzalo, 2026-12-12: «la casa también está empezando de 0»): las cuotas de
     ciclos que terminaron antes de ese día se dan por saldadas, y las
     devoluciones de antes no se cruzan con las de ahora. Un ajuste de saldo no:
     corregir S/ 3.00 borraba lo que la casa debía devolver (2026-12-25). */
  const commonId = householdCommonAccountId(doc, members);
  const restart = restartPoint(doc.accounts.find((account) => account.id === commonId), asOf);
  const restartCycle = restart ? financialMonthKeyOf(restart.date, startDay) : undefined;
  const restartFrom = restartCycle ? financialMonthRange(restartCycle, startDay).startDate : undefined;

  /* Lo que cada quien pone del plan general, ya con porcentajes y topes: así se
     parte una cuota sin reparto propio cuando va en los depósitos. */
  const generalWeights = funding.generalWeights ?? members.map((id, index) => Math.max(0,
    (funding.members.find((row) => row.profileId === id)?.dueMinor ?? 0)
    - plan.lines.filter((line) => line.included && line.split && line.plannedMinor !== 0)
      .reduce((total, line) => total + (shareOut(line.plannedMinor, splitWeights(line.split!, members))[index] ?? 0), 0)));

  /* Lo que pesa cada quien en una cuota. Quien se unió después de la compra no la
     paga, salvo que tenga su propio reparto. */
  const cuotaWeights = (line: HouseholdPlanReading): number[] => {
    const bought = movements.get(line.movementId ?? "");
    const people = bought?.kind === "expense" ? cuotaPeople(doc, members, bought, cycle) : members;
    const own = line.split ? splitWeights(line.split, people) : undefined;
    const weights = members.map((id, index) => (!people.includes(id) ? 0 : own ? own[people.indexOf(id)]! : generalWeights[index]!));
    return own || people.length === members.length || weights.some((weight) => weight > 0) ? weights : members.map((id) => (people.includes(id) ? 1 : 0));
  };

  /* «Empezar de cero» sin descontar las compras anteriores: desde el ciclo del
     corte, lo que alguien pagó antes de ese día ya no baja su depósito. */
  const cut = doc.preferences.householdFreshStartForgive ? doc.preferences.householdFreshStartOn : undefined;
  const forgivenBefore = cut && compareISO(range.endDate, cut) >= 0 ? cut : undefined;
  const forgiven = new Set(forgivenBefore ? doc.movements.filter((m) => isLive(m) && isLoosePurchase(m, cashBoxId) && compareISO(m.date, forgivenBefore) < 0).map((m) => m.linkId) : []);

  /* Los gastos sueltos que alguien adelantó, por su enlace entre los dos libros. */
  const purchases = new Set(doc.movements.filter((m) => isLive(m) && isLoosePurchase(m, cashBoxId)).map((m) => m.linkId));

  /* Lo pagado de más en compras pasa al ciclo siguiente hasta terminarse. Un
     corte que no cuenta las compras anteriores tampoco trae su excedente. */
  const previousStart = financialMonthRange(previousCycle, startDay).startDate;
  const carries = compareISO(previousStart, EXCEDENTE_DESDE) >= 0 && !(forgivenBefore && compareISO(range.startDate, forgivenBefore) <= 0);
  const previousRows = carries ? houseCycle(doc, previousCycle, members, asOf, currency).members : [];

  const own = ownBeforeJoin(doc, cycle, members, currency);

  const memberRows: AbonoMember[] = members.map((profileId) => {
    const carriedMinor = previousRows.find((row) => row.profileId === profileId)?.carryOutMinor ?? 0;
    const agreed = agreements.find((entry) => entry.profileId === profileId)?.contributionDay;
    const dueOn = agreed ? householdDueInCycle(cycle, agreed, startDay) : undefined;
    const windowStart = agreed ? addDays(householdDueInCycle(previousCycle, agreed, startDay), 1) : range.startDate;
    const windowEnd = dueOn ?? range.endDate;
    const inWindow = (date: string) => compareISO(date, windowStart) >= 0 && compareISO(date, windowEnd) <= 0;
    /* El depósito siguiente descuenta hasta su propio día: mirando octubre desde
       enero, los gastos de noviembre en adelante ya son de otros depósitos. */
    const nextDueOn = agreed ? householdDueInCycle(addMonths(`${cycle}-01`, 1).slice(0, 7), agreed, startDay) : undefined;
    const inNextWindow = (date: string) => dueOn != null && nextDueOn != null && compareISO(date, dueOn) > 0 && compareISO(date, nextDueOn) <= 0;

    const lastDeposit = contributions.filter((c) => c.profileId === profileId)
      .map((c) => ({ date: c.date, at: movements.get(c.movementId)?.createdAt ?? 0 }))
      .sort((a, b) => compareISO(a.date, b.date) || a.at - b.at).at(-1);
    const afterDeposit = (m: { date: string; createdAt: number }) => lastDeposit != null
      && (compareISO(m.date, lastDeposit.date) > 0 || (m.date === lastDeposit.date && m.createdAt > lastDeposit.at));
    let afterDepositMinor = 0;
    let advancedMinor = 0;
    let nextCreditMinor = 0;
    let returnedMinor = 0;
    let owedBackMinor = 0;
    let owedToDateMinor = 0;
    const owedBackItems: AbonoMember["owedBackItems"] = [];
    const returns: { date: string; at: number; amountMinor: Minor; ofPurchase: boolean }[] = [];
    const unlinkedReturns: AbonoMember["unlinkedReturns"] = [];
    for (const m of doc.movements) {
      if (!isLive(m)) continue;
      if (m.kind === "expense") {
        if (m.paidBy !== profileId || m.accountId !== cashBoxId || movementCurrency(doc, m) !== currency) continue;
        const spread = m.householdSpread;
        if (spread && spread.count >= 2) {
          // La cuota de ESTE ciclo, como en la partida.
          const index = monthsBetweenKeys(spread.startCycle, cycle);
          if (compareISO(m.date, asOf) > 0) continue;
          const cuotas = splitMinor(signed(m), spread.count);
          /* Con reparto propio («la cama mitad y mitad»), Gonzalo 2026-12-12:
             «esos 230 adicionales los puso Rocco explícitamente por la cama».
             Su parte la paga él con la tarjeta y cuenta como puesta; la de los
             demás la DEVUELVE la casa desde la cuenta común, no baja su abono. */
          const firstOwed = restartCycle ? Math.max(0, monthsBetweenKeys(spread.startCycle, restartCycle)) : 0;
          for (let i = firstOwed; i < Math.min(spread.count, index + 1); i += 1) {
            const own = ownSplitPart(m, cuotas[i], profileId, addMonths(`${spread.startCycle}-01`, i).slice(0, 7));
            if (own) owedToDateMinor += own.others;
          }
          if (index >= 0 && index < spread.count) {
            const own = ownSplitPart(m, cuotas[index], profileId, cycle);
            if (!own) {
              advancedMinor += cuotas[index];
              if (afterDeposit({ date: m.date, createdAt: m.inHouseSince ?? m.createdAt })) afterDepositMinor += cuotas[index];
            } else {
              advancedMinor += own.mine;
              owedBackMinor += own.others;
              if (own.others > 0) owedBackItems.push({ movementId: m.id, label: m.note?.trim() || doc.categories.find((category) => category.id === m.categoryId)?.name || "Cuota", amountMinor: own.others });
            }
          }
          continue;
        }
        if (own.has(m.id) || compareISO(m.date, asOf) > 0 || (forgivenBefore && compareISO(m.date, forgivenBefore) < 0)) continue;
        if (inWindow(m.date)) {
          advancedMinor += signed(m);
          if (afterDeposit({ date: m.date, createdAt: m.inHouseSince ?? m.createdAt })) afterDepositMinor += signed(m);
        } else if (inNextWindow(m.date)) nextCreditMinor += signed(m);
      } else if (m.kind === "transfer") {
        // La casa devolviéndole: sale de una cuenta de la casa hacia su perfil.
        if (m.to.profileId !== profileId || m.from.profileId != null || compareISO(m.date, asOf) > 0) continue;
        if (restartFrom && compareISO(m.date, restartFrom) < 0) continue;
        if (forgivenBefore && (compareISO(m.date, forgivenBefore) < 0 || (m.returnOf && forgiven.has(m.returnOf)))) continue;
        returns.push({ date: m.date, at: m.createdAt, amountMinor: m.amountMinor, ofPurchase: m.returnOf != null && purchases.has(m.returnOf) });
      }
    }

    const shareMinor = funding.members.find((row) => row.profileId === profileId)?.dueMinor ?? 0;
    const depositedMinor = contributions.filter((c) => c.profileId === profileId).reduce((total, c) => total + c.amountMinor, 0);
    /* Lo que la casa le devuelve por esas cuotas no es plata que le «sobre»:
       paga lo que le debía. Sólo lo que pase de ahí vuelve a pedirse. */
    let owedBackPendingMinor = owedToDateMinor;
    for (const ret of returns.reverse().sort((a, b) => compareISO(a.date, b.date) || a.at - b.at)) {
      /* La devolución de una compra salda esa compra, no la cuota pendiente: lo
         que se descontaba del depósito deja de descontarse (Gonzalo, 2026-12-23). */
      const paysCuota = ret.ofPurchase ? 0 : Math.min(owedBackPendingMinor, ret.amountMinor);
      owedBackPendingMinor -= paysCuota;
      if (!ret.ofPurchase && ret.amountMinor > paysCuota) unlinkedReturns.push({ date: ret.date, amountMinor: ret.amountMinor - paysCuota });
      if (inWindow(ret.date)) {
        returnedMinor += ret.amountMinor - paysCuota;
        if (afterDeposit({ date: ret.date, createdAt: ret.at })) afterDepositMinor -= ret.amountMinor - paysCuota;
      } else if (ret.ofPurchase && inNextWindow(ret.date)) nextCreditMinor -= ret.amountMinor;
    }
    const extraReturnedMinor = returnedMinor;
    const purchasesMinor = carriedMinor + advancedMinor - extraReturnedMinor;
    /* El saldo de un ciclo cerrado baja lo que falta depositar, nunca más: lo que
       no se usa sigue en la cuenta común. */
    const credits = saldoCreditsOf(doc, profileId).filter((credit) => credit.cycle === cycle);
    const saldoMinor = Math.min(credits.reduce((total, credit) => total + credit.amountMinor, 0), Math.max(0, shareMinor - purchasesMinor));
    const needMinor = shareMinor - saldoMinor;
    const toDepositMinor = Math.max(0, needMinor - purchasesMinor - depositedMinor);
    /* Pasa lo que sus compras superan su parte y lo que compró después de
       depositar, sin contar lo que depositó por encima de lo previsto. */
    const carryOutMinor = Math.max(0, Math.min(
      purchasesMinor,
      purchasesMinor + depositedMinor - needMinor,
      Math.max(0, purchasesMinor - needMinor) + Math.max(0, afterDepositMinor)
    ));
    /* Una cuota con reparto propio tiene la parte de cada quien; sin él la adelanta
       entera quien la pagó, y los demás la cubren con su aporte. Si va en los
       depósitos, cada quien pone la suya según el acuerdo general. */
    const rest = { directo: Math.max(0, advancedMinor), deposito: depositedMinor };
    const cuotas = partidas.flatMap((partida): AporteCuota[] => {
      if (partida.kind !== "cuota" || !partida.included || !partida.spread) return [];
      const bought = movements.get(partida.line.movementId ?? "");
      const inDeposit = bought?.kind === "expense" && quotaInDepositOn(bought, cycle);
      const direct = partida.line.payerProfileId === profileId && !inDeposit;
      const weights = partida.line.split || inDeposit ? cuotaWeights(partida.line) : undefined;
      const amountMinor = weights
        ? shareOut(partida.plannedMinor, weights)[members.indexOf(profileId)] ?? 0
        : direct ? partida.plannedMinor : 0;
      if (amountMinor <= 0) return [];
      const via = direct ? "directo" : "deposito";
      const putMinor = Math.min(amountMinor, rest[via]);
      rest[via] -= putMinor;
      return [{ key: partida.key, label: partida.label, amountMinor, putMinor, ...partida.spread, via }];
    });
    const settled = compareISO(asOf, range.endDate) > 0 || (dueOn != null && compareISO(asOf, dueOn) > 0 && depositedMinor > 0);
    return {
      profileId,
      dueOn,
      shareMinor,
      advancedMinor,
      returnedMinor: extraReturnedMinor,
      depositedMinor,
      toDepositMinor,
      pendingMinor: settled ? 0 : toDepositMinor,
      overMinor: shareMinor > 0 ? Math.max(0, purchasesMinor + depositedMinor - needMinor) : 0,
      carriedMinor,
      carryOutMinor,
      saldoMinor,
      saldoFrom: credits.map((credit) => credit.closed),
      nextCreditMinor,
      owedBackMinor,
      owedBackPendingMinor,
      unlinkedReturns,
      owedBackItems,
      ownInDeposit: cuotas.some((cuota) => cuota.via === "deposito" && partidas.find((partida) => partida.key === cuota.key)?.line.payerProfileId === profileId),
      cuotas,
      aporteMinor: rest.deposito,
      cuotasPutMinor: cuotas.reduce((total, cuota) => total + cuota.putMinor, 0),
      gastosMinor: advancedMinor - extraReturnedMinor - cuotas.filter((cuota) => cuota.via === "directo").reduce((total, cuota) => total + cuota.putMinor, 0)
    };
  });

  /* Lo que viene, en el orden del ciclo: los abonos y las partidas con fecha
     que entran. Una partida apagada no se anuncia. */
  const events: CycleEvent[] = [];
  const abonoDates = new Map<string, string[]>();
  for (const row of memberRows) if (row.dueOn) abonoDates.set(row.dueOn, [...(abonoDates.get(row.dueOn) ?? []), row.profileId]);
  for (const [date, who] of abonoDates) {
    events.push({ date, kind: "abono", label: "Depósito", glyph: "🏦", profileId: who.length === 1 ? who[0] : undefined,
      /* Sin nada que poner todavía, el día del abono no está «hecho». */
      done: who.every((id) => { const row = memberRows.find((entry) => entry.profileId === id); return !!row && row.shareMinor > 0 && row.toDepositMinor === 0; }) });
  }
  for (const partida of partidas) {
    if (partida.kind !== "fecha" || !partida.included || !partida.dueOn || !isWithinRange(partida.dueOn, range)) continue;
    events.push({ date: partida.dueOn, kind: "pago", label: partida.label, glyph: partida.glyph, categoryId: partida.categoryId, done: partida.paid });
  }
  events.sort((a, b) => compareISO(a.date, b.date) || a.label.localeCompare(b.label, "es-PE"));

  return {
    cycle,
    range,
    today: asOf,
    day,
    days,
    plan,
    partidas,
    plannedMinor: plan.plannedMinor,
    targetMinor: funding.targetMinor,
    spentMinor: plan.actualMinor,
    unplannedMinor: plan.unplannedMinor,
    events,
    members: memberRows,
    commonBalanceMinor: commonId ? accountBalance(doc, commonId, asOf) : 0,
    commonLastActivity: commonId ? lastActivityOf(doc, commonId, asOf) : undefined,
    currency,
    ...(funding.generalWeights ? {
      cuotaShares: partidas.filter((partida) => partida.kind === "cuota" && partida.included).map((partida) => shareOut(partida.plannedMinor, cuotaWeights(partida.line)))
    } : {})
  };
};

/** El ciclo de la casa, una vez por versión del libro: guardar un gasto lo pedía
 *  veinte veces con los mismos datos. */
export const houseCycle = memoByDoc(readHouseCycle);

/** Lo próximo que deposita cada persona, con el ciclo del que sale: el de este
 *  ciclo mientras siga pendiente y, ya hecho, el del siguiente. Es la única
 *  cuenta de «Depósito previsto»: el menú, Ciclo, Aportes y el registro la leen. */
export interface NextDeposit { cycle: string; row: AbonoMember; amountMinor: Minor }

export const nextDeposits = (doc: ProfileDocument, members: string[], asOf = todayISO(), currency = "PEN"): NextDeposit[] => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const view = houseCycle(doc, financialMonthKeyOf(asOf, startDay), members, asOf, currency);
  let after: HouseCycle | undefined;
  return view.members.flatMap((row): NextDeposit[] => {
    if (row.pendingMinor > 0) return [{ cycle: view.cycle, row, amountMinor: row.pendingMinor }];
    after ??= houseCycle(doc, financialMonthKeyOf(addDays(view.range.endDate, 1), startDay), members, asOf, currency);
    const next = after.members.find((entry) => entry.profileId === row.profileId);
    return next && next.shareMinor > 0 ? [{ cycle: after.cycle, row: next, amountMinor: next.pendingMinor }] : [];
  });
};

/** El depósito del ciclo anterior que nadie registró. Un ciclo cerrado no
 *  reclama (Gonzalo, 2026-12-22): se pregunta una vez, y «No se hizo» lo cierra.
 *  Con la cuenta común retomada desde el banco después de ese día, el saldo ya
 *  lo cuenta y no hay nada que preguntar. */
export const unrecordedDeposit = (doc: ProfileDocument, profileId: string, members: string[], asOf = todayISO(), currency = "PEN"): { cycle: string; dueOn: string; amountMinor: Minor } | undefined => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const current = financialMonthRange(financialMonthKeyOf(asOf, startDay), startDay);
  const cycle = financialMonthKeyOf(addDays(current.startDate, -1), startDay);
  if ((doc.householdAgreements ?? []).some((row) => isLive(row) && row.profileId === profileId && row.depositSkippedFor === cycle)) return undefined;
  const mine = houseCycle(doc, cycle, members, asOf, currency).members.find((row) => row.profileId === profileId);
  const common = doc.accounts.find((account) => account.id === householdCommonAccountId(doc, members));
  if (!mine?.dueOn || !common || mine.depositedMinor > 0 || mine.toDepositMinor <= 0) return undefined;
  const since = [common.openingAsOf, restartPoint(common, asOf)?.date, doc.preferences.householdFreshStartOn].filter((date): date is string => Boolean(date));
  if (since.some((date) => compareISO(date, mine.dueOn!) > 0)) return undefined;
  return { cycle, dueOn: mine.dueOn, amountMinor: mine.toDepositMinor };
};

/** Lo que la cuenta común guarda de ciclos anteriores: su saldo, más lo que falta
 *  depositar, menos todo lo que ya tiene destino. Restaba cada gasto que alguien
 *  pagó desde el primer día, aunque un depósito ya lo hubiera descontado, y con
 *  los meses llegaba a cero (2026-12-23). */
export const houseFund = (doc: ProfileDocument, members: string[], asOf = todayISO(), currency = "PEN"): Minor => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const view = houseCycle(doc, financialMonthKeyOf(asOf, startDay), members, asOf, currency);
  const nextCycle = financialMonthKeyOf(addDays(view.range.endDate, 1), startDay);
  // Un aporte adelantado para el ciclo que viene ya está en la cuenta, y es de ese ciclo.
  const earlyMinor = householdContributions(doc, nextCycle, members, currency).reduce((total, entry) => compareISO(entry.date, asOf) <= 0 ? total + entry.amountMinor : total, 0);
  const owedMinor = view.members.reduce((total, row) => total + Math.max(0, row.nextCreditMinor) + Math.max(0, row.owedBackPendingMinor)
    // El excedente en compras tampoco es de la casa todavía.
    + row.carryOutMinor, 0);
  const incomingMinor = view.members.reduce((total, row) => total + row.pendingMinor, 0);
  // El saldo que ya baja los depósitos del ciclo que viene tampoco está libre.
  const promisedMinor = members.reduce((total, id) => total + saldoCreditsOf(doc, id).reduce((sum, credit) => (credit.cycle > view.cycle ? sum + credit.amountMinor : sum), 0), 0);
  return Math.max(0, view.commonBalanceMinor + incomingMinor - promisedMinor - Math.max(0, view.plannedMinor - view.spentMinor) - earlyMinor - owedMinor);
};

/** El ciclo de la primera cuota de una compra que alguien adelanta en cuotas. Si
 *  el día de su depósito ya pasó, este ciclo ya no la puede cubrir: empieza en el
 *  siguiente, igual que una compra sin cuotas. */
export const firstInstallmentCycle = (doc: ProfileDocument, payerProfileId: string, date: string): string => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const cycle = financialMonthKeyOf(date, startDay);
  const day = householdAgreementsOf(doc).find((entry) => entry.profileId === payerProfileId)?.contributionDay;
  if (!day || compareISO(date, householdDueInCycle(cycle, day, startDay)) <= 0) return cycle;
  return financialMonthKeyOf(addDays(financialMonthRange(cycle, startDay).endDate, 1), startDay);
};

/** Un gasto de la casa que todavía no se guarda. */
export interface HouseExpenseDraft {
  amountMinor: Minor;
  date: string;
  categoryId?: string;
  split?: Split;
  installmentCount?: number;
  /** La casa ya devolvió el monto completo a quien pagó. */
  returned?: boolean;
}

/** El libro de la casa como quedaría con ese gasto pagado por alguien. */
export const houseWithExpense = (doc: ProfileDocument, payerProfileId: string, members: string[], expense: HouseExpenseDraft, currency = "PEN"): ProfileDocument => {
  const cashBoxId = householdCashBoxId(doc) ?? "caja-vista";
  const commonId = expense.returned ? householdCommonAccountId(doc, members) : undefined;
  const base = { amountMinor: expense.amountMinor, date: expense.date, linkId: "vista", createdAt: Date.now(), updatedAt: Date.now() };
  const count = expense.installmentCount ?? 1;
  return {
    ...doc,
    accounts: householdCashBoxId(doc) ? doc.accounts : [...doc.accounts, { id: cashBoxId, name: "", kind: "cash", liquidity: "caja", currency, openingBalanceMinor: 0, openingAsOf: expense.date, holderProfileIds: members, colorRole: "other", iconKey: "wallet", updatedAt: 0 }],
    movements: [
      { ...base, id: "vista-gasto", kind: "expense", paymentMethod: "debit", accountId: cashBoxId, categoryId: expense.categoryId ?? "", behavior: "flexible", paidBy: payerProfileId, ...(expense.split ? { split: expense.split } : {}),
        ...(count >= 2 ? { householdSpread: { count, startCycle: firstInstallmentCycle(doc, payerProfileId, expense.date) } } : {}) },
      { ...base, id: "vista-aporte", kind: "transfer", from: { kind: "account", id: payerProfileId, profileId: payerProfileId }, to: { kind: "account", id: cashBoxId } },
      ...(commonId ? [{ ...base, id: "vista-devuelve", linkId: "vista-devuelve", kind: "transfer" as const, from: { kind: "account" as const, id: commonId }, to: { kind: "account" as const, id: payerProfileId, profileId: payerProfileId }, returnOf: "vista" }] : []),
      ...doc.movements
    ]
  };
};

/** El depósito que cambia si alguien paga este gasto de la casa con lo suyo, hoy
 *  y con el gasto encima. Es la misma cuenta que se verá al guardarlo: se hace
 *  sobre el libro con las dos piernas puestas. Ausente si ningún depósito cambia. */
export interface DepositChange { dueOn?: string; beforeMinor: Minor; afterMinor: Minor }

export const depositAfterExpense = (
  doc: ProfileDocument, payerProfileId: string, members: string[],
  expense: HouseExpenseDraft,
  asOf = todayISO(), currency = "PEN"
): DepositChange | undefined => {
  const next = nextDeposits(doc, members, asOf, currency).find((entry) => entry.row.profileId === payerProfileId);
  if (!next || expense.amountMinor <= 0) return undefined;
  const then = houseWithExpense(doc, payerProfileId, members, expense, currency);
  const pendingIn = (book: ProfileDocument, cycle: string) => houseCycle(book, cycle, members, asOf, currency).members.find((row) => row.profileId === payerProfileId);
  /* Pagado después del día acordado, el que baja es el depósito siguiente. Con
     excedente de otra compra pueden estar cubiertos varios: baja el primero que no. */
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  let cycle = next.cycle;
  for (let step = 0; step < 6; step += 1, cycle = financialMonthKeyOf(addDays(financialMonthRange(cycle, startDay).endDate, 1), startDay)) {
    const before = pendingIn(doc, cycle);
    const after = pendingIn(then, cycle);
    if (before && after && before.pendingMinor !== after.pendingMinor) return { dueOn: before.dueOn, beforeMinor: before.pendingMinor, afterMinor: after.pendingMinor };
  }
  return undefined;
};

/** Lo que la casa te devuelve por las cuotas con reparto propio (la cama), como
 *  dinero que entra a TU caja, ciclo por ciclo hasta el final de la ventana.
 *
 *  Sólo se miraba el ciclo de la casa en curso: el 22 de diciembre Inicio ya
 *  restaba el abono del 30 y la Visa entera, pero no sumaba la mitad que el otro
 *  pone ese mismo 30 (Gonzalo, 2026-12-22: «debería saberlo de forma
 *  automática»). Lo de ciclos anteriores, y lo de éste si ya pusieron su parte o
 *  pasó su día, está en la cuenta común y entra HOY; lo demás entra el día en que
 *  el otro abona, o el día en que abre su ciclo si ya abonó, marcado `awaitsDeposit`. */
export const householdBackEvents = (
  doc: ProfileDocument,
  profileId: string,
  members: string[],
  fromDate: string,
  horizonDays: number,
  currency = "PEN",
  house: { id: string; name: string } = { id: "casa", name: "La casa" }
): KnownCashEvent[] => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const toDate = addDays(fromDate, horizonDays);
  const read = (cycle: string) => {
    const view = houseCycle(doc, cycle, members, fromDate, currency);
    return { view, mine: view.members.find((row) => row.profileId === profileId) };
  };
  const labelOf = (items: string[]) => `${house.name} te devuelve ${[...new Set(items)].join(", ") || "tu parte"}`;

  let cycle = financialMonthKeyOf(fromDate, startDay);
  const previous = read(financialMonthKeyOf(addDays(financialMonthRange(cycle, startDay).startDate, -1), startDay)).mine;
  let countedMinor = previous?.owedBackPendingMinor ?? 0;
  let readyMinor = countedMinor;
  const readyItems = countedMinor > 0 ? (previous?.owedBackItems ?? []).map((item) => item.label) : [];
  const later: KnownCashEvent[] = [];

  for (;;) {
    const { view, mine } = read(cycle);
    if (!mine || compareISO(view.range.startDate, toDate) > 0) break;
    /* `owedBackPendingMinor` acumula los ciclos y ya descuenta lo devuelto: lo
       que crece de un ciclo al siguiente es lo que falta de ESE ciclo. */
    const addedMinor = Math.max(0, mine.owedBackPendingMinor - countedMinor);
    countedMinor = Math.max(countedMinor, mine.owedBackPendingMinor);
    if (addedMinor > 0) {
      /* Con su parte en el depósito, la devolución espera también el suyo. */
      const others = view.members.filter((row) => row.shareMinor > 0 && (row.profileId !== profileId || mine.ownInDeposit));
      const settled = others.length > 0 && others.every((row) => row.toDepositMinor === 0);
      /* La cuota de un ciclo que aún no abre no se puede retirar todavía, aunque los
         demás ya hayan puesto lo suyo: retirada hoy, la casa la vuelve a pedir en el
         próximo depósito. */
      const opens = compareISO(view.range.startDate, fromDate) > 0;
      const date = settled && opens ? view.range.startDate : others.map((row) => row.dueOn).filter((due): due is string => Boolean(due)).sort(compareISO).at(-1)
        ?? mine.dueOn ?? view.range.startDate;
      const items = mine.owedBackItems.map((item) => item.label);
      if ((settled && !opens) || compareISO(date, fromDate) <= 0) {
        readyMinor += addedMinor;
        readyItems.push(...items);
      } else if (compareISO(date, toDate) <= 0) {
        later.push({ id: `house-back:${house.id}:${cycle}`, date, kind: "income", amountMinor: addedMinor, label: labelOf(items), awaitsDeposit: true });
      }
    }
    cycle = financialMonthKeyOf(addDays(view.range.endDate, 1), startDay);
  }
  const ready: KnownCashEvent[] = readyMinor > 0
    ? [{ id: `house-back:${house.id}`, date: fromDate, kind: "income", amountMinor: readyMinor, label: labelOf(readyItems) }]
    : [];
  return [...ready, ...later];
};

/** Un gasto de la casa que alguien pagó y que la cuenta común le puede devolver. */
export interface HouseReturnable { kind: "compra" | "cuota"; linkId: string; label: string; date: string; amountMinor: Minor }

/** Cuáles gastos cubre un monto devuelto con «Otro concepto». Si coincide con
 *  uno, o con la suma de varios, son esos; si no, desde el más antiguo. */
const coveredBy = (amountMinor: Minor, items: readonly HouseReturnable[]): Map<string, Minor> => {
  const few = items.slice(0, 12);
  let match: HouseReturnable[] | undefined;
  for (let mask = 1; mask < 2 ** few.length; mask += 1) {
    const some = few.filter((_, index) => mask & (1 << index));
    if ((!match || some.length < match.length) && some.reduce((sum, item) => sum + item.amountMinor, 0) === amountMinor) match = some;
  }
  if (match) return new Map(match.map((item) => [item.linkId, item.amountMinor]));
  const covered = new Map<string, Minor>();
  let rest = amountMinor;
  for (const item of items) {
    const part = Math.min(rest, item.amountMinor);
    if (part > 0) covered.set(item.linkId, part);
    rest -= part;
  }
  return covered;
};

/** Lo que la casa le puede devolver hoy a una persona: las compras que todavía
 *  no se descontaron de un depósito suyo, de la más nueva a la más antigua, y
 *  las cuotas pendientes. */
export const houseReturnables = (doc: ProfileDocument, profileId: string, members: string[], asOf = todayISO(), currency = "PEN"): HouseReturnable[] => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const cycle = financialMonthKeyOf(asOf, startDay);
  const view = houseCycle(doc, cycle, members, asOf, currency);
  const mine = view.members.find((row) => row.profileId === profileId);
  if (!mine) return [];
  const agreed = householdAgreementsOf(doc).find((entry) => entry.profileId === profileId)?.contributionDay;
  /* Con el depósito de este ciclo completo, lo anterior a su día ya se descontó.
     Un aporte parcial no lo cierra, y uno de más deja la compra sin descontar. */
  const closed = mine.dueOn && (compareISO(asOf, mine.dueOn) > 0 || (mine.depositedMinor > 0 && mine.toDepositMinor === 0 && mine.overMinor === 0)) ? mine.dueOn : undefined;
  const from = closed ? addDays(closed, 1)
    : agreed ? addDays(householdDueInCycle(financialMonthKeyOf(addDays(view.range.startDate, -1), startDay), agreed, startDay), 1) : view.range.startDate;
  const cashBoxId = householdCashBoxId(doc);
  const cut = doc.preferences.householdFreshStartForgive ? doc.preferences.householdFreshStartOn : undefined;
  const returned = new Map<string, Minor>();
  for (const m of doc.movements) {
    if (isLive(m) && m.kind === "transfer" && m.returnOf && m.to.profileId === profileId) returned.set(m.returnOf, (returned.get(m.returnOf) ?? 0) + m.amountMinor);
  }
  const categories = new Map(doc.categories.map((category) => [category.id, category.name]));
  const dateOf = new Map(doc.movements.filter((m) => isLive(m) && isLoosePurchase(m, cashBoxId)).map((m) => [m.linkId!, m.date]));
  /* De las compras ya cerradas sólo sigue pendiente su excedente, menos lo que la
     casa ya devolvió de ellas. Se atribuye a las más nuevas. */
  let carried = (closed ? mine.carryOutMinor : mine.carriedMinor) - doc.movements.reduce((sum, m) => {
    const bought = isLive(m) && m.kind === "transfer" && m.returnOf && m.to.profileId === profileId ? dateOf.get(m.returnOf) : undefined;
    return bought && compareISO(bought, from) < 0 && compareISO(m.date, from) >= 0 && compareISO(m.date, asOf) <= 0 ? sum + m.amountMinor : sum;
  }, 0);
  const own = ownBeforeJoin(doc, cycle, members, currency);
  const loose = doc.movements.flatMap((m): HouseReturnable[] => {
    if (!isLive(m) || own.has(m.id) || !isLoosePurchase(m, cashBoxId) || m.paidBy !== profileId || movementCurrency(doc, m) !== currency) return [];
    if (compareISO(m.date, asOf) > 0 || (cut && compareISO(m.date, cut) < 0)) return [];
    const refunds = doc.movements.reduce((sum, other) => isLive(other) && other.kind === "expense" && other.refundOf === m.id ? sum + other.amountMinor : sum, 0);
    const amountMinor = m.amountMinor - refunds - (returned.get(m.linkId!) ?? 0);
    return amountMinor > 0 ? [{ kind: "compra", linkId: m.linkId!, label: m.note?.trim() || categories.get(m.categoryId) || "Gasto", date: m.date, amountMinor }] : [];
  }).sort((a, b) => compareISO(b.date, a.date)).map((item) => {
    if (compareISO(item.date, from) >= 0) return item;
    const amountMinor = Math.max(0, Math.min(carried, item.amountMinor));
    carried -= amountMinor;
    return { ...item, amountMinor };
  }).filter((item) => item.amountMinor > 0);
  /* Una devolución que no dice qué gasto era ya se descuenta del depósito: si
     la compra se siguiera ofreciendo, la casa la devolvería dos veces. */
  for (const ret of mine.unlinkedReturns) {
    if (compareISO(ret.date, from) < 0) continue;
    const covered = coveredBy(ret.amountMinor, loose.filter((item) => item.amountMinor > 0 && compareISO(item.date, ret.date) <= 0).reverse());
    for (const item of loose) item.amountMinor -= covered.get(item.linkId) ?? 0;
  }
  /* Las cuotas comparten un solo pendiente: se reparte en su orden. */
  let pending = mine.owedBackPendingMinor;
  const cuotas = doc.movements.flatMap((m): HouseReturnable[] => {
    if (pending <= 0 || !isLive(m) || m.kind !== "expense" || !m.linkId || m.paidBy !== profileId || (m.householdSpread?.count ?? 0) < 2) return [];
    /* Por su id: dos compras pueden llamarse igual. */
    const item = mine.owedBackItems.find((entry) => entry.movementId === m.id);
    if (!item) return [];
    const amountMinor = mine.owedBackItems.length === 1 ? pending : Math.min(pending, item.amountMinor);
    pending -= amountMinor;
    return [{ kind: "cuota", linkId: m.linkId, label: `Cuota de ${item.label}`, date: m.date, amountMinor }];
  });
  return [...loose.filter((item) => item.amountMinor > 0), ...cuotas];
};

/** Cuántos días adelante mira «Próximos 30 días», igual que en Inicio. */
export const HOUSE_UPCOMING_DAYS = 30;

export interface HouseUpcomingRow {
  id: string;
  date: string;
  kind: "deposito" | "pago" | "devolucion";
  label: string;
  /** Con signo: lo que entra a la cuenta común suma y lo que sale resta. */
  amountMinor: Minor;
  estimated: boolean;
  /** Su día ya pasó: se cuenta hoy. */
  overdueSince?: string;
  glyph?: string;
  categoryId?: string;
  profileId?: string;
  /** La partida que se abre al tocarla, y el ciclo en que venció. */
  partidaKey?: string;
  cycle?: string;
}

export interface HouseUpcoming { fromDate: string; toDate: string; openingMinor: Minor; closingMinor: Minor; rows: HouseUpcomingRow[] }

/** Los pagos con fecha de ciclos ya cerrados que siguen sin registrarse, y los de
 *  ciclos siguientes cuyo único pago saldó uno de esos.
 *
 *  El plan reconoce un pago por el ciclo en que se hizo. Con el ciclo desde el
 *  25, la luz del 20 pagada el 26 deja diciembre sin pagar y enero pagado: hasta
 *  quince días tarde, y más cerca de lo vencido que de lo que viene, salda lo
 *  vencido. Es la misma vara de `confirmedRecurrenceDates`, que además sabe lo
 *  que se omitió a mano. Un ciclo en que la cuenta común no tuvo ningún
 *  movimiento no se llevaba aquí: no se da por impago. */
const pagosEntreCiclos = (doc: ProfileDocument, views: HouseCycle[], current: string, asOf: string, commonId?: string): { overdue: { view: HouseCycle; partida: Partida }[]; stillDue: Set<string> } => {
  const dates = new Map(doc.movements.filter(isLive).map((m) => [m.id, m.date]));
  const openedOn = doc.accounts.find((account) => account.id === commonId)?.openingAsOf;
  const floor = [duesFloor(asOf), doc.preferences.householdFreshStartOn, openedOn].filter((date): date is string => Boolean(date)).sort(compareISO).at(-1)!;
  const overdue: { view: HouseCycle; partida: Partida }[] = [];
  const stillDue = new Set<string>();
  const past = views.filter((view) => view.cycle < current && doc.movements.some((m) => isLive(m) && isWithinRange(m.date, view.range)
    && (m.kind === "transfer" ? m.from.id === commonId || m.to.id === commonId : m.accountId === commonId)));
  for (const rule of doc.recurringRules ?? []) {
    if (!isLive(rule) || rule.type !== "expense" || isUndatedRule(rule)) continue;
    const slots = views.flatMap((view) => {
      const partida = view.partidas.find((entry) => entry.kind === "fecha" && entry.included && entry.line.ruleId === rule.id);
      return partida?.dueOn ? [{ view, partida, dueOn: partida.dueOn, paidBy: partida.paid ? [...partida.movementIds] : [] }] : [];
    });
    if (slots.length === 0) continue;
    const skipped = skippedBy(rule);
    const confirmed = confirmedRecurrenceDates(doc, rule, slots.map((slot) => slot.dueOn));
    slots.forEach((slot, index) => {
      if (slot.paidBy.length > 0 || !past.includes(slot.view) || compareISO(slot.dueOn, floor) < 0 || skipped(slot.dueOn)) return;
      if (compareISO(slot.dueOn, rule.startDate) < 0 || (rule.endDate && compareISO(slot.dueOn, rule.endDate) > 0)) return;
      const next = slots[index + 1];
      const late = next?.paidBy.find((id) => {
        const lateBy = daysBetween(slot.dueOn, dates.get(id)!);
        return lateBy <= 15 && lateBy < Math.abs(daysBetween(dates.get(id)!, next.dueOn));
      });
      if (late) {
        next.paidBy = next.paidBy.filter((id) => id !== late);
        if (next.paidBy.length === 0 && next.view.cycle >= current && !skipped(next.dueOn)) stillDue.add(`${next.view.cycle}:${next.partida.key}`);
        return;
      }
      if (!confirmed.has(slot.dueOn)) overdue.push({ view: slot.view, partida: slot.partida });
    });
  }
  return { overdue, stillDue };
};

/** Lo que entra y sale de la cuenta común en los próximos días, cruzando el
 *  cierre: el depósito de cada quien, los pagos con fecha y lo que la casa
 *  devuelve por las cuotas. Un día antes del cierre el ciclo ya no enseñaba
 *  nada por delante (Gonzalo, 2026-12-23).
 *
 *  Un pago de un ciclo cerrado que nadie registró sigue contando hoy: al cambiar
 *  de ciclo desaparecía y «Disponible» subía por ese monto.
 *
 *  Los gastos de Presupuesto (comida) no llevan fecha y no se reparten por día.
 *  `opening + Σ filas = closing` siempre. */
export const houseUpcoming = (doc: ProfileDocument, members: string[], asOf = todayISO(), currency = "PEN", horizonDays = HOUSE_UPCOMING_DAYS): HouseUpcoming => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const toDate = addDays(asOf, horizonDays);
  const rows: HouseUpcomingRow[] = [];
  const current = financialMonthKeyOf(asOf, startDay);
  const views: HouseCycle[] = [];
  for (let cycle = financialMonthKeyOf(duesFloor(asOf), startDay); ;) {
    const view = houseCycle(doc, cycle, members, asOf, currency);
    if (compareISO(view.range.startDate, toDate) > 0) break;
    views.push(view);
    cycle = financialMonthKeyOf(addDays(view.range.endDate, 1), startDay);
  }
  const openingMinor = views.find((view) => view.cycle === current)?.commonBalanceMinor ?? 0;
  const { overdue, stillDue } = pagosEntreCiclos(doc, views, current, asOf, householdCommonAccountId(doc, members));
  const pay = ({ cycle }: HouseCycle, partida: Partida, amountMinor: Minor, opens: boolean) => {
    const late = compareISO(partida.dueOn!, asOf) < 0;
    rows.push({ id: `pago:${cycle}:${partida.key}`, date: late ? asOf : partida.dueOn!, kind: "pago", label: partida.label, amountMinor: -amountMinor, estimated: partida.estimated, overdueSince: late ? partida.dueOn : undefined, glyph: partida.glyph, categoryId: partida.categoryId, ...(opens ? { partidaKey: partida.key, cycle } : {}) });
  };
  // Con `paid`, su pago saldó el de un ciclo anterior: se debe entera, y su hoja la daría por pagada.
  for (const { view, partida } of overdue) {
    const amountMinor = partida.paid ? partida.plannedMinor : partida.remainingMinor;
    if (amountMinor > 0) pay(view, partida, amountMinor, !partida.paid);
  }
  for (const view of views) {
    const { cycle } = view;
    if (cycle < current) continue;
    for (const row of view.members) {
      // Sin día acordado no hay fecha que anunciar.
      if (!row.dueOn || row.pendingMinor <= 0 || compareISO(row.dueOn, toDate) > 0) continue;
      const late = compareISO(row.dueOn, asOf) < 0;
      rows.push({ id: `deposito:${cycle}:${row.profileId}`, date: late ? asOf : row.dueOn, kind: "deposito", label: "Depósito", amountMinor: row.pendingMinor, estimated: false, overdueSince: late ? row.dueOn : undefined, profileId: row.profileId });
    }
    for (const partida of view.partidas) {
      if (partida.kind !== "fecha" || !partida.included || !partida.dueOn || compareISO(partida.dueOn, toDate) > 0) continue;
      // Su pago saldó el del ciclo anterior: el de éste sigue por salir.
      const owed = stillDue.has(`${cycle}:${partida.key}`);
      const amountMinor = owed ? partida.plannedMinor : partida.paid ? 0 : partida.remainingMinor;
      if (amountMinor > 0) pay(view, partida, amountMinor, !owed && cycle === current);
    }
  }
  /* Lo ya registrado con fecha por venir: el saldo de hoy no lo tiene y su pago o
     su depósito ya no figura como pendiente, así que salía como disponible. */
  const commonId = householdCommonAccountId(doc, members);
  const categories = new Map(doc.categories.map((category) => [category.id, category]));
  for (const m of doc.movements) {
    if (!commonId || !isLive(m) || compareISO(m.date, asOf) <= 0 || compareISO(m.date, toDate) > 0) continue;
    if (m.kind === "expense" && m.paymentMethod === "debit" && m.accountId === commonId) {
      const category = categories.get(m.categoryId);
      rows.push({ id: `registrado:${m.id}`, date: m.date, kind: "pago", label: m.note?.trim() || category?.name || "Gasto", amountMinor: m.refundOf ? m.amountMinor : -m.amountMinor, estimated: false, glyph: category?.emoji, categoryId: m.categoryId });
    } else if (m.kind === "transfer" && m.to.kind === "account" && m.to.id === commonId && m.from.profileId && members.includes(m.from.profileId)) {
      rows.push({ id: `registrado:${m.id}`, date: m.date, kind: "deposito", label: "Depósito", amountMinor: m.amountToMinor ?? m.amountMinor, estimated: false, profileId: m.from.profileId });
    }
  }
  // La misma lectura que usa el perfil personal, vista desde la cuenta común.
  for (const profileId of members) {
    for (const event of householdBackEvents(doc, profileId, members, asOf, horizonDays, currency)) {
      rows.push({ id: `devolucion:${profileId}:${event.date}:${event.id}`, date: event.date, kind: "devolucion", label: "Devolución", amountMinor: -event.amountMinor, estimated: false, profileId });
    }
  }
  const order = { deposito: 0, devolucion: 1, pago: 2 };
  rows.sort((a, b) => compareISO(a.date, b.date) || order[a.kind] - order[b.kind] || a.label.localeCompare(b.label, "es-PE"));
  return { fromDate: asOf, toDate, openingMinor, closingMinor: rows.reduce((sum, row) => sum + row.amountMinor, openingMinor), rows };
};

/** Cuántos días antes de que abra un ciclo se puede estar depositando ya lo suyo. */
const DIAS_DE_ADELANTO = 10;

/** Los ciclos a los que puede corresponder un abono de esa fecha: el suyo y, si
 *  está por cerrar, el que abre después. */
export const ciclosDelAbono = (doc: ProfileDocument, date: string): string[] => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const cycle = financialMonthKeyOf(date, startDay);
  const { endDate } = financialMonthRange(cycle, startDay);
  return daysBetween(date, endDate) < DIAS_DE_ADELANTO ? [cycle, financialMonthKeyOf(addDays(endDate, 1), startDay)] : [cycle];
};

/** A qué ciclo va un abono si nadie lo dice. Con tu parte de este ciclo ya
 *  puesta y el siguiente por abrir, es lo del que viene: contarlo en éste decía
 *  «puso el doble» hoy y «no llegó» dentro de tres días. `undefined`: el de su
 *  fecha. */
export const cicloSugeridoDelAbono = (doc: ProfileDocument, members: string[], profileId: string, date: string, currency = "PEN"): string | undefined => {
  const [cycle, next] = ciclosDelAbono(doc, date);
  if (!next) return undefined;
  const view = houseCycle(doc, cycle, members, date, currency);
  // Sin plan no hay una parte acordada que dar por puesta.
  if (view.plannedMinor <= 0) return undefined;
  const row = view.members.find((member) => member.profileId === profileId);
  return row && row.shareMinor > 0 && row.toDepositMinor === 0 ? next : undefined;
};

/* Cuándo se tocó por última vez la cuenta común. El 2026-12-12 la app creía
 * que tenía S/ 1,650.40 y el banco S/ 540.20: llevaban semanas sin anotar
 * nada y nada lo decía. */
const lastActivityOf = (doc: ProfileDocument, accountId: string, asOf: string): string | undefined => {
  let last: string | undefined;
  const seen = (date: string) => { if (compareISO(date, asOf) <= 0 && (!last || compareISO(date, last) > 0)) last = date; };
  for (const m of doc.movements) {
    if (!isLive(m)) continue;
    if ((m.kind === "expense" || m.kind === "income") && m.accountId === accountId) seen(m.date);
    else if (m.kind === "transfer" && (m.from.id === accountId || m.to.id === accountId)) seen(m.date);
  }
  const account = doc.accounts.find((candidate) => candidate.id === accountId);
  for (const cp of account?.checkpoints ?? []) seen(cp.date);
  if (account) seen(account.openingAsOf);
  return last;
};

/** Las cuotas de la casa en los próximos ciclos: cuánto pesa cada uno.
 *  «Tenemos que saber cuánta deuda estamos dispuestos a asumir cada mes; estos
 *  tres meses van a ser difíciles por esas cuotas» (2026-09-26). */
export interface CuotaCycle { cycle: string; totalMinor: Minor; items: { movementId: string; label: string; amountMinor: Minor; index: number; count: number; payerProfileId?: string }[] }

export const houseCuotas = (doc: ProfileDocument, fromCycle: string, cycles = 6, currency = "PEN"): CuotaCycle[] => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const categories = new Map((doc.categories ?? []).filter(isLive).map((c) => [c.id, c.name]));
  const out: CuotaCycle[] = [];
  let cycle = fromCycle;
  for (let step = 0; step < cycles; step += 1) {
    const items: CuotaCycle["items"] = [];
    for (const m of doc.movements) {
      if (!isLive(m) || m.kind !== "expense" || movementCurrency(doc, m) !== currency) continue;
      const spread = m.householdSpread;
      if (!spread || spread.count < 2) continue;
      const index = monthsBetweenKeys(spread.startCycle, cycle);
      if (index < 0 || index >= spread.count) continue;
      items.push({
        movementId: m.id,
        label: m.note?.trim() || categories.get(m.categoryId) || "Cuota",
        amountMinor: splitMinor(signed(m), spread.count)[index],
        index: index + 1,
        count: spread.count,
        payerProfileId: m.paidBy
      });
    }
    out.push({ cycle, totalMinor: items.reduce((total, item) => total + item.amountMinor, 0), items });
    cycle = financialMonthKeyOf(addDays(financialMonthRange(cycle, startDay).endDate, 1), startDay);
  }
  return out;
};

/** Tu parte de las cuotas de la casa en un ciclo. Plan › Próximos restaba las
 *  cuotas ENTERAS de tu parte de la casa: con la lavadora a medias, tu columna
 *  «Casa» bajaba y la de cuotas subía por la mitad que paga el otro.
 *  Una cuota con reparto propio va por el suyo; el resto, en la proporción en
 *  que pones el plan general (porcentaje y topes ya aplicados). */
export const memberCuotasMinor = (view: Pick<HouseCycle, "partidas" | "targetMinor" | "members" | "cuotaShares">, profileId: string, members: string[]): Minor => {
  const index = members.indexOf(profileId);
  if (view.cuotaShares) return view.cuotaShares.reduce((total, parts) => total + (parts[index] ?? 0), 0);
  const me = view.members.find((member) => member.profileId === profileId);
  if (index < 0 || !me) return 0;
  const included = view.partidas.filter((partida) => partida.included);
  const split = included.filter((partida) => partida.line.split && partida.plannedMinor !== 0);
  const partOf = (partida: Partida) => shareOut(partida.plannedMinor, splitWeights(partida.line.split!, members))[index] ?? 0;
  const generalTarget = view.targetMinor - split.reduce((total, partida) => total + partida.plannedMinor, 0);
  const generalMine = me.shareMinor - split.reduce((total, partida) => total + partOf(partida), 0);
  const generalCuotas = included.filter((partida) => partida.kind === "cuota" && !split.includes(partida)).reduce((total, partida) => total + partida.plannedMinor, 0);
  const own = split.filter((partida) => partida.kind === "cuota").reduce((total, partida) => total + partOf(partida), 0);
  return own + (generalTarget > 0 ? Math.round((generalCuotas * generalMine) / generalTarget) : 0);
};
