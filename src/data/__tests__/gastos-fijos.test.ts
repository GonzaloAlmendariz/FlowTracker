// Una sola cifra de gastos fijos: lo configurado según su frecuencia, el
// presupuesto de compras de la casa contado una vez y la compra repartida por su cuota.
import { describe, expect, it } from "vitest";
import { analysisSummary, categoryInsight, categoryProjections } from "../analytics";
import { depositsAsIncome, spreadAsQuotas } from "../houseSpending";
import type { Movement, ProfileDocument, RecurringRule } from "../model";
import { categoryReading, houseBudgetsLeft } from "../readings";
import { configuredFixed, isCompleteCycle, totals } from "../selectors";
import { account, emptyDoc, expense, ref, registrado, transfer } from "./helpers";
import { displayTransactions } from "../../state/display";

const regla = (over: Partial<RecurringRule>): RecurringRule => ({ id: "r", label: "Regla", type: "expense", amountMinor: 10_000, cadence: "monthly", dueDay: 5, startDate: "2026-01-05", categoryId: "h", paymentMethod: "debit", accountId: "a", updatedAt: 0, ...over });
const gasto = (date: string, amountMinor: number, over: object = {}) => expense({ date, amountMinor, accountId: "a", categoryId: "food", ...over });
const libro = (movements: Movement[], over: Partial<ProfileDocument> = {}) => emptyDoc({ accounts: [account("a", "PEN", 500_000)], movements, ...over });
const acuerdo = { householdAgreements: [{ id: "x", profileId: "p", contributionDay: 30, updatedAt: 0 }] as ProfileDocument["householdAgreements"] };
const mercado = regla({ id: "mercado", label: "Mercado", dueDay: undefined, amountMinor: 90_000, categoryId: "food" });

describe("gastos fijos configurados", () => {
  it("cada uno pesa según su frecuencia, aunque el ciclo no tenga registros", () => {
    const doc = libro([], { recurringRules: [regla({}), regla({ id: "soat", cadence: "yearly", amountMinor: 36_000, categoryId: "t" }), regla({ id: "semana", cadence: "weekly", amountMinor: 1_200, categoryId: "s" })] });
    expect(configuredFixed(doc, "PEN", "2026-12-02")).toEqual([
      { categoryId: "h", monthlyMinor: 10_000, annualMinor: 120_000 },
      { categoryId: "s", monthlyMinor: 5_200, annualMinor: 62_400 },
      { categoryId: "t", monthlyMinor: 3_000, annualMinor: 36_000 }
    ]);
  });

  it("sin los terminados, los que aún no empiezan, los de otra moneda ni los ingresos", () => {
    const doc = libro([], { recurringRules: [regla({ endDate: "2026-06-05" }), regla({ id: "in", type: "income", categoryId: undefined, sourceId: "s" })] });
    expect(configuredFixed(doc, "PEN", "2026-12-02")).toEqual([]);
    expect(configuredFixed(doc, "PEN", "2026-05-31")).toHaveLength(1);
    expect(configuredFixed(doc, "PEN", "2025-12-31")).toEqual([]);
    expect(configuredFixed(doc, "USD", "2026-05-31")).toEqual([]);
  });

  it("en la casa, el presupuesto de compras no es un pago; un fijo que espera su fecha, sí", () => {
    const espera = regla({ id: "gas", dueDay: undefined, fixedPayment: true, categoryId: "g" });
    expect(configuredFixed(libro([], { ...acuerdo, recurringRules: [mercado, espera] }), "PEN", "2026-12-02").map((row) => row.categoryId)).toEqual(["g"]);
    expect(configuredFixed(libro([], { recurringRules: [mercado] }), "PEN", "2026-12-02")).toHaveLength(1);
  });

  it("el aporte acordado se marca fijo; lo adelantado para la casa, no", () => {
    const base = { from: ref("account", "a"), to: { ...ref("account", "comun"), profileId: "casa" }, date: "2026-12-05" };
    const doc = libro([transfer({ ...base, amountMinor: 100 }), { ...transfer({ ...base, amountMinor: 200 }), forHousehold: { profileId: "casa", categoryLabel: "Limpieza" } } as Movement]);
    expect(displayTransactions(doc).map((row) => [row.amount, row.behavior]).sort()).toEqual([[1, "fixed"], [2, undefined]]);
  });
});

