/* Lo mismo hecho en dos aparatos sin conexión, o sobre algo ya eliminado: el dinero cuenta una vez. */
import { afterEach, expect, it, vi } from "vitest";
import { montarBanco, montarCasa, vivos, type Aparato } from "./banco";
import { accountBalance, goalReserved } from "../../../data/selectors";
import { MemoryAdapter } from "../../../data/repository";
import { FlowStore } from "../../../state/store";
import type { ExpenseMovement, Movement } from "../../../data/model";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const DIA = "2026-12-05";
const montar = async () => {
  const banco = await montarBanco();
  const { g: ana, a: rocco, casa } = await montarCasa(banco);
  for (const x of [ana, rocco]) await banco.en(x, () => {
    x.store.switchProfile(x.yo);
    x.store.upsertAccount({ id: `sueldo-${x.nombre}`, name: "Sueldo", currency: "PEN", kind: "bank", openingBalanceMinor: 500_000, openingAsOf: "2026-11-01" });
    x.store.upsertAccount({ id: `ahorros-${x.nombre}`, name: "Ahorros", currency: "PEN", kind: "bank", openingBalanceMinor: 300_000, openingAsOf: "2026-11-01" });
  });
  const pc = await banco.otroAparatoDe(ana);
  await banco.en(pc, () => { pc.store.switchProfile(ana.yo); });
  await banco.sincronizar(ana, rocco, pc, ana, pc);
  const libro = (x: Aparato, id = x.yo) => banco.leer(x, () => x.store.documentOf(id)!);
  const sueldo = (x: Aparato) => accountBalance(libro(x), `sueldo-${x.nombre}`);
  const gasto = (x: Aparato, amountMinor: number, note: string) => banco.en(x, () => {
    expect(x.store.addMovement({ kind: "expense", amountMinor, date: DIA, note, paymentMethod: "debit", accountId: `sueldo-${x.nombre}`, categoryId: vivos(libro(x).categories)[0]!.id, behavior: "flexible" })).toBe(true);
  });
  const llamado = (x: Aparato, note: string): Movement => libro(x).movements.find((m) => m.note === note)!;
  const juntar = async () => { for (let i = 0; i < 3; i += 1) await banco.sincronizar(ana, pc, rocco); };
  return { banco, ana, rocco, pc, casa, libro, sueldo, gasto, llamado, juntar };
};

it("archivar la misma cuenta en los dos pasa su saldo una vez", async () => {
  const { banco, ana, pc, libro, sueldo, juntar } = await montar();
  for (const x of [ana, pc]) { banco.reloj.avanzar(); await banco.en(x, () => { x.sinSenal = true; expect(x.store.removeAccount("ahorros-Gonzalo", { transferTo: "sueldo-Gonzalo" })).toBe(true); x.sinSenal = false; }); }
  await juntar();
  for (const x of [ana, pc]) {
    expect(sueldo(x)).toBe(800_000);
    expect(accountBalance(libro(x), "ahorros-Gonzalo")).toBe(0);
  }
});

it("pasar un gasto a la casa en los dos y deshacerlo en uno lo saca de los dos libros", async () => {
  const { banco, ana, pc, casa, libro, gasto, llamado, juntar } = await montar();
  await gasto(ana, 5_000, "Cena");
  await juntar();
  const { id } = llamado(ana, "Cena");
  for (const x of [ana, pc]) x.sinSenal = true;
  for (const x of [ana, pc]) {
    banco.reloj.avanzar();
    await banco.en(x, () => { expect(x.store.moveExpenseToHousehold(id, { sharedProfileId: casa, sharedCategoryId: vivos(libro(x, casa).categories)[0]!.id })).toBe(true); });
  }
  banco.reloj.avanzar();
  await banco.en(pc, () => { expect(pc.store.undo()).toBe(true); });
  for (const x of [ana, pc]) x.sinSenal = false;
  await juntar();
  for (const x of [ana, pc]) {
    expect(vivos(libro(x).movements).map((m) => [m.kind, m.amountMinor])).toEqual([["expense", 5_000]]);
    expect(vivos(libro(x, casa).movements)).toEqual([]);
  }
});

