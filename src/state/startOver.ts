/* Empezar de nuevo (Gonzalo, 2026-12-24): se borran los movimientos del perfil
 * personal y se conservan sus cuentas, tarjetas, categorías y gastos fijos.
 *
 * Saldos, deudas y cuotas se DERIVAN de los movimientos, así que borrarlos sin
 * más los movería todos. Antes se escribe en cada tarjeta y préstamo lo que la
 * app calcula hoy; los saldos de las cuentas quedan por escribir y los pide la
 * guía. La casa es otro libro y no se toca. */
import { addDays, addMonths, compareISO, monthKeyOf } from "../data/dates";
import { juntaReading } from "../data/juntas";
import type { CreditCard, Junta, Loan, OpeningInstallmentPlan, ProfileDocument, RecurringRule } from "../data/model";
import type { Minor } from "../data/money";
import { recurringOccurrenceDates } from "../data/recurrenceSchedule";
import {
  accountBalance, agreementReading, cardAllocation, cardCloseOf, cardCurrencies, cardLastClose, confirmedRecurrenceDates, isLive,
  isUndatedRule, loanSchedule, openingInstallmentsTotal, sortedCheckpoints
} from "../data/selectors";
import { firstStepsForm } from "../data/firstSteps";
import { retakenDocument, type RetakeInput } from "./retake";
import { retakeRows } from "./retakeView";

type Uid = (prefix: string) => string;
/** Lo que la persona corrige en la guía. Lo que no se dice queda como lo calcula la app. */
export type Debts = Pick<RetakeInput, "loans"> & { cards?: { id: string; debtMinorByCurrency: Record<string, Minor> }[] };

/** Las cuotas por facturar, como planes de apertura. Las de una compra pueden
 *  diferir en un céntimo: va la menor y el céntimo queda en el estado abierto. */
const pendingPlans = (doc: ProfileDocument, card: CreditCard, today: string, uid: Uid): OpeningInstallmentPlan[] => {
  const openClose = cardCloseOf(card, addDays(cardLastClose(card, today), 1));
  return cardCurrencies(card).flatMap((currency) => {
    const byPurchase = new Map<string, { label: string; billedOn: string; minor: Minor }[]>();
    for (const charge of cardAllocation(doc, card.id, currency, today).charges) {
      if (!charge.installment || charge.amountMinor <= 0 || compareISO(charge.billedOn, openClose) < 0) continue;
      byPurchase.set(charge.movementId, [...(byPurchase.get(charge.movementId) ?? []), { label: charge.label, billedOn: charge.billedOn, minor: charge.amountMinor }]);
    }
    return [...byPurchase].flatMap(([movementId, shares]) => {
      const purchase = doc.movements.find((m) => m.id === movementId);
      const previous = card.openingInstallments?.find((plan) => `apertura:${plan.id}` === movementId);
      const house = previous?.forHousehold ?? (purchase?.kind === "expense" && purchase.forHousehold && purchase.linkId
        ? { profileId: purchase.forHousehold.profileId, categoryLabel: purchase.forHousehold.categoryLabel, linkId: purchase.linkId, declaredAt: purchase.createdAt } : undefined);
      // Un pago anticipado recorta desde el final: la última cuota puede ser menor.
      const runs: (typeof shares)[] = [];
      for (const share of shares) {
        const run = runs.at(-1);
        const first = run?.[0];
        const next = first && monthKeyOf(addMonths(`${monthKeyOf(run.at(-1)!.billedOn)}-01`, 1)) === monthKeyOf(share.billedOn);
        if (run && first && next && Math.abs(first.minor - share.minor) <= 1) run.push(share); else runs.push([share]);
      }
      return runs.map((run): OpeningInstallmentPlan => ({
        id: uid("oi"), label: run[0]!.label, currency, amountMinor: Math.min(...run.map((share) => share.minor)), count: run.length,
        startMonth: monthKeyOf(run[0]!.billedOn), ...(house ? { forHousehold: house } : {})
      }));
    });
  });
};

