import { describe, expect, it } from "vitest";
import { categoryUsageCounts, incomeSourceUsageCounts } from "../selectors";
import { emptyDoc, expense, income } from "./helpers";

/* Lo que la pantalla de categorías necesita decir de cada subcategoría es si
 * SE USA: es el hecho que decide si puede retirarse, y hasta ahora sólo se
 * descubría intentando retirarla. Sin mes a propósito — esa pantalla no elige
 * periodo y una cifra mensual citaría un rango que no nombra. */
describe("categoryUsageCounts", () => {
  it("cuenta un movimiento por cada vez que la subcategoría aparece", () => {
    const doc = emptyDoc({ movements: [
      expense({ amountMinor: 1000, categoryId: "salud" }),
      expense({ amountMinor: 2000, categoryId: "salud" }),
      expense({ amountMinor: 3000, categoryId: "ropa" })
    ] });
    expect(categoryUsageCounts(doc).get("salud")).toBe(2);
    expect(categoryUsageCounts(doc).get("ropa")).toBe(1);
  });

  it("una subcategoría sin movimientos no aparece en el mapa", () => {
    const doc = emptyDoc({ movements: [expense({ amountMinor: 1000, categoryId: "salud" })] });
    expect(categoryUsageCounts(doc).get("educacion")).toBeUndefined();
  });

  it("un gasto repartido usa TODAS las subcategorías del reparto", () => {
    const doc = emptyDoc({ movements: [
      expense({ amountMinor: 5000, categoryId: "salud", splits: [
        { categoryId: "salud", amountMinor: 3000 },
        { categoryId: "ropa", amountMinor: 2000 }
      ] })
    ] });
    const uso = categoryUsageCounts(doc);
    expect(uso.get("salud")).toBe(1);
    expect(uso.get("ropa")).toBe(1);
  });

  it("no cuenta lo borrado, ni los ingresos, ni lo adelantado por la casa", () => {
    const doc = emptyDoc({ movements: [
      expense({ amountMinor: 1000, categoryId: "salud", deletedAt: 1 }),
      expense({ amountMinor: 2000, categoryId: "salud", advanceFor: "casa" }),
      income({ amountMinor: 3000, accountId: "a1", sourceId: "s1" })
    ] });
    expect(categoryUsageCounts(doc).size).toBe(0);
  });
});

/* Espejo de lo anterior para el otro libro de la casa: la pantalla de
 * categorías de INGRESO decía «Categoría de ingreso» en todas sus filas. El
 * hermano de gastos se reparó primero y éste quedó atrás — dos pantallas
 * simétricas con un solo arreglo. */
describe("incomeSourceUsageCounts", () => {
  it("cuenta un movimiento por cada vez que la fuente aparece", () => {
    const doc = emptyDoc({ movements: [
      income({ amountMinor: 1000, accountId: "a1", sourceId: "sueldo" }),
      income({ amountMinor: 2000, accountId: "a1", sourceId: "sueldo" }),
      income({ amountMinor: 3000, accountId: "a1", sourceId: "freelance" })
    ] });
    expect(incomeSourceUsageCounts(doc).get("sueldo")).toBe(2);
    expect(incomeSourceUsageCounts(doc).get("freelance")).toBe(1);
  });

  it("una fuente sin movimientos no aparece en el mapa", () => {
    const doc = emptyDoc({ movements: [income({ amountMinor: 1000, accountId: "a1", sourceId: "sueldo" })] });
    expect(incomeSourceUsageCounts(doc).get("alquiler")).toBeUndefined();
  });

  it("no cuenta lo borrado ni los gastos", () => {
    const doc = emptyDoc({ movements: [
      income({ amountMinor: 1000, accountId: "a1", sourceId: "sueldo", deletedAt: 1 }),
      expense({ amountMinor: 2000, categoryId: "sueldo" })
    ] });
    expect(incomeSourceUsageCounts(doc).size).toBe(0);
  });
});
