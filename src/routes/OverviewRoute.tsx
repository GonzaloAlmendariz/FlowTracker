/* Movido desde App.tsx (antes vivía dentro del mismo archivo, que llegó a
   1 460 líneas). Sin cambios de comportamiento. */
import {
  CardCarousel,
  FinancialCalendarInstrument,
  type CalendarEvent,
  HouseholdBand,
  PersonalMarginBand,
  OverviewBudgetInstrument,
  OverviewRecentActivity
} from "../visual-kit/components";
import { currency, type DisplayCategory, type DisplayTx, type OwnHousehold } from "../state/display";
import { budgetPulseByGroup, householdFunding, personalMargin, householdMonth, householdPositions } from "../data/selectors";
import { factOr, formatMoney } from "../data/money";
import { sharePercentLabel } from "../data/format";
import type { ProfileDocument } from "../data/model";
import { type RouteId } from "../navigation";
import { type MovementType, type Totals } from "./appShared";
import { FIGURES } from "../data/figures";

export function Overview({ tab, doc, monthKey, transactions, categories, totals, household, members = [], onAdd, onNavigate, isSharedProfile = false, calendarEvents }: { tab: string; doc: ProfileDocument; monthKey: string; transactions: DisplayTx[]; categories: DisplayCategory[]; totals: Totals; household?: OwnHousehold; members?: { id: string; name: string }[]; onAdd: (type: MovementType) => void; onNavigate: (route: RouteId) => void; isSharedProfile?: boolean;
  /** Fechas de otro libro que el calendario marca: el abono a la casa. */
  calendarEvents?: CalendarEvent[] }) {
  const active = tab || "tarjetas";
  const groups = new Map(doc.categoryGroups.filter((group) => group.deletedAt == null).map((group) => [group.id, group]));
  const budgetRows = budgetPulseByGroup(doc, monthKey).slice(0, 3).map((line) => {
    const group = groups.get(line.id);
    const color = group ? `var(--color-data-${group.colorRole})` : "var(--color-data-other)";
    return {
      id: line.id,
      label: group?.name ?? "Categoría",
      /* Con presupuesto puesto, un gasto de cero es un hecho y se imprime.
         Ver la excepción de §V3.16 y el mismo arreglo en `BudgetRow`. */
      usedLabel: factOr(line.usedMinor !== 0 || line.budgetMinor !== 0, formatMoney(line.usedMinor, "PEN")),
      budgetLabel: formatMoney(line.budgetMinor, "PEN"),
      percent: line.percent,
      color,
      status: line.over ? "Sobre el presupuesto" : `${formatMoney(line.budgetMinor - line.usedMinor, "PEN")} restantes`,
      valueText: `${line.percent}% utilizado${line.over ? ", sobre el presupuesto" : ""}`
    };
  });
  // Only worth showing to somebody who shares a house: without a household the salary
  // already reads true, and a band restating it would be noise.
  const marginBand = (() => {
    if (!household) return null;
    const margin = personalMargin(doc, monthKey);
    // Nothing entered and nothing left: there is no margin to report, and a band
    // announcing "te queda S/ 0.00" would be a claim about a month that has not
    // happened yet. It does not render, as cardinality 0 requires.
    if (margin.incomeMinor === 0 && margin.toHouseholdMinor === 0 && margin.otherCashOutMinor === 0) return null;
    return (
      <PersonalMarginBand
        householdName={household.name}
        incomeLabel={factOr(margin.incomeMinor !== 0, formatMoney(margin.incomeMinor, margin.currency))}
        toHouseholdLabel={factOr(margin.toHouseholdMinor !== 0, formatMoney(margin.toHouseholdMinor, margin.currency))}
        otherLabel={factOr(margin.otherCashOutMinor !== 0, formatMoney(margin.otherCashOutMinor, margin.currency))}
        marginLabel={formatMoney(margin.marginMinor, margin.currency)}
        negative={margin.marginMinor < 0}
      />
    );
  })();

  /* Del mismo modo que la cuenta común (2026-09-26): lo que entró y salió en
     barras, y cuánto del gasto fue fijo y cuánto variable en una franja, en
     vez de cuatro casillas de otro estilo. */
  const flowScale = Math.max(totals.income, totals.expense, 1);
  const pctOf = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);
  /* Con más devoluciones que compras, un lado queda negativo y el otro pasaba del 100 %. */
  const shares = totals.fixed >= 0 && totals.flexible >= 0;
  const calendarMetrics = (
    <section className="house-card calendar-flow" aria-label="Resumen del ciclo">
      <h2 className="calendar-flow-title">Ingresos y gastos del ciclo</h2>
      <div className="house-account-flow">
        <span className="house-account-flow-row"><span>Ingresos</span><span className="house-bar is-thick"><i style={{ width: `${pctOf(totals.income, flowScale)}%`, background: "var(--color-data-income)" }} /></span><b>{currency.format(totals.income)}</b></span>
        <span className="house-account-flow-row"><span>Gastos</span><span className="house-bar is-thick"><i style={{ width: `${pctOf(totals.expense, flowScale)}%`, background: "var(--color-data-outflow)" }} /></span><b>{currency.format(totals.expense)}</b></span>
        {/* El neto (Gonzalo, 2026-09-26: «falta el neto»): lo que quedó del ciclo. */}
        <span className={`house-account-net ${totals.income - totals.expense >= 0 ? "is-in" : "is-out"}`}><span title={FIGURES.diferencia.definition}>{FIGURES.diferencia.label}</span><b>{totals.income === totals.expense ? "" : totals.income > totals.expense ? "+" : "−"}{currency.format(Math.abs(totals.income - totals.expense))}</b></span>
      </div>
      {totals.expense > 0 && (
        <>
                    <span className="calendar-flow-split" role="img" aria-label={`Del gasto, fijo ${currency.format(totals.fixed)} y variable ${currency.format(totals.flexible)}`}>
            <i style={{ flexGrow: Math.max(totals.fixed, 0.001), background: "var(--color-data-leisure)" }} />
            <i style={{ flexGrow: Math.max(totals.flexible, 0.001), background: "var(--color-data-food)" }} />
          </span>
          <span className="house-legend">
            <span><i style={{ background: "var(--color-data-leisure)" }} />Fijos {currency.format(totals.fixed)}{shares && ` (${sharePercentLabel((totals.fixed / totals.expense) * 100)})`}</span>
            <span><i style={{ background: "var(--color-data-food)" }} />Variables {currency.format(totals.flexible)}{shares && ` (${sharePercentLabel((totals.flexible / totals.expense) * 100)})`}</span>
          </span>
        </>
      )}
    </section>
  );
  return (
    <div className="home-view" id="home-panel" role="tabpanel" aria-label={`Inicio, ${active === "calendario" ? "Calendario" : "Tarjetas"}`}>
      {active === "tarjetas" && (
        <div className="overview-grid route-grid">
          {marginBand && <div className="span-12">{marginBand}</div>}
          <div className="span-12">
            {/* §V3.15, regla de protagonista: en un perfil compartido la región
                dominante responde una pregunta SOBRE LA RELACIÓN, no sobre un
                instrumento. Medido el 2026-09-19, el carrusel mostraba aquí un solo
                elemento —«1 / 1», con flechas que no llevaban a ninguna parte— y
                vestía la cuenta común de tarjeta de plástico. Una casa tiene UNA
                cuenta como fondo; no hay cartera que hojear. Lo que sí tiene, y es
                lo que abre la app, es cómo están entre ellos. */}
            {isSharedProfile
              ? (() => {
                  const memberIds = members.map((member) => member.id);
                  const homeMonth = householdMonth(doc, monthKey, memberIds);
                  const homePositions = householdPositions(doc, memberIds);
                  const homeFunding = householdFunding(doc, monthKey, memberIds, "PEN");
                  return <HouseholdBand
                    emptyReason={homeMonth.sharedMinor + homeMonth.unattributedMinor + homeMonth.fromCommonMinor === 0 && homePositions.every((position) => position.advancedMinor === 0 && position.contributedMinor === 0)
                      ? "Los gastos de la casa aparecen aquí con su reparto."
                      : undefined}
                    costLabel={formatMoney(homeMonth.sharedMinor + homeMonth.unattributedMinor + homeMonth.fromCommonMinor, "PEN")}
                    fromCommonLabel={homeMonth.fromCommonMinor > 0 ? formatMoney(homeMonth.fromCommonMinor, "PEN") : undefined}
                    unattributedLabel={homeMonth.unattributedMinor > 0 ? formatMoney(homeMonth.unattributedMinor, "PEN") : undefined}
                    members={homeFunding.members.map((row) => ({
                      id: row.profileId,
                      name: members.find((member) => member.id === row.profileId)?.name ?? "Perfil",
                      paidLabel: formatMoney(row.depositedMinor, "PEN"),
                      paidMinor: row.depositedMinor,
                      shareLabel: formatMoney(row.dueMinor, "PEN"),
                      netLabel: formatMoney(Math.abs(row.depositedMinor - row.dueMinor), "PEN"),
                      netMinor: row.depositedMinor - row.dueMinor
                    }))}
                  />;
                })()
              : <CardCarousel doc={doc} onAdd={onAdd} shared={isSharedProfile} />}
          </div>
          <div className="overview-main span-7">
            <OverviewRecentActivity transactions={transactions} categories={categories} onOpenExpenses={() => onNavigate("movimientos")} onAddExpense={() => onAdd("expense")} />
          </div>
          <aside className="analysis-stack span-5">
            <OverviewBudgetInstrument rows={budgetRows} />
          </aside>
        </div>
      )}

      {active === "calendario" && (
        <div className="home-calendar-view">
          {calendarMetrics}
          <FinancialCalendarInstrument doc={doc} monthKey={monthKey} movementCount={transactions.length} events={calendarEvents} />
        </div>
      )}
    </div>
  );
}
