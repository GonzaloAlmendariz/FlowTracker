import { describe, expect, it } from "vitest";
import { goalViews } from "../../state/views";
import { account, emptyDoc, goal, allocation } from "./helpers";

/* Una fecha de meta que YA PASÓ no es un plazo de treinta días.
 *
 * `monthsUntil` recorta a un mes cualquier fecha vencida, así que la
 * pantalla decía «necesitas S/ 2,500.00/mes para el 15 jul. 2026» estando a
 * 22 de setiembre: un plazo perdido leído como un plazo por delante. Y el
 * ritmo conjunto sumaba esa cuota imposible —S/ 7,500 al mes cuando lo
 * exigible eran S/ 5,000—. */
const libro = (fecha: string, reservado = 0) => emptyDoc({
  accounts: [{ ...account("a1", "PEN", 1000000), openingAsOf: "2026-01-01" }],
  savingsGoals: [goal("g1", { name: "Viaje", targetAmountMinor: 300000, currency: "PEN", targetDate: fecha })],
  savingsAllocations: reservado ? [allocation("g1", reservado, "2026-06-10")] : []
});

describe("una meta con la fecha vencida", () => {
  it("no propone cuota mensual y dice cuánto falta", () => {
    const v = goalViews(libro("2026-07-15", 50000), "2026-09-22")[0];
    expect(v.overdue).toBe(true);
    expect(v.monthlyNeededMinor).toBeUndefined();
    expect(v.remainingMinor).toBe(250000);
  });

  it("con la fecha por delante sí propone cuota y no se marca vencida", () => {
    const v = goalViews(libro("2026-12-15", 50000), "2026-09-22")[0];
    expect(v.overdue).toBe(false);
    expect(v.monthlyNeededMinor).toBeGreaterThan(0);
  });

  it("una meta COMPLETADA no está vencida aunque su fecha pasara", () => {
    const v = goalViews(libro("2026-07-15", 300000), "2026-09-22")[0];
    expect(v.overdue).toBe(false);
    expect(v.monthlyNeededMinor).toBeUndefined();
  });

  it("la fecha de HOY todavía cuenta como plazo, no como vencida", () => {
    const v = goalViews(libro("2026-09-22", 50000), "2026-09-22")[0];
    expect(v.overdue).toBe(false);
    expect(v.monthlyNeededMinor).toBe(250000);
  });
});
