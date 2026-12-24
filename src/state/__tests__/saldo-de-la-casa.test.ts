/* El saldo con que cierra un ciclo de la casa y sus tres destinos (CAS-70).
 * Ciclo desde el 25, depósito el 30. El del 25-dic es 2027-01. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { houseCycle, houseFund, nextDeposits } from "../../data/houseCycle";
import { houseSaldo } from "../../data/houseSaldo";
import { accountBalance, householdCommonAccountId } from "../../data/selectors";
import { parseBackup } from "../../data/schema";

const hoy = (fecha: string) => vi.setSystemTime(new Date(`${fecha}T17:00:00Z`));
beforeEach(() => { vi.useFakeTimers(); hoy("2026-12-26"); });
afterEach(() => { vi.useRealTimers(); });
const [ENE, FEB, MAR] = ["2027-01", "2027-02", "2027-03"];

/* El presupuesto es S/ 2,000 y se reparte 60 y 40. */
const armar = () => {
  const store = new FlowStore(new MemoryAdapter());
  const ana = store.getSnapshot().registry.activeProfileId;
  store.createProfile("Rocco", "personal");
  const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
  store.createProfile("Casa", "shared", [ana, rocco]);
  const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
  const members = [ana, rocco];
  const cuentas: Record<string, string> = {};
  for (const id of members) {
    store.switchProfile(id);
    store.upsertAccount({ name: "Sueldo", currency: "PEN", openingBalanceMinor: 900_000, openingAsOf: "2026-11-01" } as never);
    cuentas[id] = store.getSnapshot().document.accounts.find((a) => a.name === "Sueldo")!.id;
  }
  store.switchProfile(casa);
  store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: members, openingBalanceMinor: 40_000, openingAsOf: "2026-11-01" } as never);
  const comun = store.getSnapshot().document.accounts.find((a) => a.name === "Cuenta común")!.id;
  store.setPreference("startDayOfMonth", 25);
  const categoryId = store.householdCategories(casa)[0]!.id;
  store.upsertRecurringRule({ id: "mercado", label: "Mercado", type: "expense", amountMinor: 200_000, categoryId, startDate: "2026-10-04" } as never);
  store.setHouseholdAgreement(ana, { sharePercent: 60, contributionDay: 30 });
  store.setHouseholdAgreement(rocco, { sharePercent: 40, contributionDay: 30 });
  const doc = () => store.documentOf(casa)!;
  const depositar = (quien: string, amountMinor: number, date: string) => {
    expect(store.recordHouseholdContribution({ fromProfileId: quien, amountMinor, date })).toBe(true);
  };
  const gastar = (amountMinor: number, date: string) => expect(store.addMovement({ kind: "expense", amountMinor, date, categoryId, behavior: "flexible", paymentMethod: "debit", accountId: comun, paidBy: ana } as never)).toBe(true);
  const saldo = () => houseSaldo(doc(), members);
  const previstos = () => nextDeposits(doc(), members).map((entry) => entry.amountMinor);
  return { store, casa, members, sueldo: cuentas[ana]!, ana, rocco, comun, doc, depositar, gastar, saldo, previstos };
};
/** Enero cierra con S/ 260: S/ 2,000 depositados y S/ 1,740 gastados. */
const enero = () => {
  const todo = armar();
  hoy("2026-12-30");
  todo.depositar(todo.ana, 120_000, "2026-12-30");
  todo.depositar(todo.rocco, 80_000, "2026-12-30");
  hoy("2027-01-10");
  todo.gastar(174_000, "2027-01-10");
  hoy("2027-01-26");
  return todo;
};

describe("el saldo de un ciclo cerrado", () => {
  it("es lo que ese ciclo dejó, sin lo que ya había en la cuenta", () => {
    const { saldo, comun, doc } = enero();
    expect(accountBalance(doc(), comun)).toBe(66_000);
    expect(saldo()).toMatchObject({ cycle: ENE, amountMinor: 26_000, destino: "conservar", discountCycle: FEB, locked: false });
    expect(saldo()!.parts.map((part) => part.amountMinor)).toEqual([15_600, 10_400]);
  });

  it("no se anuncia si es menor a S/ 50 ni antes de cerrar enero", () => {
    const todo = enero();
    hoy("2027-01-24");
    expect(todo.saldo()).toBeUndefined();
    todo.gastar(21_100, "2027-01-20");
    hoy("2027-01-26");
    expect(todo.saldo()).toBeUndefined();
  });

  it("descuenta un pago pendiente y un gasto sin registrar", () => {
    const todo = enero();
    todo.store.upsertRecurringRule({ id: "luz", label: "Luz", type: "expense", amountMinor: 8_000, dueDay: 20, categoryId: todo.store.householdCategories(todo.casa)[0]!.id, startDate: "2027-01-01" } as never);
    expect(todo.saldo()!.amountMinor).toBe(18_000);
    // Una partida suelta sin fecha no es un pago pendiente.
    todo.store.setPlanLine({ cycle: ENE, label: "Limpieza", plannedMinor: 15_000, included: true });
    expect(todo.saldo()!.amountMinor).toBe(18_000);
    todo.store.retakeFrom({ date: "2027-01-22", accounts: [{ id: todo.comun, balanceMinor: 60_000 }] });
    expect(todo.saldo()!.amountMinor).toBe(12_000);
  });

  it("un depósito adelantado del ciclo siguiente no es saldo de éste", () => {
    const todo = enero();
    hoy("2027-01-23");
    todo.depositar(todo.ana, 120_000, "2027-01-23");
    expect(todo.doc().movements.some((m) => m.kind === "transfer" && m.houseCycle === FEB)).toBe(true);
    hoy("2027-01-26");
    // Ya hay un depósito de febrero: el descuento sería en los de marzo.
    expect(todo.saldo()).toMatchObject({ amountMinor: 26_000, discountCycle: MAR });
  });
});

