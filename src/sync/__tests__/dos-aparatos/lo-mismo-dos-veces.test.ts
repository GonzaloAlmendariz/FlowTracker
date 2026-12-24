/* La misma persona hace lo mismo en dos aparatos sin conexión: el dinero cuenta una vez. */
import { afterEach, expect, it, vi } from "vitest";
import { montarBanco, montarCasa, vivos, type Aparato } from "./banco";
import { accountBalance, householdCashBoxId, householdPositions } from "../../../data/selectors";
import type { ExpenseMovement, ProfileDocument } from "../../../data/model";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const gastos = (doc: ProfileDocument) => vivos(doc.movements).filter((m): m is ExpenseMovement => m.kind === "expense");
const saldo = (doc: ProfileDocument) => accountBalance(doc, doc.accounts[0].id);
const anotar = (x: Aparato, amountMinor: number, note: string) => {
  const doc = x.store.documentOf(x.yo)!;
  expect(x.store.addMovement({ kind: "expense", amountMinor, date: "2026-12-05", note, paymentMethod: "debit", accountId: doc.accounts[0].id, categoryId: vivos(doc.categories)[0].id, behavior: "flexible" })).toBe(true);
};
const montar = async () => {
  const banco = await montarBanco();
  const { g, a, casa } = await montarCasa(banco);
  await banco.en(g, () => { g.store.switchProfile(g.yo); });
  const pc = await banco.otroAparatoDe(g);
  await banco.en(pc, () => { pc.store.switchProfile(g.yo); });
  const libro = (x: Aparato, id = g.yo) => banco.leer(x, () => x.store.documentOf(id)!);
  return { banco, g, a, pc, casa, libro };
};

it("fusionar los mismos gastos en los dos deja un solo gasto", async () => {
  const { banco, g, pc, libro } = await montar();
  await banco.en(g, () => { anotar(g, 1_000, "Pasaje"); banco.reloj.avanzar(); anotar(g, 2_000, "Pasaje"); });
  await banco.sincronizar(g, pc);
  const ids = gastos(libro(pc)).map((m) => m.id);
  const antes = saldo(libro(g));
  await banco.en(g, () => { expect(g.store.mergeMovements(ids)).toBeTruthy(); });
  banco.reloj.avanzar();
  await banco.en(pc, () => { expect(pc.store.mergeMovements([...ids].reverse())).toBeTruthy(); });
  await banco.sincronizar(g, pc, g, pc);
  for (const x of [g, pc]) {
    expect(gastos(libro(x)).map((m) => m.amountMinor)).toEqual([3_000]);
    expect(saldo(libro(x))).toBe(antes);
  }
});

it("fusionar, deshacer y fusionar otra vez conserva el gasto al sincronizar", async () => {
  const { banco, g, pc, libro } = await montar();
  await banco.en(g, () => { anotar(g, 1_000, "Pasaje"); banco.reloj.avanzar(); anotar(g, 2_000, "Pasaje"); });
  const ids = gastos(libro(g)).map((m) => m.id);
  await banco.en(g, () => { expect(g.store.mergeMovements(ids)).toBeTruthy(); });
  await banco.sincronizar(g, pc);
  banco.reloj.avanzar();
  await banco.en(g, () => { expect(g.store.undo()).toBe(true); });
  await banco.sincronizar(g, pc);
  expect(gastos(libro(pc))).toHaveLength(2);
  banco.reloj.avanzar();
  await banco.en(g, () => { expect(g.store.mergeMovements(ids)).toBeTruthy(); });
  await banco.sincronizar(g, pc, g, pc);
  for (const x of [g, pc]) expect(gastos(libro(x)).map((m) => m.amountMinor)).toEqual([3_000]);
});

it("pasar el mismo gasto a la casa desde los dos lo suma una vez, también para la otra persona", async () => {
  const { banco, g, a, pc, casa, libro } = await montar();
  await banco.en(g, () => { anotar(g, 2_000, "Mercado"); });
  await banco.sincronizar(g, pc);
  const [gasto] = gastos(libro(pc));
  const antes = saldo(libro(g));
  for (const x of [g, pc]) {
    banco.reloj.avanzar();
    await banco.en(x, () => {
      const sharedCategoryId = vivos(x.store.documentOf(casa)!.categories)[0].id;
      expect(x.store.moveExpenseToHousehold(gasto.id, { sharedProfileId: casa, sharedCategoryId })).toBe(true);
    });
  }
  await banco.sincronizar(g, pc, a, g, pc, a);
  for (const x of [g, pc, a]) {
    const doc = libro(x, casa);
    expect(gastos(doc).map((m) => m.amountMinor)).toEqual([2_000]);
    expect(accountBalance(doc, householdCashBoxId(doc)!)).toBe(0);
    expect(householdPositions(doc, [g.yo, a.yo]).map((p) => p.advancedMinor)).toEqual([2_000, 0]);
  }
  for (const x of [g, pc]) expect(saldo(libro(x))).toBe(antes);
});
