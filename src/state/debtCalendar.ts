/* Cuándo se paga lo que ya se debe en tarjetas, mes a mes (Deudas › Tarjetas).
 *
 * Es la misma partición que `cardDebtBreakdown` —este estado, el próximo y las
 * cuotas que faltan facturar— puesta en su mes de PAGO: la suma de los meses
 * es la deuda de las tarjetas. Lo vencido cuenta en el mes de hoy, porque es
 * lo primero que toca pagar. */
import type { ProfileDocument } from "../data/model";
import type { MoneyLens } from "../data/figures";
import { addMonths } from "../data/dates";
import { cardDebtBreakdown, cardDueForClose } from "../data/selectors";
import { monthLabelShort } from "../data/format";

export interface DebtMonth {
  month: string;
  label: string;
  totalMinor: number;
  parts: { cardId: string; amountMinor: number }[];
}

export interface DebtCalendar {
  months: DebtMonth[];
  totalMinor: number;
  /** Lo que se paga después del último mes que se muestra. */
  laterMinor: number;
  /** Lo vencido en negociación: es parte de la deuda y no tiene mes de pago. */
  asideMinor: number;
}

const nextMonth = (month: string): string => addMonths(`${month}-01`, 1).slice(0, 7);

export const debtCalendar = (lens: Pick<MoneyLens, "doc" | "currency">, today: string, shown = 6, atLeast = 4): DebtCalendar => {
  const doc: ProfileDocument = lens.doc;
  const now = today.slice(0, 7);
  const byMonth = new Map<string, Map<string, number>>();
  const add = (dueOn: string | undefined, cardId: string, minor: number) => {
    if (minor <= 0) return;
    const due = dueOn?.slice(0, 7) ?? now;
    const month = due < now ? now : due;
    const row = byMonth.get(month) ?? new Map<string, number>();
    row.set(cardId, (row.get(cardId) ?? 0) + minor);
    byMonth.set(month, row);
  };
  let asideMinor = 0;
  for (const card of doc.creditCards) {
    if (card.deletedAt != null) continue;
    for (const part of cardDebtBreakdown(doc, card.id, today, lens.currency)?.parts ?? []) {
      if (part.key !== "later") {
        // Lo vencido se debe hoy aunque el último estado cerrado venza el mes que viene.
        const late = part.overdue?.amountMinor ?? 0;
        if (part.overdue?.aside) asideMinor += late;
        else add(now, card.id, late);
        add(part.dueOn, card.id, part.amountMinor - late);
        continue;
      }
      /* Un abono de más adelante baja lo primero que se cobre: sin repartirlo,
         los meses sumaban más que la deuda (DEU-43). */
      let credit = part.lines.reduce((sum, line) => sum + Math.max(0, -line.amountMinor), 0);
      for (const line of part.lines.filter((one) => one.amountMinor > 0).sort((a, b) => (a.billedOn ?? "").localeCompare(b.billedOn ?? ""))) {
        const used = Math.min(credit, line.amountMinor);
        credit -= used;
        add(line.billedOn && cardDueForClose(card, line.billedOn), card.id, line.amountMinor - used);
      }
    }
  }
  const last = [...byMonth.keys()].sort().at(-1) ?? now;
  const months: DebtMonth[] = [];
  for (let month = now; months.length < shown && (month <= last || months.length < atLeast); month = nextMonth(month)) {
    const parts = [...(byMonth.get(month) ?? [])].map(([cardId, amountMinor]) => ({ cardId, amountMinor }));
    months.push({ month, label: monthLabelShort(month), parts, totalMinor: parts.reduce((sum, part) => sum + part.amountMinor, 0) });
  }
  const totalMinor = asideMinor + [...byMonth.values()].reduce((sum, row) => sum + [...row.values()].reduce((a, b) => a + b, 0), 0);
  return { months, totalMinor, asideMinor, laterMinor: totalMinor - asideMinor - months.reduce((sum, month) => sum + month.totalMinor, 0) };
};
