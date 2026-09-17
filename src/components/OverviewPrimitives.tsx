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
    <section className="paper-section budget-pulse" aria-label="Consumo del mes">
      <SectionHeading eyebrow="PRESUPUESTO" title="Consumo del mes" />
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
      <SectionHeading eyebrow="MOVIMIENTOS" title="Actividad reciente" action="Ver gastos" onAction={onOpenExpenses} />
      <TransactionList transactions={transactions.slice(0, limit)} categories={categories} emptyAction={onAddExpense} emptyActionLabel="Añadir gasto" />
    </section>
  );
}

export interface HouseholdMemberReading {
  id: string;
  name: string;
  paidLabel: string;
  shareLabel: string;
  netLabel: string;
  /** Positive means the house owes this person; it is the only signed figure here. */
  netMinor: number;
}

export interface HouseholdBandProps {
  costLabel: string;
  members: readonly HouseholdMemberReading[];
  /** Money nobody attributed. Its own line, never folded into a member's share. */
  unattributedLabel?: string;
  coverage?: { dueOn: string; dueLabel: string; covered: boolean; shortfallLabel: string };
}

// The first thing a shared profile has to answer: what the house cost, who put it in,
// and whether the card is covered. Ranked so the three readings cannot tie — the cost
// is the only figure at the headline step, the net the only signed one.
export function HouseholdBand({ costLabel, members, unattributedLabel, coverage }: HouseholdBandProps) {
  return (
    <section className="paper-section household-band" aria-label="La casa este mes">
      <SectionHeading eyebrow="LA CASA" title="Este mes" />
      <p className="household-cost">{costLabel}</p>
      {unattributedLabel && <p className="household-unattributed">{unattributedLabel} sin decir quién pagó</p>}
      <ul className="household-members">
        {members.map((member) => (
          <li key={member.id}>
            <strong>{member.name}</strong>
            <span className="household-paid">{member.paidLabel}</span>
            <small>le tocaba {member.shareLabel}</small>
            <span className={`household-net ${member.netMinor > 0 ? "is-owed" : member.netMinor < 0 ? "is-owing" : ""}`}>
              {member.netMinor === 0 ? "a mano" : member.netMinor > 0 ? `le deben ${member.netLabel}` : `debe ${member.netLabel}`}
            </span>
          </li>
        ))}
      </ul>
      {coverage && (
        <p className="household-coverage">
          {coverage.covered
            ? `La tarjeta vence el ${coverage.dueOn} y la cuenta común ya tiene los ${coverage.dueLabel}.`
            : `La tarjeta vence el ${coverage.dueOn}: pide ${coverage.dueLabel} y faltan ${coverage.shortfallLabel}.`}
        </p>
      )}
    </section>
  );
}
