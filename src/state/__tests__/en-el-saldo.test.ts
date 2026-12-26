/* Un movimiento del mismo día en que se guardó el saldo de la cuenta (T-110):
 * si ese saldo ya lo incluía, no se resta otra vez. Datos inventados. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowStore } from "../store";
import { horasDistintas, marcaDelSaldo, savedAccountFor } from "../savedBalance";
import { MemoryAdapter } from "../../data/repository";
import type { MovementInput } from "../../data/validate";
import { accountBalance, goalReserved, loanBalance, totals } from "../../data/selectors";
import { buildMovementInput, type MovementForm } from "../display";
import { juntaBalance, juntaReading } from "../../data/juntas";

const HOY = "2026-12-25", AYER = "2026-12-24";
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(`${HOY}T14:00:00Z`)); });
afterEach(() => vi.useRealTimers());
const doc = (s: FlowStore) => s.getSnapshot().document;
const saldo = (s: FlowStore) => accountBalance(doc(s), "sueldo", HOY);
const libro = () => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "sueldo", name: "Cuenta sueldo", currency: "PEN", openingBalanceMinor: 300_000, openingAsOf: "2026-06-01" });
  expect(s.upsertJunta({ id: "j", name: "Junta", currency: "PEN", quotaMinor: 20_000, dates: ["2026-12-15", HOY, "2027-01-15"], turnOn: HOY, turnPaid: "aparte", openingAsOf: "2026-12-01" })).toBe(true);
  expect(s.retakeFrom({ accounts: [{ id: "sueldo", balanceMinor: 150_000 }] })).toBe(true);
  vi.setSystemTime(new Date(`${HOY}T17:00:00Z`));
  return s;
};

describe("incluido en el saldo guardado", () => {
  it.each([[HOY, true, 150_000], [HOY, false, 130_000], [AYER, false, 150_000]] as const)("cuota de una junta del %s, incluida %s", (date, inBalance, queda) => {
    const s = libro();
    expect(s.payJunta({ juntaId: "j", due: "2026-12-15", amountMinor: 20_000, date, accountId: "sueldo", inBalance })).toBe(true);
    expect([saldo(s), juntaBalance(doc(s), "j")]).toEqual([queda, 20_000]);
  });

  it.each([[true, 150_000], [false, 209_000]] as const)("el pozo con otro descuento, incluido %s", (inBalance, queda) => {
    const s = libro();
    const categoryId = doc(s).categories.find((one) => !one.deletedAt)!.id;
    expect(s.receiveJuntaPot({ juntaId: "j", accountId: "sueldo", date: HOY, receivedMinor: 59_000, feeMinor: 1_000, categoryId, inBalance })).toBe(true);
    expect([saldo(s), juntaReading(doc(s), "j", HOY)!.potDone]).toEqual([queda, true]);
  });

  it("un préstamo recibido se puede marcar y volver a desmarcar", () => {
    const s = libro();
    const guardar = (inBalance: boolean) => s.upsertLoan({ id: "p", name: "Rocco", currency: "PEN", openingBalanceMinor: 50_000, openingAsOf: HOY, installmentMinor: 0, dueDay: 1 }, { accountId: "sueldo", amountMinor: 50_000, date: HOY, inBalance });
    for (const [marca, queda] of [[true, 150_000], [false, 200_000]] as const) {
      expect(guardar(marca)).toBe(true);
      expect([saldo(s), loanBalance(doc(s), "p", HOY)]).toEqual([queda, 50_000]);
    }
  });

  it("un aporte a un ahorro de otra cuenta se registra aunque el saldo ya no lo cubra", () => {
    const s = libro();
    expect(s.upsertGoal({ id: "g", name: "Viaje", currency: "PEN", funding: "backed", targetAmountMinor: 900_000 })).toBe(true);
    const aporte = { kind: "transfer" as const, amountMinor: 160_000, date: HOY, from: { kind: "account" as const, id: "sueldo" }, to: { kind: "savings" as const, id: "g" }, goalId: "g" };
    expect(s.addMovement(aporte)).toBeFalsy();
    expect(s.addMovement({ ...aporte, inBalance: true })).toBeTruthy();
    expect([saldo(s), goalReserved(doc(s), "g")]).toEqual([150_000, 160_000]);
    expect(s.withdrawSavings("g", 10_000, { accountId: "sueldo", date: HOY, purchase: false, inBalance: true })).toBe(true);
    expect([saldo(s), goalReserved(doc(s), "g")]).toEqual([150_000, 150_000]);
  });

  it("una transferencia entre dos saldos guardados a distinta hora baja solo el que se guardó antes", () => {
    const s = libro(); // «sueldo» se guardó a las 14:00 UTC; «ahorros», a las 17:00.
    s.upsertAccount({ id: "ahorros", name: "Ahorros", currency: "PEN", openingBalanceMinor: 10_000, openingAsOf: "2026-06-01" });
    expect(s.retakeFrom({ accounts: [{ id: "ahorros", balanceMinor: 70_000 }] })).toBe(true);
    vi.setSystemTime(new Date(`${HOY}T18:00:00Z`));
    const horas = horasDistintas(["sueldo", "ahorros"].map((id) => savedAccountFor(doc(s), id, HOY)!.at));
    const mover = (primero: number | undefined) => ({ kind: "transfer" as const, amountMinor: 20_000, date: HOY, from: { kind: "account" as const, id: "sueldo" }, to: { kind: "account" as const, id: "ahorros" }, ...marcaDelSaldo(horas, primero) });
    const saldos = () => [saldo(s), accountBalance(doc(s), "ahorros", HOY)];
    expect(horas).toHaveLength(2);
    expect(s.addMovement(mover(horas[1]))).toBeTruthy();
    expect(saldos()).toEqual([130_000, 70_000]);
    const id = doc(s).movements[0]!.id;
    expect(s.editMovement(id, { ...mover(horas[0]), inBalanceFrom: undefined })).toBe(true);
    expect(saldos()).toEqual([150_000, 70_000]);
    expect(s.editMovement(id, { ...mover(undefined), inBalance: undefined, inBalanceFrom: undefined })).toBe(true);
    expect(saldos()).toEqual([130_000, 90_000]);
  });

  it("solo pregunta con la fecha del saldo, y calla ante lo que ya se contó en él", () => {
    const d = doc(libro());
    expect(savedAccountFor(d, "sueldo", HOY)).toMatchObject({ name: "Cuenta sueldo", sameDay: true });
    expect(savedAccountFor(d, "sueldo", AYER)).toMatchObject({ sameDay: false });
    expect(savedAccountFor(d, "sueldo", "2026-12-26")).toBeUndefined();
    expect(savedAccountFor(d, "sueldo", HOY, new Date(`${HOY}T13:00:00Z`).getTime())).toBeUndefined();
  });

  it("el aporte y la devolución de la casa mueven la cuenta común, no la tuya", () => {
    const s = libro();
    const mia = s.getSnapshot().registry.activeProfileId;
    s.createProfile("Rocco", "personal");
    const rocco = s.getSnapshot().registry.profiles.find((one) => one.name === "Rocco")!.id;
    s.createProfile("Casa", "shared", [mia, rocco]);
    const casa = s.getSnapshot().registry.profiles.find((one) => one.name === "Casa")!.id;
    s.switchProfile(casa);
    s.upsertAccount({ id: "comun", name: "Cuenta común", currency: "PEN", holderProfileIds: [mia, rocco], openingBalanceMinor: 400_000, openingAsOf: "2026-06-01" } as never);
    s.switchProfile(mia);
    const quedan = () => [saldo(s), accountBalance(s.documentOf(casa)!, "comun", HOY)];
    expect(s.addContribution({ amountMinor: 50_000, date: HOY, fromAccountId: "sueldo", toProfileId: casa, inBalance: true })).toBe(true);
    expect(quedan()).toEqual([150_000, 450_000]);
    expect(s.addHouseholdSettlement({ sharedProfileId: casa, memberProfileId: mia, amountMinor: 30_000, date: HOY, target: { kind: "account", id: "sueldo" }, inBalance: true })).toBe(true);
    expect(quedan()).toEqual([150_000, 420_000]);
    expect(s.documentOf(casa)!.movements.some((one) => one.inBalance)).toBe(false);
  });

  it("un gasto común incluido no baja la cuenta y sí cuenta como gasto; corregirlo lo respeta", () => {
    const s = libro();
    const categoryId = doc(s).categories.find((one) => !one.deletedAt)!.id;
    const form = { type: "expense", description: "Taxi", amount: "20", categoryId, behavior: "flexible", date: HOY, paymentMethod: "debit", accountId: "sueldo", cardId: "", recurrence: "none" } as MovementForm;
    const nuevo = buildMovementInput({ ...form, inBalance: true }, doc(s)) as MovementInput;
    expect(s.addMovement(nuevo)).toBeTruthy();
    const id = doc(s).movements[0]!.id;
    expect([saldo(s), totals(doc(s), "2026-12").expenseAccrualMinor]).toEqual([150_000, { PEN: 2_000 }]);
    // Una corrección que no lo pregunta conserva lo dicho; una que lo apaga, lo descuenta.
    expect(s.editMovement(id, buildMovementInput({ ...form, description: "Taxi al centro" }, doc(s), id) as MovementInput)).toBe(true);
    expect(saldo(s)).toBe(150_000);
    expect(s.editMovement(id, buildMovementInput({ ...form, inBalance: false }, doc(s), id) as MovementInput)).toBe(true);
    expect(saldo(s)).toBe(148_000);
  });

  it("un ingreso y una transferencia incluidos no mueven la cuenta ajustada, y sí la otra", () => {
    const s = libro();
    const sourceId = doc(s).incomeSources.find((one) => !one.deletedAt)!.id;
    const form = { type: "income", description: "Venta", amount: "80", categoryId: sourceId, behavior: "flexible", date: HOY, paymentMethod: "debit", accountId: "sueldo", cardId: "", recurrence: "none" } as MovementForm;
    expect(s.addMovement(buildMovementInput({ ...form, inBalance: true }, doc(s)) as MovementInput)).toBe(true);
    expect(saldo(s)).toBe(150_000);
    const id = doc(s).movements[0]!.id;
    expect(s.editMovement(id, buildMovementInput({ ...form, inBalance: false }, doc(s), id) as MovementInput)).toBe(true);
    expect(saldo(s)).toBe(158_000);
    expect(s.undo()).toBe(true);

    s.upsertAccount({ id: "ahorro", name: "Ahorro", currency: "PEN", openingBalanceMinor: 10_000, openingAsOf: "2026-06-01" });
    const mover = { kind: "transfer", amountMinor: 5_000, date: HOY, from: { kind: "account", id: "sueldo" }, to: { kind: "account", id: "ahorro" } } as const;
    expect(s.addMovement({ ...mover, inBalance: true })).toBe(true);
    expect([saldo(s), accountBalance(doc(s), "ahorro", HOY)]).toEqual([150_000, 15_000]);
    const traslado = doc(s).movements[0]!.id;
    expect(s.editMovement(traslado, { ...mover, inBalance: undefined })).toBe(true);
    expect([saldo(s), accountBalance(doc(s), "ahorro", HOY)]).toEqual([145_000, 15_000]);
  });

  it.each([["expense", true, 150_000], ["expense", false, 140_000], ["income", true, 150_000], ["income", false, 160_000]] as const)("un fijo de ese día (%s), incluido %s", (type, inBalance, queda) => {
    const s = libro();
    const base = { id: "fijo", label: "Fijo", type, amountMinor: 10_000, cadence: "monthly", dueDay: 25, startDate: "2026-12-01", accountId: "sueldo" } as const;
    expect(s.upsertRecurringRule((type === "income" ? { ...base, sourceId: doc(s).incomeSources.find((one) => !one.deletedAt)!.id } : { ...base, behavior: "fixed", paymentMethod: "debit", categoryId: doc(s).categories.find((one) => !one.deletedAt)!.id }) as never)).toBe(true);
    expect(s.postRecurrence({ ruleId: "fijo", date: HOY, amountMinor: 10_000, inBalance })).toBe(true);
    expect(saldo(s)).toBe(queda);
  });
});
