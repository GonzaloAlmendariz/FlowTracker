import type { ComponentType, CSSProperties, ReactNode } from "react";
import { NO_FIGURE } from "../data/money";
import {
  IconBalance,
  IconContinue,
  IconDebt,
  IconExport,
  IconInflow,
  IconPeriod,
  IconPlan,
  IconWallet
} from "../visual-kit/icons";
import { DomainPanel, PanelHeading, PanelEmpty } from "./ProductPrimitives";
import { ProgressTrack } from "./ProgressTrack";
import { Glifo } from "./Glifo";
import { Medidor } from "./Medidor";
import { HourHeatMap } from "./KpiTile";

type SemanticIcon = ComponentType<{ size?: number; "aria-hidden"?: boolean }>;

export interface AnalysisInsightItem {
  id: string;
  icon: SemanticIcon;
  label: ReactNode;
  value: ReactNode;
  detail: ReactNode;
  negative?: boolean;
}

/** Exact three-fact band used to explain the financial story beside a chart. */
export function AnalysisInsightBand({ ariaLabel, items, className = "" }: { ariaLabel: string; items: AnalysisInsightItem[]; className?: string }) {
  return (
    <div className={`trend-insights ${className}`.trim()} aria-label={ariaLabel}>
      {items.map(({ id, icon: Icon, label, value, detail, negative }) => (
        <article key={id}>
          <span><Icon aria-hidden={true} /> {label}</span>
          <strong className={negative ? "is-negative" : undefined}>{value}</strong>
          <small>{detail}</small>
        </article>
      ))}
    </div>
  );
}

export interface AnalysisExactRow {
  id: string;
  period: ReactNode;
  income: ReactNode;
  outflow: ReactNode;
  result: ReactNode;
  negative?: boolean;
  /** The period states nothing at all: nothing came in, nothing went out, and the
   *  result it carries is zero. It marks the row as quiet, and a table whose rows are
   *  ALL empty is replaced by its empty state instead of printing an axis of zeros.
   *  Whether a single cell reads "—" is the caller's call, cell by cell: a day with no
   *  movement but a live balance dashes its flows and keeps its balance. */
  empty?: boolean;
}

export interface AnalysisReportRow {
  id: string;
  date: ReactNode;
  description: ReactNode;
  type: ReactNode;
  category: ReactNode;
  amount: ReactNode;
}

export interface AnalysisGuidanceItem {
  id: string;
  label: string;
  value: string;
  detail: string;
  formula: string;
  /** El número de una lectura en %; sin él, la barra no se dibuja (U8.7). */
  percent?: number;
}

export interface AnalysisIndicatorsSnapshot {
  incomeLabel: string;
  expenseLabel: string;
  availableLabel: string;
  liquidBalanceLabel: string;
  averageExpenseLabel: string;
  expensePercent: number;
  savingsPercent: number;
  /* `null` quiere decir SIN BASE, y no es lo mismo que cero. El promedio
     mensual de gasto necesita al menos un mes financiero cerrado: el mes en
     curso, a medio transcurrir, no puede promediarse a sí mismo. Sin esa
     distinción, un solo gasto del primer día daba «tu saldo cubre 92.9
     meses» mientras el panel de liquidez, dos bloques más abajo, decía
     «Cobertura actual · Sin base». */
  coverageMonths: number | null;
  coverageDays: number | null;
}

export interface AnalysisDebtHealthRow {
  id: string;
  label: ReactNode;
  utilizationLabel: ReactNode;
  debtLabel: ReactNode;
  limitLabel: ReactNode;
  dueLabel: ReactNode;
  unavailable?: boolean;
}

export interface AnalysisForecastEventRow {
  id: string;
  dateLabel: ReactNode;
  label: ReactNode;
  kindLabel: ReactNode;
  amountLabel: ReactNode;
  income?: boolean;
}

export interface AnalysisBudgetRow {
  id: string;
  label: string;
  usedLabel: ReactNode;
  budgetLabel: ReactNode;
  percent: number;
  over?: boolean;
  status: ReactNode;
}

export interface AnalysisFixedCommitmentRow {
  id: string;
  label: string;
  emoji?: string;
  monthlyLabel: ReactNode;
  annualLabel: ReactNode;
  share: number;
  color: string;
}

const GUIDANCE_ICONS: Record<string, SemanticIcon> = {
  "net-worth": IconBalance,
  "savings-rate": IconInflow,
  "fixed-ratio": IconPlan,
  runway: IconPeriod,
  "emergency-months": IconWallet,
  "coverage-months": IconWallet,
  "accrual-gap": IconDebt,
  dti: IconDebt
};

/* U8.7: el número viene del dato; antes se re-leía el texto formateado y un
   cambio de formato («1,234.5 %», «−12 %») rompía la barra en silencio. */
export const guidancePercent = (item: AnalysisGuidanceItem): number | null =>
  item.percent != null && Number.isFinite(item.percent) ? Math.max(0, Math.min(100, item.percent)) : null;

/** One factual reading with a keyboard-operable derivation disclosure. */
export function GuidanceDisclosure({ item, defaultOpen = false }: { item: AnalysisGuidanceItem; defaultOpen?: boolean }) {
  const Icon = GUIDANCE_ICONS[item.id] ?? IconBalance;
  const percent = guidancePercent(item);
  return (
    <article className="guidance-item" data-guidance-id={item.id}>
      <header className="guidance-item-head">
        <span className="guidance-icon" aria-hidden="true"><Icon size={16} /></span>
        <span className="guidance-label">{item.label}</span>
      </header>
      <strong className="guidance-value">{item.value}</strong>
      {percent !== null && (
        <div className="guidance-mini-track" role="img" aria-label={`${item.label}: ${item.value}`}>
          <span style={{ "--guidance-progress": `${percent}%` } as CSSProperties} />
        </div>
      )}
      <small className="guidance-detail">{item.detail}</small>
      <details className="guidance-calc" open={defaultOpen || undefined}>
        <summary aria-label={`Cómo se calcula ${item.label}`}><span>Ver cálculo</span><IconContinue size={15} aria-hidden={true} /></summary>
        <p className="guidance-formula">{item.formula}</p>
      </details>
    </article>
  );
}

