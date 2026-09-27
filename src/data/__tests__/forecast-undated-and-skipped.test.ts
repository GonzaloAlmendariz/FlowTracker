/* Dos formas de contar de más en la proyección.
 * - Una regla mensual SIN día (una «bolsa»: Alimentación S/ 300 al mes) no
 *   vence nunca: los avisos ya la saltaban, pero la proyección la fechaba en
 *   el día de inicio y acumulaba las «atrasadas» hoy (300 + 300 hoy + 300 el
 *   mes que viene). «Hasta tu próximo sueldo» restaba plata que nadie debía.
 * - Lo pendiente por categoría ignoraba «Omitir esta fecha» y el «Llegó» de
 *   un ingreso: seguía sumando lo que ya se decidió que no ocurre. */
import { describe, expect, it } from "vitest";
import { knownCashForecast } from "../selectors";
import { categoryReading } from "../readings";
import { account, emptyDoc, income } from "./helpers";
import type { RecurringRule } from "../model";

const sol = (n: number) => Math.round(n * 100);
const base = (rules: RecurringRule[], movements: never[] = []) => emptyDoc({
  accounts: [account("acc", "PEN", sol(5_000))],
  categories: [{ id: "food", name: "Alimentación", colorRole: "food", iconKey: "food", updatedAt: 0 }, { id: "luz", name: "Luz", colorRole: "housing", iconKey: "housing", updatedAt: 0 }],
  incomeSources: [{ id: "empresa", name: "Empresa", updatedAt: 0 }],
  recurringRules: rules,
  movements
} as never);

describe("proyección de reglas sin día", () => {
  it("una bolsa mensual sin día no se proyecta como vencimientos", () => {
    const bolsa = { id: "b", label: "Alimentación", type: "expense", amountMinor: sol(300), cadence: "monthly", startDate: "2026-08-05", paymentMethod: "debit", accountId: "acc", categoryId: "food", updatedAt: 0 } as RecurringRule;
    const forecast = knownCashForecast(base([bolsa]), "2026-09-27", 30);
    expect(forecast.events.filter((e) => e.label === "Alimentación")).toEqual([]);
  });
});

describe("lo pendiente por categoría respeta lo decidido", () => {
  it("una fecha omitida no queda pendiente", () => {
    const luz = { id: "l", label: "Luz", type: "expense", amountMinor: sol(120), cadence: "monthly", dueDay: 10, startDate: "2026-01-01", paymentMethod: "debit", accountId: "acc", categoryId: "luz", skippedDates: ["2026-09-10"], updatedAt: 0 } as RecurringRule;
    const fila = categoryReading(base([luz]), "2026-09", "expense", "PEN", "2026-09-20").rows.find((r) => r.id === "luz");
    expect(fila?.pendingMinor ?? 0).toBe(0);
  });

  it("un ingreso confirmado con «Llegó» (aunque llegara por otro monto) no queda pendiente", () => {
    const sueldo = { id: "s", label: "Sueldo", type: "income", amountMinor: sol(2_900), cadence: "monthly", dueDay: 28, startDate: "2026-01-01", accountId: "acc", sourceId: "empresa", updatedAt: 0 } as RecurringRule;
    const llego = income({ amountMinor: sol(3_050), accountId: "acc", sourceId: "empresa", date: "2026-09-28", recurringRuleId: "s" } as never);
    const fila = categoryReading(base([sueldo], [llego as never]), "2026-09", "income", "PEN", "2026-09-29").rows.find((r) => r.id === "empresa");
    expect(fila?.pendingMinor ?? 0).toBe(0);
  });
});
