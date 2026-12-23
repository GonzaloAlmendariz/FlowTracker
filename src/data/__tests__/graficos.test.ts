/* Lo que dibujan los gráficos de la primera entrega. Todos los datos son inventados. */
import { describe, expect, it } from "vitest";
import { laneRows } from "../../components/CycleChart";
import { analysisSummary, categoryProjections } from "../analytics";
import { groupLimits } from "../limits";
import type { ProfileDocument, RecurringRule } from "../model";
import { categoryReading, pendingFixedExpenses } from "../readings";
import { account, emptyDoc, expense } from "./helpers";

const buy = (date: string, amountMinor: number, categoryId = "food", over: object = {}) =>
  expense({ date, amountMinor, categoryId, accountId: "bank", note: `${categoryId} ${date}`, ...over });
const rule = (id: string, label: string, dueDay: number, amountMinor: number): RecurringRule => ({
  id, label, type: "expense", amountMinor, cadence: "monthly", dueDay, categoryId: "home", accountId: "bank", paymentMethod: "debit",
  startDate: `2026-06-${String(dueDay).padStart(2, "0")}`, createdAt: "2026-06-01T00:00:00Z", updatedAt: "2026-06-01T00:00:00Z"
} as unknown as RecurringRule);
const TODAY = "2026-06-10";
const days = Array.from({ length: 10 }, (_, index) => `2026-06-${String(index + 1).padStart(2, "0")}`);
const doc: ProfileDocument = { ...emptyDoc({ accounts: [account("bank")], movements: [...days.map((date) => buy(date, 2_000)), buy("2026-06-04", 9_000, "leisure")] }),
  recurringRules: [rule("late", "Agua", 5, 4_000), rule("gym", "Gimnasio", 20, 12_000)] };

describe("la proyección día a día", () => {
  const { projection } = analysisSummary(doc, "2026-06", "PEN", TODAY);

  it("empieza en lo gastado y termina en la cifra de la tarjeta", () => {
    const path = projection!.path;
    expect(path).toHaveLength(21);
    expect(path[0]).toMatchObject({ date: TODAY, projectedMinor: projection!.spentMinor, lowMinor: projection!.spentMinor, highMinor: projection!.spentMinor });
    expect(path.at(-1)).toMatchObject({ date: "2026-06-30", projectedMinor: projection!.projectedMinor, lowMinor: projection!.lowMinor, highMinor: projection!.highMinor });
  });
  it("sube en la fecha de cada pago fijo, y lo atrasado entra mañana", () => {
    const fixed = projection!.path.filter((day) => day.fixed.length > 0).map((day) => [day.date, day.fixed]);
    expect(fixed).toEqual([["2026-06-11", [{ label: "Agua", amountMinor: 4_000 }]], ["2026-06-20", [{ label: "Gimnasio", amountMinor: 12_000 }]]]);
  });
  it("los fijos con fecha suman lo mismo que los pendientes de la lectura", () => {
    const total = pendingFixedExpenses(doc, "2026-06").reduce((sum, due) => sum + due.amountMinor, 0);
    expect(total).toBe(categoryReading(doc, "2026-06", "expense", "PEN", TODAY).pendingMinor);
    expect(total).toBe(projection!.fixedPendingMinor);
  });
});

describe("la proyección de una categoría", () => {
  it("no repite una compra suelta y suma los fijos que faltan", () => {
    const projections = categoryProjections(doc, "2026-06", "PEN", TODAY);
    expect(projections.get("leisure")).toBe(9_000);
    expect(projections.get("home")).toBe(16_000);
    // 20 000 en 10 días: 2 000 por día, y faltan 20.
    expect(projections.get("food")).toBe(60_000);
  });
  it("con el ciclo terminado es lo registrado, aunque quede un fijo sin confirmar", () => {
    const projections = categoryProjections(doc, "2026-06", "PEN", "2026-06-30");
    expect(projections.get("food")).toBe(20_000);
    expect(projections.has("home")).toBe(false);
  });
  it("el límite de un grupo suma la proyección de sus categorías", () => {
    const conGrupo = { ...doc, categoryGroups: [{ id: "g", name: "Comida", colorRole: "food" as const, budgetMinor: 50_000, updatedAt: 0 }], categories: [{ id: "food", name: "Comida", groupId: "g", colorRole: "food" as const, iconKey: "food" as const, updatedAt: 0 }] };
    expect(groupLimits(conGrupo, "PEN", TODAY).get("g")?.projectedMinor).toBe(60_000);
  });
});

describe("compras de mayor monto", () => {
  it("con una devolución, ninguna compra pasa del total comprado", () => {
    const summary = analysisSummary({ ...doc, movements: [...doc.movements, buy("2026-06-09", 15_000, "food", { refundOf: "otra" })] }, "2026-06", "PEN", TODAY);
    expect(summary.purchasesMinor).toBe(29_000);
    expect(summary.largest.reduce((sum, row) => sum + row.amountMinor, 0)).toBeLessThanOrEqual(summary.purchasesMinor);
  });
});

describe("el carril de montos de «Tu ciclo»", () => {
  it("separa los que se tocan y calla el más chico cuando no hay lugar", () => {
    expect(laneRows([{ x: 50, width: 40, weight: 1 }, { x: 200, width: 40, weight: 1 }])).toEqual([0, 0]);
    expect(laneRows([10, 20, 30, 40].map((weight, index) => ({ x: 100 + index * 5, width: 40, weight })))).toEqual([null, 2, 1, 0]);
  });
});