const conDevolucion = async () => {
  const todo = await montar();
  const { banco, ana, rocco, casa, libro, gasto, llamado, juntar } = todo;
  await gasto(rocco, 9_000, "Cena");
  await banco.en(rocco, () => { expect(rocco.store.registerRefund(llamado(rocco, "Cena").id, { accountId: "sueldo-Ale", amountMinor: 4_000, date: DIA, refundBy: "Gonzalo", noticeTo: ana.yo })).toBe(true); });
  await juntar();
  const aviso = () => vivos(libro(ana, casa).refundNotices)[0]!;
  const aceptar = (x: Aparato) => banco.en(x, () => { expect(x.store.answerRefundNotice(aviso().id, { accept: true, accountId: "sueldo-Gonzalo", categoryId: vivos(libro(x).categories)[0]!.id })).toBe(true); });
  return { ...todo, aviso, aceptar };
};

it("aceptar la misma devolución en los dos la descuenta una vez", async () => {
  const { banco, ana, pc, sueldo, aceptar, juntar } = await conDevolucion();
  for (const x of [ana, pc]) x.sinSenal = true;
  for (const x of [ana, pc]) { banco.reloj.avanzar(); await aceptar(x); }
  for (const x of [ana, pc]) x.sinSenal = false;
  await juntar();
  for (const x of [ana, pc]) expect(sueldo(x)).toBe(496_000);
});

it("aceptar otra vez una devolución que se corrigió deja el monto nuevo", async () => {
  const { banco, ana, rocco, libro, sueldo, aviso, aceptar, juntar } = await conDevolucion();
  for (const x of [ana, rocco]) x.sinSenal = true;
  await aceptar(ana);
  banco.reloj.avanzar();
  await banco.en(rocco, () => {
    const devolucion = vivos(libro(rocco).movements).find((m) => m.kind === "expense" && m.refundOf)!;
    expect(rocco.store.editMovement(devolucion.id, { ...devolucion, amountMinor: 2_500 })).toBe(true);
  });
  for (const x of [ana, rocco]) x.sinSenal = false;
  await juntar();
  if (!aviso().answer) await aceptar(ana);
  expect(sueldo(ana)).toBe(500_000 - aviso().amountMinor);
});

it("un movimiento eliminado no se corrige", async () => {
  const { banco, ana, gasto, llamado } = await montar();
  await gasto(ana, 5_000, "Cena");
  const cena = llamado(ana, "Cena");
  await banco.en(ana, () => {
    expect(ana.store.removeMovement(cena.id)).toBe(true);
    expect(ana.store.editMovement(cena.id, { ...cena, amountMinor: 6_000 })).toBe(false);
    expect(ana.store.getSnapshot().notice?.message).toMatch(/ya se eliminó/);
  });
});

it("quitar un aporte del que ya se retiró no deja el ahorro en negativo", async () => {
  const { banco, ana, libro } = await montar();
  await banco.en(ana, () => {
    ana.store.upsertGoal({ id: "fondo", name: "Fondo", currency: "PEN", funding: "backed", targetAmountMinor: 300_000 });
    expect(ana.store.addMovement({ kind: "transfer", amountMinor: 10_000, date: DIA, note: "Aporte", from: { kind: "account", id: "sueldo-Gonzalo" }, to: { kind: "savings", id: "fondo" }, goalId: "fondo" })).toBe(true);
    expect(ana.store.withdrawSavings("fondo", 8_000, { accountId: "sueldo-Gonzalo", date: DIA, purchase: false })).toBe(true);
    const aporte = libro(ana).movements.find((m) => m.note === "Aporte")!;
    expect(ana.store.removeMovement(aporte.id)).toBe(false);
    expect(ana.store.removeMovements([aporte.id])).toBeNull();
    expect(ana.store.editMovement(aporte.id, { ...aporte, amountMinor: 1_000 })).toBe(false);
  });
  expect(goalReserved(libro(ana), "fondo")).toBe(2_000);
});

it("eliminar varios no deja sin gasto a un reembolso con aviso", async () => {
  const { banco, rocco, libro, llamado } = await conDevolucion();
  const cena = llamado(rocco, "Cena");
  const devolucion = vivos(libro(rocco).movements).find((m) => m.kind === "expense" && m.refundOf === cena.id)!;
  await banco.en(rocco, () => { expect(rocco.store.removeMovements([cena.id, devolucion.id])).toBeNull(); });
  expect(vivos(libro(rocco).movements)).toHaveLength(2);
});

