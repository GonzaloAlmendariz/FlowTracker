/* Lo que dibujan los gráficos de la segunda entrega. Todos los datos son inventados. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InstallmentCalendar, quotaMonths, shownColumns } from "../../components/InstallmentCalendar";
import { FinancialCalendar, spendingByDay } from "../../components/OverviewCalendar";
import { PlanUpcoming } from "../../components/PersonalPlan";
import { analysisSummary } from "../analytics";
import { heatCuts, heatLevel } from "../heatLevels";
import { installmentOutlook } from "../selectors";
import { account, card, emptyDoc, expense } from "./helpers";

const quota = (movementId: string, month: string, amountMinor: number) => ({ movementId, month, currency: "PEN", amountMinor });

describe("el calendario de cuotas", () => {
  const TODAY = "2026-06-10";
  const doc = emptyDoc({ creditCards: [card("visa")], movements: [
    expense({ id: "a", date: "2026-06-02", amountMinor: 30_000, paymentMethod: "credit", cardId: "visa", installments: { count: 3, startMonth: "2026-06" } }),
    expense({ id: "b", date: "2026-06-03", amountMinor: 50_000, paymentMethod: "credit", cardId: "visa", installments: { count: 5, startMonth: "2026-06" } })
  ] });
  const outlook = installmentOutlook(doc, "2026-06", 12, TODAY);

  it("cuota por cuota suma lo mismo que el total de cada mes y que lo comprometido", () => {
    expect(outlook.byPaymentMonth.length).toBeGreaterThan(2);
    for (const month of outlook.byPaymentMonth) {
      expect(outlook.schedule.filter((item) => item.month === month.month).reduce((sum, item) => sum + item.amountMinor, 0)).toBe(month.amountMinor);
    }
    expect(outlook.schedule.reduce((sum, item) => sum + item.amountMinor, 0)).toBe(outlook.committedMinorByCurrency.PEN);
  });
  it("no se salta los meses sin cuota, tampoco al cambiar de año", () => {
    expect(quotaMonths([quota("a", "2027-02", 1), quota("a", "2026-11", 1)])).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(quotaMonths([])).toEqual([]);
  });
  it("con columnas angostas, dos cifras nunca quedan juntas", () => {
    expect([...shownColumns([9, 9, 5, 5, 5, 1, 1, 1].map((value) => value * 1000), 30)].sort()).toEqual([0, 2, 5, 7]);
    expect(shownColumns([100, 200, 300], 80).size).toBe(3);
  });
  it("marca la última cuota sólo si de verdad es la última", () => {
    const html = (remainingMinor: number) => renderToStaticMarkup(<InstallmentCalendar currency="PEN" onOpen={() => {}} schedule={[quota("a", "2026-07", 10_000), quota("a", "2026-08", 10_000)]}
      plans={[{ id: "a", label: "Laptop", emoji: "💻", color: "red", remainingMinor }]} />);
    expect(html(20_000)).toContain("Última");
    expect(html(90_000)).not.toContain("Última");
    expect(html(20_000)).toContain("quota-glyph");
  });
});

describe("los tonos del calendario de gastos", () => {
  it("un día enorme no deja a los demás en el mismo tono", () => {
    const days = [20, 35, 60, 90, 140, 1650];
    const cuts = heatCuts(days)!;
    expect(cuts).toEqual([40, 100]);
    expect(days.map((day) => heatLevel(day, cuts))).toEqual([1, 1, 2, 2, 3, 3]);
  });
  it("con días iguales los cortes no coinciden, y sin gasto no hay tonos", () => {
    const [low, high] = heatCuts([50, 50, 50])!;
    expect(high).toBeGreaterThan(low);
    expect(heatCuts([0, 0])).toBeUndefined();
    expect(heatLevel(0, [1, 2])).toBe(0);
  });
  it("el calendario pinta los días con gasto y explica los tonos", () => {
    const html = renderToStaticMarkup(<FinancialCalendar monthKey="2026-06" doc={emptyDoc({ accounts: [account("bank")], movements: [expense({ date: "2026-06-02", amountMinor: 3_000, accountId: "bank" }), expense({ date: "2026-06-04", amountMinor: 90_000, accountId: "bank" })] })} />);
    expect(html).toMatch(/data-tono="1"[^>]*class="ov-cal-day/);
    expect(html).toContain("Hasta 30");
  });
});

describe("las devoluciones en el calendario", () => {
  const doc = emptyDoc({ accounts: [account("bank")], movements: [
    expense({ id: "p", date: "2026-06-02", amountMinor: 10_000, accountId: "bank" }), expense({ id: "r", date: "2026-06-02", amountMinor: 10_000, accountId: "bank", refundOf: "p" }),
    expense({ id: "q", date: "2026-06-05", amountMinor: 4_000, accountId: "bank" }), expense({ id: "s", date: "2026-06-07", amountMinor: 1_500, accountId: "bank", refundOf: "q" })
  ] });
  it("restan del gasto del día, y no lo suman", () => {
    expect([...spendingByDay(doc, { startDate: "2026-06-01", endDate: "2026-06-30" })].sort()).toEqual([["2026-06-02", 0], ["2026-06-05", 40], ["2026-06-07", -15]]);
  });
  it("un día sólo con devolución no lleva tono de gasto", () => {
    const html = renderToStaticMarkup(<FinancialCalendar monthKey="2026-06" doc={doc} />);
    expect(html.match(/data-tono="\d"[^>]*class="ov-cal-day/g)).toHaveLength(1);
    expect(html).toMatch(/7, devolución S\/\s?15\.00/);
  });
});

describe("el saldo previsto", () => {
  const row = (cycle: string, fixedMinor: number) => ({ cycle, salaryMinor: 100_000, houseMinor: 0, cuotasMinor: 0, fixedMinor, cardMinor: 0 });
  const html = renderToStaticMarkup(<PlanUpcoming currency="PEN" startDay={1} rows={[row("2026-07", 40_000), row("2026-08", 125_000)]} />);
  it("una sola lista: cada mes sale una vez, con su saldo", () => {
    expect(html.match(/class="plan-month-row"/g)).toHaveLength(2);
    expect(html).toContain("600.00");
  });
  it("lo que pasa del sueldo va rayado, y no desborda la barra", () => {
    expect(html).toContain("inline-size:20%");
    expect(html).toContain("Saldo negativo");
    expect(html).toContain("inline-size:80%");
  });
  it("con otro ingreso fijo el renglón dice «Ingresos», y sólo con sueldo, «Sueldo»", () => {
    const dos = renderToStaticMarkup(<PlanUpcoming currency="PEN" startDay={1} rows={[row("2026-07", 40_000), { ...row("2026-08", 40_000), fixedIncomeMinor: 50_000 }]} />);
    expect(dos).toMatch(/Sueldo 1,000[^]*Ingresos 1,500/);
  });
  it("sin ingresos previstos muestra los pagos, y ningún saldo negativo", () => {
    const pagos = renderToStaticMarkup(<PlanUpcoming currency="PEN" startDay={1} rows={[{ ...row("2026-07", 40_000), salaryMinor: 0 }, { ...row("2026-08", 125_000), salaryMinor: 0 }]} />);
    expect(pagos).toContain("Pagos previstos");
    expect(pagos).toContain("en agosto, el más alto de 2 meses");
    expect(pagos).not.toMatch(/[Nn]egativo|Saldo/);
  });
});

describe("la evolución por categoría", () => {
  const buy = (date: string, amountMinor: number, categoryId: string) => expense({ date, amountMinor, categoryId, accountId: "bank" });
  const every = (month: string, last: number) => Array.from({ length: last }, (_, index) => buy(`2026-${month}-${String(index + 1).padStart(2, "0")}`, 2_000, "food"));
  const doc = emptyDoc({ accounts: [account("bank")], movements: [...every("03", 31), ...every("04", 30), ...every("05", 31), ...every("06", 10), buy("2026-06-04", 9_000, "leisure")] });
  const { series, trendBasis } = analysisSummary(doc, "2026-06", "PEN", "2026-06-10");
  it("proyecta la que tiene ritmo, y no la de una sola compra", () => {
    expect(trendBasis).toBe("cycle");
    expect(series.find((entry) => entry.id === "food")!.projectedMinor).toBeGreaterThan(20_000);
    expect(series.find((entry) => entry.id === "leisure")!.projectedMinor).toBeUndefined();
  });
});

describe("el calendario en dólares", () => {
  /* El límite del mes está en soles: S/ 3,100 al mes son S/ 100 al día, y un
     día de $ 150 salía como «Supera el promedio diario del presupuesto (USD 100.00)». */
  it("no compara el gasto con el límite en soles", () => {
    const doc = emptyDoc({ accounts: [account("usd", "USD")], movements: [expense({ date: "2026-05-01", amountMinor: 15_000, accountId: "usd" })] });
    doc.preferences.monthlyExpenseBudgetMinor = 310_000;
    const html = renderToStaticMarkup(<FinancialCalendar monthKey="2026-05" money="USD" doc={doc} />);
    expect(html).toMatch(/gasto USD\s150\.00/);
    expect(html).not.toContain("presupuesto");
  });
});
