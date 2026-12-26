/* Movimientos en el escritorio ancho (plan 2027, fase 3: «escritorio como
 * mesa de trabajo»). A partir de 1 180 px la lista es una tabla con columnas
 * ordenables y lo que se toca se abre en un panel al costado, sin perder la
 * lista: así se revisa un ciclo fila por fila (J y K) sin abrir y cerrar
 * diálogos. En el teléfono nada de esto existe: la lista sigue como estaba. */

import { useMemo, useState, type CSSProperties } from "react";
import { refundNoticeState } from "../data/refundNotices";
import { store } from "../state/useStore";
import { formatMoney, NO_FIGURE } from "../data/money";
import { dayMonthLabel, sharePercentLabel } from "../data/format";
import type { HouseSpendTotal } from "../data/houseInsight";
import { HOUSE_SPEND_CATEGORY_ID } from "../data/houseSpending";
import { movementShares, movementTotals, type MovementShare, type MovementTotals } from "../state/movementSearch";
import { categoriaDeLaFila, estaPorCobrar, HOUSE_SPEND_COLOR, type DisplayCategory, type DisplayTx } from "../state/display";
import { IconClose, IconDelete, IconEdit, IconRecurring, IconRefund, IconTransfer } from "../visual-kit/icons";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { VoucherDelMovimiento } from "./VoucherDelMovimiento";
import { Cifra } from "./Cifra";
import { Glifo } from "./Glifo";
import { MarcaCategoria } from "./MarcaCategoria";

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
      case "category": return tx.type === "transfer" ? "Transferencia" : tx.householdLabel ?? names.get(tx.categoryId) ?? tx.categoryName ?? "";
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
  { key: "category", label: "Subcategoría", className: "tx-head-cat" },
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

/** Cuántos son y cuánto suman, como cifras y no como una línea de letra chica:
 *  es la respuesta a «¿cuánto llevo en taxis?». El lector de pantalla ya la oye
 *  en el resumen del buscador. */
export function MovementTally({ count, of, spent, spentLabel = "Gastos", earned, houseMinor = 0, houseTotal }: {
  count: number;
  /** Con un filtro puesto: de cuántos salen. */
  of?: number;
  spent?: MovementTotals["spent"];
  spentLabel?: string;
  earned?: MovementTotals["earned"];
  houseMinor?: number;
  /** En el libro de la casa, el gasto del ciclo con sus cuotas. */
  houseTotal?: HouseSpendTotal;
}) {
  const figures = (amounts: MovementTotals["spent"]) => amounts.length
    ? amounts.map((amount) => <b key={amount.currency}>{formatMoney(amount.minor, amount.currency)}</b>) : <b>{NO_FIGURE}</b>;
  return (
    <div className={`movement-tally ${of != null ? "is-filtered" : ""}`.trim()} aria-hidden="true">
      <div className="is-count"><span>{count === 1 ? "Movimiento" : "Movimientos"}</span><b>{count}</b>{of != null && <small>de {of}</small>}</div>
      {/* Al buscar, sólo lo que hay: «Ingresos —» no responde nada. */}
      {spent && houseTotal ? (
        <div className="is-house-total"><span>Gasto total de la casa</span>
          <b><Cifra texto={formatMoney(houseTotal.totalMinor, houseTotal.currency)} /></b>
          {spent.filter((amount) => amount.currency !== houseTotal.currency).map((amount) => <b key={amount.currency}>{formatMoney(amount.minor, amount.currency)}</b>)}
          {houseTotal.cuotasMinor > 0 && <small>Incluye {formatMoney(houseTotal.cuotasMinor, houseTotal.currency)} en cuotas</small>}
        </div>
      ) : spent && (of == null || spent.length > 0) && <div><span>{spentLabel}</span>{figures(spent)}{houseMinor > 0 && <small>{formatMoney(houseMinor, "PEN")} para la casa</small>}</div>}
      {earned && (of == null || earned.length > 0) && <div><span>Ingresos</span>{figures(earned)}</div>}
    </div>
  );
}

type BreakdownKind = "expense" | "income" | "refund";
const BREAKDOWN_TITLE: Record<BreakdownKind, string> = { expense: "Gastos por subcategoría", income: "Ingresos por fuente", refund: "Reembolsos por subcategoría" };
const SHARES_SHOWN = 6;
const CUOTAS_ID = "cuotas-de-la-casa";

/** Con nada elegido, el costado responde en qué se fue lo que está en la lista.
 *  Cada fila filtra por su categoría; tocarla otra vez la quita. */
