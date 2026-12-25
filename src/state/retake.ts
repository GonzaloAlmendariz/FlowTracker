/* Actualizar saldos: el libro con los saldos del banco puestos.
 *
 * Pura a propósito. La hoja la usa para mostrar cómo quedaría y el store para
 * guardarlo, así que lo que se ve antes de guardar es lo que se guarda. */
import type { CreditCard, Loan, LoanCheckpoint, OpeningInstallmentPlan, OpeningOverdue, ProfileDocument } from "../data/model";
import type { Minor } from "../data/money";
import { cardCloseOf, cardLastClose, loanPaidAhead, overdueInstallments, overdueStatement } from "../data/selectors";
import { addDays, compareISO, monthKeyOf } from "../data/dates";

export interface RetakeCard {
  id: string;
  debtMinorByCurrency: Record<string, Minor>;
  statementMinorByCurrency?: Record<string, Minor>;
  /** Monedas cuya deuda vencida ya se pagó. Lo que no se dice sigue vencido. */
  paidOverdue?: string[];
  /** Una compra en cuotas que la app no tenía, por lo que falta. La primera
   *  entra en el estado abierto. */
  plans?: { currency: string; amountMinor: Minor; count: number }[];
}
export interface RetakeInput {
  accounts?: { id: string; balanceMinor: Minor }[];
  cards?: RetakeCard[];
  /** `paidOverdue`: lo vencido ya se pagó. */
  loans?: { id: string; balanceMinor: Minor; paidOverdue?: boolean }[];
  /** Fechas de fijos que quedaron sin confirmar durante la pausa: se omiten
   *  (`skippedDates`), no se registran. */
  skipDues?: { ruleId: string; dates: string[] }[];
}

/* Ajustar la deuda no paga lo vencido: sigue vencido desde su fecha, hasta
   donde alcance el monto declarado (DEU-54 y DEU-61). */
const cardOverdueKept = (doc: ProfileDocument, card: CreditCard, date: string, entry: RetakeCard): OpeningOverdue | undefined => {
  const kept = Object.entries(entry.debtMinorByCurrency).flatMap(([currency, debtMinor]) => {
    const late = entry.paidOverdue?.includes(currency) ? null : overdueStatement(doc, card.id, date, currency);
    const minor = late ? Math.min(late.amountMinor, entry.statementMinorByCurrency?.[currency] ?? debtMinor) : 0;
    return late && minor > 0 ? [{ currency, minor, dueOn: late.dueOn }] : [];
  });
  if (!kept.length) return undefined;
  return { dueOn: kept.map((one) => one.dueOn).sort(compareISO)[0]!, minorByCurrency: Object.fromEntries(kept.map((one) => [one.currency, one.minor])) };
};

/** No basta el saldo: también lo que seguía vencido y lo ya adelantado de las
 *  cuotas que vienen, o la app volvería a pedir una cuota pagada. */
const loanCheckpoint = (doc: ProfileDocument, loan: Loan, date: string, entry: NonNullable<RetakeInput["loans"]>[number]): Omit<LoanCheckpoint, "id" | "at"> => {
  const late = entry.paidOverdue ? null : overdueInstallments(doc, loan.id, date);
  const minor = Math.min(late?.amountMinor ?? 0, entry.balanceMinor);
  return {
    date, balanceMinor: entry.balanceMinor,
    overdue: late && minor > 0 ? { dueOn: late.dueOn, minorByCurrency: { [loan.currency]: minor } } : undefined,
    aheadMinor: loanPaidAhead(doc, loan, date)
  };
};

/** El mes del estado que está abierto ese día. */
export const openStatementMonth = (card: CreditCard, date: string): string => monthKeyOf(cardCloseOf(card, addDays(cardLastClose(card, date), 1)));

export function retakenDocument(doc: ProfileDocument, input: RetakeInput, date: string, t: number, uid: (prefix: string) => string): ProfileDocument {
  const byAccount = new Map((input.accounts ?? []).map((entry) => [entry.id, entry]));
  const byCard = new Map((input.cards ?? []).map((entry) => [entry.id, entry]));
  const byLoan = new Map((input.loans ?? []).map((entry) => [entry.id, entry]));
  const skipDues = new Map((input.skipDues ?? []).map((entry) => [entry.ruleId, entry.dates]));
  return {
    ...doc,
    accounts: doc.accounts.map((account) => {
      const entry = byAccount.get(account.id);
      return entry ? { ...account, checkpoints: [...(account.checkpoints ?? []), { id: uid("cp"), date, at: t, balanceMinor: entry.balanceMinor, adjust: true as const }], updatedAt: t } : account;
    }),
    creditCards: doc.creditCards.map((card) => {
      const entry = byCard.get(card.id);
      if (!entry) return card;
      const checkpointId = uid("cp");
      const overdue = cardOverdueKept(doc, card, date, entry);
      // La negociación sigue si lo vencido sigue: el atraso puede quedar con otra fecha.
      const negotiating = overdue && Object.keys(overdue.minorByCurrency).some((currency) => overdueStatement(doc, card.id, date, currency)?.aside);
      const plans: OpeningInstallmentPlan[] = (entry.plans ?? []).map((plan) => ({ id: uid("oi"), label: "Compra en cuotas", ...plan, startMonth: openStatementMonth(card, date), checkpointId }));
      return {
        ...card,
        checkpoints: [...(card.checkpoints ?? []), {
          id: checkpointId, date, at: t,
          debtMinorByCurrency: { ...entry.debtMinorByCurrency },
          statementMinorByCurrency: entry.statementMinorByCurrency ? { ...entry.statementMinorByCurrency } : undefined,
          overdue,
          adjust: true as const
        }],
        ...(card.negotiatingSince ? { negotiatingSince: negotiating ? date : undefined } : {}),
        ...(plans.length ? { openingInstallments: [...(card.openingInstallments ?? []), ...plans] } : {}),
        updatedAt: t
      };
    }),
    loans: doc.loans?.map((loan) => {
      const entry = byLoan.get(loan.id);
      return entry && !loan.agreement ? { ...loan, checkpoints: [...(loan.checkpoints ?? []), { id: uid("cp"), at: t, ...loanCheckpoint(doc, loan, date, entry) }], updatedAt: t } : loan;
    }),
    recurringRules: doc.recurringRules.map((rule) => {
      const dates = skipDues.get(rule.id);
      if (!dates?.length || rule.deletedAt != null) return rule;
      return { ...rule, skippedDates: [...new Set([...(rule.skippedDates ?? []), ...dates])].sort(), updatedAt: t };
    })
  };
}