function AnalysisFinancialPulse({ snapshot, shared = false }: { snapshot: AnalysisIndicatorsSnapshot; shared?: boolean }) {
  const hasIncome = snapshot.expensePercent > 0 || snapshot.savingsPercent > 0;
  const hayGasto = snapshot.expenseLabel !== NO_FIGURE;
  const flowRows = [
    { id: "income", label: "Ingreso del mes", value: snapshot.incomeLabel, percent: hasIncome ? 100 : 0 },
    { id: "expense", label: "Gasto devengado", value: snapshot.expenseLabel, percent: snapshot.expensePercent },
    { id: "available", label: "Saldo del mes", value: snapshot.availableLabel, percent: snapshot.savingsPercent }
  ];
  const coverageMonths = snapshot.coverageMonths;
  const visibleCoverageMonths = coverageMonths == null ? 0 : Math.min(12, Math.max(1, Math.ceil(coverageMonths)));
  const coverageBlocks = Array.from({ length: visibleCoverageMonths }, (_, index) => Math.max(0, Math.min(1, (coverageMonths ?? 0) - index)));

  return (
    <div className="guidance-overview">
      <article className="guidance-visual-card guidance-flow-card">
        <header className="guidance-visual-head">
          <div><span className="eyebrow">RESUMEN DEL MES</span><h3>Ingreso, gasto y saldo</h3></div>
          <span className="guidance-visual-badge">Ingreso = 100%</span>
        </header>
        <div className="guidance-flow-list">
          {flowRows.map((row) => (
            <div className="guidance-flow-row" data-flow={row.id} key={row.id}>
              <div className="guidance-flow-copy"><span>{row.label}</span><strong>{row.value}</strong></div>
              <div className="guidance-flow-track" aria-hidden="true">
                <span style={{ "--reading-fill": `${Math.max(0, Math.min(100, row.percent))}%` } as CSSProperties} />
              </div>
            </div>
          ))}
        </div>
        {/* «Agrega movimientos» era falso justo donde más se nota: en el
            libro de la casa, que tiene gastos y aportes pero NINGÚN ingreso
            propio —los aportes entran como transferencias desde la cuenta de
            cada integrante—, así que este panel pedía registrar lo que ya
            estaba registrado. El motivo real es que el ingreso del mes es
            cero, y en una casa eso es lo normal. */}
        <p>{hasIncome
          ? (shared ? "Las barras comparan gastos y saldo con lo que entra a la casa." : "Las barras comparan gastos y saldo con tus ingresos.")
          : hayGasto
            ? (shared
              ? "A la casa el dinero le llega como aportes de sus integrantes, que se registran como transferencias; su ingreso propio del mes es cero, así que la barra se queda sin base."
              : "Este mes tiene gasto registrado y el ingreso es cero, así que la barra se queda sin base.")
            : "Agrega movimientos para ver la comparación."}</p>
      </article>

      <article className="guidance-visual-card guidance-coverage-card">
        <header className="guidance-visual-head">
          <div><span className="eyebrow">COBERTURA</span><h3>{shared ? "El saldo de la casa cubre" : "Tu saldo cubre"}</h3></div>
          <span className="guidance-icon is-large" aria-hidden="true"><IconWallet size={18} /></span>
        </header>
        <div className="guidance-coverage-value">
          {coverageMonths == null
            ? <><strong>—</strong><span>sin base</span><small>hace falta un mes cerrado con gasto para promediar</small></>
            : <><strong>{coverageMonths.toFixed(1)}</strong><span>meses</span><small>≈ {snapshot.coverageDays} días</small></>}
        </div>
        {coverageMonths != null && (
          <div className="guidance-coverage-blocks" role="img" aria-label={`${coverageMonths.toFixed(1)} meses de cobertura del saldo actual`}>
            {coverageBlocks.map((fill, index) => <span key={index} style={{ "--coverage-fill": fill } as CSSProperties} />)}
          </div>
        )}
        <dl className="guidance-coverage-facts">
          <div><dt>Saldo líquido</dt><dd>{snapshot.liquidBalanceLabel}</dd></div>
          <div><dt>Gasto promedio</dt><dd>{snapshot.averageExpenseLabel === "—" ? "—" : `${snapshot.averageExpenseLabel}/mes`}</dd></div>
        </dl>
      </article>
    </div>
  );
}

/** Complete factual-reading content shared by Lectura and its exact Kit specimen. */
export function AnalysisGuidance({ disclaimer, items, snapshot, defaultOpenId, shared = false }: { disclaimer: string; items: AnalysisGuidanceItem[]; snapshot: AnalysisIndicatorsSnapshot; defaultOpenId?: string; shared?: boolean }) {
  return (
    <div className="panel-body analysis-guidance-body">
      <p className="guidance-disclaimer" role="note">{disclaimer}</p>
      <AnalysisFinancialPulse snapshot={snapshot} shared={shared} />
      <header className="guidance-detail-heading">
        <h3>Detalle</h3>
        <span>{items.length} {items.length === 1 ? "indicador" : "indicadores"}</span>
      </header>
      <div className="guidance-items">
        {items.map((item) => <GuidanceDisclosure key={item.id} item={item} defaultOpen={item.id === defaultOpenId} />)}
      </div>
    </div>
  );
}