function MovementBreakdown({ rows, currency, kind, categories, picked, onPick }: {
  rows: MovementShare[];
  currency: string;
  kind: BreakdownKind;
  categories: DisplayCategory[];
  picked?: string;
  onPick: (categoryId: string) => void;
}) {
  const total = rows.reduce((sum, row) => sum + row.minor, 0);
  const lookOf = (id: string) => {
    if (id === CUOTAS_ID) return { name: "Cuotas", color: "var(--color-data-transport)", emoji: "🧾", known: false };
    if (id === HOUSE_SPEND_CATEGORY_ID) return { name: "Para la casa", color: HOUSE_SPEND_COLOR, emoji: "🏠" };
    const category = categories.find((item) => item.id === id);
    return { name: category?.name ?? (kind === "income" ? "Sin fuente" : "Sin categoría"), color: category?.color ?? "var(--color-data-other)", emoji: category?.emoji, known: Boolean(category) };
  };
  const shown = rows.length > SHARES_SHOWN ? rows.slice(0, SHARES_SHOWN - 1) : rows;
  const rest = rows.slice(shown.length);
  const restMinor = rest.reduce((sum, row) => sum + row.minor, 0);
  const share = (minor: number) => sharePercentLabel((minor / total) * 100);
  return (
    <div className="movement-breakdown">
      <h3>{BREAKDOWN_TITLE[kind]}</h3>
      <span className="movement-breakdown-bar" aria-hidden="true">
        {shown.map((row) => <i key={row.id} style={{ flexGrow: row.minor, background: lookOf(row.id).color }} />)}
        {rest.length > 0 && <i style={{ flexGrow: restMinor, background: "var(--color-data-other)" }} />}
      </span>
      <ul>
        {shown.map((row) => {
          const look = lookOf(row.id);
          const inside = <><span className="concentration-rank is-glyph" style={{ "--tono": look.color } as CSSProperties} aria-hidden="true"><Glifo emoji={look.emoji} fallback={<MarcaCategoria color={look.color} />} /></span><span>{look.name}</span><b>{formatMoney(row.minor, currency)}</b><small>{share(row.minor)}</small></>;
          return (
            <li key={row.id}>
              {look.known === false ? <span className="movement-breakdown-row">{inside}</span>
                : <button type="button" className="movement-breakdown-row" aria-pressed={picked === row.id} aria-label={`${picked === row.id ? "Quitar el filtro" : "Ver solo"} ${look.name}: ${formatMoney(row.minor, currency)}, ${share(row.minor)}`} onClick={() => onPick(row.id)}>{inside}</button>}
            </li>
          );
        })}
        {rest.length > 0 && <li><span className="movement-breakdown-row is-rest"><i style={{ background: "var(--color-data-other)" }} aria-hidden="true" /><span>Otras {rest.length}</span><b>{formatMoney(restMinor, currency)}</b><small>{share(restMinor)}</small></span></li>}
      </ul>
    </div>
  );
}

