/* Lo que lee «Actualizar saldos»: qué calcula la app hoy de cada cuenta,
 * tarjeta y préstamo, y los pagos que resultan después de guardar. */
import type { ProfileDocument } from "../data/model";
import { formatMoney, type Minor } from "../data/money";
import { accountBalance, cardCloseOf, cardCurrencies, cardDebt, cardDueForClose, cardLastClose, closedPaymentsAhead, currentStatementBalance, loanReading, nextStatementAccruing, overdueInstallments, overdueStatement } from "../data/selectors";
import { addDays, compareISO } from "../data/dates";

export type RetakeTarget = { kind: "account" | "card" | "loan"; id: string } | null;

export interface AccountRow { key: string; id: string; name: string; emoji?: string; currency: string; appMinor: Minor }
export interface CardRow extends AccountRow {
  statementMinor: Minor; lateMinor: Minor; lateSince?: string; lateAside?: boolean; partlyPaid?: boolean;
  /** Lo que ya se sabe del estado abierto. */
  nextMinor: Minor;
  dueOn: string; nextDueOn: string;
}
export interface LoanRow extends AccountRow { lateMinor: Minor; lateSince?: string; lateCount: number }

const vivo = (item: { deletedAt?: number; archived?: boolean }) => item.deletedAt == null && !item.archived;

export function retakeRows(doc: ProfileDocument, only: RetakeTarget | undefined, today: string): { accounts: AccountRow[]; cards: CardRow[]; loans: LoanRow[] } {
  const entra = (kind: "account" | "card" | "loan", id: string) => !only || (only.kind === kind && only.id === id);
  return {
    accounts: doc.accounts.filter((a) => vivo(a) && a.liquidity !== "caja" && entra("account", a.id))
      .map((a) => ({ key: `a:${a.id}`, id: a.id, name: a.name, emoji: a.emoji, currency: a.currency, appMinor: accountBalance(doc, a.id, today) })),
    cards: doc.creditCards.filter((c) => vivo(c) && entra("card", c.id)).flatMap((c) => {
      const close = cardLastClose(c, today);
      return cardCurrencies(c).map((currency) => {
        const late = overdueStatement(doc, c.id, today, currency);
        return {
          key: `c:${c.id}:${currency}`, id: c.id, name: c.name, emoji: c.emoji, currency,
          appMinor: cardDebt(doc, c.id, undefined, currency),
          statementMinor: currentStatementBalance(doc, c.id, today, currency),
          nextMinor: nextStatementAccruing(doc, c.id, today, currency),
          lateMinor: late?.amountMinor ?? 0, lateSince: late?.dueOn, lateAside: late?.aside, partlyPaid: late?.partlyPaid,
          dueOn: cardDueForClose(c, close), nextDueOn: cardDueForClose(c, cardCloseOf(c, addDays(close, 1)))
        };
      });
    }),
    // El saldo de un acuerdo sale de lo pactado y se corrige en el acuerdo.
    loans: (doc.loans ?? []).filter((l) => vivo(l) && !l.agreement && entra("loan", l.id)).map((l) => {
      const late = overdueInstallments(doc, l.id, today);
      return { key: `l:${l.id}`, id: l.id, name: l.name, emoji: l.emoji, currency: l.currency, appMinor: loanReading(doc, l.id, today)!.balanceMinor, lateMinor: late?.amountMinor ?? 0, lateSince: late?.dueOn, lateCount: late?.installments ?? 0 };
    })
  };
}

/** Lo que suman unos fijos sin confirmar, un monto por moneda. */
export const missedTotals = (list: readonly { amountMinor: Minor; currency: string }[]): string[] =>
  [...new Set(list.map((due) => due.currency))].map((currency) => formatMoney(list.filter((due) => due.currency === currency).reduce((sum, due) => sum + due.amountMinor, 0), currency));

export interface DebtPayment { key: string; name: string; id: string; kind: "card" | "loan"; state: "vencido" | "pago" | "estimado"; aside?: boolean; partlyPaid?: boolean; date: string; amountMinor: Minor; currency: string }
/** Los próximos pagos de tarjetas y préstamos: lo vencido primero, luego por fecha. */
export function nextDebtPayments(doc: ProfileDocument, today: string): DebtPayment[] {
  const { cards } = retakeRows(doc, null, today);
  const out: DebtPayment[] = cards.flatMap((row) => [
    { key: `${row.key}:v`, id: row.id, kind: "card" as const, name: row.name, state: "vencido" as const, aside: row.lateAside, partlyPaid: row.partlyPaid, date: row.lateSince ?? row.dueOn, amountMinor: row.lateMinor, currency: row.currency },
    ...closedPaymentsAhead(doc, doc.creditCards.find((card) => card.id === row.id)!, today, row.currency).map(({ date, amountMinor }, index) => ({ key: `${row.key}:p${index || ""}`, id: row.id, kind: "card" as const, name: row.name, state: "pago" as const, date, amountMinor, currency: row.currency })),
    { key: `${row.key}:e`, id: row.id, kind: "card" as const, name: row.name, state: "estimado" as const, date: row.nextDueOn, amountMinor: row.nextMinor, currency: row.currency }
  ]);
  for (const loan of (doc.loans ?? []).filter(vivo)) {
    const reading = loanReading(doc, loan.id, today);
    if (reading?.overdue) out.push({ key: `l:${loan.id}:v`, id: loan.id, kind: "loan", name: loan.name, state: "vencido", date: reading.overdue.dueOn, amountMinor: reading.overdue.amountMinor, currency: loan.currency });
    if (reading?.nextDueDate) out.push({ key: `l:${loan.id}:p`, id: loan.id, kind: "loan", name: loan.name, state: "pago", date: reading.nextDueDate, amountMinor: reading.nextDueMinor ?? 0, currency: loan.currency });
  }
  return out.filter((one) => one.amountMinor > 0)
    .sort((a, b) => Number(b.state === "vencido") - Number(a.state === "vencido") || compareISO(a.date, b.date));
}
