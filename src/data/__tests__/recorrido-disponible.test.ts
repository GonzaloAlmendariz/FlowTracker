/* El recorrido de «Disponible» cierra siempre con la cifra de Inicio. Datos inventados. */
import { describe, expect, it } from "vitest";
import { availableRoute } from "../availableRoute";
import type { ExpenseMovement, ProfileDocument, RecurringRule } from "../model";
import { outlookEvents, paydayOutlook } from "../outlook";
import { personalCycleView } from "../personalCycle";
import { account, card, emptyDoc, expense } from "./helpers";

const TODAY = "2026-12-18";
const regla = (id: string, amountMinor: number, dueDay: number, over: Partial<RecurringRule> = {}): RecurringRule => ({ id, label: id, type: "expense", amountMinor, cadence: "monthly", dueDay, accountId: "acc", categoryId: "varios", paymentMethod: "debit", behavior: "fixed", startDate: "2026-12-01", updatedAt: 0, ...over } as RecurringRule);
const sueldo = regla("Sueldo", 300_000, 28, { type: "income", sourceId: "empresa", startDate: "2026-12-28" });
const conTarjeta = (amountMinor: number, date = "2026-12-10"): ExpenseMovement => expense({ amountMinor, categoryId: "varios", date, paymentMethod: "credit", accountId: undefined, cardId: "visa", cardCurrency: "PEN" });
const vista = (rules: RecurringRule[], opening = 200_000, movements: ExpenseMovement[] = [], today = TODAY) => {
  const doc: ProfileDocument = emptyDoc({ accounts: [account("acc", "PEN", opening)], creditCards: [card("visa", { closingDay: 20, dueDay: 15 })], recurringRules: rules, movements });
  return personalCycleView(doc, paydayOutlook(doc, today, "PEN", outlookEvents(doc, today, [])));
};
const cierra = (view: ReturnType<typeof vista>) => {
  const route = availableRoute(view);
  expect(route.openingMinor + route.incomeMinor - route.steps.reduce((sum, step) => sum + step.amountMinor, 0)).toBe(route.endMinor);
  expect(route.steps.every((step) => step.amountMinor > 0)).toBe(true);
  expect(route.endMinor).toBe(view.shortfallMinor > 0 ? -view.shortfallMinor : view.availableMinor);
  return route;
};

describe("recorrido de lo disponible", () => {
  it("resta cada pago, por fecha, hasta lo disponible", () => {
    const route = cierra(vista([sueldo, regla("Gimnasio", 12_000, 24), regla("Internet", 8_000, 20)]));
    expect(route.steps.map((step) => [step.label, step.date])).toEqual([["Internet", "2026-12-20"], ["Gimnasio", "2026-12-24"]]);
    expect(route.endMinor).toBe(180_000);
  });

  it("un pago que cubre un ingreso por llegar no baja lo disponible, y se dice aparte", () => {
    const route = cierra(vista([sueldo, regla("Clases", 50_000, 20, { type: "income", sourceId: "empresa" }), regla("Alquiler", 60_000, 24)]));
    expect(route).toMatchObject({ incomeMinor: 50_000, endMinor: 190_000 });
  });

  it("con pagos mayores que el saldo termina en el faltante", () => {
    expect(cierra(vista([sueldo, regla("Alquiler", 90_000, 24)], 50_000)).endMinor).toBe(-40_000);
  });

  it("lo que el próximo sueldo no cubre va como reserva", () => {
    expect(cierra(vista([sueldo], 200_000, [conTarjeta(350_000)])).steps).toMatchObject([{ kind: "reserved", amountMinor: 50_000 }]);
  });

  it("sin sueldo declarado resta la tarjeta, y solo la parte que cubre el dinero de hoy", () => {
    for (const amount of [18_000, 200_000, 550_000]) cierra(vista([], 200_000, [conTarjeta(amount)]));
  });

  it("con el sueldo sin registrar resta solo lo de hoy y lo vencido", () => {
    const view = vista([sueldo, regla("Luz", 5_000, 28), regla("Agua", 4_000, 10, { startDate: "2027-01-10" })], 200_000, [], "2026-12-28");
    expect(view.salaryToConfirm).toBeDefined();
    expect(cierra(view).steps.map((step) => step.label)).toEqual(["Luz"]);
  });

  it("si hoy falta y el sueldo está sin registrar, no resta lo que paga ese sueldo", () => {
    const view = vista([sueldo, regla("Alquiler", 60_000, 28), regla("Agua", 4_000, 10, { startDate: "2027-01-10" })], 50_000, [], "2026-12-28");
    expect(view.shortfallUntil).toBe(view.today);
    const route = cierra(view);
    expect(route.steps.map((step) => step.label)).toEqual(["Alquiler"]);
    expect(route).toMatchObject({ incomeMinor: 0, endMinor: -10_000 });
  });

  it("si ni con el sueldo alcanza, resta todos los pagos hasta la fecha", () => {
    const view = vista([sueldo, regla("Alquiler", 60_000, 28), regla("Matrícula", 400_000, 10, { startDate: "2027-01-10" })], 50_000, [], "2026-12-28");
    expect(view.shortfallUntil).not.toBe(view.today);
    const route = cierra(view);
    expect(route.steps.map((step) => step.label)).toEqual(["Alquiler", "Matrícula"]);
    expect(route).toMatchObject({ incomeMinor: 300_000, endMinor: -110_000 });
  });
});