/** Tarjetas y préstamos con su deuda de hoy como punto de partida, sin depender de ningún movimiento. */
export function anchoredDebts(doc: ProfileDocument, debts: Debts, today: string, t: number, uid: Uid): Pick<ProfileDocument, "creditCards" | "loans"> {
  const rows = retakeRows({ ...doc, creditCards: doc.creditCards.map((card) => ({ ...card, archived: false })), loans: doc.loans.map((loan) => ({ ...loan, archived: false })) }, null, today);
  const cards = [...new Set(rows.cards.map((row) => row.id))].map((id) => {
    const lanes = rows.cards.filter((row) => row.id === id).map((row) => {
      const debt = debts.cards?.find((entry) => entry.id === id)?.debtMinorByCurrency[row.currency] ?? row.appMinor;
      return { currency: row.currency, debt, statement: Math.min(row.statementMinor, Math.max(0, debt)) };
    });
    return { id, debtMinorByCurrency: Object.fromEntries(lanes.map((lane) => [lane.currency, lane.debt])), statementMinorByCurrency: Object.fromEntries(lanes.map((lane) => [lane.currency, lane.statement])) };
  });
  const loans = rows.loans.map((row) => ({ id: row.id, balanceMinor: debts.loans?.find((entry) => entry.id === row.id)?.balanceMinor ?? row.appMinor }));
  const retaken = retakenDocument(doc, { cards, loans }, today, t, uid);
  return {
    creditCards: retaken.creditCards.map((card) => {
      if (!isLive(card)) return card;
      // La deuda con que se empieza no corrige ninguna anterior: no es un ajuste.
      const { adjust: _adjust, ...point } = sortedCheckpoints(card.checkpoints).at(-1)!;
      /* Las cuotas no pueden sumar más que la deuda escrita: se dejan de contar
         las del final, que son las que el banco cobra últimas. */
      const openingInstallments = cardCurrencies(card).flatMap((currency) => {
        let left = (point.debtMinorByCurrency[currency] ?? 0) - (point.statementMinorByCurrency?.[currency] ?? 0);
        return pendingPlans(doc, card, today, uid).filter((plan) => plan.currency === currency).flatMap((plan) => {
          const count = Math.min(plan.count, Math.floor(Math.max(0, left) / plan.amountMinor));
          left -= count * plan.amountMinor;
          return count > 0 ? [{ ...plan, count }] : [];
        });
      });
      const opening = { ...card, openingInstallments };
      const loose = Object.fromEntries(cardCurrencies(card).map((currency) => [currency, Math.max(0, (point.debtMinorByCurrency[currency] ?? 0) - openingInstallmentsTotal(opening, currency))]));
      return { ...opening, openingAsOf: today, openingDebtMinor: loose[card.currency] ?? 0, openingDebtMinorByCurrency: loose, openingOverdue: point.overdue, checkpoints: [point], statements: [], updatedAt: t };
    }),
    loans: retaken.loans.map((loan) => (isLive(loan) ? anchoredLoan(doc, loan, today, t) : loan))
  };
}

function anchoredLoan(doc: ProfileDocument, loan: Loan, today: string, t: number): Loan {
  if (!loan.agreement) {
    const point = sortedCheckpoints(loan.checkpoints).at(-1)!;
    // Los pagos anteriores ya no estarán: quedan los días con algo pendiente.
    const schedule = loan.schedule && loanSchedule({ ...doc, loans: [loan] }, loan, today).filter((due) => due.pendingMinor > 0 || due.open)
      .map((due) => due.open ? { date: due.date, open: true as const } : ({ date: due.date, ...(loan.schedule!.some((one) => one.date === due.date && one.amountMinor == null) ? {} : { amountMinor: due.pendingMinor }) }));
    return { ...loan, openingBalanceMinor: point.balanceMinor, openingAsOf: today, openingOverdue: loan.schedule ? undefined : point.overdue, checkpoints: [point], ...(schedule ? { schedule, scheduleBaseMinor: undefined } : {}), updatedAt: t };
  }
  const reading = agreementReading(doc, loan.id, today);
  if (!reading || reading.paidMinor === 0) return loan;
  // Pagado por completo: sin sus pagos volvería a figurar como deuda.
  if (reading.completed) return { ...loan, deletedAt: t, updatedAt: t };
  const { stage } = reading;
  return {
    ...loan,
    agreement: {
      ...loan.agreement,
      stages: [
        { ...stage, owedMinor: Math.max(0, stage.owedMinor - reading.paidMinor), dues: reading.dues.filter((due) => due.pendingMinor > 0).map(({ pendingMinor, ...due }) => ({ ...due, amountMinor: pendingMinor })) },
        ...loan.agreement.stages.filter((one) => compareISO(one.on, today) > 0)
      ]
    },
    updatedAt: t
  };
}