it("un gasto fijo de la casa sin cuenta llega a la otra persona", async () => {
  const { banco, ana, rocco, casa, libro, juntar } = await montar();
  await banco.en(ana, () => {
    ana.store.switchProfile(casa);
    expect(ana.store.upsertRecurringRule({ label: "Alquiler", type: "expense", amountMinor: 200_000, cadence: "monthly", dueDay: 28, startDate: "2026-12-01", paymentMethod: "debit", categoryId: vivos(libro(ana, casa).categories)[0]!.id })).toBe(true);
  });
  await juntar();
  expect(vivos(libro(rocco, casa).recurringRules).map((r) => r.label)).toEqual(["Alquiler"]);
  await banco.en(rocco, () => { rocco.store.switchProfile(casa); expect(rocco.store.postRecurrence({ ruleId: vivos(libro(rocco, casa).recurringRules)[0]!.id, date: "2026-12-28" })).toBe(false); });
});

it("un gasto que pasa a la casa conserva su alta y anota cuándo entró", async () => {
  const { banco, ana, casa, libro, gasto, llamado } = await montar();
  await gasto(ana, 5_000, "Cena");
  const { id, createdAt } = llamado(ana, "Cena");
  banco.reloj.avanzar();
  await banco.en(ana, () => { expect(ana.store.moveExpenseToHousehold(id, { sharedProfileId: casa, sharedCategoryId: vivos(libro(ana, casa).categories)[0]!.id })).toBe(true); });
  const enLaCasa = vivos(libro(ana, casa).movements).find((m) => m.kind === "expense") as ExpenseMovement;
  expect(enLaCasa.createdAt).toBe(createdAt);
  expect(enLaCasa.inHouseSince).toBeGreaterThan(createdAt);
});

/* Lo que llegó de otro aparato no está en la foto de «Deshacer»: el libro quedaba
   inválido hasta la siguiente sincronización, y su respaldo no se podía restaurar. */
const seRestaura = (x: Aparato, banco: Awaited<ReturnType<typeof montar>>["banco"]) =>
  Boolean(new FlowStore(new MemoryAdapter()).restoreFile(JSON.parse(JSON.stringify(banco.leer(x, () => x.store.exportEverything())))));

it("deshacer un cambio de categoría se lleva el reembolso que registró el otro aparato", async () => {
  const { banco, ana, pc, libro, gasto, llamado, juntar } = await montar();
  await gasto(ana, 10_000, "Cena");
  await juntar();
  const { id } = llamado(ana, "Cena");
  await banco.en(ana, () => { expect(ana.store.recategorizeMovements([id], vivos(libro(ana).categories)[3]!.id)).toBeTruthy(); });
  banco.reloj.avanzar();
  await banco.en(pc, () => { expect(pc.store.registerRefund(id, { accountId: "sueldo-Gonzalo", amountMinor: 1_000, date: DIA })).toBe(true); });
  await juntar();
  await banco.en(ana, () => { expect(ana.store.undo()).toBe(true); });
  const [de, ...otras] = vivos(libro(ana).movements).map((m) => m.kind === "expense" && m.categoryId);
  expect(otras).toEqual([de]);
  expect(seRestaura(ana, banco)).toBe(true);
});

it("deshacer un aporte que el otro aparato ya retiró deja el ahorro en cero", async () => {
  const { banco, ana, pc, libro, juntar } = await montar();
  await banco.en(ana, () => { expect(ana.store.upsertGoal({ id: "viaje", name: "Viaje", currency: "PEN", funding: "earmark", targetAmountMinor: 200_000, backingAccountId: "ahorros-Gonzalo" })).toBe(true); });
  banco.reloj.avanzar();
  await banco.en(ana, () => { expect(ana.store.allocateSavings("viaje", 10_000, DIA)).toBe(true); });
  await juntar();
  await banco.en(pc, () => { expect(pc.store.withdrawSavings("viaje", 8_000, { accountId: "ahorros-Gonzalo", date: DIA, purchase: false })).toBe(true); });
  await juntar();
  await banco.en(ana, () => { expect(ana.store.undo()).toBe(true); });
  expect(goalReserved(libro(ana), "viaje")).toBe(0);
  expect(seRestaura(ana, banco)).toBe(true);
});
