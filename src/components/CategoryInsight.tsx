/* Qué explica el gasto de una categoría en el ciclo: su proyección, si cambió por
   cantidad de compras o por monto, y dónde y qué días se concentra. */
import { useMemo } from "react";
import { categoryInsight, type ChangeRow } from "../data/analytics";
import { monthName } from "../data/format";
import type { ProfileDocument } from "../data/model";
import { formatMoney } from "../data/money";
import { categoryLimitOn } from "../data/selectors";

const DAY_NAMES = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const PLACES = 4;

export const purchases = (count: number) => `${count} ${count === 1 ? "compra" : "compras"}`;
export const signed = (minor: number, currency: string) => `${minor > 0 ? "+" : minor < 0 ? "-" : ""}${formatMoney(Math.abs(minor), currency)}`;
/** «4 compras, antes 1». */
export const countNote = (row: Pick<ChangeRow, "countNow" | "countBefore">) =>
  row.countNow === row.countBefore ? `${purchases(row.countNow)}, igual que antes` : `${purchases(row.countNow)}, antes ${row.countBefore}`;

export function CategoryInsightBlocks({ doc, categoryId, monthKey, currency, today }: { doc: ProfileDocument; categoryId: string; monthKey: string; currency: string; today: string }) {
  const insight = useMemo(() => categoryInsight(doc, categoryId, monthKey, currency, today), [doc, categoryId, monthKey, currency, today]);
  const m = (minor: number) => formatMoney(minor, currency);
  const category = doc.categories.find((candidate) => candidate.id === categoryId);
  const limit = category ? categoryLimitOn(category, monthKey) : 0;
  const { change, projectedMinor, weekdays, places } = insight;
  const over = projectedMinor != null && limit > 0 ? projectedMinor - limit : 0;
  const total = weekdays.reduce((sum, count) => sum + count, 0);
  const most = Math.max(...weekdays);
  const average = (minor: number, count: number) => (count > 0 ? m(Math.round(minor / count)) : m(0));
  return (
    <>
      {(projectedMinor != null || change) && (
        <section className="limit-block">
          <h3>Análisis del ciclo</h3>
          <dl className="insight-facts">
            {projectedMinor != null && <div><dt>Proyección al cierre{limit > 0 && <small className={over > 0 ? "is-over" : undefined}>{over > 0 ? `Exceso sobre el límite: ${m(over)}` : "Dentro del límite"}</small>}</dt><dd>{m(projectedMinor)}</dd></div>}
            {change && <div><dt>{change.basis === "cycle" ? `Cambio frente a ${monthName(change.previousKey!)}` : "Últimos 7 días frente a los 7 anteriores"}</dt><dd>{signed(change.row.deltaMinor, currency)}</dd></div>}
            {change && change.row.countNow > 0 && change.row.countBefore > 0 && <>
              <div><dt>Por cantidad de compras<small>{countNote(change.row)}</small></dt><dd>{signed(change.row.quantityMinor, currency)}</dd></div>
              <div><dt>Por monto de cada compra<small>{average(change.row.nowMinor, change.row.countNow)} en promedio, antes {average(change.row.beforeMinor, change.row.countBefore)}</small></dt><dd>{signed(change.row.priceMinor, currency)}</dd></div>
            </>}
          </dl>
        </section>
      )}
      {total > 1 && (
        <section className="limit-block">
          <h3>Compras por día de la semana</h3>
          <ol className="insight-days">
            {weekdays.map((count, index) => (
              <li key={DAY_NAMES[index]} aria-label={`${DAY_NAMES[index]}: ${purchases(count)}`}>
                <b aria-hidden="true">{count}</b>
                <span aria-hidden="true"><i style={{ height: `${(count / most) * 100}%` }} /></span>
                <small aria-hidden="true">{DAY_NAMES[index]}</small>
              </li>
            ))}
          </ol>
        </section>
      )}
      {places.length > 1 && (
        <section className="limit-block">
          <h3>Gasto por descripción</h3>
          <dl className="insight-facts">
            {places.slice(0, PLACES).map((place) => <div key={place.label}><dt>{place.label}<small>{purchases(place.count)}</small></dt><dd>{m(place.totalMinor)}</dd></div>)}
          </dl>
        </section>
      )}
    </>
  );
}