/** Governed composition shared by analytical tabs with a summary band above their instrument. */
export function AnalysisKpiWorkspace({ ariaLabel, kpis, children, className = "" }: { ariaLabel: string; kpis: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`analysis-kpi-workspace ${className}`.trim()} aria-label={ariaLabel}>
      <div className="domain-kpis">{kpis}</div>
      {children}
    </div>
  );
}

/** Complete Indicators workspace: summary metrics plus their factual, auditable reading. */
export function AnalysisIndicatorsInstrument({
  kpis,
  disclaimer,
  items,
  snapshot,
  defaultOpenId,
  analytics,
  className = "",
  shared = false
}: {
  kpis: ReactNode;
  disclaimer: string;
  items: AnalysisGuidanceItem[];
  snapshot: AnalysisIndicatorsSnapshot;
  defaultOpenId?: string;
  analytics?: ReactNode;
  className?: string;
  shared?: boolean;
}) {
  return (
    <AnalysisKpiWorkspace ariaLabel="Indicadores financieros y lectura verificable" kpis={kpis} className={`analysis-indicators-instrument ${className}`.trim()}>
      <DomainPanel className="analysis-guidance-panel">
        <PanelHeading eyebrow="INDICADORES" title={shared ? "Los números de la casa este mes" : "Tus números del mes"} />
        <AnalysisGuidance disclaimer={disclaimer} items={items} snapshot={snapshot} defaultOpenId={defaultOpenId} shared={shared} />
      </DomainPanel>
      {analytics}
    </AnalysisKpiWorkspace>
  );
}

/** Long-horizon personal-finance instruments: balance sheet, coverage, debt and known cash. */
export function AnalysisFinancialHealthInstrument({
  netWorthChart,
  holdingsLabel,
  debtLabel,
  netWorthLabel,
  coverageChart,
  coverageLabel,
  coverageBasis,
  debtChart,
  debtRows,
  forecastChart,
  forecastRows,
  forecastOpeningLabel,
  forecastClosingLabel,
  shared = false
}: {
  netWorthChart: ReactNode;
  holdingsLabel: ReactNode;
  debtLabel: ReactNode;
  netWorthLabel: ReactNode;
  coverageChart: ReactNode;
  coverageLabel: ReactNode;
  coverageBasis: ReactNode;
  debtChart: ReactNode;
  debtRows: AnalysisDebtHealthRow[];
  forecastChart: ReactNode;
  forecastRows: AnalysisForecastEventRow[];
  forecastOpeningLabel: ReactNode;
  forecastClosingLabel: ReactNode;
  /** A house owns nothing: by ADR-0009 everything it holds belongs to its members, so
   *  "patrimonio neto" is the wrong words there — it holds, it does not own. */
  shared?: boolean;
}) {
  return (
    <section className="analysis-health-grid" aria-label="Panorama financiero de largo plazo y próximos pagos">
      <DomainPanel className="analysis-health-networth">
        <PanelHeading eyebrow={shared ? "BALANCE DE LA CASA · 12 MESES" : "BALANCE PERSONAL · 12 MESES"} title={shared ? "Dinero de la casa" : "Patrimonio neto"} />
        <div className="panel-body analysis-health-chart-body">
          {netWorthChart}
          <AnalysisInsightBand ariaLabel={shared ? "Balance actual de la casa" : "Balance personal actual"} items={[
            { id: "holdings", icon: IconWallet, label: shared ? "Dinero de la casa" : "De lo que dispones", value: holdingsLabel, detail: shared ? "en sus cuentas" : "cuentas y ahorro respaldado" },
            { id: "debt", icon: IconDebt, label: shared ? "Lo que la casa debe" : "Lo que debes", value: debtLabel, detail: shared ? "deuda a nombre de la casa" : "deuda vigente de tarjetas y préstamos" },
            { id: "net-worth", icon: IconBalance, label: shared ? "Saldo de la casa" : "Patrimonio neto", value: netWorthLabel, detail: shared ? "pertenece a sus miembros" : "tenencias menos deuda" }
          ]} />
        </div>
      </DomainPanel>

      <DomainPanel className="analysis-health-coverage">
        <PanelHeading eyebrow="LIQUIDEZ · 12 MESES" title="Meses de gasto cubiertos" />
        <div className="panel-body analysis-health-chart-body">
          {coverageChart}
          <dl className="analysis-health-facts">
            <div><dt>Cobertura actual</dt><dd>{coverageLabel}</dd></div>
            <div><dt>Base de cálculo</dt><dd>{coverageBasis}</dd></div>
          </dl>
          <p className="chart-note">Describe cuánto duraría el saldo líquido al ritmo reciente. No fija un objetivo universal.</p>
        </div>
      </DomainPanel>

      <DomainPanel className="analysis-health-debt">
        <PanelHeading eyebrow="CRÉDITO · HOY" title="Línea ocupada y próximo pago" />
        <div className="panel-body analysis-health-chart-body">
          {debtChart}
          {debtRows.length ? (
            <div className="analysis-debt-list" role="list" aria-label="Detalle de tarjetas">
              {debtRows.map((row) => (
                <article key={row.id} role="listitem" className={row.unavailable ? "is-unavailable" : undefined}>
                  <div><strong>{row.label}</strong><span>{row.dueLabel}</span></div>
                  <dl>
                    <div><dt>Uso</dt><dd>{row.utilizationLabel}</dd></div>
                    <div><dt>Deuda</dt><dd>{row.debtLabel}</dd></div>
                    <div><dt>Línea</dt><dd>{row.limitLabel}</dd></div>
                  </dl>
                </article>
              ))}
            </div>
          ) : <div className="panel-empty"><strong>{shared ? "La casa no tiene tarjetas" : "Sin tarjetas activas"}</strong><span>{shared ? "Cada miembro lleva las suyas en su propio libro; aquí sólo se ve lo que aportó a la casa." : "Cuando registres una tarjeta, verás aquí su línea ocupada y próximo vencimiento."}</span></div>}
        </div>
      </DomainPanel>

      <DomainPanel className="analysis-health-forecast">
        <PanelHeading eyebrow="PRÓXIMOS 30 DÍAS" title="Saldo después de compromisos conocidos" />
        <div className="panel-body analysis-forecast-layout">
          <div className="analysis-forecast-chart">
            {forecastChart}
            <dl className="analysis-health-facts is-inline">
              <div><dt>Saldo hoy</dt><dd>{forecastOpeningLabel}</dd></div>
              <div><dt>Saldo proyectado</dt><dd>{forecastClosingLabel}</dd></div>
            </dl>
            <p className="chart-note">Incluye reglas con cuenta válida y pagos de estados de cuenta ya cerrados. No inventa gasto variable ni compras futuras.</p>
          </div>
          <div className="analysis-forecast-events">
            <header><strong>Fechas conocidas</strong><span>{forecastRows.length} evento{forecastRows.length === 1 ? "" : "s"}</span></header>
            {forecastRows.length ? (
              <ol>
                {forecastRows.slice(0, 8).map((row) => (
                  <li key={row.id}>
                    <time>{row.dateLabel}</time>
                    <div><strong>{row.label}</strong><span>{row.kindLabel}</span></div>
                    <strong className={row.income ? "is-income" : "is-outflow"}>{row.income ? "+" : "−"}{row.amountLabel}</strong>
                  </li>
                ))}
              </ol>
            ) : <div className="panel-empty"><strong>Sin fechas próximas</strong><span>{shared ? "No hay pagos de la casa con fecha conocida en los próximos 30 días." : "No hay reglas de caja ni pagos de tarjeta conocidos en los próximos 30 días."}</span></div>}
            {forecastRows.length > 8 && <small className="analysis-forecast-more">+{forecastRows.length - 8} eventos adicionales incluidos en el gráfico</small>}
          </div>
        </div>
      </DomainPanel>
    </section>
  );
}