describe("el presupuesto de compras de la casa en la proyección", () => {
  const previos = [...registrado("a", "2026-10", "2026-11"), gasto("2026-10-20", 40_000), gasto("2026-11-20", 40_000)];
  const casa = (movements: Movement[]) => libro(movements, { ...acuerdo, recurringRules: [mercado] });

  it("con ciclos anteriores no se suma: ya lo miden sus compras", () => {
    const sin = analysisSummary(casa(previos), "2026-12", "PEN", "2026-12-04").projection!;
    expect(sin.fixedPendingMinor).toBe(0);
    expect(sin.projectedMinor).toBeLessThan(90_000);
    const con = analysisSummary(casa([...previos, gasto("2026-12-04", 4_000)]), "2026-12", "PEN", "2026-12-04").projection!;
    expect(con.projectedMinor).toBeGreaterThanOrEqual(sin.projectedMinor);
  });

  it("sin ciclos anteriores manda el presupuesto, y una compra no baja ni sube lo previsto hasta superarlo", () => {
    const total = (minor: number) => analysisSummary(casa([gasto("2026-12-01", 0, { categoryId: "otra" }), ...(minor ? [gasto("2026-12-03", minor)] : [])]), "2026-12", "PEN", "2026-12-04").projection!.projectedMinor;
    expect([0, 4_000, 90_000, 95_000].map(total)).toEqual([90_000, 90_000, 90_000, 95_000]);
  });

  it("la categoría y el total dicen lo mismo", () => {
    const doc = casa([gasto("2026-12-01", 5_000), gasto("2026-12-02", 3_000), gasto("2026-12-04", 2_000)]);
    expect(categoryProjections(doc, "2026-12", "PEN", "2026-12-04").get("food")).toBe(90_000);
    expect(categoryInsight(doc, "food", "2026-12", "PEN", "2026-12-04").projectedMinor).toBe(90_000);
    expect(houseBudgetsLeft(doc, "2026-12", "PEN", "2026-12-04").get("food")).toBe(80_000);
  });
});

describe("la compra repartida de la casa", () => {
  const cama = { ...gasto("2026-11-10", 200_000, { categoryId: "h" }), householdSpread: { count: 5, startCycle: "2026-11" } } as Movement;
  const doc = libro([cama, gasto("2026-11-12", 1_000), gasto("2026-12-12", 1_000)]);

  it("cada ciclo lleva su cuota, como en la lectura por categoría", () => {
    const leido = spreadAsQuotas(doc);
    for (const month of ["2026-11", "2026-12", "2027-03", "2027-04"]) expect(totals(leido, month).expenseAccrualMinor.PEN ?? 0).toBe(categoryReading(doc, month, "expense", "PEN", "2026-12-20").totalMinor);
    expect(totals(leido, "2026-12").fixedMinor.PEN).toBe(40_000);
    expect(leido.movements.filter((m) => m.id.startsWith(cama.id)).reduce((sum, m) => sum + m.amountMinor, 0)).toBe(200_000);
  });

  it("lo que puso quien la pagó se reparte igual, y no queda como margen del primer ciclo", () => {
    const puso: Movement = { linkId: "cama", ...transfer({ amountMinor: 200_000, date: "2026-11-10", from: { ...ref("account", "yo"), profileId: "yo" }, to: ref("account", "a") }) };
    const abono: Movement = { linkId: "abono", ...transfer({ amountMinor: 5_000, date: "2026-11-10", from: { ...ref("account", "yo"), profileId: "yo" }, to: ref("account", "a") }) };
    const leido = spreadAsQuotas(depositsAsIncome(libro([{ ...cama, linkId: "cama" } as Movement, puso, abono])));
    const ciclo = (month: string) => [totals(leido, month).incomeMinor.PEN ?? 0, totals(leido, month).expenseAccrualMinor.PEN ?? 0];
    expect([ciclo("2026-11"), ciclo("2026-12"), ciclo("2027-04")]).toEqual([[45_000, 40_000], [40_000, 40_000], [0, 0]]);
  });

  it("una cuota no dice que el ciclo se registró, y sin compras repartidas el libro es el mismo", () => {
    expect(isCompleteCycle(spreadAsQuotas(doc), "2026-12")).toBe(isCompleteCycle(doc, "2026-12"));
    // La compra repartida sí es un registro, en la fecha en que se hizo: empieza su ciclo.
    const alInicio = libro([{ ...cama, date: "2026-11-01" }, gasto("2026-11-10", 1_000), gasto("2026-11-25", 1_000)]);
    expect(isCompleteCycle(alInicio, "2026-11")).toBe(true);
    expect(isCompleteCycle(spreadAsQuotas(alInicio), "2026-11")).toBe(true);
    const simple = libro([gasto("2026-12-12", 1_000)]);
    expect(spreadAsQuotas(simple)).toBe(simple);
  });
});
