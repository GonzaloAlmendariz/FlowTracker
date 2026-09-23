/* Exportar (revamp F6). Era una pestaña de Análisis con cuatro fichas, una
 * tabla y un botón; desde el panel lateral es su propia pantalla: qué ciclo
 * sale, cuánto suma por moneda y el botón. Las filas conservan su moneda
 * original; nada se convierte al exportar. */
import { formatMoney } from "../data/money";
import type { DisplayCategory, DisplayTx } from "../state/display";
import { downloadMovementsCsv, expenseEffect } from "../lib/exportCsv";
import { DetailSheet } from "./TaskPrimitives";
import { IconExport } from "../visual-kit/icons";
import { MonthSelector } from "./MonthSelector";

export function ExportSheet({ open, onClose, transactions, categories, monthKey, onMonth, cycleStartDay, onBackup }: {
  open: boolean;
  onClose: () => void;
  transactions: readonly DisplayTx[];
  categories: readonly DisplayCategory[];
  monthKey: string;
  onMonth: (monthKey: string) => void;
  cycleStartDay: number;
  onBackup: () => void;
}) {
  const currencies = [...new Set(transactions.map((transaction) => transaction.currency))].sort();
  const sum = (currency: string, type: "income" | "expense") => Math.round(transactions
    .filter((transaction) => transaction.currency === currency && transaction.type === type)
    .reduce((total, transaction) => total + (type === "expense" ? expenseEffect(transaction) : transaction.amount), 0) * 100);
  return (
    <DetailSheet open={open} title="Exportar" onClose={onClose}>
      <section className="cost-detail export-detail">
        <div className="export-cycle"><MonthSelector monthKey={monthKey} onChange={onMonth} cycleStartDay={cycleStartDay} /></div>
        <dl className="cost-figures">
          <div><dt>Movimientos</dt><dd>{transactions.length}</dd></div>
          {currencies.flatMap((currency) => [
            <div key={`in-${currency}`}><dt>Ingresos · {currency}</dt><dd>{formatMoney(sum(currency, "income"), currency)}</dd></div>,
            <div key={`out-${currency}`}><dt>Gastos · {currency}</dt><dd>{formatMoney(sum(currency, "expense"), currency)}</dd></div>
          ])}
        </dl>
        <div className="detail-actions">
          <button className="button-primary" type="button" disabled={!transactions.length} onClick={() => downloadMovementsCsv(transactions, categories, monthKey)}>
            <IconExport size={15} /> Descargar CSV del ciclo
          </button>
          <button className="button-secondary" type="button" onClick={onBackup}>Respaldo completo</button>
        </div>
        <p className="detail-note">El CSV lleva fecha, descripción, tipo, categoría, tipo de gasto (fijo o variable), moneda y monto, cada fila en su moneda original. El respaldo completo, para restaurar en otro teléfono, está en Ajustes.</p>
      </section>
    </DetailSheet>
  );
}
