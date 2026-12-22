/* Movimientos › Por anotar: la bandeja completa de lo que llegó del iPhone.
 *
 * Gonzalo, 2026-12-22: en Inicio lo primero es el dinero disponible; lo que
 * falta confirmar se avisa ahí en una línea y se resuelve en su propia vista. */

import { useMemo, type CSSProperties } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney } from "../data/money";
import { parseMoneyToMinor } from "../data/money";
import { capturaDelGasto } from "../data/captures";
import { addDays, todayISO } from "../data/dates";
import { dayMonthMaybeYear } from "../data/format";
import type { DisplayCategory, DisplayTx } from "../state/display";
import type { BuzonSnapshot } from "../account/buzon";
import { DesdeAtajos } from "./DesdeAtajos";
import { IconConfirmed } from "../visual-kit/icons";

/** Cuántos días atrás se listan los que ya quedaron registrados. */
const DIAS_REGISTRADOS = 7;

export function PorAnotarView({ doc, categories, estado, transactions, onEdit, onNotify }: {
  doc: ProfileDocument;
  categories: DisplayCategory[];
  estado: BuzonSnapshot;
  transactions: DisplayTx[];
  onEdit: (tx: DisplayTx) => void;
  onNotify?: (message: string, undoable?: boolean) => void;
}) {
  const today = todayISO();
  const registrados = useMemo(() => transactions
    .filter((tx) => capturaDelGasto(tx.id) && tx.date >= addDays(today, -DIAS_REGISTRADOS)).slice(0, 10), [transactions, today]);
  return (
    <div className="por-anotar" id="movimientos-panel" role="tabpanel" aria-label="Por anotar">
      {estado.items.length > 0
        ? <DesdeAtajos vista doc={doc} categories={categories} estado={estado} onNotify={onNotify} />
        : <section className="paper-section por-anotar-vacio"><IconConfirmed size={20} aria-hidden="true" /><h2>Todo anotado</h2><p>Los movimientos que envíes desde el iPhone aparecen aquí.</p></section>}
      {registrados.length > 0 && (
        <section className="paper-section desde-atajos" aria-labelledby="por-anotar-registrados">
          <header className="section-heading"><h2 id="por-anotar-registrados">Registrados</h2><span className="por-anotar-lapso">Últimos {DIAS_REGISTRADOS} días</span></header>
          <ul className="llego-lista">
            {registrados.map((tx) => {
              const category = categories.find((c) => c.id === tx.categoryId);
              return (
                <li className="llego-fila" key={tx.id}>
                  <div className="llego-cabeza">
                    <button type="button" className="llego-abrir" onClick={() => onEdit(tx)} aria-label={`Editar ${tx.description}`}>
                      <span className="llego-icono" style={category ? { "--llego-cat": category.color } as CSSProperties : undefined} aria-hidden="true">{category?.emoji}</span>
                      <span className="llego-copia"><strong>{tx.description}</strong><small>{category?.name}</small><small>{tx.date === today ? "Hoy" : dayMonthMaybeYear(tx.date, today)}</small></span>
                    </button>
                    <div className="llego-lado"><b>{formatMoney(Math.round(tx.amount * 100), tx.currency)}</b></div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

/** En Inicio, bajo lo disponible: una línea que dice cuánto espera y abre la vista. */
export function PorAnotarAviso({ estado, onOpen }: { estado: BuzonSnapshot; onOpen: () => void }) {
  const n = estado.items.length;
  if (!n) return null;
  const gastos = estado.items.filter((i) => !i.tipo && (i.moneda ?? "PEN") === "PEN");
  const total = gastos.reduce((suma, i) => suma + (parseMoneyToMinor(i.monto, "PEN") ?? 0), 0);
  return (
    <section className="por-anotar-aviso" aria-label="Por anotar">
      <p><strong>{n} por anotar</strong>{total > 0 && <span>{formatMoney(total, "PEN")} en gastos</span>}</p>
      <button type="button" className="button-secondary" onClick={onOpen}>Revisar</button>
    </section>
  );
}