/** Completed-month margin and income provenance/timing, without prescriptive labels. */
export function AnalysisIncomeMarginInstrument({ marginChart, rateChart, sourceChart, timingChart }: { marginChart: ReactNode; rateChart: ReactNode; sourceChart: ReactNode; timingChart: ReactNode }) {
  return (
    <section className="analysis-health-grid analysis-income-grid" aria-label="Margen e ingresos registrados a lo largo del tiempo">
      <DomainPanel className="analysis-income-margin">
        <PanelHeading eyebrow="MARGEN · 12 MESES" title="Saldo tras gastos" />
        <div className="panel-body analysis-health-chart-body">
          {marginChart}
          <p className="chart-note">Ingreso menos gasto registrado. Es margen disponible; no afirma que ese dinero se haya ahorrado.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-income-rate">
        <PanelHeading eyebrow="PORCIÓN DISPONIBLE · 12 MESES" title="Porcentaje del ingreso sin gastar" />
        <div className="panel-body analysis-health-chart-body">
          {rateChart}
          <p className="chart-note">Solo usa meses completos con ingreso. No aplica un objetivo universal ni penaliza meses sin base.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-income-sources">
        <PanelHeading eyebrow="FUENTES · 12 MESES" title="Qué entradas explican tus ingresos" />
        <div className="panel-body analysis-health-chart-body">
          {sourceChart}
          <p className="chart-note">Describe concentración del registro; no presume que una fuente sea estable, insegura o repetible.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-income-timing">
        <PanelHeading eyebrow="MOMENTO · 6 MESES" title="Ingresos por semana del ciclo" />
        <div className="panel-body analysis-health-chart-body">
          {timingChart}
          <p className="chart-note">Día 1 es el inicio configurado de tu mes financiero. La curva agrega solo ciclos ya completos.</p>
        </div>
      </DomainPanel>
    </section>
  );
}

/** Recorded income classification kept separate from expense-pattern analysis. */
export function AnalysisIncomeStructurePanel({ chart }: { chart: ReactNode }) {
  return (
    <DomainPanel className="analysis-pattern-income analysis-income-structure-panel">
      <PanelHeading eyebrow="INGRESOS · 12 MESES" title="Habituales y extraordinarios" />
      <div className="panel-body analysis-health-chart-body">
        {chart}
        <p className="chart-note">“Extraordinario” solo incluye lo que marcaste así; el resto queda como ingreso habitual registrado, sin inferir estabilidad laboral.</p>
      </div>
    </DomainPanel>
  );
}

/** Recorded debt and goal-funding history, kept in one currency lane. */
export function AnalysisDebtSavingsInstrument({ debtChart, cardFlowChart, goalHistoryChart, goalPaceChart, currency = "PEN" }: { debtChart: ReactNode; cardFlowChart: ReactNode; goalHistoryChart: ReactNode; goalPaceChart: ReactNode; currency?: string }) {
  return (
    <section className="analysis-health-grid analysis-debt-savings-grid" aria-label="Historial de deuda y avance del ahorro">
      <DomainPanel className="analysis-debt-history">
        <PanelHeading eyebrow={`DEUDA · 12 MESES · ${currency}`} title="Evolución de la deuda" />
        <div className="panel-body analysis-health-chart-body">
          {debtChart}
          <p className="chart-note">Suma el saldo registrado de tarjetas y préstamos al cierre de cada mes; el mes actual termina hoy. No convierte otras monedas.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-card-flow">
        <PanelHeading eyebrow={`DEUDA · 12 MESES · ${currency}`} title="Consumos frente a pagos" />
        <div className="panel-body analysis-health-chart-body">
          {cardFlowChart}
          <p className="chart-note">Los consumos con tarjeta aumentan la deuda; los pagos —de tarjeta y de préstamo— la reducen. Un pago puede corresponder a deuda abierta antes del periodo visible.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-goal-history">
        <PanelHeading eyebrow={`AHORRO · 12 MESES · ${currency}`} title="Evolución de lo apartado" />
        <div className="panel-body analysis-health-chart-body">
          {goalHistoryChart}
          <p className="chart-note">Solo cuenta aportes, reservas y liberaciones explícitas. El margen mensual no se trata automáticamente como ahorro.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-goal-pace">
        <PanelHeading eyebrow={`RITMO DE AHORRO · HOY · ${currency}`} title="Ritmo reciente frente al necesario" />
        <div className="panel-body analysis-health-chart-body">
          {goalPaceChart}
          <p className="chart-note">Compara el promedio neto registrado de 3 meses con saldo pendiente ÷ meses hasta la fecha. Es una proyección aritmética sobre lo ya registrado.</p>
        </div>
      </DomainPanel>
    </section>
  );
}

