import { useState } from "react";
import { IconAdd, IconDelete, IconEdit, IconInflow, IconOutflow } from "../lib/icons";
import { currency, dateLabel, type DisplayCategory, type DisplayTx } from "../state/display";

interface TransactionListProps {
  transactions: DisplayTx[];
  categories: DisplayCategory[];
  emptyAction?: () => void;
  emptyLabel?: string;
  showDate?: boolean;
  onEdit?: (transaction: DisplayTx) => void;
  onDelete?: (id: string) => void;
}

export function TransactionList({ transactions, categories, emptyAction, emptyLabel, showDate = true, onEdit, onDelete }: TransactionListProps) {
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const cancelDelete = (id: string) => {
    setPendingDeleteId(null);
    window.requestAnimationFrame(() => document.getElementById(`delete-${id}`)?.focus());
  };
  const confirmDelete = (id: string) => {
    onDelete?.(id);
    setPendingDeleteId(null);
    window.requestAnimationFrame(() => document.getElementById("transaction-search")?.focus());
  };
  if (!transactions.length) {
    return (
      <div className="empty-state">
        <div className="empty-flow" aria-hidden="true"><IconInflow /><IconOutflow /></div>
        <h3>{emptyLabel ?? "Aún no hay movimientos"}</h3>
        <p>Registra una entrada o salida para empezar a ver la forma del mes.</p>
        {emptyAction && <button className="button-primary" onClick={emptyAction}><IconAdd size={16} /> Añadir movimiento</button>}
      </div>
    );
  }
  return (
    <div className="transaction-list">
      {transactions.map((transaction) => {
        const category = categories.find((item) => item.id === transaction.categoryId) ?? categories.at(-1)!;
        const Icon = category?.icon;
        const pendingDelete = pendingDeleteId === transaction.id;
        const actionable = Boolean(onEdit && onDelete);
        return (
          <div className="transaction-group" key={transaction.id}>
            <article className={`transaction-row ${actionable ? "actionable" : ""}`}>
              {showDate && <time dateTime={transaction.date}>{dateLabel.format(new Date(`${transaction.date}T12:00:00`))}</time>}
              <span className="transaction-icon" style={{ color: category?.color }}>{category?.emoji ? <span role="img" aria-label={category.name}>{category.emoji}</span> : Icon ? <Icon aria-hidden="true" /> : null}</span>
              <div className="transaction-copy">
                <strong>{transaction.description}</strong>
                <span>
                  {category?.name}
                  {transaction.behavior && <> · <em>{transaction.behavior === "fixed" ? "Fijo" : "Flexible"}</em></>}
                  {transaction.paymentLabel && <> · <span className="pay-badge">{transaction.paymentMethod === "credit" ? "Crédito" : transaction.type === "expense" ? "Débito" : "→"} {transaction.paymentLabel}</span></>}
                  {transaction.mediumLabel && <> · <span className="pay-badge medium">{transaction.mediumLabel}</span></>}
                  {transaction.extraordinary && <> · <span className="pay-badge extra">Extraordinario</span></>}
                </span>
              </div>
              <strong className={`signed-amount ${transaction.type}`}>{transaction.type === "income" ? "+" : "−"}{currency.format(transaction.amount).replace("-", "")}</strong>
              {actionable && (
                <div className="transaction-actions" aria-label={`Acciones para ${transaction.description}`}>
                  <button className="row-action" onClick={() => onEdit?.(transaction)} aria-label={`Editar ${transaction.description}`}><IconEdit /></button>
                  <button id={`delete-${transaction.id}`} className="row-action danger" onClick={() => setPendingDeleteId(pendingDelete ? null : transaction.id)} aria-label={`Eliminar ${transaction.description}`} aria-expanded={pendingDelete}><IconDelete /></button>
                </div>
              )}
            </article>
            {pendingDelete && (
              <div className="transaction-delete-confirm" role="group" aria-label={`Confirmar eliminación de ${transaction.description}`}>
                <p><strong>¿Retirar este movimiento?</strong><span>Se recalcularán balance, categorías y reportes.</span></p>
                <button className="button-secondary" autoFocus onClick={() => cancelDelete(transaction.id)}>Conservar</button>
                <button className="button-danger confirm" onClick={() => confirmDelete(transaction.id)}>Confirmar eliminación</button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
