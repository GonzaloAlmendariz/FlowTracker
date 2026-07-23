import type { DisplayCategory, DisplayTx } from "../state/display";
import { ProgressTrack } from "./ProgressTrack";
import { SectionHeading } from "./ProductPrimitives";
import { TransactionList } from "./TransactionList";

export interface OverviewBudgetRow {
  id: string;
  label: string;
  usedLabel: string;
  budgetLabel: string;
  percent: number;
  color: string;
  status: string;
  valueText: string;
}

interface OverviewBudgetInstrumentProps {
  rows: readonly OverviewBudgetRow[];
}

export function OverviewBudgetInstrument({ rows }: OverviewBudgetInstrumentProps) {
  return (
    <section className="paper-section budget-pulse" aria-label="Pulso del presupuesto">
      <SectionHeading eyebrow="PRESUPUESTO" title="Pulso del presupuesto" />
      <div className="budget-items">
        {rows.length ? rows.map((row) => (
          <div className="budget-item" key={row.id}>
            <div><strong>{row.label}</strong><span>{row.usedLabel} / {row.budgetLabel}</span></div>
            <ProgressTrack label={`Uso de ${row.label}`} percent={row.percent} color={row.color} valueText={row.valueText} />
            <small>{row.status}</small>
          </div>
        )) : <p className="kit-instrument-empty">Aún no hay categorías con presupuesto mensual.</p>}
      </div>
    </section>
  );
}

interface OverviewRecentActivityProps {
  transactions: DisplayTx[];
  categories: DisplayCategory[];
  onOpenExpenses: () => void;
  onAddExpense: () => void;
  limit?: number;
}

export function OverviewRecentActivity({ transactions, categories, onOpenExpenses, onAddExpense, limit = 5 }: OverviewRecentActivityProps) {
  return (
    <section className="paper-section recent-section" aria-label="Actividad reciente">
      <SectionHeading eyebrow="ÚLTIMOS MOVIMIENTOS" title="El pulso reciente" action="Ver gastos" onAction={onOpenExpenses} />
      <TransactionList transactions={transactions.slice(0, limit)} categories={categories} emptyAction={onAddExpense} emptyActionLabel="Añadir gasto" />
    </section>
  );
}
