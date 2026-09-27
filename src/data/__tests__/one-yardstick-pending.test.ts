/* X2 · «¿Ya ocurrió esta fecha?» tenía varias varas. Los avisos y la proyección
 * usan confirmedRecurrenceDates (acepta ±20 % en un recibo que varía, la llegada
 * unos días antes, y cada pago confirma UNA fecha); la lectura por categoría
 * usaba movementsMeetingRule (monto exacto, ciclo exacto). Resultado: la luz de
 * S/ 90 contra S/ 100 previstos salía «pagada» en Inicio y «pendiente S/ 100»
 * en la lectura. Una sola vara. */
import { describe, expect, it } from "vitest";
import { categoryReading } from "../readings";
import { confirmedRecurrenceDates } from "../selectors";
import { recurringOccurrenceDates } from "../recurrenceSchedule";
import { emptyDoc, account, expense } from "./helpers";
import type { ProfileDocument, RecurringRule } from "../model";

const luz: RecurringRule = { id: "r-luz", type: "expense", label: "Luz", amountMinor: 10_000, cadence: "monthly", dueDay: 10, amountVaries: true,
  categoryId: "c-luz", accountId: "a1", paymentMethod: "debit", startDate: "2026-01-01", updatedAt: 1 } as RecurringRule;

const doc = (montoPagado: number): ProfileDocument => emptyDoc({
  accounts: [account("a1")],
  categories: [{ id: "c-luz", name: "Luz", colorRole: "housing", iconKey: "housing", updatedAt: 1 }],
  recurringRules: [luz],
  movements: [expense({ id: "g-luz", amountMinor: montoPagado, accountId: "a1", categoryId: "c-luz", date: "2026-09-10" })]
} as Partial<ProfileDocument>);

describe("una sola vara para «¿ya se pagó?»", () => {
  it("el recibo que varía, pagado por S/ 90, no queda pendiente en la lectura", () => {
    const d = doc(9_000);
    const confirmado = confirmedRecurrenceDates(d, luz, recurringOccurrenceDates(luz, "2026-09-30").filter((x) => x.startsWith("2026-09")));
    expect(confirmado.has("2026-09-10")).toBe(true); // así lo ve Inicio
    const fila = categoryReading(d, "2026-09", "expense", "PEN", "2026-09-27").rows.find((r) => r.id === "c-luz");
    expect(fila?.pendingMinor ?? 0).toBe(0);
  });

  it("sin pagar, sí queda pendiente", () => {
    const d = { ...doc(9_000), movements: [] };
    const fila = categoryReading(d, "2026-09", "expense", "PEN", "2026-09-27").rows.find((r) => r.id === "c-luz");
    expect(fila?.pendingMinor).toBe(10_000);
  });
});
