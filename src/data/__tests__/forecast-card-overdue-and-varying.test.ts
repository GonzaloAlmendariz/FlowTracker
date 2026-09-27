/* D11 · Un estado de cuenta vencido y sin pagar no es del mes que viene: se
 *   debe HOY. La proyección lo mandaba al próximo vencimiento (el 05-nov para
 *   uno que vencía el 05-oct), contra su propia regla de «lo atrasado entra hoy».
 * D12 · Un fijo de monto variable (la luz: S/ 120 previstos, S/ 118 pagados)
 *   nunca se confirmaba porque la vara exigía el monto exacto: quedaba
 *   «atrasado» y la proyección restaba los 120 otra vez. */
import { describe, expect, it } from "vitest";
import { confirmedRecurrenceDates, knownCashForecast } from "../selectors";
import { account, card, emptyDoc, expense } from "./helpers";
import type { RecurringRule } from "../model";

describe("tarjeta con el estado vencido", () => {
  it("lo impago entra hoy como atrasado, no en el próximo vencimiento", () => {
    const doc = emptyDoc({
      accounts: [account("acc", "PEN", 500_000)],
      creditCards: [card("visa", { currency: "PEN", closingDay: 15, dueDay: 5, openingAsOf: "2026-08-01" } as never)],
      movements: [expense({ amountMinor: 80_000, date: "2026-09-10", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", accountId: undefined })]
    });
    const eventos = knownCashForecast(doc, "2026-10-07", 45).events.filter((e) => e.id.startsWith("card:"));
    const hoy = eventos.find((e) => e.date === "2026-10-07");
    expect(hoy?.amountMinor).toBe(80_000);
    expect(hoy?.overdue).toBe(true);
    expect(eventos.filter((e) => e.date === "2026-11-05").reduce((s, e) => s + e.amountMinor, 0)).toBe(0);
  });
});

describe("fijo de monto variable", () => {
  const luz = { id: "luz", label: "Luz", type: "expense", amountMinor: 12_000, cadence: "monthly", dueDay: 10, startDate: "2026-01-01", paymentMethod: "debit", accountId: "acc", categoryId: "servicios", amountVaries: true, updatedAt: 0 } as RecurringRule;
  const conGasto = (monto: number) => emptyDoc({
    accounts: [account("acc", "PEN", 100_000)],
    movements: [expense({ amountMinor: monto, date: "2026-09-09", accountId: "acc", categoryId: "servicios" })]
  });

  it("un recibo parecido de la misma categoría lo confirma", () => {
    expect(confirmedRecurrenceDates(conGasto(11_800), luz, ["2026-09-10"]).has("2026-09-10")).toBe(true);
  });

  it("uno muy distinto, no", () => {
    expect(confirmedRecurrenceDates(conGasto(5_000), luz, ["2026-09-10"]).has("2026-09-10")).toBe(false);
  });

  it("y sin «varía», sigue pidiendo el monto exacto", () => {
    expect(confirmedRecurrenceDates(conGasto(11_800), { ...luz, amountVaries: false }, ["2026-09-10"]).has("2026-09-10")).toBe(false);
  });
});
