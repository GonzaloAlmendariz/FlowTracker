/* Tras empezar de nuevo, una cuenta archivada con saldo seguía sumando y no había cómo
 * eliminarla (Gonzalo, 2026-12-25). Montos inventados. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { cashNow } from "../../data/cashNow";
import { accountBalance, liquidBalancesByCurrency, movementsBeforeOpening } from "../../data/selectors";
import type { ProfileDocument } from "../../data/model";
import { mergeDocuments } from "../../sync/merge";

const HOY = "2026-12-25";
const doc = (s: FlowStore) => s.getSnapshot().document;
const gasto = (accountId: string, amountMinor: number, date = HOY) => ({ kind: "expense", paymentMethod: "debit", accountId, categoryId: "other", behavior: "flexible", amountMinor, date }) as Parameters<FlowStore["addMovement"]>[0];
/** «Vieja», archivada como se podía antes de la 3.23.0: con su saldo. */
const conArchivada = (saldo = -40_000) => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "vieja", name: "Vieja", currency: "PEN" });
  if (saldo < 0) s.addMovement(gasto("vieja", -saldo));
  else s.addMovement({ kind: "income", accountId: "vieja", sourceId: doc(s).incomeSources[0]!.id, amountMinor: saldo, date: HOY } as Parameters<FlowStore["addMovement"]>[0]);
  const libro: ProfileDocument = { ...doc(s), accounts: doc(s).accounts.map((a) => (a.id === "vieja" ? { ...a, archived: true } : a)) };
  expect(s.replaceActive(libro)).toBe(true);
  return s;
};

beforeEach(() => { vi.useFakeTimers({ now: new Date(`${HOY}T10:00:00-05:00`) }); });
afterEach(() => { vi.useRealTimers(); });

describe("una cuenta archivada con saldo", () => {
  it.each([-40_000, 40_000])("con %i, al empezar de nuevo queda en cero y el total es el que se escribe", (saldo) => {
    const s = conArchivada(saldo);
    expect(cashNow(doc(s), "PEN").accounts.find((row) => row.id === "vieja")).toMatchObject({ archived: true, minor: saldo });
    vi.advanceTimersByTime(1_000);
    expect(s.startOver()).toBe(true);
    expect(accountBalance(doc(s), "vieja")).toBe(0);
    expect(s.completeFirstSteps({ balances: [{ id: "acc-bank", balanceMinor: 90_000 }], rules: [] })).toBe(true);
    expect(liquidBalancesByCurrency(doc(s))).toEqual({ PEN: 90_000 });
  });

  it("se elimina solo cuando ningún movimiento la usa", () => {
    const s = conArchivada();
    expect(s.removeArchivedAccount("vieja")).toBe(false);
    expect(s.removeArchivedAccount("acc-bank")).toBe(false);
    s.startOver();
    expect(s.removeArchivedAccount("vieja")).toBe(true);
    expect(doc(s).accounts.find((a) => a.id === "vieja")!.deletedAt).toBeDefined();
    s.undo();
    expect(doc(s).accounts.find((a) => a.id === "vieja")).toMatchObject({ archived: true });
  });

  it("el saldo de antes se transfiere o se deja en cero sin recuperarla", () => {
    const s = conArchivada(40_000);
    expect(s.removeAccount("vieja", { transferTo: "acc-bank" })).toBe(true);
    expect([accountBalance(doc(s), "vieja"), accountBalance(doc(s), "acc-bank")]).toEqual([0, 40_000]);
    const enRojo = conArchivada();
    expect(enRojo.removeAccount("vieja", { emptied: true })).toBe(true);
    expect(accountBalance(doc(enRojo), "vieja")).toBe(0);
  });

  it("archivada en dos aparatos a la vez, el saldo se traslada una vez", () => {
    const base = new FlowStore(new MemoryAdapter());
    base.upsertAccount({ id: "ahorro", name: "Ahorro", currency: "PEN", openingBalanceMinor: 300_000 });
    const partida = doc(base);
    const archivar = () => {
      vi.advanceTimersByTime(60_000);
      const s = new FlowStore(new MemoryAdapter());
      s.replaceActive({ ...partida, profileId: doc(s).profileId });
      s.removeAccount("ahorro", { transferTo: "acc-bank" });
      return { ...doc(s), profileId: partida.profileId };
    };
    const junto = mergeDocuments(archivar(), archivar());
    expect([accountBalance(junto, "ahorro"), accountBalance(junto, "acc-bank")]).toEqual([0, 300_000]);
  });
});

describe("el saldo de hoy ya descuenta lo anterior", () => {
  it("en la guía y en una cuenta nueva, un gasto de fecha anterior no lo baja", () => {
    const s = new FlowStore(new MemoryAdapter());
    s.completeFirstSteps({ balances: [{ id: "acc-bank", balanceMinor: 250_000 }], rules: [] });
    s.upsertAccount({ id: "nueva", name: "Nueva", currency: "PEN", openingBalanceMinor: 80_000, balanceIsToday: true });
    vi.advanceTimersByTime(1_000);
    for (const [id, saldo] of [["acc-bank", 250_000], ["nueva", 80_000]] as const) {
      s.addMovement(gasto(id, 1_250, "2026-12-15"));
      expect(accountBalance(doc(s), id)).toBe(saldo);
      expect(movementsBeforeOpening(doc(s), id)).toBe(0);
      s.addMovement(gasto(id, 1_000));
      expect(accountBalance(doc(s), id)).toBe(saldo - 1_000);
    }
  });
});
