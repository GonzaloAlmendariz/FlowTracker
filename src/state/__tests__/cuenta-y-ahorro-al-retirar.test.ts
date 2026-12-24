import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance } from "../../data/selectors";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-24T15:00:00Z")); });
afterEach(() => vi.useRealTimers());

const preparado = () => {
  const s = new FlowStore(new MemoryAdapter());
  for (const id of ["a", "b"]) s.upsertAccount({ id, name: `Cuenta ${id}`, currency: "PEN", openingBalanceMinor: 100_000, openingAsOf: "2026-12-01" });
  return { s, doc: () => s.getSnapshot().document };
};

describe("retirar un ahorro que sale de la cuenta", () => {
  /* Se aportó desde B y, aparte, desde A, y lo de A ya había vuelto a A. Al
     retirar el ahorro, el dinero de B terminaba en A. */
  it("devuelve a cada cuenta lo que puso, sin contar lo que ya volvió", () => {
    const { s, doc } = preparado();
    s.upsertGoal({ id: "viaje", name: "Viaje", currency: "PEN", funding: "backed", backingAccountId: "a" });
    const mover = (from: "account" | "savings", cuenta: string, date: string) => {
      const own = { kind: "account" as const, id: cuenta }, pot = { kind: "savings" as const, id: "viaje" };
      expect(s.addMovement({ kind: "transfer", amountMinor: 30_000, date, from: from === "account" ? own : pot, to: from === "account" ? pot : own, goalId: "viaje" })).toBe(true);
    };
    mover("account", "b", "2026-12-10");
    mover("account", "a", "2026-12-12");
    mover("savings", "a", "2026-12-14");
    expect(s.removeGoal("viaje")).toBe(true);
    expect([accountBalance(doc(), "a"), accountBalance(doc(), "b")]).toEqual([100_000, 100_000]);
  });
});

describe("archivar una cuenta con un movimiento de fecha futura", () => {
  /* El saldo sumaba el gasto programado: se transferían S/ 700 de los S/ 1,000
     que muestra la cuenta y el resto dejaba de verse. */
  it("pide resolverlo antes, y sin él se archiva con su saldo completo", () => {
    const { s, doc } = preparado();
    expect(s.addMovement({ id: "luz", kind: "expense", amountMinor: 30_000, date: "2026-12-30", paymentMethod: "debit", accountId: "a", categoryId: "other", behavior: "fixed" } as never)).toBe(true);
    expect(s.removeAccount("a", { transferTo: "b" })).toBe(false);
    expect(s.getSnapshot().notice?.message).toContain("1 movimiento con fecha futura");
    expect(s.removeMovement(doc().movements[0]!.id)).toBe(true);
    expect(s.removeAccount("a", { transferTo: "b" })).toBe(true);
    expect(accountBalance(doc(), "b")).toBe(200_000);
  });
});
