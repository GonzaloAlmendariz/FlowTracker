import { describe, expect, it } from "vitest";
import { coincideConRegla } from "../selectors";
import { exportedMinor, movementsCsv } from "../../lib/exportCsv";
import { afterExpense } from "../afterExpense";

describe("correcciones cortas", () => {
  it("una regla no clasifica palabras ajenas", () => {
    for (const [texto, regla, sale] of [["Gas Solgas", "gas", true], ["Gastos de oficina", "gas", false], ["Barbería Sur", "bar", false], ["Embarque", "bar", false], ["Taxi", "ta", false], ["Farmacia Sur", "farma", true], ["TAMBO*123", "tambo", true], ["OXXO1234 Lima", "oxxo", true], ["Pan de la casa", "pan de", true]] as const) expect([texto, coincideConRegla(texto, regla)]).toEqual([texto, sale]);
  });
  it("un gasto repartido sale en una fila por parte", () => {
    const csv = movementsCsv([{ id: "1", description: "Tienda", amount: 100, currency: "PEN", type: "expense", categoryId: "a", date: "2026-12-26", splits: [{ categoryId: "a", amountMinor: 4000 }, { categoryId: "b", amountMinor: 6000 }] } as never], [{ id: "a", name: "Comer fuera" }, { id: "b", name: "Salud" }] as never);
    expect(csv.split("\n").slice(1).map((fila) => fila.split(",").filter((_, i) => i === 3 || i === 6).join())).toEqual(['"Comer fuera","40.00"', '"Salud","60.00"']);
  });
  it("la parte de una subcategoría archivada conserva su nombre", () => {
    const tx = [{ id: "1", description: "Tienda", amount: 100, currency: "PEN", type: "expense", categoryId: "a", date: "2026-12-26", splits: [{ categoryId: "a", amountMinor: 4000 }, { categoryId: "b", amountMinor: 6000 }] }] as never;
    const viva = { id: "a", name: "Comer fuera" };
    expect(movementsCsv(tx, [viva] as never, [viva, { id: "b", name: "Mascota" }] as never)).toContain('"Mascota"');
  });
  it("el total a exportar es la suma del archivo", () => {
    const filas = [{ id: "1", amount: 80, currency: "PEN", type: "household" }, { id: "2", amount: 20.5, currency: "PEN", type: "expense" }, { id: "3", amount: 5, currency: "PEN", type: "expense", refund: true }, { id: "4", amount: 900, currency: "PEN", type: "income" }] as never;
    expect([exportedMinor(filas, "PEN", "expense"), exportedMinor(filas, "PEN", "income")]).toEqual([9550, 90000]);
    const montos = movementsCsv(filas, []).split("\n").slice(1).map((fila) => Number(fila.split(",").at(-1)!.replaceAll('"', "")));
    expect(montos.reduce((a, b) => a + b, 0)).toBe(995.5);
  });
  it("un reparto a medio llenar no muestra ningún límite", () => {
    const usos = [{ id: "g1", name: "Día a día", limitMinor: 120000, usedMinor: 0, alert: true, colorRole: "x" }];
    expect(afterExpense({ doc: { preferences: { startDayOfMonth: 1 } } as never, view: null, limits: usos, today: "2026-12-22", cycleOf: () => null }, { amountMinor: 30000, currency: "PEN", date: "2026-12-22", categoryId: "c1", groupId: "g1", parts: [] })).toEqual({});
  });
  it("cada categoría recibe su parte antes de guardar", () => {
    const usos = [{ id: "g1", name: "Día a día", limitMinor: 120000, usedMinor: 42690, alert: true, colorRole: "x" }, { id: "g2", name: "Cuidado personal", limitMinor: 60000, usedMinor: 45060, alert: true, colorRole: "x" }];
    const r = afterExpense({ doc: { preferences: { startDayOfMonth: 1 } } as never, view: null, limits: usos, today: "2026-12-22", cycleOf: () => null }, { amountMinor: 30000, currency: "PEN", date: "2026-12-22", categoryId: "c1", groupId: "g1", parts: [{ groupId: "g1", amountMinor: 10000 }, { groupId: "g2", amountMinor: 20000 }] });
    expect([r.limit?.leftMinor, r.moreLimits?.map((l) => l.leftMinor)]).toEqual([67310, [-5060]]);
  });
  it("con la mitad ya devuelta, cada categoría recibe solo su parte", () => {
    const usos = [{ id: "g1", name: "Día a día", limitMinor: 10000, usedMinor: 0, alert: true, colorRole: "x" }, { id: "g2", name: "Cuidado personal", limitMinor: 10000, usedMinor: 0, alert: true, colorRole: "x" }];
    const r = afterExpense({ doc: { preferences: { startDayOfMonth: 1 } } as never, view: null, limits: usos, today: "2026-12-22", cycleOf: () => null }, { amountMinor: 10001, currency: "PEN", date: "2026-12-22", categoryId: "c1", groupId: "g1", parts: [{ groupId: "g1", amountMinor: 3334 }, { groupId: "g2", amountMinor: 6667 }], returned: { accountId: "a", amountMinor: 5000 } });
    expect([r.limit?.addMinor, r.moreLimits?.map((l) => l.addMinor)]).toEqual([1667, [3334]]);
  });
});
