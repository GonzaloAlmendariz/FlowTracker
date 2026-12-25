/* Movimientos › Por anotar: la bandeja completa de lo que llegó del iPhone.
 *
 * Gonzalo, 2026-12-22: en Inicio lo primero es el dinero disponible; lo que
 * falta confirmar se avisa ahí en una línea y se resuelve en su propia vista. */

import { useMemo, type CSSProperties } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { capturaDelGasto, proponerGasto } from "../data/captures";
import { todayISO } from "../data/dates";
import { dayMonthMaybeYear } from "../data/format";
import type { DisplayCategory, DisplayTx } from "../state/display";
import { pagosRecordados, type BuzonSnapshot } from "../account/buzon";
import { DesdeAtajos, type CasaPorAnotar } from "./DesdeAtajos";
import { IconTransfer } from "../visual-kit/icons";
import { Glifo } from "./Glifo";
import { Vacio } from "./Vacio";

/** Cuántos días se listan los que ya quedaron registrados, y cuántos como mucho. */
const DIAS_REGISTRADOS = 7;
const TOPE_REGISTRADOS = 10;

interface Registrado { id: string; titulo: string; detalle: string; cuando: string; monto: string; category?: DisplayCategory; tx?: DisplayTx }

/** Lo que ya se anotó desde el iPhone, lo último primero. Cuenta desde que se
 *  anotó, no desde la fecha del gasto: algo de hace dos semanas anotado hoy
 *  tiene que verse. Los traslados no están en la lista de Movimientos, así que
 *  se leen del libro. */
export function registradosDelIphone(doc: ProfileDocument, categories: readonly DisplayCategory[], transactions: readonly DisplayTx[], ahora = Date.now()): Registrado[] {
  const hoy = todayISO();
  const desde = ahora - DIAS_REGISTRADOS * 86_400_000;
  const porId = new Map(transactions.map((tx) => [tx.id, tx]));
  return doc.movements
    .filter((m) => m.deletedAt == null && capturaDelGasto(m.id) && m.createdAt >= desde)
    .sort((a, b) => b.createdAt - a.createdAt)
    .flatMap((m): Registrado[] => {
      const cuando = m.date === hoy ? "Hoy" : dayMonthMaybeYear(m.date, hoy);
      const tx = porId.get(m.id);
      if (tx) {
        const category = categories.find((c) => c.id === tx.categoryId);
        return [{ id: m.id, titulo: tx.description, detalle: category && category.name !== tx.description ? category.name : tx.paymentLabel ?? "", cuando, category, tx,
          monto: `${tx.type === "income" ? "+" : ""}${formatMoney(Math.round(tx.amount * 100), tx.currency)}` }];
      }
      if (m.kind !== "transfer") return [];
      const cuenta = (id: string) => doc.accounts.find((a) => a.id === id);
      const origen = cuenta(m.from.id);
      /* Una compra de la casa pagada con cuenta queda en este libro como salida. */
      if (m.forHousehold) return [{ id: m.id, titulo: m.note ?? m.forHousehold.categoryLabel ?? "Gasto de la casa", detalle: ["Gasto de la casa", origen?.name].filter(Boolean).join(", "), cuando, monto: formatMoney(m.amountMinor, origen?.currency ?? "PEN") }];
      return [{ id: m.id, titulo: "Entre mis cuentas", detalle: `De ${origen?.name ?? "otra cuenta"} a ${cuenta(m.to.id)?.name ?? "otra cuenta"}`, cuando, monto: formatMoney(m.amountMinor, origen?.currency ?? "PEN") }];
    })
    .slice(0, TOPE_REGISTRADOS);
}

export function PorAnotarView({ doc, casa, categories, estado, transactions, onEdit, onNotify }: {
  doc: ProfileDocument;
  casa?: CasaPorAnotar;
  categories: DisplayCategory[];
  estado: BuzonSnapshot;
  transactions: DisplayTx[];
  onEdit: (tx: DisplayTx) => void;
  onNotify?: (message: string, undoable?: boolean) => void;
}) {
  const registrados = useMemo(() => registradosDelIphone(doc, categories, transactions), [doc, categories, transactions]);
  return (
    <div className="por-anotar" id="movimientos-panel" role="tabpanel" aria-label="Por anotar">
      {estado.items.length > 0
        ? <DesdeAtajos doc={doc} casa={casa} categories={categories} estado={estado} onNotify={onNotify} />
        : <section className="paper-section por-anotar-vacio"><Vacio dibujo="lista" title="Sin movimientos por anotar" detail='Los movimientos que envíes desde el iPhone aparecen aquí. Se configura en Ajustes, "Anotar desde el iPhone".' /></section>}
      {registrados.length > 0 && (
        <section className="paper-section desde-atajos" aria-labelledby="por-anotar-registrados">
          <header className="section-heading"><h2 id="por-anotar-registrados">Registrados</h2><span className="por-anotar-lapso">Últimos {DIAS_REGISTRADOS} días</span></header>
          <ul className="llego-lista">
            {registrados.map(({ id, titulo, detalle, cuando, monto, category, tx }) => {
              const contenido = (
                <>
                  <span className={category ? "llego-icono" : "llego-icono is-vacio"} style={category ? { "--llego-cat": category.color } as CSSProperties : undefined} aria-hidden="true"><Glifo emoji={category?.emoji} fallback={<IconTransfer size={16} />} /></span>
                  <span className="llego-copia"><strong>{titulo}</strong>{detalle && <small>{detalle}</small>}<small>{cuando}</small></span>
                </>
              );
              return (
                <li className="llego-fila" key={id}>
                  <div className="llego-cabeza">
                    {/* Un traslado no se corrige con el formulario de gasto: se lee. */}
                    {tx ? <button type="button" className="llego-abrir" onClick={() => onEdit(tx)} aria-label={`Editar ${titulo}, ${monto}`}>{contenido}</button>
                      : <div className="llego-abrir is-fija">{contenido}</div>}
                    <div className="llego-lado"><b>{monto}</b></div>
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

/** En Inicio, bajo lo disponible: una línea que dice cuánto espera y abre la
 *  vista. Sin nada pendiente no existe. */
export function PorAnotarAviso({ doc, estado, onOpen }: { doc: ProfileDocument; estado: BuzonSnapshot; onOpen: () => void }) {
  const total = useMemo(() => {
    const porMoneda = new Map<string, number>();
    const recordados = pagosRecordados();
    for (const item of estado.items) {
      if (item.tipo) continue;
      /* Sin moneda dicha vale la de la cuenta o tarjeta con que se anotaría. */
      const pago = item.moneda ? undefined : proponerGasto(doc, item, recordados).pago;
      const moneda = item.moneda ?? (pago?.method === "credit" ? doc.creditCards.find((c) => c.id === pago.cardId) : doc.accounts.find((a) => a.id === pago?.accountId))?.currency ?? "PEN";
      porMoneda.set(moneda, (porMoneda.get(moneda) ?? 0) + (parseMoneyToMinor(item.monto, moneda) ?? 0));
    }
    return [...porMoneda].filter(([, minor]) => minor > 0).map(([moneda, minor]) => formatMoney(minor, moneda)).join(" y ");
  }, [doc, estado.items]);
  const n = estado.items.length;
  if (!n) return null;
  return (
    <section className="por-anotar-aviso" aria-label="Por anotar">
      <p><strong>{n} {n === 1 ? "movimiento" : "movimientos"} por anotar</strong>{total && <span>{total} en gastos</span>}</p>
      <button type="button" className="button-secondary" onClick={onOpen}>Revisar</button>
    </section>
  );
}
