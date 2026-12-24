/* Elegir el gasto al que corresponde algo: una devolución a la tarjeta, pasar
 * una compra a cuotas o un reembolso desde «Añadir movimiento». */
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { ExpenseMovement, ProfileDocument } from "../data/model";
import { formatMoney } from "../data/money";
import { monthKeyOf, todayISO } from "../data/dates";
import { dayMonthMaybeYear } from "../data/format";
import { isLive, movementCurrency } from "../data/selectors";
import { displayCategoriesForReading } from "../state/display";
import { IconDisclosure } from "../visual-kit/icons";
import { FlowSearch } from "./FlowSearch";
import { Glifo } from "./Glifo";

export const labelOf = (doc: ProfileDocument, m: ExpenseMovement) => m.note?.trim() || doc.categories.find((category) => category.id === m.categoryId)?.name || "Compra";

/** Lo que todavía se puede devolver de una compra. */
export const refundableMinor = (doc: ProfileDocument, purchase: ExpenseMovement): number =>
  purchase.amountMinor - doc.movements.reduce((sum, m) => isLive(m) && m.kind === "expense" && m.refundOf === purchase.id ? sum + m.amountMinor : sum, 0);

const mesLargo = new Intl.DateTimeFormat("es-PE", { month: "long", year: "numeric" });
const monthTitle = (month: string) => { const text = mesLargo.format(new Date(`${month}-15T12:00:00`)).replace(" de ", " "); return text.charAt(0).toUpperCase() + text.slice(1); };
const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es-PE");

/** Compras a la vista antes de «Ver más»: caben sin desplazar la hoja. */
const VISIBLE = 7;

/** Un gasto de la casa: su categoría y su moneda están en el otro libro. */
export type HouseFaces = ReadonlyMap<string, { currency: string; emoji?: string; paidWith?: string }>;

function PurchaseFace({ doc, purchase, houseFaces }: { doc: ProfileDocument; purchase: ExpenseMovement; houseFaces?: HouseFaces }) {
  const house = houseFaces?.get(purchase.id);
  const category = displayCategoriesForReading(doc).find((candidate) => candidate.id === purchase.categoryId);
  const Icon = category?.icon;
  const count = purchase.installments?.count ?? 1;
  const refunded = purchase.amountMinor - refundableMinor(doc, purchase);
  const currency = house?.currency ?? movementCurrency(doc, purchase) ?? "PEN";
  const owedBy = purchase.reimbursable ? purchase.owedBy?.trim() : undefined;
  return (
    <>
      <span className="compra-icono" style={{ "--compra": category?.color } as CSSProperties} aria-hidden="true"><Glifo emoji={house ? house.emoji ?? "🏠" : category?.emoji} fallback={(Icon ? <Icon /> : null)} /></span>
      <span className="compra-nombre">
        <strong>{labelOf(doc, purchase)}</strong>
        <small>{dayMonthMaybeYear(purchase.date, todayISO())}{count > 1 ? `, en ${count} cuotas` : ""}{refunded > 0 ? `, ${formatMoney(refunded, currency)} devueltos` : ""}{owedBy ? `, por cobrar a ${owedBy}` : ""}{house ? `, para la casa${house.paidWith ? `, ${house.paidWith}` : ""}` : ""}</small>
      </span>
      <b className="compra-monto">{formatMoney(purchase.amountMinor, currency)}</b>
    </>
  );
}

/** Qué compra es. Con varias se empieza por la lista: dejar elegida la última
 *  hacía fácil devolver la que no era. Al elegir, queda como ficha arriba. */
export function PurchasePicker({ doc, purchases, value, onChange, de = "compra", houseFaces }: {
  doc: ProfileDocument; purchases: ExpenseMovement[]; value: string; onChange: (id: string) => void;
  /** Qué se elige. Con «gasto», el título lo pone quien lo usa. */
  de?: "compra" | "gasto";
  houseFaces?: HouseFaces;
}) {
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const ficha = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const before = useRef(value);
  // El foco sigue a lo que se acaba de tocar: la ficha al elegir, la lista al volver.
  useEffect(() => {
    if (before.current === value) return;
    before.current = value;
    if (value) ficha.current?.focus(); else lista.current?.querySelector<HTMLElement>("button.compra-fila")?.focus();
  }, [value]);
  const chosen = purchases.find((m) => m.id === value);
  if (chosen) {
    return purchases.length === 1
      ? <div className="compra-ficha"><PurchaseFace doc={doc} purchase={chosen} houseFaces={houseFaces} /></div>
      : <button ref={ficha} type="button" className="compra-ficha" onClick={() => onChange("")} aria-label={`Cambiar de ${de}. Elegida: ${labelOf(doc, chosen)}, ${formatMoney(chosen.amountMinor, houseFaces?.get(chosen.id)?.currency ?? movementCurrency(doc, chosen) ?? "PEN")}`}>
        <PurchaseFace doc={doc} purchase={chosen} houseFaces={houseFaces} /><IconDisclosure size={16} aria-hidden="true" />
      </button>;
  }
  const names = new Map(doc.categories.map((category) => [category.id, category.name]));
  const wanted = plain(query.trim());
  const found = wanted ? purchases.filter((m) => plain(`${labelOf(doc, m)} ${names.get(m.categoryId) ?? ""} ${(m.amountMinor / 100).toFixed(2)}`).includes(wanted)) : purchases;
  const shown = all ? found : found.slice(0, VISIBLE);
  const months = [...new Set(shown.map((m) => monthKeyOf(m.date)))];
  return (
    <div className="compra-elegir" ref={lista}>
      {de === "compra" && <p className="compra-pregunta">Elige la compra</p>}
      {purchases.length > VISIBLE && <FlowSearch id={searchId} label={de === "compra" ? "Buscar una compra" : "Buscar un gasto"} value={query} onChange={setQuery} placeholder="Nombre, subcategoría o monto" resultText={wanted ? `${found.length} ${found.length === 1 ? de : `${de}s`}` : ""} />}
      {months.map((month) => (
        <section key={month} className="compra-mes" aria-label={monthTitle(month)}>
          <h3>{monthTitle(month)}</h3>
          <ul>{shown.filter((m) => monthKeyOf(m.date) === month).map((m) => (
            <li key={m.id}><button type="button" className="compra-fila" onClick={() => onChange(m.id)}><PurchaseFace doc={doc} purchase={m} houseFaces={houseFaces} /></button></li>
          ))}</ul>
        </section>
      ))}
      {found.length === 0 && <p className="compra-vacio">Sin resultados para "{query.trim()}".</p>}
      {found.length > shown.length && <button type="button" className="button-secondary" onClick={() => setAll(true)}>Ver {found.length - shown.length} {found.length - shown.length === 1 ? de : `${de}s`} más</button>}
    </div>
  );
}
