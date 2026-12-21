/* Movimientos en el escritorio ancho (plan 2027, fase 3: «escritorio como
 * mesa de trabajo»). A partir de 1 180 px la lista es una tabla con columnas
 * ordenables y lo que se toca se abre en un panel al costado, sin perder la
 * lista: así se revisa un ciclo fila por fila (J y K) sin abrir y cerrar
 * diálogos. En el teléfono nada de esto existe: la lista sigue como estaba. */

import { useState } from "react";
import { formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { categoriaDeLaFila, type DisplayCategory, type DisplayTx } from "../state/display";
import { IconClose, IconDelete, IconEdit } from "../visual-kit/icons";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";

export type SortKey = "date" | "description" | "category" | "account" | "amount";

const COLLATOR = new Intl.Collator("es-PE", { sensitivity: "base", numeric: true });

/** Ordena sin tocar la lista original. El empate se rompe por fecha (lo más
 *  nuevo primero), para que un orden por categoría no baraje cada vez. */
export function sortMovements(list: readonly DisplayTx[], key: SortKey, dir: 1 | -1, categories: readonly DisplayCategory[]): DisplayTx[] {
  /* La lista ya viene de lo más nuevo a lo más viejo, con el orden dentro del
     día resuelto (`displayTransactions`): por fecha se conserva o se voltea entera. */
  if (key === "date") {
    const newest = [...list].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return dir === 1 ? newest.reverse() : newest;
  }
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const value = (tx: DisplayTx): string | number => {
    switch (key) {
      case "description": return tx.description;
      case "category": return tx.householdLabel ?? names.get(tx.categoryId) ?? tx.categoryName ?? "";
      case "account": return tx.paymentLabel ?? "";
      /* Por tamaño, no por signo: con el signo, «Monto» de mayor a menor abría
         Gastos por el más chico (−3.01 es mayor que −1,350). */
      case "amount": return tx.amount;
    }
  };
  return [...list].sort((a, b) => {
    const va = value(a), vb = value(b);
    const c = typeof va === "number" && typeof vb === "number" ? va - vb : COLLATOR.compare(String(va), String(vb));
    return c !== 0 ? c * dir : COLLATOR.compare(b.date, a.date);
  });
}

const COLUMNS: Array<{ key: SortKey; label: string; className: string }> = [
  { key: "date", label: "Fecha", className: "tx-head-date" },
  { key: "description", label: "Descripción", className: "tx-head-desc" },
  { key: "category", label: "Categoría", className: "tx-head-cat" },
  { key: "account", label: "Cuenta", className: "tx-head-acct" },
  { key: "amount", label: "Monto", className: "tx-head-amount" }
];

export function MovementsTableHead({ sort, onSort, selecting }: { sort: { key: SortKey; dir: 1 | -1 }; onSort: (key: SortKey) => void; selecting: boolean }) {
  return (
    <div className={`tx-table-head ${selecting ? "is-selecting" : ""}`.trim()} role="group" aria-label="Ordenar la tabla">
      {COLUMNS.map((column) => {
        const on = sort.key === column.key;
        return (
          <button key={column.key} type="button" className={`tx-head ${column.className} ${on ? "is-on" : ""}`.trim()}
            aria-pressed={on} onClick={() => onSort(column.key)}
            aria-label={`Ordenar por ${column.label.toLowerCase()}${on ? (sort.dir === 1 ? ", ascendente" : ", descendente") : ""}`}>
            {column.label}
            <span className="tx-head-arrow" aria-hidden="true">{on ? (sort.dir === 1 ? "↑" : "↓") : ""}</span>
          </button>
        );
      })}
    </div>
  );
}

/** El detalle al costado. Vacío, dice cómo se usa en vez de quedar en blanco. */
export function MovementAside({ tx, categories, attached, onEdit, onDelete, onClose }: {
  tx?: DisplayTx;
  categories: DisplayCategory[];
  attached?: boolean;
  onEdit: (tx: DisplayTx) => void;
  onDelete: (id: string) => boolean;
  onClose: () => void;
}) {
  const [confirming, setConfirming] = useState<string>();
  if (!tx) {
    return (
      <aside className="movement-aside is-empty" aria-label="Detalle del movimiento">
        <p className="movement-aside-hint"><strong>Elige un movimiento</strong>Tócalo para ver su detalle aquí. Con <kbd>J</kbd> y <kbd>K</kbd> pasas al siguiente y al anterior; <kbd>E</kbd> lo edita.</p>
      </aside>
    );
  }
  const household = tx.type === "household" || Boolean(tx.householdLabel);
  const category = household ? undefined : categoriaDeLaFila(categories, tx);
  const positive = tx.type === "income" || tx.refund;
  const facts: Array<[string, string | undefined]> = [
    ["Fecha", `${dayMonthLabel(tx.date)}${tx.time ? ` · ${tx.time}` : ""}`],
    [tx.type === "income" ? "Fuente" : "Categoría", household ? tx.householdLabel : tx.splits && tx.splits.length >= 2
      ? tx.splits.map((part) => `${categories.find((c) => c.id === part.categoryId)?.name ?? "Sin categoría"} ${formatMoney(part.amountMinor, tx.currency)}`).join(" · ")
      : category ? `${category.emoji ? `${category.emoji} ` : ""}${category.name}` : tx.categoryName],
    [tx.paymentMethod === "credit" ? "Tarjeta" : tx.type === "income" || tx.refund ? "Entró a" : "Salió de", tx.paymentLabel],
    ["Medio", tx.mediumLabel && tx.mediumLabel !== tx.paymentLabel ? tx.mediumLabel : undefined],
    ["Tipo", tx.behavior ? (tx.behavior === "fixed" ? "Fijo" : "Variable") : undefined],
    ["Cuotas", (tx.installmentCount ?? 0) >= 2 ? `${tx.installmentCount} cuotas` : undefined],
    ["Por cobrar", tx.reimbursable ? (tx.owedBy ?? "Sí") : undefined],
    ["Etiquetas", tx.tags?.length ? tx.tags.map((tag) => `#${tag}`).join(" ") : undefined],
    ["Nota", tx.note],
    ["Voucher", attached ? "Guardado en este dispositivo" : undefined]
  ];
  return (
    <aside className="movement-aside" aria-label={`Detalle de ${tx.description}`}>
      <header className="movement-aside-head">
        <span className="movement-aside-icon" aria-hidden="true">{category?.emoji ?? tx.householdEmoji ?? ""}</span>
        <div>
          <h3>{tx.description}</h3>
          <strong className={`signed-amount ${positive ? "income" : "expense"}`}>{positive ? "+" : "−"}{formatMoney(Math.round(tx.amount * 100), tx.currency).replace("-", "")}</strong>
        </div>
        <button type="button" className="icon-button movement-aside-close" onClick={onClose} aria-label="Cerrar el detalle"><IconClose size={16} /></button>
      </header>
      <dl className="movement-aside-facts">
        {facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {confirming === tx.id ? (
        <InlineDeleteConfirmation ariaLabel={`Confirmar eliminación de ${tx.description}`}
          title={household ? "¿Retirar este gasto de la casa?" : "¿Retirar este movimiento?"}
          detail={household ? "Se retira de tu libro y del de la casa a la vez: es un solo hecho." : "Se recalcularán balance, categorías y reportes."}
          confirmLabel="Confirmar eliminación" onCancel={() => setConfirming(undefined)}
          onConfirm={() => { setConfirming(undefined); onDelete(tx.id); }} />
      ) : (
        <div className="movement-aside-actions">
          {/* Un adelanto a la casa también se edita (igual que en la lista del teléfono). */}
          {(!household || tx.houseAdvance) && <button type="button" className="button-primary" onClick={() => onEdit(tx)}><IconEdit size={15} aria-hidden="true" /> Editar</button>}
          <button type="button" className="button-secondary" onClick={() => setConfirming(tx.id)}><IconDelete size={15} aria-hidden="true" /> {household ? "Retirar" : "Eliminar"}</button>
        </div>
      )}
    </aside>
  );
}