/** Intramonth liquid-cash lows that month-end snapshots otherwise hide. */
export function AnalysisCashLowInstrument({ minimumChart, openingLowChart, drawdownChart, pressureDaysChart, currency = "PEN" }: { minimumChart: ReactNode; openingLowChart: ReactNode; drawdownChart: ReactNode; pressureDaysChart: ReactNode; currency?: string }) {
  return (
    <section className="analysis-health-grid analysis-cash-low-grid" aria-label="Mínimos de caja y presión dentro del mes">
      <DomainPanel className="analysis-cash-minimum">
        <PanelHeading eyebrow={`CAJA MÍNIMA · 12 MESES · ${currency}`} title="Saldo mínimo por mes" />
        <div className="panel-body analysis-health-chart-body">
          {minimumChart}
          <p className="chart-note">Usa solo cuentas líquidas y conserva saldos negativos. El mes actual se corta hoy.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-cash-opening-low">
        <PanelHeading eyebrow={`RECORRIDO · 12 MESES · ${currency}`} title="Saldo inicial frente al mínimo" />
        <div className="panel-body analysis-health-chart-body">
          {openingLowChart}
          <p className="chart-note">Compara el efectivo líquido al iniciar cada ciclo con su menor saldo diario; no usa deuda disponible como caja.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-cash-drawdown">
        <PanelHeading eyebrow={`CAÍDA MÁXIMA · 12 MESES · ${currency}`} title="Caída máxima intramensual" />
        <div className="panel-body analysis-health-chart-body">
          {drawdownChart}
          <p className="chart-note">Mide la mayor diferencia entre un saldo alto previo y un saldo posterior dentro del mismo mes financiero.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-cash-pressure-days">
        <PanelHeading eyebrow="DÍAS DE PRESIÓN · 12 MESES" title="Días bajo el saldo inicial" />
        <div className="panel-body analysis-health-chart-body">
          {pressureDaysChart}
          <p className="chart-note">“En negativo” es un conteo real de días con caja líquida menor que cero; no presume sobregiro disponible.</p>
        </div>
      </DomainPanel>
    </section>
  );
}

/** Purchase frequency and ticket-size history without behavioral inference. */
export function AnalysisExpenseActivityInstrument({ frequencyChart, ticketChart, refundsChart, upperRangeChart, currency = "PEN" }: { frequencyChart: ReactNode; ticketChart: ReactNode; refundsChart: ReactNode; upperRangeChart: ReactNode; currency?: string }) {
  return (
    <section className="analysis-health-grid analysis-expense-activity-grid" aria-label="Frecuencia y tamaño de compras registradas">
      <DomainPanel className="analysis-expense-frequency">
        <PanelHeading eyebrow="FRECUENCIA · 12 MESES" title="Compras y días con gasto" />
        <div className="panel-body analysis-health-chart-body">
          {frequencyChart}
          <p className="chart-note">Cuenta movimientos de compra y fechas distintas con gasto. Una devolución no cuenta como una compra nueva.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-expense-ticket">
        <PanelHeading eyebrow={`IMPORTE TÍPICO · 12 MESES · ${currency}`} title="Mediana frente al promedio" />
        <div className="panel-body analysis-health-chart-body">
          {ticketChart}
          <p className="chart-note">La mediana deja la mitad de compras por debajo y la mitad por encima; el promedio sí cambia mucho con compras grandes.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-expense-refunds">
        <PanelHeading eyebrow={`DEVOLUCIONES · 12 MESES · ${currency}`} title="Compras y devoluciones" />
        <div className="panel-body analysis-health-chart-body">
          {refundsChart}
          <p className="chart-note">Mantiene las devoluciones visibles y separadas. El gasto neto del mes es compras brutas menos devoluciones registradas.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-expense-upper-range">
        <PanelHeading eyebrow={`RANGO ALTO · 12 MESES · ${currency}`} title="Percentil 90 de compras" />
        <div className="panel-body analysis-health-chart-body">
          {upperRangeChart}
          <p className="chart-note">El percentil 90 es el importe que deja 90% de las compras en o por debajo. La compra mayor se muestra aparte, sin llamarla anormal.</p>
        </div>
      </DomainPanel>
    </section>
  );
}

/** Fixed-expense share belongs to planning, not to behavioral interpretation. */
export function AnalysisCommitmentBurdenPanel({ chart }: { chart: ReactNode }) {
  return (
    <DomainPanel className="analysis-pattern-commitments analysis-commitment-burden-panel">
      <PanelHeading eyebrow="COMPROMISOS · 12 MESES" title="Gasto fijo frente a ingresos" />
      <div className="panel-body analysis-health-chart-body">
        {chart}
        <p className="chart-note">Proporción descriptiva de tus propios registros. Los meses incompletos o sin ingresos quedan sin base.</p>
      </div>
    </DomainPanel>
  );
}