/** Las cuotas pagadas y lo recibido del pozo pasan a los datos con que se registró. */
function anchoredJunta(doc: ProfileDocument, junta: Junta, today: string, t: number): Junta {
  const reading = juntaReading(doc, junta.id, today)!;
  const openingPaid = reading.cuotas.filter((cuota) => cuota.paidMinor > 0).map((cuota) => ({ date: cuota.date, amountMinor: cuota.paidMinor }));
  const deducts = reading.cuotas.filter((cuota) => cuota.deductedMinor > 0).map((cuota) => ({ date: cuota.date, amountMinor: cuota.deductedMinor }));
  return { ...junta, openingAsOf: today, openingPaid, ...(reading.receivedOn ? { openingPot: { on: reading.receivedOn, amountMinor: reading.receivedMinor, deducts } } : {}), updatedAt: t };
}

/** Los fijos cuentan desde hoy: lo anterior no queda como vencido, y lo que ya
 *  se pagó por adelantado no se vuelve a pedir. */
function fromToday(doc: ProfileDocument, rule: RecurringRule, today: string, t: number): RecurringRule {
  if (!isLive(rule) || compareISO(rule.startDate, today) >= 0) return rule;
  if (isUndatedRule(rule)) return { ...rule, startDate: today, updatedAt: t };
  const ahead = recurringOccurrenceDates(rule, addMonths(today, 13)).filter((date) => compareISO(date, today) >= 0);
  if (!ahead.length) return rule; // ya terminó
  const paid = confirmedRecurrenceDates(doc, rule, ahead);
  const skippedDates = [...new Set([...(rule.skippedDates ?? []).filter((date) => compareISO(date, today) >= 0), ...paid])].sort();
  // Semanal y anual cuentan desde su fecha de inicio: debe ser una de las suyas.
  return { ...rule, startDate: rule.cadence === "monthly" ? today : ahead[0]!, skippedDates, partialDates: undefined, updatedAt: t };
}

export function startedOver(doc: ProfileDocument, today: string, t: number, uid: Uid): ProfileDocument {
  /* Un pago anotado con fecha futura todavía no salió de la cuenta: borrado, la
     deuda sigue debiéndose. */
  const hoy = { ...doc, movements: doc.movements.filter((movement) => compareISO(movement.date, today) <= 0) };
  const asked = new Set(firstStepsForm(doc).accounts.map((account) => account.id));
  return {
    ...doc,
    ...anchoredDebts(hoy, {}, today, t, uid),
    accounts: doc.accounts.map((account) => (isLive(account)
      // CTS y detracciones no se preguntan: conservan su saldo. Una archivada queda en
      // cero: la guía no la muestra y su saldo se sumaba al que la persona escribe.
      ? { ...account, openingBalanceMinor: asked.has(account.id) || account.archived ? 0 : accountBalance(hoy, account.id, today), openingAsOf: today, checkpoints: [], updatedAt: t }
      : account)),
    juntas: (doc.juntas ?? []).map((junta) => (isLive(junta) ? anchoredJunta(hoy, junta, today, t) : junta)),
    recurringRules: doc.recurringRules.map((rule) => fromToday(hoy, rule, today, t)),
    movements: doc.movements.map((movement) => (movement.deletedAt == null ? { ...movement, deletedAt: t, updatedAt: t } : movement)),
    preferences: { ...doc.preferences, firstSteps: "pending", fieldUpdatedAt: { ...doc.preferences.fieldUpdatedAt, firstSteps: t }, updatedAt: t }
  };
}
