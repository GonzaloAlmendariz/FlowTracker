/* X2 · «¿Qué es gasto?» tenía varias respuestas. La lectura por categoría
 * excluye lo ADELANTADO para la casa (advanceFor: subió la deuda de tu tarjeta
 * por la casa, no es tu consumo) y reparte un gasto dividido entre sus
 * categorías. La composición de Movimientos › Gastos sumaba las filas de
 * pantalla: contaba el adelanto como gasto tuyo y cargaba el gasto dividido
 * entero a una sola categoría. Una sola respuesta. */
import { describe, expect, it } from "vitest";
import { categoryReading, composicionDelGasto } from "../readings";
import { emptyDoc, account, expense } from "./helpers";
import type { ProfileDocument } from "../model";

const doc = (): ProfileDocument => emptyDoc({
  accounts: [account("a1")],
  categories: [
    { id: "comida", name: "Comida", colorRole: "food", iconKey: "food", updatedAt: 1 },
    { id: "casa", name: "Casa", colorRole: "housing", iconKey: "housing", updatedAt: 1 }
  ],
  movements: [
    expense({ id: "mercado", amountMinor: 10_000, accountId: "a1", categoryId: "comida", date: "2026-09-05",
      splits: [{ categoryId: "comida", amountMinor: 6_000 }, { categoryId: "casa", amountMinor: 4_000 }] }),
    expense({ id: "adelanto", amountMinor: 50_000, accountId: "a1", categoryId: "casa", date: "2026-09-06", advanceFor: "perfil-casa" })
  ]
} as Partial<ProfileDocument>);

describe("una sola respuesta para «¿cuánto gasté en qué?»", () => {
  it("la composición excluye lo adelantado para la casa y reparte lo dividido", () => {
    const d = doc();
    const comp = Object.fromEntries(composicionDelGasto(d, "2026-09", "PEN", "2026-09-27").map((x) => [x.id, x.amountMinor]));
    expect(comp).toEqual({ comida: 6_000, casa: 4_000 });
  });
  it("y coincide con la lectura por categoría", () => {
    const d = doc();
    const lectura = Object.fromEntries(categoryReading(d, "2026-09", "expense", "PEN", "2026-09-27").rows.filter((r) => r.amountMinor > 0).map((r) => [r.id, r.amountMinor]));
    const comp = Object.fromEntries(composicionDelGasto(d, "2026-09", "PEN", "2026-09-27").map((x) => [x.id, x.amountMinor]));
    expect(comp).toEqual(lectura);
  });
});

describe("el gasto por medio de pago usa la misma vara", () => {
  it("su total coincide con el de la composición: sin lo adelantado para la casa", async () => {
    const { spendingByMedium } = await import("../selectors");
    const d = doc();
    const porMedio = spendingByMedium(d, "2026-09", "PEN").reduce((s, r) => s + r.amountMinor, 0);
    const porCategoria = composicionDelGasto(d, "2026-09", "PEN", "2026-09-27").reduce((s, r) => s + r.amountMinor, 0);
    expect(porMedio).toBe(porCategoria);
  });
});