/** Visible pointer-independent equivalent for the selected analytical window. */
export function AnalysisExactTable({
  ariaLabel,
  periodLabel,
  resultLabel,
  rows,
  emptyTitle = "Sin movimientos en este periodo",
  emptyDetail = "Cuando registres un ingreso o un gasto, cada periodo aparecerá aquí con sus cifras exactas."
}: {
  ariaLabel: string;
  periodLabel: string;
  resultLabel: string;
  rows: AnalysisExactRow[];
  emptyTitle?: ReactNode;
  emptyDetail?: ReactNode;
}) {
  /* A table of periods where every period is empty states nothing except its own axis.
   * It is replaced by what is actually true: there is nothing recorded yet. */
  if (rows.length === 0 || rows.every((row) => row.empty)) {
    return (
      <div className="panel-body trend-detail-rows is-empty" role="table" aria-label={ariaLabel}>
        <PanelEmpty dibujo="barras" title={emptyTitle} detail={emptyDetail} />
      </div>
    );
  }
  return (
    <div className="panel-body pad-0 trend-detail-rows" role="table" aria-label={ariaLabel}>
      <div className="trend-detail-row trend-detail-head" role="row">
        <span role="columnheader">{periodLabel}</span>
        <span role="columnheader">Ingresos</span>
        <span role="columnheader">Gastos</span>
        <span role="columnheader">{resultLabel}</span>
      </div>
      {rows.map(({ id, period, income, outflow, result, negative, empty }) => (
        <div className={empty ? "trend-detail-row is-quiet" : "trend-detail-row"} role="row" key={id}>
          <strong role="rowheader">{period}</strong>
          <span role="cell">{income}</span>
          <span role="cell">{outflow}</span>
          <strong role="cell" className={negative ? "is-negative" : undefined}>{result}</strong>
        </div>
      ))}
    </div>
  );
}

export interface AnalysisTrendsInstrumentProps {
  mainEyebrow: string;
  mainTitle: string;
  rangeControl: ReactNode;
  primaryChart: ReactNode;
  insightAriaLabel: string;
  insightItems: AnalysisInsightItem[];
  cumulativeEyebrow: string;
  cumulativeTitle: string;
  cumulativeChart: ReactNode;
  compositionEyebrow: string;
  compositionTitle: string;
  compositionChart: ReactNode;
  detailPanelLabel: string;
  detailEyebrow: string;
  detailTitle: string;
  detailCount: ReactNode;
  detailTableLabel: string;
  periodLabel: string;
  resultLabel: string;
  detailRows: AnalysisExactRow[];
  className?: string;
}

/** Complete month/semester/year analysis workspace shared by Trends and its exact Kit specimen. */
export function AnalysisTrendsInstrument({
  mainEyebrow,
  mainTitle,
  rangeControl,
  primaryChart,
  insightAriaLabel,
  insightItems,
  cumulativeEyebrow,
  cumulativeTitle,
  cumulativeChart,
  compositionEyebrow,
  compositionTitle,
  compositionChart,
  detailPanelLabel,
  detailEyebrow,
  detailTitle,
  detailCount,
  detailTableLabel,
  periodLabel,
  resultLabel,
  detailRows,
  className = ""
}: AnalysisTrendsInstrumentProps) {
  return (
    <div className={`domain-cols with-rail trend-layout analysis-trends-instrument ${className}`.trim()}>
      <DomainPanel className="analysis-trend-main">
        <PanelHeading className="trend-panel-head" eyebrow={mainEyebrow} title={mainTitle}>{rangeControl}</PanelHeading>
        <div className="panel-body trend-panel-body">
          {primaryChart}
          <AnalysisInsightBand ariaLabel={insightAriaLabel} items={insightItems} />
        </div>
      </DomainPanel>
      <div className="domain-rail">
        <DomainPanel className="analysis-trend-cumulative">
          <PanelHeading eyebrow={cumulativeEyebrow} title={cumulativeTitle} />
          <div className="panel-body">{cumulativeChart}</div>
        </DomainPanel>
        <DomainPanel className="analysis-trend-composition">
          <PanelHeading eyebrow={compositionEyebrow} title={compositionTitle} />
          <div className="panel-body">{compositionChart}</div>
        </DomainPanel>
      </div>
      <DomainPanel className="trend-detail-panel analysis-trend-detail" aria-label={detailPanelLabel}>
        <PanelHeading eyebrow={detailEyebrow} title={detailTitle}><span className="trend-detail-count">{detailCount}</span></PanelHeading>
        <AnalysisExactTable ariaLabel={detailTableLabel} periodLabel={periodLabel} resultLabel={resultLabel} rows={detailRows} />
      </DomainPanel>
    </div>
  );
}

/** Complete budget-comparison instrument shared by Analysis · Presupuesto and its Kit specimen. */
export function AnalysisBudgetInstrument({
  rows,
  chart,
  className = "",
  emptyTitle = "Sin presupuestos por categoría",
  emptyDetail = "Define un presupuesto en Gastos → Presupuesto."
}: {
  rows: AnalysisBudgetRow[];
  chart?: ReactNode;
  className?: string;
  emptyTitle?: ReactNode;
  emptyDetail?: ReactNode;
}) {
  return (
    <DomainPanel className={`analysis-budget-instrument ${className}`.trim()}>
      <PanelHeading eyebrow="PRESUPUESTO" title="Por categoría" />
      <div className="panel-body budget-analysis-body">
        {rows.length ? (
          <>
            {chart && <div className="budget-analysis-chart">{chart}</div>}
            <div className="group-budget-list">
              {rows.map((row) => (
                <div className="budget-item" key={row.id}>
                  <div><strong>{row.label}</strong><span>{row.usedLabel} / {row.budgetLabel}</span></div>
                  <ProgressTrack
                    label={`Uso de ${row.label}`}
                    percent={row.percent}
                    color={row.over ? "var(--color-data-outflow)" : "var(--color-accent-primary)"}
                    valueText={`${row.percent}% utilizado${row.over ? ", sobre el presupuesto" : ""}`}
                  />
                  <small>{row.status}</small>
                </div>
              ))}
            </div>
          </>
        ) : <PanelEmpty dibujo="barras" title={emptyTitle} detail={emptyDetail} />}
      </div>
    </DomainPanel>
  );
}

