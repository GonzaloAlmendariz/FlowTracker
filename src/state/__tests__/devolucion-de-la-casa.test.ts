/* Pasar dinero de la cuenta de la casa a la propia para pagar la tarjeta con la
 * que se compró algo de la casa (Gonzalo, 2026-12-23). La devolución de una
 * compra restaba de la cuota pendiente y dejaba el descuento en el depósito. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { houseCycle, houseReturnables } from "../../data/houseCycle";
import { householdCashBoxId, householdPositions, accountBalance } from "../../data/selectors";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-23T17:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

const COMPRA = 15_000;
const armar = () => {
  const store = new FlowStore(new MemoryAdapter());
  const mine = store.getSnapshot().registry.activeProfileId;
  store.createProfile("Rocco", "personal");
  const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
  store.createProfile("Casa", "shared", [mine, rocco]);
  const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
  const members = [mine, rocco];
  store.switchProfile(casa);
  store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: members, openingBalanceMinor: 60_000, openingAsOf: "2026-11-01" } as never);
  store.setPreference("startDayOfMonth", 25);
  store.upsertRecurringRule({ label: "Alquiler", type: "expense", amountMinor: 200_000, cadence: "monthly", dueDay: 4, categoryId: store.householdCategories(casa)[0].id, accountId: store.getSnapshot().document.accounts.find((a) => a.name === "Cuenta común")!.id, paymentMethod: "debit", behavior: "fixed", startDate: "2026-10-04" } as never);
  for (const id of members) store.setHouseholdAgreement(id, { contributionDay: 30 });
  store.switchProfile(mine);
  store.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 900_000, closingDay: 4, dueDay: 1, openingDebtMinor: 0, openingAsOf: "2026-09-01" } as never);
  const visa = store.getSnapshot().document.creditCards.find((card) => card.name === "Visa")!.id;
  const cat = store.householdCategories(casa)[0].id;
  const comprar = (note: string, amountMinor: number, date: string, extra = {}) => {
    expect(store.addHouseholdAdvance({ sharedProfileId: casa, payerProfileId: mine, amountMinor, date, note, sharedCategoryId: cat, behavior: "flexible", instrument: { method: "debit", accountId: "acc-bank" }, ...extra } as never)).toBe(true);
  };
  const enero = () => houseCycle(store.documentOf(casa)!, "2027-01", members).members[0];
  const diciembre = () => houseCycle(store.documentOf(casa)!, "2026-12", members).members[0];
  const devolver = (amountMinor: number, returnOf?: string, date = "2026-12-23") =>
    expect(store.addHouseholdSettlement({ sharedProfileId: casa, memberProfileId: mine, amountMinor, date, target: { kind: "account", id: "acc-bank" }, returnOf })).toBe(true);
  const cama = { split: { mode: "even" }, instrument: { method: "credit", cardId: visa, cardCurrency: "PEN" }, installments: { count: 5, startMonth: "2026-11" } };
  return { store, cama, mine, casa, members, comprar, enero, diciembre, devolver };
};

describe("devolver una compra de la casa", () => {
  it("quita el descuento del depósito y no toca la cuota pendiente", () => {
    const { store, cama, comprar, enero, diciembre, devolver, mine } = armar();
    comprar("Cama", 200_000, "2026-10-17", cama);
    const antes = { deposito: enero().toDepositMinor, cama: enero().owedBackPendingMinor };
    expect(antes.cama).toBeGreaterThan(0);

    comprar("Mercado", COMPRA, "2026-12-22");
    expect(enero().toDepositMinor).toBe(antes.deposito - COMPRA);
    expect(diciembre().nextCreditMinor).toBe(COMPRA);

    const gasto = store.houseTransfer(mine)!.returns.find((item) => item.label === "Mercado")!;
    expect(gasto).toMatchObject({ amountMinor: COMPRA, accountId: "acc-bank" });
    devolver(COMPRA, gasto.linkId);

    expect({ deposito: enero().toDepositMinor, cama: enero().owedBackPendingMinor }).toEqual(antes);
    expect(diciembre().nextCreditMinor).toBe(0);
    expect(store.houseTransfer(mine)!.returns.some((item) => item.label === "Mercado")).toBe(false);
  });

  it("una devolución en partes deja por devolver el resto", () => {
    const { store, comprar, devolver, enero, mine } = armar();
    const antes = enero().toDepositMinor;
    comprar("Mercado", COMPRA, "2026-12-22");
    const gasto = store.houseTransfer(mine)!.returns[0];
    devolver(5_000, gasto.linkId);
    expect(store.houseTransfer(mine)!.returns).toMatchObject([{ linkId: gasto.linkId, amountMinor: COMPRA - 5_000 }]);
    expect(enero().toDepositMinor).toBe(antes - COMPRA + 5_000);
  });

  it("sin gasto asociado cubre primero la cuota, como las ya registradas", () => {
    const { cama, comprar, devolver, enero } = armar();
    comprar("Cama", 200_000, "2026-10-17", cama);
    const antes = enero().owedBackPendingMinor;
    devolver(5_000);
    expect(enero().owedBackPendingMinor).toBe(antes - 5_000);
  });

  it("con «Otro concepto», las compras que cubre dejan de ofrecerse", () => {
    const { store, comprar, devolver, mine } = armar();
    const ofrecidas = () => store.houseTransfer(mine)!.returns.map((item) => [item.label, item.amountMinor]);
    comprar("Mercado", 12_000, "2026-12-20");
    comprar("Farmacia", 5_000, "2026-12-21");
    comprar("Ferretería", 6_000, "2026-12-22");
    devolver(18_000);
    expect(ofrecidas()).toEqual([["Farmacia", 5_000]]);
    devolver(2_000);
    expect(ofrecidas()).toEqual([["Farmacia", 3_000]]);
    expect(store.undo()).toBe(true);
    expect(store.undo()).toBe(true);
    expect(ofrecidas()).toHaveLength(3);
  });

  it("lo que cubrió la cuota no cubre además una compra, ni una devolución anterior a la compra", () => {
    const { store, cama, comprar, devolver, mine } = armar();
    comprar("Cama", 200_000, "2026-10-17", cama);
    const total = () => store.houseTransfer(mine)!.returns.reduce((sum, item) => sum + item.amountMinor, 0);
    comprar("Mercado", COMPRA, "2026-12-22");
    const antes = total();
    devolver(5_000);
    expect(total()).toBe(antes - 5_000);
    devolver(5_000, undefined, "2026-12-01");
    expect(store.houseTransfer(mine)!.returns.find((item) => item.label === "Mercado")!.amountMinor).toBe(COMPRA);
  });

  it("una compra ya descontada de un depósito no se ofrece", () => {
    const { store, casa, comprar, mine, members } = armar();
    comprar("Mercado", COMPRA, "2026-12-22");
    expect(houseReturnables(store.documentOf(casa)!, mine, members, "2026-12-30")).toHaveLength(1);
    expect(houseReturnables(store.documentOf(casa)!, mine, members, "2026-12-31")).toHaveLength(0);
  });

  it("un aporte parcial antes del día no la da por descontada; el depósito completo sí", () => {
    const { store, casa, comprar, enero, mine, members } = armar();
    comprar("Mercado", COMPRA, "2026-12-22");
    vi.setSystemTime(new Date("2026-12-26T17:00:00Z"));
    const comun = store.houseTransfer(mine)!.account.id;
    const aportar = (amountMinor: number) => expect(store.addContribution({ amountMinor, date: "2026-12-26", fromAccountId: "acc-bank", toProfileId: casa, toAccountId: comun, note: "Aporte" })).toBe(true);
    const ofrecidas = () => houseReturnables(store.documentOf(casa)!, mine, members);
    aportar(10_000);
    expect(ofrecidas()).toMatchObject([{ kind: "compra", amountMinor: COMPRA }]);
    aportar(enero().toDepositMinor);
    expect(ofrecidas()).toHaveLength(0);
  });

  it("distingue la compra de la cuota aunque tengan el mismo monto", () => {
    const { store, cama, comprar, enero, mine } = armar();
    comprar("Cama", 200_000, "2026-10-17", cama);
    const pendiente = store.houseTransfer(mine)!.returns[0].amountMinor;
    comprar("Mercado", pendiente, "2026-12-22");
    expect(enero().owedBackPendingMinor).toBeGreaterThan(0);
    expect(store.houseTransfer(mine)!.returns).toMatchObject([{ kind: "compra", amountMinor: pendiente }, { kind: "cuota", amountMinor: pendiente }]);
  });

  it("la suma de posiciones sigue siendo cuenta común más caja, y deshacer repone los dos libros", () => {
    const { store, casa, comprar, devolver, mine, members } = armar();
    comprar("Mercado", COMPRA, "2026-12-22");
    const cuadra = () => {
      const h = store.documentOf(casa)!;
      const comun = store.houseTransfer(mine)!.account.id;
      const abierto = h.accounts.find((a) => a.id === comun)!.openingBalanceMinor;
      expect(householdPositions(h, members).reduce((sum, row) => sum + row.positionMinor, 0)).toBe(accountBalance(h, comun) - abierto);
      expect(accountBalance(h, householdCashBoxId(h)!)).toBe(0);
    };
    cuadra();
    const saldo = accountBalance(store.documentOf(mine)!, "acc-bank");
    const gasto = store.houseTransfer(mine)!.returns[0];
    devolver(COMPRA, gasto.linkId);
    cuadra();
    expect(accountBalance(store.documentOf(mine)!, "acc-bank")).toBe(saldo + COMPRA);
    expect(store.undo()).toBe(true);
    expect(accountBalance(store.documentOf(mine)!, "acc-bank")).toBe(saldo);
    expect(store.houseTransfer(mine)!.returns).toHaveLength(1);
  });

  it("la compra ya devuelta no se borra ni baja de lo devuelto, en los dos libros", () => {
    const { store, casa, mine, comprar, enero } = armar();
    const antes = enero().toDepositMinor;
    comprar("Mercado", COMPRA, "2026-12-22", { returnedTo: "acc-bank" });
    expect(enero().toDepositMinor).toBe(antes);
    for (const libro of [mine, casa]) {
      store.switchProfile(libro);
      const compra = store.getSnapshot().document.movements.find((m) => m.linkId && m.note === "Mercado")!;
      expect(store.removeMovement(compra.id)).toBe(false);
      expect(store.getSnapshot().notice?.message).toMatch(/^Elimina primero su devolución: "Devolución de Mercado", del 22/);
      expect(store.editHouseholdAdvance({ movementId: compra.id, amountMinor: COMPRA - 1, date: compra.date })).toBe(false);
      expect(store.getSnapshot().notice?.message).toMatch(/^La casa ya devolvió S\/\s150\.00 de este gasto/);
      expect(store.editHouseholdAdvance({ movementId: compra.id, amountMinor: COMPRA, date: compra.date, note: "Mercado" })).toBe(true);
    }
    const devolucion = store.getSnapshot().document.movements.find((m) => m.kind === "transfer" && m.returnOf)!;
    expect(store.removeMovement(devolucion.id)).toBe(true);
    expect(store.removeMovement(store.getSnapshot().document.movements.find((m) => m.kind === "expense" && m.note === "Mercado")!.id)).toBe(true);
    expect(enero().toDepositMinor).toBe(antes);
  });

  it("una compra en cuotas sí se borra: es su única forma de corregirla", () => {
    const { store, cama, casa, comprar, devolver, mine } = armar();
    comprar("Cama", 200_000, "2026-10-17", cama);
    devolver(20_000, store.houseTransfer(mine)!.returns[0]!.linkId);
    store.switchProfile(casa);
    expect(store.removeMovement(store.getSnapshot().document.movements.find((m) => m.note === "Cama")!.id)).toBe(true);
  });
});
