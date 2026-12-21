/* «¿Es el mismo gasto?»: los dos lo anotaron y la casa lo cuenta dos veces.
   Cuándo se pregunta está en data/gastoRepetido.ts. */
import { useState } from "react";
import { store } from "../state/useStore";
import { formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { movementCurrency } from "../data/selectors";
import type { ExpenseMovement, ProfileDocument } from "../data/model";
import type { GastoRepetido } from "../data/gastoRepetido";
import { DetailSheet } from "./TaskPrimitives";
import { FieldError } from "./FormFeedback";
import { IconDelete } from "../visual-kit/icons";
import type { HouseMember } from "./HouseholdHome";

export function HouseDuplicates({ doc, pares, members }: { doc: ProfileDocument; pares: GastoRepetido[]; members: HouseMember[] }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const cerrada = store.getSnapshot().registry.profiles.some((profile) => profile.id === doc.profileId && profile.detachedAt != null);
  if (pares.length === 0 || cerrada) return null;
  const par = pares.find(({ primero, segundo }) => `${primero.id}·${segundo.id}` === abierto);
  const nombreDe = (m: ExpenseMovement) => {
    const quien = members.find((member) => member.id === m.paidBy);
    return !m.paidBy ? "la cuenta común" : quien?.you ? "ti" : quien?.name ?? "la otra persona";
  };
  const pagadoPor = (m: ExpenseMovement) => (m.paidBy ? `pagado por ${nombreDe(m)}` : "pagado desde la cuenta común");
  const categoria = (m: ExpenseMovement) => doc.categories.find((c) => c.id === m.categoryId)?.name ?? "Gasto";
  const titulo = (m: ExpenseMovement) => m.note?.trim() || categoria(m);
  const cerrar = () => { setAbierto(null); setError(undefined); };
  const quitar = (m: ExpenseMovement) => {
    if (store.removeMovement(m.id)) cerrar();
    else setError(store.getSnapshot().notice?.message ?? "No se pudo quitar el gasto.");
  };

  return (
    <section className="house-section" aria-label="Gastos que parecen repetidos">
      <header className="house-section-head"><h2>¿Es el mismo gasto?</h2></header>
      <ul className="house-card house-list">
        {pares.map(({ primero, segundo }) => (
          <li key={`${primero.id}·${segundo.id}`}>
            <button type="button" className="house-row" onClick={() => setAbierto(`${primero.id}·${segundo.id}`)} aria-haspopup="dialog">
              <span className="house-glyph is-outside" aria-hidden="true">2</span>
              <span className="house-row-name">{titulo(primero)}<small>Está anotado dos veces</small></span>
              <span className="house-row-figure"><strong>{formatMoney(primero.amountMinor, movementCurrency(doc, primero) ?? "PEN")}</strong></span>
            </button>
          </li>
        ))}
      </ul>
      <DetailSheet open={Boolean(par)} title="¿Es el mismo gasto?" onClose={cerrar}>
        {par && (
          <section className="cost-detail">
            <ul className="house-people" aria-label="Los dos gastos">
              {[par.primero, par.segundo].map((m) => (
                <li key={m.id}><strong>{titulo(m)}, {formatMoney(m.amountMinor, movementCurrency(doc, m) ?? "PEN")}</strong><span>{dayMonthLabel(m.date)}, {pagadoPor(m)}</span></li>
              ))}
            </ul>
            <p className="detail-note">Si es la misma compra, quita la que sobra: deja la de quien pagó de verdad. Si son dos, no se vuelve a preguntar.</p>
            <FieldError id="house-duplicates-error">{error}</FieldError>
            <div className="detail-actions">
              <button type="button" className="button-secondary" onClick={() => { if (store.markDistinctExpenses(par.primero.id, par.segundo.id)) cerrar(); else setError(store.getSnapshot().notice?.message ?? "No se pudo guardar la respuesta."); }}>Son dos gastos distintos</button>
              {[par.primero, par.segundo].map((m) => (
                <button key={m.id} type="button" className="button-danger" onClick={() => quitar(m)}><IconDelete /> {nombreDe(m) === "ti" ? "Quitar el tuyo" : `Quitar el de ${nombreDe(m)}`}</button>
              ))}
            </div>
          </section>
        )}
      </DetailSheet>
    </section>
  );
}