/** Projected fixed-commitment instrument shared by Analysis · Presupuesto and its Kit specimen. */
export function AnalysisFixedCommitments({
  rows,
  monthlyTotal,
  annualTotal,
  className = "",
  emptyTitle = "Sin gastos fijos configurados",
  emptyDetail = "El total al mes y al año aparece al registrar un gasto fijo en Plan."
}: {
  rows: AnalysisFixedCommitmentRow[];
  monthlyTotal: ReactNode;
  annualTotal: ReactNode;
  className?: string;
  emptyTitle?: ReactNode;
  emptyDetail?: ReactNode;
}) {
  return (
    <DomainPanel className={`analysis-fixed-instrument ${className}`.trim()}>
      <PanelHeading title="Gastos fijos al mes y al año" />
      <div className="panel-body">
        {rows.length ? (
          <div className="fixed-audit">
            <ul className="meter-rows fixed-rows" aria-label="Gastos fijos por subcategoría">
            {rows.map((row) => (
              <li className="fixed-row" key={row.id} style={{ "--tono": row.color } as CSSProperties}>
                <span className="meter-row-name">{row.emoji && <span aria-hidden="true"><Glifo emoji={row.emoji} /></span>}{row.label}</span>
                <span className="meter-row-value"><b>{row.monthlyLabel}</b> al mes</span>
                <Medidor className="meter-row-bar" spent={row.share} total={100} color={row.color} label={`${row.label}: ${row.share}% de los gastos fijos`} />
                <small>{row.share}% del total, {row.annualLabel} al año</small>
              </li>
            ))}
            </ul>
            <div className="fixed-total" aria-label="Total de gastos fijos">
              <div><span>Total al mes</span><strong>{monthlyTotal}</strong></div>
              <div><span>Total al año</span><strong>{annualTotal}</strong></div>
            </div>
          </div>
        ) : <PanelEmpty dibujo="barras" title={emptyTitle} detail={emptyDetail} />}
      </div>
    </DomainPanel>
  );
}

/** Complete hourly-and-payment-medium workspace shared by Analysis · Patterns and its Kit specimen. */
export function AnalysisPatternsInstrument({
  hourChart,
  hourBuckets,
  mediumChart,
  mediumNote,
  structureChart,
  incomeStructureChart,
  spendingDeviationChart,
  concentrationChart,
  commitmentBurdenChart,
  className = "",
  emptyTitle = "Sin gasto por medio",
  emptyDetail = "Registra un gasto para ver la repartición por medio de pago."
}: {
  hourChart: ReactNode;
  hourBuckets: number[];
  mediumChart?: ReactNode;
  mediumNote?: ReactNode;
  structureChart?: ReactNode;
  incomeStructureChart?: ReactNode;
  spendingDeviationChart?: ReactNode;
  concentrationChart?: ReactNode;
  commitmentBurdenChart?: ReactNode;
  className?: string;
  emptyTitle?: ReactNode;
  emptyDetail?: ReactNode;
}) {
  return (
    <div className={`domain-cols with-rail analysis-patterns-instrument ${className}`.trim()}>
      <DomainPanel className="analysis-pattern-hours">
        <PanelHeading eyebrow="RITMO DIARIO" title="Patrón de gasto por hora" />
        <div className="panel-body pattern-hour-body">
          {hourChart}
          <HourHeatMap buckets={hourBuckets} />
        </div>
      </DomainPanel>
      <div className="domain-rail">
        <DomainPanel className="analysis-pattern-medium">
          <PanelHeading eyebrow="MEDIOS" title="Gasto por medio de pago" />
          <div className="panel-body pattern-medium-body">
            {mediumChart ? (
              <>
                {mediumChart}
                {mediumNote && <p className="chart-note">{mediumNote}</p>}
              </>
            ) : <PanelEmpty dibujo="barras" title={emptyTitle} detail={emptyDetail} />}
          </div>
        </DomainPanel>
      </div>
      {structureChart && (
        <DomainPanel className="analysis-pattern-structure">
          <PanelHeading eyebrow="ESTRUCTURA · 6 MESES" title="Gasto fijo y variable" />
          <div className="panel-body">
            {structureChart}
            <p className="chart-note">Las barras apilan gastos fijos y gastos variables; el alto total es el gasto del mes.</p>
          </div>
        </DomainPanel>
      )}
      {(incomeStructureChart || spendingDeviationChart || concentrationChart || commitmentBurdenChart) && (
        <div className="analysis-pattern-advanced-grid">
          {incomeStructureChart && (
            <DomainPanel className="analysis-pattern-income">
              <PanelHeading eyebrow="INGRESOS · 12 MESES" title="Habituales y extraordinarios" />
              <div className="panel-body">
                {incomeStructureChart}
                <p className="chart-note">“Extraordinario” solo incluye lo que marcaste así; el resto queda como ingreso habitual registrado, sin inferir estabilidad laboral.</p>
              </div>
            </DomainPanel>
          )}
          {spendingDeviationChart && (
            <DomainPanel className="analysis-pattern-deviation">
              <PanelHeading eyebrow="VARIACIÓN · 12 MESES" title="Qué meses se alejaron de tu promedio" />
              <div className="panel-body">
                {spendingDeviationChart}
                <p className="chart-note">Compara solo meses completos con gasto registrado. Arriba de cero gastaste más que ese promedio; abajo, menos.</p>
              </div>
            </DomainPanel>
          )}
          {concentrationChart && (
            <DomainPanel className="analysis-pattern-concentration">
              <PanelHeading eyebrow="CONCENTRACIÓN · 6 MESES" title="Concentración por subcategoría" />
              <div className="panel-body">
                {concentrationChart}
                <p className="chart-note">La línea suma la participación de izquierda a derecha. “Otros” agrupa la cola; no es una subcategoría guardada.</p>
              </div>
            </DomainPanel>
          )}
          {commitmentBurdenChart && (
            <DomainPanel className="analysis-pattern-commitments">
              <PanelHeading eyebrow="COMPROMISOS · 12 MESES" title="Gasto fijo frente a ingresos" />
              <div className="panel-body">
                {commitmentBurdenChart}
                <p className="chart-note">Proporción descriptiva de tus propios registros. Los meses incompletos o sin ingresos quedan sin base.</p>
              </div>
            </DomainPanel>
          )}
        </div>
      )}
    </div>
  );
}

