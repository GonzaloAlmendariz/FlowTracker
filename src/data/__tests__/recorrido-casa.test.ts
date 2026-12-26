/* El recorrido del reparto suma la parte de cada persona, céntimo a céntimo. */
import { describe, expect, it } from "vitest";
import { houseCycle, nextDeposits, type HouseCycle } from "../houseCycle";
import { houseRoute } from "../houseRoute";
import type { ProfileDocument } from "../model";

const partida = (key: string, plannedMinor: number, split?: unknown) => ({ key, label: key, included: true, plannedMinor, line: { split } });
const vista = (partidas: unknown[], shares: [number, number]) => ({
  cycle: "2027-01", plannedMinor: shares[0] + shares[1], partidas,
  members: [{ profileId: "ana", shareMinor: shares[0], pendingMinor: Math.max(0, shares[0] - 5_000), dueOn: "2026-12-27" }, { profileId: "rocco", shareMinor: shares[1], pendingMinor: shares[1] }]
}) as unknown as HouseCycle;

describe("recorrido del reparto de la casa", () => {
  it("las partes de los gastos suman la parte de cada persona, con montos que no dividen exacto", () => {
    const route = houseRoute(vista([partida("Alquiler", 100_001), partida("Luz", 3_333), partida("Agua", 777)], [62_467, 41_644]))!;
    for (const [index, member] of route.members.entries()) expect(route.steps.reduce((sum, step) => sum + step.parts[index]!, 0)).toBe(member.shareMinor);
    for (const step of route.steps) expect(Math.abs(step.parts[0]! + step.parts[1]! - step.amountMinor)).toBeLessThanOrEqual(1);
    expect(route.members[0]).toMatchObject({ creditMinor: 5_000, depositMinor: 57_467 });
  });

  it("junta los gastos chicos y conserva el total", () => {
    const partidas = Array.from({ length: 10 }, (_, index) => partida(`g${index}`, 10_000 - index * 100));
    const total = partidas.reduce((sum, row) => sum + row.plannedMinor, 0);
    const route = houseRoute(vista(partidas, [total / 2, total / 2]))!;
    expect(route.steps).toHaveLength(7);
    expect(route.steps.at(-1)!.label).toBe("Otros 4 gastos");
    expect(route.totalMinor).toBe(total);
  });

  it("sin presupuesto no hay recorrido", () => {
    expect(houseRoute({ ...vista([], [0, 0]), plannedMinor: 0 })).toBeNull();
  });

  it("una cuota anterior al ingreso de alguien conserva su propio reparto", () => {
    const view = { ...vista([{ ...partida("Cama", 20_000), kind: "cuota" }, partida("Luz", 10_000)], [25_000, 5_000]), cuotaShares: [[20_000, 0]] };
    expect(houseRoute(view)!.steps.map((step) => step.parts)).toEqual([[20_000, 0], [5_000, 5_000]]);
  });

  it("si los gastos no explican la parte de alguien, no hay recorrido", () => {
    expect(houseRoute(vista([partida("Luz", 10_000, { mode: "even" })], [9_000, 1_000]))).toBeNull();
  });

  it("termina en el mismo depósito que muestra la app, también con gastos anteriores al ingreso", () => {
    const ids = ["ana", "rocco"];
    const gasto = (id: string, date: string, amountMinor: number, paidBy: string) => ({ id, date, createdAt: 1, updatedAt: 1, kind: "expense", amountMinor, categoryId: "mercado", behavior: "flexible", paymentMethod: "debit", accountId: "caja", paidBy, linkId: `l${id}` });
    const regla = (id: string, amountMinor: number, over: object) => ({ id, label: id, type: "expense", amountMinor, cadence: "monthly", startDate: "2026-12-01", updatedAt: 1, ...over });
    const doc = {
      profileId: "casa", creditCards: [], loans: [], paymentInstruments: [], savingsGoals: [], savingsAllocations: [], incomeSources: [], householdPlan: [], categoryRules: [], assets: [], movementComments: [], refundNotices: [], juntas: [],
      movements: [gasto("a", "2027-01-05", 30_001, "ana"), gasto("b", "2027-01-20", 9_999, "rocco"), gasto("c", "2027-02-03", 12_345, "ana")],
      categoryGroups: [{ id: "g", name: "Comida", updatedAt: 1 }], categories: [{ id: "mercado", name: "Mercado", groupId: "g", updatedAt: 1 }, { id: "alquiler", name: "Alquiler", groupId: "g", updatedAt: 1 }],
      recurringRules: [regla("Alquiler", 200_003, { dueDay: 5, behavior: "fixed", categoryId: "alquiler" }), regla("Mercado", 77_777, { behavior: "flexible", categoryId: "mercado" })],
      householdAgreements: [{ id: "a0", profileId: "ana", updatedAt: 1, sharePercent: 60 }, { id: "a1", profileId: "rocco", updatedAt: 1, sharePercent: 40, joinedOn: "2027-01-10", joinedAt: 5 }],
      accounts: [{ id: "comun", name: "Común", kind: "bank", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", holderProfileIds: ids, updatedAt: 1 }, { id: "caja", name: "Caja", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-01-01", holderProfileIds: ids, updatedAt: 1 }],
      preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: 1 }, meta: { updatedAt: 1, schemaVersion: 3 }
    } as unknown as ProfileDocument;
    const deposits = nextDeposits(doc, ids, "2027-02-10");
    expect(deposits.map((entry) => entry.cycle)).toEqual(["2027-02", "2027-02"]);
    const route = houseRoute(houseCycle(doc, "2027-02", ids, "2027-02-10"))!;
    expect(route.members.map((member) => member.depositMinor)).toEqual(deposits.map((entry) => entry.amountMinor));
    for (const [index, member] of route.members.entries()) {
      expect(route.steps.reduce((sum, step) => sum + step.parts[index]!, 0)).toBe(member.shareMinor);
      expect(member.shareMinor - member.creditMinor).toBe(member.depositMinor);
    }
  });
});