/** El detalle al costado. Vacío, dice cómo se usa en vez de quedar en blanco. */
export function MovementAside({ tx, visible = [], counts, kind = "expense", shared = false, houseTotal, pickedCategory, onPickCategory, categories, attached, onEdit, onRepeat, onDelete, onClose }: {
  tx?: DisplayTx;
  /** Lo que muestra la lista: con nada elegido, se reparte por categoría. */
  visible?: readonly DisplayTx[];
  counts?: (categoryId: string) => boolean;
  kind?: BreakdownKind;
  shared?: boolean;
  houseTotal?: HouseSpendTotal;
  pickedCategory?: string;
  onPickCategory?: (categoryId: string) => void;
  categories: DisplayCategory[];
  attached?: boolean;
  onEdit: (tx: DisplayTx) => void;
  onRepeat?: (tx: DisplayTx) => void;
  onDelete: (id: string) => boolean;
  onClose: () => void;
}) {
  const [confirming, setConfirming] = useState<string>();
  const totals = useMemo(() => movementTotals(visible, counts), [visible, counts]);
  const currency = (kind === "income" ? totals.earned : totals.spent)[0]?.currency;
  // Los ingresos de la casa son depósitos de sus integrantes: no tienen fuente que comparar.
  const shares = useMemo(() => {
    if (!currency || (shared && kind === "income")) return [];
    if (!houseTotal || houseTotal.currency !== currency) return movementShares(visible, kind === "income" ? "income" : "expense", currency, counts, shared);
    // Las mismas partes que suma el total: la cuota del ciclo y no la compra entera.
    const rows = movementShares(visible.filter((row) => !houseTotal.spreadIds.has(row.id)), kind === "income" ? "income" : "expense", currency, counts, shared);
    return houseTotal.cuotasMinor > 0 ? [...rows, { id: CUOTAS_ID, minor: houseTotal.cuotasMinor }].sort((a, b) => b.minor - a.minor) : rows;
  }, [visible, kind, currency, counts, shared, houseTotal]);
  if (!tx) {
    if (currency && shares.length && onPickCategory) return (
      <aside className="movement-aside" aria-label={BREAKDOWN_TITLE[kind]}>
        <MovementBreakdown rows={shares} currency={currency} kind={kind} categories={categories} picked={pickedCategory} onPick={onPickCategory} />
        <p className="movement-aside-hint"><kbd>J</kbd> <kbd>K</kbd> Siguiente y anterior <kbd>E</kbd> Editar</p>
      </aside>
    );
    return (
      <aside className="movement-aside is-empty" aria-label="Detalle del movimiento">
        <p className="movement-aside-hint"><strong>Sin selección</strong><kbd>J</kbd> <kbd>K</kbd> Siguiente y anterior <kbd>E</kbd> Editar</p>
      </aside>
    );
  }
  const notice = tx.refundNoticeId ? store.refundNotice(tx.refundNoticeId) : undefined;
  const transfer = tx.type === "transfer";
  const household = tx.type === "household" || Boolean(tx.householdLabel);
  const category = household || transfer ? undefined : categoriaDeLaFila(categories, tx);
  const positive = tx.type === "income" || tx.refund;
  const facts: Array<[string, string | undefined]> = [
    ["Fecha", `${dayMonthLabel(tx.date)}${tx.time ? ` · ${tx.time}` : ""}`],
    [tx.type === "income" ? "Fuente" : "Subcategoría", transfer ? undefined : household ? tx.householdLabel : tx.splits && tx.splits.length >= 2
      ? tx.splits.map((part) => `${categories.find((c) => c.id === part.categoryId)?.name ?? "Sin categoría"} ${formatMoney(part.amountMinor, tx.currency)}`).join(" · ")
      : category?.name ?? tx.categoryName],
    [transfer ? "Origen" : tx.paymentMethod === "credit" ? "Tarjeta" : tx.type === "income" || tx.refund ? "Entró a" : "Salió de", tx.paymentLabel],
    ["Reembolso de", tx.refundOfLabel],
    ["Origen", tx.refundBy],
    ["Aviso", notice && refundNoticeState(notice)],
    ["Reembolsado", tx.refundedMinor ? formatMoney(tx.refundedMinor, tx.currency) : undefined],
    ["Destino", tx.transferTo],
    ["Recibido", tx.transferEdit?.amountToMinor != null ? formatMoney(tx.transferEdit.amountToMinor, tx.transferEdit.currencyTo) : undefined],
    ["Medio", tx.mediumLabel && tx.mediumLabel !== tx.paymentLabel ? tx.mediumLabel : undefined],
    ["Tipo", tx.behavior && !tx.refund ? (tx.behavior === "fixed" ? "Fijo" : "Variable") : undefined],
    ["Cuotas", (tx.installmentCount ?? 0) >= 2 ? `${tx.installmentCount} cuotas` : undefined],
    ["Por cobrar", estaPorCobrar(tx) ? (tx.owedBy ?? "Sí") : undefined],
    ["Etiquetas", tx.tags?.length ? tx.tags.map((tag) => `#${tag}`).join(" ") : undefined],
    ["Nota", tx.note?.trim() === tx.description.trim() ? undefined : tx.note]
  ];
  return (
    <aside className="movement-aside" aria-label={`Detalle de ${tx.description}`}>
      <header className="movement-aside-head">
        <span className="movement-aside-icon" style={category ? { "--tono": category.color } as CSSProperties : undefined} aria-hidden="true">{transfer ? <IconTransfer size={18} /> : <Glifo emoji={category?.emoji ?? tx.householdEmoji} />}</span>
        <div>
          <h3>{tx.description}</h3>
          {tx.refund && <span className="pay-badge refund"><IconRefund aria-hidden="true" />Reembolso</span>}
          <strong className={`signed-amount ${transfer ? "is-transfer" : positive ? "income" : "expense"}`}>{transfer ? "" : positive ? "+" : "−"}{formatMoney(Math.round(tx.amount * 100), tx.currency).replace("-", "")}</strong>
        </div>
        <button type="button" className="icon-button movement-aside-close" onClick={onClose} aria-label="Cerrar el detalle"><IconClose size={16} /></button>
      </header>
      <dl className="movement-aside-facts">
        {facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {attached && <VoucherDelMovimiento key={tx.id} movementId={tx.id} />}
      {confirming === tx.id ? (
        <InlineDeleteConfirmation ariaLabel={`Confirmar eliminación de ${tx.description}`}
          title={household ? "¿Eliminar este gasto de la casa?" : "¿Eliminar este movimiento?"}
          detail={household ? "Se elimina de tu perfil y de la casa." : tx.withCharge ? "También se eliminan sus intereses y comisiones." : "Se recalculan los saldos y las categorías."}
          confirmLabel="Eliminar" onCancel={() => setConfirming(undefined)}
          onConfirm={() => { setConfirming(undefined); onDelete(tx.id); }} />
      ) : (
        <div className="movement-aside-actions">
          {/* Un adelanto a la casa también se edita (igual que en la lista del teléfono). */}
          {(transfer ? tx.transferEdit : !household || tx.houseAdvance) && <button type="button" className="button-primary" onClick={() => onEdit(tx)}><IconEdit size={15} aria-hidden="true" /> Editar</button>}
          {onRepeat && <button type="button" className="button-secondary" onClick={() => onRepeat(tx)}><IconRecurring size={15} aria-hidden="true" /> Repetir hoy</button>}
          <button type="button" className="button-secondary" onClick={() => setConfirming(tx.id)}><IconDelete size={15} aria-hidden="true" /> Eliminar</button>
        </div>
      )}
    </aside>
  );
}
