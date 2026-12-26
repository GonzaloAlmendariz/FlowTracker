import { expect, it } from "vitest";
import { aportesRepetidos } from "../gastoRepetido";
import type { ProfileDocument } from "../model";

const aporte = (id: string, date: string, amountMinor = 50_000, otro = {}) => ({ id, kind: "transfer", amountMinor, date, from: { kind: "account", id: "ana", profileId: "ana" }, to: { kind: "account", id: "comun" }, createdAt: Number(id), updatedAt: Number(id), ...otro });
const ciclo = { startDate: "2026-12-25", endDate: "2027-01-24" };
const pares = (...movements: object[]) => aportesRepetidos({ movements } as unknown as ProfileDocument, ciclo, "comun", "ana").map((par) => [par.primero.id, par.segundo.id]);

it("pregunta por dos aportes iguales de la misma persona, con un día de diferencia a lo más", () => {
  expect(pares(aporte("1", "2026-12-26"), aporte("2", "2026-12-27"))).toEqual([["1", "2"]]);
  expect(pares(aporte("1", "2026-12-26"), aporte("2", "2026-12-28"))).toEqual([]);
  expect(pares(aporte("1", "2026-12-26"), aporte("2", "2026-12-26", 40_000))).toEqual([]);
  expect(pares(aporte("1", "2026-12-26"), aporte("2", "2026-12-26", 50_000, { from: { kind: "account", id: "rocco", profileId: "rocco" } }))).toEqual([]);
});

it("no vuelve a preguntar por los que se marcaron distintos, ni cuenta uno eliminado o lo adelantado", () => {
  expect(pares(aporte("1", "2026-12-26"), aporte("2", "2026-12-26", 50_000, { distinctFrom: ["1"] }))).toEqual([]);
  expect(pares(aporte("1", "2026-12-26"), aporte("2", "2026-12-26", 50_000, { deletedAt: 9 }))).toEqual([]);
  expect(pares(aporte("1", "2026-12-26"), aporte("2", "2026-12-26", 50_000, { to: { kind: "account", id: "caja" } }))).toEqual([]);
});
