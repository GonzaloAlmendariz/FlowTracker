// Medio ciclo registrado, uno vacío o uno sin el alquiler anotado no sirven de
// referencia; y lo que pasa entre la casa y el libro personal se lee una sola vez.
import { describe, expect, it } from "vitest";
import { analysisSummary } from "../analytics";
import { depositsAsIncome, householdAsSpending, HOUSE_SPEND_CATEGORY_ID } from "../houseSpending";
import { topSpending } from "../limits";
import { categoryReading, debtReading, pendingFixedExpenses } from "../readings";
import { accountBalance, averageMonthlyExpense, expenseCoverageTrend, isCompleteCycle, monthlyCashLowPoints, monthlyMarginTrend, monthlySpendingDeviation, readableCycles, totals } from "../selectors";
import { withoutOverlap } from "../../components/motor/escala";
import { account, card, emptyDoc, expense, income, ref, registrado, transfer } from "./helpers";
import type { Movement, ProfileDocument, RecurringRule } from "../model";

const HOY = "2026-12-20";
const gasto = (date: string, amountMinor: number, over: object = {}) => expense({ date, amountMinor, accountId: "a", ...over });
const libro = (movements: Movement[], over: Partial<ProfileDocument> = {}) => emptyDoc({ accounts: [account("a", "PEN", 500_000)], movements, ...over });
const fijo = (over: Partial<RecurringRule> = {}): RecurringRule => ({ id: "alquiler", label: "Alquiler", type: "expense", amountMinor: 150_000, cadence: "monthly", dueDay: 5, startDate: "2026-01-05", categoryId: "h", paymentMethod: "debit", accountId: "a", updatedAt: 0, ...over });

describe("un ciclo sólo se compara o promedia si se registró entero", () => {
  // Registró desde el 20 de setiembre hasta el 3 de octubre, y volvió en diciembre.
  const pausa = libro([gasto("2026-09-20", 9_000), gasto("2026-10-03", 30_000), gasto("2026-12-01", 40_000), gasto("2026-12-14", 50_000), income({ date: "2026-10-01", amountMinor: 100_000, accountId: "a", sourceId: "s" })]);

  it("ni el empezado a la mitad, ni el abandonado, ni el vacío", () => {
    expect(["2026-09", "2026-10", "2026-11"].map((month) => isCompleteCycle(pausa, month))).toEqual([false, false, false]);
    expect(categoryReading(pausa, "2026-12", "expense", "PEN", HOY).comparable).toBe(false);
    expect(topSpending(pausa, "PEN", HOY)).toMatchObject({ comparable: false });
    expect(topSpending(pausa, "PEN", HOY).rise).toBeUndefined();
    expect(monthlySpendingDeviation(pausa, "2026-12", 4, "PEN", HOY).every((row) => row.deviationMinor == null)).toBe(true);
  });

  it("sin ninguno completo lee el ciclo elegido con lo que lleva, y sólo ése", () => {
    expect(readableCycles(pausa, "2026-12", 4, HOY)).toEqual({ months: ["2026-12"], partial: true });
    expect(monthlyMarginTrend(pausa, "2026-12", 4, "PEN", HOY).map((row) => row.marginMinor)).toEqual([null, null, null, -90_000]);
    // S/ 900 en 20 días son S/ 1,395 en 31; en la primera semana aún no se lleva a un mes.
    expect(expenseCoverageTrend(pausa, "2026-12", 1, "PEN", HOY)[0]!.averageExpenseMinor).toBe(139_500);
    expect(expenseCoverageTrend(pausa, "2026-12", 1, "PEN", "2026-12-03")[0]!.coverageMonths).toBeNull();
    expect(readableCycles(pausa, "2027-02", 1, HOY).months).toEqual([]);
  });

  it("quien empieza a mitad de ciclo se mide desde su primer registro", () => {
    const nuevo = libro([gasto("2026-12-14", 7_000), gasto("2026-12-18", 7_000)]);
    // S/ 140 en 10 días son S/ 434 en 31, no S/ 188.
    expect(expenseCoverageTrend(nuevo, "2026-12", 1, "PEN", "2026-12-23")[0]!.averageExpenseMinor).toBe(43_400);
    expect(expenseCoverageTrend(nuevo, "2026-12", 1, "PEN", "2026-12-18")[0]!.coverageMonths).toBeNull();
  });

  it("con uno entero, el promedio es el suyo y no lo baja el que quedó a medias", () => {
    const doc = libro([gasto("2026-09-28", 1_000), ...registrado("a", "2026-10"), gasto("2026-10-08", 90_000), gasto("2026-11-02", 5_000)]);
    expect(isCompleteCycle(doc, "2026-10")).toBe(true);
    expect(averageMonthlyExpense(doc, HOY).PEN).toBe(90_000);
  });

  it("sin el alquiler anotado falta la mayor parte, y una compra en cuotas no lo tapa", () => {
    const compra = gasto("2026-10-17", 200_000, {});
    const doc = libro([...registrado("a", "2026-10"), gasto("2026-10-08", 24_000), { ...compra, householdSpread: { count: 5, startCycle: "2026-11" } } as Movement], { recurringRules: [fijo()] });
    expect(isCompleteCycle(doc, "2026-10")).toBe(false);
    expect(isCompleteCycle({ ...doc, movements: [...doc.movements, gasto("2026-10-05", 150_000, { recurringRuleId: "alquiler", categoryId: "h", behavior: "fixed" })] }, "2026-10")).toBe(true);
    expect(isCompleteCycle({ ...doc, recurringRules: [fijo({ skippedDates: ["2026-10-05"] })] }, "2026-10")).toBe(true);
  });

  it("si el saldo del banco mostró que faltaba anotar mucho, ese ciclo no es referencia y el siguiente sí", () => {
    const con = (balanceMinor: number, date = "2026-10-12") => libro([...registrado("a", "2026-10", "2026-11"), gasto("2026-10-08", 90_000), gasto("2026-11-08", 90_000)],
      { accounts: [{ ...account("a", "PEN", 500_000), checkpoints: [{ id: "c", date, at: 1, balanceMinor }] }] });
    const lee = (doc: ProfileDocument) => ["2026-10", "2026-11"].map((month) => isCompleteCycle(doc, month));
    expect(lee(con(200_000))).toEqual([false, true]);
    // Unos soles de diferencia no lo invalidan.
    expect(lee(con(408_000))).toEqual([true, true]);
    // Corregido al empezar noviembre, lo que faltaba es de octubre.
    expect(lee(con(200_000, "2026-11-03"))).toEqual([false, true]);
  });

  it("en la casa no cuenta lo anterior a su corte", () => {
    const doc = libro(registrado("a", "2026-10", "2026-11"));
    expect(isCompleteCycle(doc, "2026-10")).toBe(true);
    expect(isCompleteCycle({ ...doc, preferences: { ...doc.preferences, householdFreshStartOn: "2026-10-30" } }, "2026-10")).toBe(false);
  });
});

