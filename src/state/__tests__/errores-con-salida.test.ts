/* Un error dice qué pasó y qué hacer, con la fecha y el monto como en el resto de la app. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-25T17:00:00Z")); });
afterEach(() => vi.useRealTimers());
const libro = () => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "sueldo", name: "Cuenta sueldo", currency: "PEN", openingBalanceMinor: 300_000, openingAsOf: "2026-06-01" });
  return s;
};
const aviso = (s: FlowStore) => s.getSnapshot().notice?.message;

describe("errores con salida", () => {
  it("una fecha anterior al primer saldo nombra la fecha que sí vale", () => {
    const s = libro();
    expect(s.retakeFrom({ date: "2026-05-20", accounts: [{ id: "sueldo", balanceMinor: 100 }] })).toBe(false);
    expect(aviso(s)).toBe("Cuenta sueldo tiene saldo desde el 1 jun. Elige esa fecha o una posterior.");
  });

  it("un registro que ya no existe dice por qué y adónde volver", () => {
    const s = libro();
    expect(s.retakeFrom({ accounts: [{ id: "otra", balanceMinor: 100 }] })).toBe(false);
    expect(aviso(s)).toBe("Esa cuenta ya no existe. Pudo eliminarse en otro aparato. Vuelve a la lista para ver los cambios.");
  });
});
