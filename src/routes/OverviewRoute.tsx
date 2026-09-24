/* Movido desde App.tsx (antes vivía dentro del mismo archivo, que llegó a
   1 460 líneas). Sin cambios de comportamiento. */
import {
  CardCarousel,
  FinancialCalendarInstrument,
  MoneyMetric,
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

export function Overview({ tab, doc, monthKey, transactions, categories, totals, household, members = [], onAdd, onNavigate, isSharedProfile = false }: { tab: string; doc: ProfileDocument; monthKey: string; transactions: DisplayTx[]; categories: DisplayCategory[]; totals: Totals; household?: OwnHousehold; members?: { id: string; name: string }[]; onAdd: (type: MovementType) => void; onNavigate: (route: RouteId) => void; isSharedProfile?: boolean }) {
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

  const fitChars = Math.max(...[totals.income, totals.expense, totals.fixed, totals.flexible].map((value) => currency.format(value).length));
  const calendarMetrics = (
    <section className="metrics-strip" aria-label="Resumen del mes">
      <MoneyMetric label="Ingresos" value={totals.income} direction="up" detail={totals.income ? "ingresos del periodo" : "sin fuentes todavía"} formatValue={(value) => currency.format(value)} fitChars={fitChars} />
      <MoneyMetric label="Gastos" value={totals.expense} direction="down" detail={totals.expense ? (totals.income > 0 ? `${sharePercentLabel((totals.expense / totals.income) * 100)} de los ingresos` : "sin ingresos este mes") : "sin gastos todavía"} formatValue={(value) => currency.format(value)} fitChars={fitChars} />
      {/* Con gasto registrado, «cuánto de eso es fijo» es un hecho que
          existe, y su valor puede ser cero: ahí el cero se imprime. Sin
          ningún gasto no hay reparto del que hablar y vuelve el «—». */}
      <MoneyMetric label="Fijo" value={totals.fixed} zeroIsReal={totals.expense > 0} detail={totals.expense ? `${sharePercentLabel((totals.fixed / Math.max(totals.expense, 1)) * 100)} del gasto` : "sin compromisos"} formatValue={(value) => currency.format(value)} fitChars={fitChars} />
      <MoneyMetric label="Variable" value={totals.flexible} zeroIsReal={totals.expense > 0} detail={totals.flexible ? `${sharePercentLabel((totals.flexible / Math.max(totals.expense, 1)) * 100)} del gasto` : "sin gasto variable"} formatValue={(value) => currency.format(value)} fitChars={fitChars} />
    </section>
  );
  return (
    <div className="home-view" id="home-panel" role="tabpanel" aria-label={`Inicio · ${active === "calendario" ? "Calendario" : "Tarjetas"}`}>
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
                      ? "Cuando alguno registre un gasto de la casa, aquí aparecerá cuánto costó, quién lo puso y cómo queda el reparto."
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
          <FinancialCalendarInstrument doc={doc} monthKey={monthKey} movementCount={transactions.length} />
        </div>
      )}
    </div>
  );
}