describe("la proyección de gasto y la casa", () => {
  const diario = Array.from({ length: 19 }, (_, day) => gasto(`2026-12-${String(day + 1).padStart(2, "0")}`, 1_000));

  it("suma el aporte que falta depositar, en su fecha, y sólo si es de este ciclo", () => {
    const doc = libro(diario);
    const aporte = { date: "2026-12-28", label: "Aporte", categoryId: HOUSE_SPEND_CATEGORY_ID, amountMinor: 70_000 };
    const sin = analysisSummary(doc, "2026-12", "PEN", HOY).projection!;
    const con = analysisSummary(doc, "2026-12", "PEN", HOY, [aporte, { ...aporte, date: "2027-01-28" }]).projection!;
    expect(con.projectedMinor - sin.projectedMinor).toBe(70_000);
    expect(con.fixedPendingMinor).toBe(70_000);
    expect(con.path.at(-1)!.projectedMinor).toBe(con.projectedMinor);
    expect(con.path.find((day) => day.fixed.length)?.date).toBe("2026-12-28");
  });

  it("el presupuesto de comida de la casa no se suma otra vez cuando ya hay compras", () => {
    const comida = fijo({ id: "comida", label: "Alimentación", dueDay: undefined, amountMinor: 30_000, categoryId: "food" });
    const casa = { recurringRules: [comida], householdAgreements: [{ id: "x", profileId: "p", contributionDay: 30, updatedAt: 0 }] as ProfileDocument["householdAgreements"] };
    expect(pendingFixedExpenses(libro([], casa), "2026-12")).toHaveLength(1);
    expect(pendingFixedExpenses(libro([gasto("2026-12-08", 5_000)], casa), "2026-12")).toHaveLength(0);
    // En un libro personal, un fijo sin día sigue siendo un cobro.
    expect(pendingFixedExpenses(libro([gasto("2026-12-08", 5_000)], { recurringRules: [comida] }), "2026-12")).toHaveLength(1);
  });

  it("lo que la casa devolvió la semana pasada no es un alza de esta", () => {
    const devuelto = transfer({ amountMinor: 18_000, date: "2026-12-10", from: { ...ref("account", "comun"), profileId: "casa" }, to: ref("account", "a") });
    const change = analysisSummary(householdAsSpending(libro([...diario, gasto("2026-12-20", 6_000), devuelto])), "2026-12", "PEN", HOY).change!;
    expect(change.basis).toBe("week");
    expect(change.rows.map((row) => row.id)).toEqual(["food"]);
    expect(change.deltaMinor).toBe(5_000);
  });

  it("en la casa los aportes se leen como ingreso, sin mover los saldos", () => {
    const doc = libro([transfer({ amountMinor: 140_000, date: "2026-12-01", from: { ...ref("account", "x"), profileId: "otra" }, to: ref("account", "a") }), gasto("2026-12-04", 100_000)]);
    const leido = depositsAsIncome(doc);
    expect(totals(leido, "2026-12").incomeMinor.PEN).toBe(140_000);
    expect(accountBalance(leido, "a", HOY)).toBe(accountBalance(doc, "a", HOY));
    expect(depositsAsIncome(libro([]))).toMatchObject({ incomeSources: [] });
  });

  it("lo que la casa devuelve baja sus aportes: el margen es lo que cambió su cuenta", () => {
    // Una cuota de 60: la paga una persona y la otra repone su mitad en el depósito.
    const doc = libro([
      transfer({ amountMinor: 6_000, date: "2026-12-01", from: { ...ref("account", "x"), profileId: "ana" }, to: ref("account", "a") }), gasto("2026-12-01", 6_000),
      transfer({ amountMinor: 3_000, date: "2026-12-02", from: { ...ref("account", "x"), profileId: "rocco" }, to: ref("account", "a") }),
      transfer({ amountMinor: 3_000, date: "2026-12-03", from: ref("account", "a"), to: { ...ref("account", "x"), profileId: "ana" } })
    ]);
    const leido = depositsAsIncome(doc);
    expect(totals(leido, "2026-12").incomeMinor.PEN).toBe(6_000);
    expect(accountBalance(leido, "a", HOY)).toBe(accountBalance(doc, "a", HOY));
  });

  it("en la casa, el margen del Resumen lee una compra en cuotas por su cuota, en lo gastado y en lo puesto", () => {
    const doc = libro([
      ...registrado("a", "2026-12"),
      { ...transfer({ amountMinor: 200_000, date: "2026-12-02", from: { ...ref("account", "x"), profileId: "ana" }, to: ref("account", "a") }), linkId: "refri" },
      { ...gasto("2026-12-02", 200_000), linkId: "refri", householdSpread: { count: 10, startCycle: "2026-12" } } as Movement
    ]);
    expect(analysisSummary(depositsAsIncome(doc), "2026-12", "PEN", "2026-12-31").balances.at(-1)).toMatchObject({ key: "2026-12", incomeMinor: 20_000 });
  });
});

