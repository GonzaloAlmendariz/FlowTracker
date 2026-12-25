/* La deuda vencida en negociación (Gonzalo, 2026-12-25; ADR-0016). Va aparte y
 * siempre a la vista en cada pantalla cuya cifra no la resta: Inicio, Plan ›
 * Próximos y Análisis › Fechas. */
import type { ProfileDocument } from "../data/model";
import { formatMoney } from "../data/money";
import { dayMonthMaybeYear } from "../data/format";
import { debtsAside } from "../data/selectors";

export function DebtsAside({ doc, today, from }: { doc: ProfileDocument; today: string; /** La cifra de la pantalla que no la resta. */ from: string }) {
  const debts = debtsAside(doc, today);
  if (debts.length === 0) return null;
  return (
    <section className="deuda-aparte" aria-label="Deuda vencida en negociación">
      <dl>
        {debts.map((debt) => (
          <div key={`${debt.cardId}:${debt.currency}`}>
            <dt>{debt.name}<small>Vencida desde el {dayMonthMaybeYear(debt.dueOn, today)}, en negociación</small></dt>
            <dd>{formatMoney(debt.amountMinor, debt.currency)}</dd>
          </div>
        ))}
      </dl>
      <p>No se resta de {from}.</p>
      {debts.map((debt) => debt.recent && (
        <p key={`${debt.cardId}:${debt.currency}`}>El pago de {formatMoney(debt.recent.amountMinor, debt.currency)} que venció el {dayMonthMaybeYear(debt.recent.dueOn, today)} pasó a la negociación y dejó de restarse.</p>
      ))}
    </section>
  );
}
