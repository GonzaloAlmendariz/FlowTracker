// Qué prueba que un fijo ya se pagó o que el sueldo ya llegó. Un sueldo con otro
// monto se sumaba y se seguía esperando el previsto; y una compra cualquiera del
// mismo monto daba por pagado un recibo (2026-12-23).
import { describe, expect, it } from "vitest";
import type { ExpenseMovement, IncomeMovement, Movement, RecurringRule } from "../model";
import { paydayOutlook, salaryRulesOf } from "../outlook";
import { personalCycleView } from "../personalCycle";
import { confirmedRecurrenceDates } from "../selectors";
import { incomeOfRow, upcomingCycles } from "../upcomingCycles";
import { account, emptyDoc, expense, income } from "./helpers";

const sueldo: RecurringRule = { id: "sueldo", label: "Empresa", type: "income", cadence: "monthly", amountMinor: 460_000, dueDay: 25, sourceId: "s", accountId: "a", startDate: "2026-12-01", updatedAt: 0 };
const luz: RecurringRule = { id: "luz", label: "Luz del Sur", type: "expense", cadence: "monthly", amountMinor: 8_000, dueDay: 28, categoryId: "luz", paymentMethod: "debit", accountId: "a", startDate: "2026-12-01", updatedAt: 0 };
const libro = (recurringRules: RecurringRule[], movements: Movement[], startDayOfMonth = 25) => emptyDoc({
  accounts: [account("a", "PEN", 100_000)], recurringRules, movements, preferences: { ...emptyDoc().preferences, startDayOfMonth }
});
const cobro = (date: string, amountMinor: number, over: Partial<IncomeMovement> = {}) => income({ date, amountMinor, accountId: "a", sourceId: "s", incomeKind: "sueldo", ...over });
const grati = (date: string, amountMinor: number) => cobro(date, amountMinor, { incomeKind: "grati", extraordinary: true });

describe("el sueldo que llega con otro monto", () => {
  const HOY = "2026-12-26";
  const disponible = (movements: Movement[]) => { const doc = libro([sueldo], movements); return personalCycleView(doc, paydayOutlook(doc, HOY))!.availableMinor; };
  const ingresos = (movements: Movement[]) => { const doc = libro([sueldo], movements); return incomeOfRow(upcomingCycles(doc, { salaryRules: salaryRulesOf(doc, "PEN", HOY), from: HOY, today: HOY, count: 1 })[0]!); };

  it.each([300_000, 360_000, 460_000, 560_000, 920_000])("cuenta una sola vez: %i", (monto) => {
    expect(disponible([cobro("2026-12-25", monto)])).toBe(100_000 + monto);
    expect(ingresos([cobro("2026-12-25", monto)])).toBe(monto);
  });

  it("con la mitad o menos se sigue esperando", () => {
    expect(confirmedRecurrenceDates(libro([sueldo], [cobro("2026-12-25", 230_000)]), sueldo, ["2026-12-25"]).size).toBe(0);
  });

  it("una gratificación no toma el lugar del sueldo", () => {
    expect(confirmedRecurrenceDates(libro([sueldo], [grati("2026-12-15", 460_000)]), sueldo, ["2026-12-25"]).size).toBe(0);
    expect(ingresos([grati("2026-12-15", 460_000), cobro("2026-12-25", 560_000)])).toBe(560_000);
  });

  it("una gratificación confirma su propio ingreso fijo anual, no el sueldo", () => {
    const anual: RecurringRule = { ...sueldo, id: "grati", label: "Gratificación", cadence: "yearly", dueDay: 15, startDate: "2026-12-15" };
    const doc = libro([sueldo, anual], [grati("2026-12-15", 460_000)]);
    expect([...confirmedRecurrenceDates(doc, anual, ["2026-12-15"])]).toEqual(["2026-12-15"]);
    expect(confirmedRecurrenceDates(doc, sueldo, ["2026-12-25"]).size).toBe(0);
  });

  it("el de un mes no confirma el del siguiente", () => {
    const fin = { ...sueldo, dueDay: 30 };
    const doc = libro([fin], [cobro("2026-12-05", 560_000)], 1);
    expect(confirmedRecurrenceDates(doc, fin, ["2026-12-30"]).size).toBe(0);
  });
});

describe("una compra del mismo monto que un recibo", () => {
  const gasto = (over: Partial<ExpenseMovement>) => ({ ...expense({ date: "2026-12-27", amountMinor: 8_000, accountId: "a" }), ...over });
  const pagado = (over: Partial<ExpenseMovement>, rule = luz) => confirmedRecurrenceDates(libro([rule], [gasto(over)]), rule, ["2026-12-28"]).size === 1;
  const sinCategoria = { ...luz, categoryId: undefined };

  it("de otra subcategoría no lo paga, con o sin descripción", () => {
    expect(pagado({ categoryId: "taxi", note: "Taxi" })).toBe(false);
    expect(pagado({ categoryId: "taxi", note: undefined })).toBe(false);
    expect(pagado({ categoryId: "taxi", note: "Taxi del centro" })).toBe(false);
  });
  it("sin subcategoría y con otro nombre, tampoco", () => {
    expect(pagado({ categoryId: undefined, note: "Taxi" })).toBe(false);
    expect(pagado({ categoryId: "taxi", note: "Taxi" }, sinCategoria)).toBe(false);
  });
  it("el recibo de verdad sigue contando", () => {
    expect(pagado({ categoryId: "luz", note: undefined })).toBe(true);
    expect(pagado({ categoryId: "otros", note: "Recibo de luz" })).toBe(true);
    expect(pagado({ categoryId: undefined, note: undefined })).toBe(true);
    expect(pagado({ categoryId: "taxi", note: "Taxi", recurringRuleId: "luz" })).toBe(true);
  });
  it("Disponible baja por la compra y sigue separando el recibo", () => {
    const doc = libro([{ ...sueldo, startDate: "2027-01-01" }, luz], [gasto({ categoryId: "taxi", note: "Taxi" })]);
    expect(personalCycleView(doc, paydayOutlook(doc, "2026-12-27"))!.availableMinor).toBe(100_000 - 16_000);
  });
});
