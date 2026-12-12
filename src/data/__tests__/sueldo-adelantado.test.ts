// «¿Qué pasa si un día me pagan antes?» (Gonzalo, 2026-12-12). El sueldo que
// llega antes de su fecha confirma ESA fecha: no se vuelve a proyectar ni se
// pregunta «¿Llegó?» el día que tocaba, aunque llegue con otro monto.
import { describe, expect, it } from "vitest";
import { confirmedRecurrenceDates, knownCashForecast, upcomingDues } from "../selectors";
import { account, emptyDoc, income } from "./helpers";
import type { RecurringRule } from "../model";

const sueldo: RecurringRule = { id: "pulso", label: "PULSO PUCP", type: "income", cadence: "monthly", amountMinor: 310_000, dueDay: 25, sourceId: "sueldo", accountId: "acc", startDate: "2026-12-01", updatedAt: 0 };

describe("sueldo adelantado", () => {
  it("cobrado el 20 con el mismo monto confirma el 25", () => {
    const doc = emptyDoc({ accounts: [account("acc", "PEN", 0)], recurringRules: [sueldo], movements: [income({ amountMinor: 310_000, accountId: "acc", sourceId: "sueldo", date: "2026-12-20" })] });
    expect(confirmedRecurrenceDates(doc, sueldo, ["2026-12-25"]).has("2026-12-25")).toBe(true);
    expect(knownCashForecast(doc, "2026-12-20", 10).events).toHaveLength(0);
  });

  it("cobrado antes y con otro monto (misma fuente) también confirma", () => {
    const doc = emptyDoc({ accounts: [account("acc", "PEN", 0)], recurringRules: [sueldo], movements: [income({ amountMinor: 305_000, accountId: "acc", sourceId: "sueldo", date: "2026-12-19" })] });
    expect(confirmedRecurrenceDates(doc, sueldo, ["2026-12-25"]).has("2026-12-25")).toBe(true);
    expect(upcomingDues(doc, "2026-12-26", 0, 3, "income").filter((due) => due.dueOn === "2026-12-25")).toHaveLength(0);
  });

  it("un ingreso de la misma fuente muy distinto (un bono) no se toma por el sueldo", () => {
    const doc = emptyDoc({ accounts: [account("acc", "PEN", 0)], recurringRules: [sueldo], movements: [income({ amountMinor: 50_000, accountId: "acc", sourceId: "sueldo", date: "2026-12-19" })] });
    expect(confirmedRecurrenceDates(doc, sueldo, ["2026-12-25"]).has("2026-12-25")).toBe(false);
  });
});
