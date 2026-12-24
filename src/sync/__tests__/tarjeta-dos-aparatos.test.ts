/* La misma tarjeta o el mismo préstamo cambiados en dos aparatos de una persona
 * antes de sincronizar: se conservan los dos cambios. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, cardDebt, loanBalance } from "../../data/selectors";
import { contenidoCompartido } from "../merge";
import type { ProfileDocument } from "../../data/model";

const HORA = 3_600_000;
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-25T14:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });
const despues = () => vi.setSystemTime(Date.now() + HORA);
const libro = (store: FlowStore) => store.getSnapshot().document;

const dos = () => {
  const a = new FlowStore(new MemoryAdapter());
  a.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 900_000, closingDay: 20, dueDay: 5, openingDebtMinor: 50_000, openingAsOf: "2026-06-01" });
  a.upsertLoan({ name: "Auto", currency: "PEN", openingBalanceMinor: 600_000, openingAsOf: "2026-06-01", installmentMinor: 50_000, dueDay: 10 } as never);
  const doc = libro(a);
  const b = new FlowStore(new MemoryAdapter());
  b.adoptRegistry(a.getSnapshot().registry);
  b.adoptRemoteDocument(doc.profileId, doc, a.getSnapshot().registry);
  b.switchProfile(doc.profileId);
  const visa = doc.creditCards.find((card) => card.name === "Visa")!.id;
  const auto = doc.loans!.find((loan) => loan.name === "Auto")!.id;
  const unir = () => {
    const [deA, deB] = [libro(a), libro(b)];
    expect(a.mergeRemote(deB)).toBe(true);
    expect(b.mergeRemote(deA)).toBe(true);
    expect(contenidoCompartido(libro(a))).toBe(contenidoCompartido(libro(b)));
    const antes = contenidoCompartido(libro(a));
    a.mergeRemote(deB);
    expect(contenidoCompartido(libro(a))).toBe(antes);
    return tarjeta(a);
  };
  const tarjeta = (store: FlowStore) => libro(store).creditCards.find((card) => card.id === visa)!;
  const ajustar = (store: FlowStore, debt: number) => { despues(); expect(store.retakeFrom({ date: "2026-12-25", cards: [{ id: visa, debtMinorByCurrency: { PEN: debt }, statementMinorByCurrency: { PEN: 50_000 } }] })).toBeTruthy(); };
  const estado = (store: FlowStore, closeOn: string, total: number, differenceCategoryId?: string) => { despues(); expect(store.saveCardStatement(visa, { closeOn, totalMinorByCurrency: { PEN: total }, differenceCategoryId })).toBe(true); };
  return { a, b, visa, auto, unir, tarjeta, ajustar, estado };
};

describe("la misma tarjeta en dos aparatos", () => {
  it("conserva la deuda ajustada en uno y el estado anotado en el otro", () => {
    const { a, b, visa, unir, ajustar, estado } = dos();
    ajustar(a, 90_000);
    estado(b, "2026-12-20", 50_000);
    expect(unir().statements).toHaveLength(1);
    expect(cardDebt(libro(a), visa)).toBe(90_000);
  });

  it("conserva dos estados de meses distintos, y los días cambiados en el otro", () => {
    const { a, b, visa, unir, estado } = dos();
    estado(a, "2026-11-20", 50_000);
    estado(b, "2026-12-20", 50_000);
    b.setCardCycle(visa, { closingDay: 21, dueDay: 6 });
    const card = unir();
    expect(card.statements!.map((item) => item.closeOn).sort()).toEqual(["2026-11-20", "2026-12-20"]);
    expect(card.closingDay).toBe(21);
  });

  it("un ajuste quitado no vuelve, aunque el otro agregue uno a la vez", () => {
    const { a, b, unir, tarjeta, ajustar } = dos();
    ajustar(a, 90_000);
    unir();
    const quitado = tarjeta(b).checkpoints![0].id;
    despues();
    b.removeCheckpoint(quitado);
    ajustar(a, 80_000);
    expect(unir().checkpoints!.map((item) => item.debtMinorByCurrency.PEN)).toEqual([80_000]);
    // Tampoco sin nada nuevo del otro lado.
    const ultimo = tarjeta(a).checkpoints![0].id;
    despues();
    a.removeCheckpoint(ultimo);
    expect(unir().checkpoints ?? []).toEqual([]);
  });

  it("el mismo estado en los dos queda una vez, con una sola diferencia", () => {
    const { a, b, visa, unir, estado } = dos();
    const categoria = libro(a).categories.find((c) => c.deletedAt == null && !c.archived)!.id;
    estado(a, "2026-12-20", 60_000, categoria);
    estado(b, "2026-12-20", 60_000, categoria);
    expect(unir().statements).toHaveLength(1);
    expect(libro(a).movements.filter((m) => m.deletedAt == null && m.kind === "expense" && m.cardId === visa)).toHaveLength(1);
    expect(cardDebt(libro(a), visa)).toBe(60_000);
  });

  it("el estado de un mes queda una vez aunque un aparato corrigiera el día de cierre", () => {
    const { a, b, visa, unir, estado } = dos();
    const categoria = libro(a).categories.find((c) => c.deletedAt == null && !c.archived)!.id;
    estado(a, "2026-12-20", 60_000, categoria);
    b.setCardCycle(visa, { closingDay: 21, dueDay: 6 });
    estado(b, "2026-12-21", 70_000, categoria);
    expect(unir().statements!.map((item) => item.closeOn)).toEqual(["2026-12-21"]);
    expect(cardDebt(libro(a), visa)).toBe(70_000);
  });

  it("la deuda inicial corregida conserva su fecha aunque el otro agregue un ajuste después", () => {
    const { a, b, unir, tarjeta, ajustar } = dos();
    despues();
    expect(a.upsertCard({ ...tarjeta(a), openingDebtMinor: 70_000, openingAsOf: "2026-07-01" })).toBeTruthy();
    ajustar(b, 90_000);
    const card = unir();
    expect(card).toMatchObject({ openingDebtMinor: 70_000, openingAsOf: "2026-07-01" });
    expect(card.checkpoints).toHaveLength(1);
  });

  it("un aparato sin actualizar conserva su regla: vale entero lo último que escribió", () => {
    const { a, visa, tarjeta, ajustar } = dos();
    ajustar(a, 90_000);
    despues();
    const viejo: ProfileDocument = { ...libro(a), creditCards: libro(a).creditCards.map((card) => (card.id === visa ? { ...card, name: "Visa Oro", checkpoints: [], updatedAt: Date.now() } : card)) };
    a.mergeRemote(viejo);
    expect(tarjeta(a)).toMatchObject({ name: "Visa Oro" });
    expect(tarjeta(a).checkpoints ?? []).toEqual([]);
  });
});

it("un préstamo conserva el saldo corregido en uno y el nombre cambiado en el otro", () => {
  const { a, b, auto, unir } = dos();
  const prestamo = libro(a).loans!.find((loan) => loan.id === auto)!;
  despues();
  a.upsertLoan({ ...prestamo, openingBalanceMinor: 400_000, openingAsOf: "2026-12-25" });
  despues();
  b.upsertLoan({ ...prestamo, name: "Auto rojo" });
  unir();
  expect(libro(a).loans!.find((loan) => loan.id === auto)!.name).toBe("Auto rojo");
  expect(loanBalance(libro(a), auto)).toBe(400_000);
});

describe("la misma cuenta en dos aparatos", () => {
  const cuenta = (store: FlowStore) => libro(store).accounts.find((item) => item.id === "acc-bank")!;
  const saldo = (store: FlowStore) => accountBalance(libro(store), "acc-bank");
  const armar = () => {
    const { a, b } = dos();
    const abierta = { ...cuenta(a), openingAsOf: "2026-06-01", openingBalanceMinor: 100_000 };
    expect(a.upsertAccount(abierta)).toBe(true);
    const ajustar = (store: FlowStore, date: string, balanceMinor: number) => { despues(); expect(store.retakeFrom({ date, accounts: [{ id: "acc-bank", balanceMinor }] })).toBe(true); };
    const unir = () => {
      const [deA, deB] = [libro(a), libro(b)];
      expect(a.mergeRemote(deB)).toBe(true);
      expect(b.mergeRemote(deA)).toBe(true);
      expect(contenidoCompartido(libro(a))).toBe(contenidoCompartido(libro(b)));
    };
    return { a, b, ajustar, unir };
  };

  it("cerrar una diferencia anterior en uno no pierde el saldo actualizado en el otro", () => {
    const { a, b, ajustar, unir } = armar();
    ajustar(a, "2026-12-10", 90_000);
    unir();
    ajustar(a, "2026-12-25", 40_000);
    despues();
    expect(b.settleUnrecorded(cuenta(b).checkpoints![0].id)).toBe(true);
    unir();
    expect(saldo(a)).toBe(40_000);
    expect(cuenta(a).checkpoints).toHaveLength(2);
    expect(cuenta(a).checkpoints![0].gapSettledAt).toBeDefined();
  });

  it("dos ajustes a la vez dejan una marca mayor que las dos, para que la tome también un aparato sin actualizar", () => {
    const { a, b, ajustar, unir } = armar();
    unir();
    ajustar(a, "2026-12-10", 90_000);
    ajustar(b, "2026-12-25", 40_000);
    const ultima = cuenta(b).updatedAt;
    unir();
    expect(cuenta(a).checkpoints).toHaveLength(2);
    expect(cuenta(a).updatedAt).toBe(ultima + 1);
    unir();
    expect(cuenta(a).updatedAt).toBe(ultima + 1);
  });

  it("un ajuste quitado no vuelve", () => {
    const { a, b, ajustar, unir } = armar();
    ajustar(a, "2026-12-10", 90_000);
    unir();
    despues();
    expect(b.removeCheckpoint(cuenta(b).checkpoints![0].id)).toBe(true);
    ajustar(a, "2026-12-25", 40_000);
    unir();
    expect(cuenta(a).checkpoints!.map((item) => item.date)).toEqual(["2026-12-25"]);
    expect(saldo(b)).toBe(40_000);
  });
});
