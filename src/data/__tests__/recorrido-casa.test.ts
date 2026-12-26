/* El recorrido del reparto suma la parte de cada persona, céntimo a céntimo. */
import { describe, expect, it } from "vitest";
import type { HouseCycle } from "../houseCycle";
import { houseRoute } from "../houseRoute";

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
});