describe("saldos, deudas y rótulos", () => {
  it("corregir el saldo con el del banco no es una caída", () => {
    const cuenta = { ...account("a", "PEN", 300_000), checkpoints: [{ id: "c", date: "2026-12-12", at: 1, balanceMinor: 50_000 }] };
    const [mes] = monthlyCashLowPoints(emptyDoc({ accounts: [cuenta], movements: [gasto("2026-12-05", 20_000), { ...gasto("2026-12-15", 10_000), createdAt: 2 }] }), "2026-12", 1, "PEN", HOY);
    expect(mes).toMatchObject({ maximumMinor: 300_000, maxDrawdownMinor: 20_000 });
  });

  it("una tarjeta en cero no cuenta como deuda", () => {
    expect(debtReading(emptyDoc({ creditCards: [card("con", { openingDebtMinor: 5_000 }), card("sin")] }), HOY)).toMatchObject({ cards: 1, loans: 0 });
  });

  it("el rótulo del borde no pisa a su vecino", () => {
    expect(withoutOverlap([0, 5, 9], Array(10).fill(30), (index) => index * 12, 125)).toEqual([0, 5, 9]);
    expect(withoutOverlap([0, 7, 9], Array(10).fill(30), (index) => index * 10, 95)).toEqual([0, 9]);
  });
});