describe("sus destinos", () => {
  it("conservar no guarda nada y los depósitos no cambian", () => {
    const { store, doc, previstos } = enero();
    const antes = JSON.stringify(doc());
    expect(store.setHouseSaldo("conservar")).toBe(true);
    expect(JSON.stringify(doc())).toBe(antes);
    expect(previstos()).toEqual([120_000, 80_000]);
  });

  it("descontar baja los próximos depósitos según la parte de cada persona, una sola vez", () => {
    const todo = enero();
    expect(todo.store.setHouseSaldo("descontar")).toBe(true);
    expect(todo.previstos()).toEqual([104_400, 69_600]);
    expect(houseFund(todo.doc(), todo.members)).toBe(40_000);
    expect(parseBackup({ schema: "flowtracker.local-backup", schemaVersion: 3, data: todo.doc() }).ok).toBe(true);
    hoy("2027-01-30");
    todo.depositar(todo.ana, 104_400, "2027-01-30");
    todo.depositar(todo.rocco, 69_600, "2027-01-30");
    const febrero = houseCycle(todo.doc(), FEB, todo.members, "2027-01-30").members;
    expect(febrero.map((row) => [row.toDepositMinor, row.overMinor, row.carryOutMinor])).toEqual([[0, 0, 0], [0, 0, 0]]);
    expect(todo.saldo()).toMatchObject({ destino: "descontar", locked: true });
    expect(todo.store.setHouseSaldo("conservar")).toBe(false);
    expect(todo.previstos()).toEqual([120_000, 80_000]);
    // Febrero gasta S/ 1,900: deja S/ 100, no S/ 160 menos por el descuento.
    hoy("2027-02-10");
    todo.gastar(190_000, "2027-02-10");
    hoy("2027-02-26");
    expect(todo.saldo()).toMatchObject({ cycle: FEB, amountMinor: 10_000 });
  });

  it("si alguien ya depositó, el descuento va en el ciclo siguiente y no cuenta como saldo libre", () => {
    const todo = enero();
    todo.depositar(todo.ana, 120_000, "2027-01-26");
    todo.store.setHouseSaldo("descontar");
    expect(todo.saldo()).toMatchObject({ discountCycle: MAR, locked: false });
    expect(houseCycle(todo.doc(), FEB, todo.members).members.map((row) => row.toDepositMinor)).toEqual([0, 80_000]);
    expect(houseCycle(todo.doc(), MAR, todo.members).members.map((row) => row.toDepositMinor)).toEqual([104_400, 69_600]);
    expect(houseFund(todo.doc(), todo.members)).toBe(40_000);
  });

  it("pasar a Ahorro es una transferencia dentro de la casa y se puede cambiar", () => {
    const todo = enero();
    expect(todo.store.setHouseSaldo("ahorro")).toBe(true);
    const ahorro = todo.doc().accounts.find((account) => account.liquidity === "ahorro")!;
    expect(householdCommonAccountId(todo.doc(), todo.members)).toBe(todo.comun);
    expect([accountBalance(todo.doc(), todo.comun), accountBalance(todo.doc(), ahorro.id)]).toEqual([40_000, 26_000]);
    expect(todo.saldo()).toMatchObject({ amountMinor: 26_000, destino: "ahorro" });
    expect(todo.previstos()).toEqual([120_000, 80_000]);
    expect(houseCycle(todo.doc(), FEB, todo.members).spentMinor).toBe(0);

    todo.store.setHouseSaldo("descontar");
    expect([accountBalance(todo.doc(), todo.comun), accountBalance(todo.doc(), ahorro.id)]).toEqual([66_000, 0]);
    expect(todo.previstos()).toEqual([104_400, 69_600]);
    todo.store.setHouseSaldo("ahorro");
    expect(todo.previstos()).toEqual([120_000, 80_000]);
    expect(todo.doc().accounts.filter((account) => account.liquidity === "ahorro")).toHaveLength(1);
    todo.store.undo();
    expect(todo.saldo()!.destino).toBe("descontar");
  });

  it("pasar a Ahorro no le resta al saldo del ciclo en que se hizo", () => {
    const todo = enero();
    todo.store.setHouseSaldo("ahorro");
    hoy("2027-01-30");
    todo.depositar(todo.ana, 120_000, "2027-01-30");
    todo.depositar(todo.rocco, 80_000, "2027-01-30");
    hoy("2027-02-10");
    todo.gastar(190_000, "2027-02-10");
    hoy("2027-02-26");
    expect(todo.saldo()).toMatchObject({ cycle: FEB, amountMinor: 10_000 });
  });

  it("una compra propia sigue bajando el depósito y el descuento no pasa de lo que falta", () => {
    const todo = enero();
    todo.store.setHouseSaldo("descontar");
    const caja = (amountMinor: number) => expect(todo.store.addHouseholdAdvance({ sharedProfileId: todo.casa, payerProfileId: todo.ana, amountMinor, date: "2027-01-26", sharedCategoryId: todo.store.householdCategories(todo.casa)[0]!.id,
      behavior: "flexible", instrument: { method: "debit", accountId: todo.sueldo } })).toBe(true);
    caja(100_000);
    expect(houseCycle(todo.doc(), FEB, todo.members).members[0]).toMatchObject({ saldoMinor: 15_600, toDepositMinor: 4_400, carryOutMinor: 0 });
    caja(10_000);
    expect(houseCycle(todo.doc(), FEB, todo.members).members[0]).toMatchObject({ saldoMinor: 10_000, toDepositMinor: 0, carryOutMinor: 0, overMinor: 0 });
  });
});