/** Temporal pressure instruments: completed-cycle history plus dated known outflows. */
export function AnalysisTemporalPressureInstrument({ pressureMap, weeklyChart, upcomingChart, spendingDaysChart }: { pressureMap: ReactNode; weeklyChart: ReactNode; upcomingChart: ReactNode; spendingDaysChart: ReactNode }) {
  return (
    <section className="analysis-health-grid analysis-temporal-grid" aria-label="Presión temporal de gastos y obligaciones">
      <DomainPanel className="analysis-temporal-pressure">
        <PanelHeading eyebrow="RITMO · 6 CICLOS" title="Gasto por semana del ciclo" />
        <div className="panel-body analysis-health-chart-body">
          {pressureMap}
          <p className="chart-note">S1–S5 son semanas de tu mes financiero; L–D son días reales. Agrega gasto neto de ciclos completos.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-temporal-weekly">
        <PanelHeading eyebrow="FLUJO SEMANAL · 6 CICLOS" title="Ingresos y gastos por semana del ciclo" />
        <div className="panel-body analysis-health-chart-body">
          {weeklyChart}
          <p className="chart-note">Promedia ciclos completos con movimientos. La semana 5 reúne los días posteriores al día 28.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-temporal-upcoming">
        <PanelHeading eyebrow="FECHAS CONOCIDAS · 30 DÍAS" title="Próximos pagos" />
        <div className="panel-body analysis-health-chart-body">
          {upcomingChart}
          <p className="chart-note">Solo incluye reglas de débito y estados de tarjeta cerrados. No estima compras ni gasto variable.</p>
        </div>
      </DomainPanel>
      <DomainPanel className="analysis-temporal-days">
        <PanelHeading eyebrow="DÍAS DE MAYOR GASTO · 6 MESES" title="Qué fechas explican más gasto" />
        <div className="panel-body analysis-health-chart-body">
          {spendingDaysChart}
          <p className="chart-note">Ordena fechas por gasto neto y agrupa la cola en “Otros días”; no etiqueta ninguna fecha como anormal.</p>
        </div>
      </DomainPanel>
    </section>
  );
}

/** Pointer-independent report preview shared by the Living Kit and Analysis · Reports. */
export function AnalysisReportPreview({
  ariaLabel,
  scope,
  rows,
  emptyTitle = "Sin movimientos para reportar",
  emptyDetail = "Registra ingresos o gastos en este mes para generar la vista previa y el CSV."
}: {
  ariaLabel: string;
  scope: ReactNode;
  rows: AnalysisReportRow[];
  emptyTitle?: ReactNode;
  emptyDetail?: ReactNode;
}) {
  return (
    /* `panel-body` es donde vive el interior de un panel y también su crecimiento:
       colgando suelto, esta vista previa quedaba pegada al borde y, con la tabla
       larga, el panel la recortaba en 351 px sobre 450 de contenido. */
    <div className="panel-body analysis-report-preview">
      <p className="report-scope" role="note">{scope}</p>
      {rows.length ? (
        <div className="report-table-wrap">
          <table className="report-table">
            <caption className="sr-only">{ariaLabel}</caption>
            <thead>
              <tr><th>Fecha</th><th>Descripción</th><th>Tipo</th><th>Subcategoría</th><th>Importe</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.date}</td>
                  <th scope="row">{row.description}</th>
                  <td>{row.type}</td>
                  <td>{row.category}</td>
                  <td className="numeric">{row.amount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <PanelEmpty dibujo="barras" title={emptyTitle} detail={emptyDetail} />
      )}
    </div>
  );
}

/** Complete monthly report instrument; callers supply local data and export behavior only. */
export function AnalysisReportInstrument({
  ariaLabel,
  scope,
  rows,
  onExport,
  exportDisabled,
  exportLabel = "Exportar CSV"
}: {
  ariaLabel: string;
  scope: ReactNode;
  rows: AnalysisReportRow[];
  onExport: () => void;
  exportDisabled?: boolean;
  exportLabel?: string;
}) {
  return (
    <DomainPanel className="report-panel analysis-report-instrument">
      <PanelHeading eyebrow="REPORTE MENSUAL" title="Movimientos para exportar">
        <button className="button-primary report-download" onClick={onExport} disabled={exportDisabled ?? !rows.length}>
          <IconExport aria-hidden="true" /> {exportLabel}
        </button>
      </PanelHeading>
      <AnalysisReportPreview ariaLabel={ariaLabel} scope={scope} rows={rows} />
    </DomainPanel>
  );
}
