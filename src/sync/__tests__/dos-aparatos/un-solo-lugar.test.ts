/* Un gasto que se fusiona o pasa a la casa en un aparato, y se cambia a la vez en otro,
 * cuenta una sola vez, sin importar cuál lo hizo primero. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { montarBanco, montarCasa, vivos, type Aparato } from "./banco";
import { accountBalance } from "../../../data/selectors";
import { validateDocumentIntegrity } from "../../../data/validate";
import type { FlowStore } from "../../../state/store";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const DIA = "2026-12-05";
type Acto = (s: FlowStore, ids: string[], casa: string, categoria: string) => unknown;
const pasaALaCasa = (cual: number): Acto => (s, ids, casa, categoria) => s.moveExpenseToHousehold(ids[cual]!, { sharedProfileId: casa, sharedCategoryId: categoria });
const fusiona = (...cuales: number[]): Acto => (s, ids) => s.mergeMovements(cuales.map((n) => ids[n]!));
const reembolsa = (cual: number): Acto => (s, ids) => s.registerRefund(ids[cual]!, { accountId: "sueldo", amountMinor: 1_000, date: DIA });

/* Tres gastos de S/ 100, S/ 200 y S/ 400, que siempre suman S/ 700. */
const casos: { nombre: string; uno: Acto; otro: Acto; personal: number[]; casa: number[]; devuelto: number }[] = [
  { nombre: "pasa a la casa y reembolso", uno: pasaALaCasa(0), otro: reembolsa(0), personal: [100, 200, 400], casa: [], devuelto: 10 },
  { nombre: "pasa a la casa en los dos", uno: pasaALaCasa(0), otro: pasaALaCasa(0), personal: [200, 400], casa: [100], devuelto: 0 },
  { nombre: "fusión y reembolso", uno: fusiona(0, 1), otro: reembolsa(0), personal: [300, 400], casa: [], devuelto: 10 },
  { nombre: "la misma fusión en los dos", uno: fusiona(0, 1), otro: fusiona(0, 1), personal: [300, 400], casa: [], devuelto: 0 },
  { nombre: "dos fusiones con un gasto en común", uno: fusiona(0, 1, 2), otro: fusiona(1, 2), personal: [700], casa: [], devuelto: 0 },
  { nombre: "fusión y pasa a la casa", uno: fusiona(0, 1), otro: pasaALaCasa(0), personal: [200, 400], casa: [100], devuelto: 0 }
];

const preparar = async () => {
  const banco = await montarBanco();
  const { g: telefono, casa } = await montarCasa(banco);
  const libro = (x: Aparato, id = telefono.yo) => banco.leer(x, () => x.store.documentOf(id)!);
  await banco.en(telefono, () => {
    const s = telefono.store;
    s.switchProfile(telefono.yo);
    s.upsertAccount({ id: "sueldo", name: "Sueldo", currency: "PEN", kind: "bank", openingBalanceMinor: 1_000_000, openingAsOf: "2026-11-01" });
    [10_000, 20_000, 40_000].forEach((amountMinor, i) => {
      banco.reloj.avanzar();
      expect(s.addMovement({ kind: "expense", amountMinor, date: DIA, paymentMethod: "debit", accountId: "sueldo", categoryId: vivos(libro(telefono).categories)[i]!.id, behavior: "flexible", note: `Gasto ${i}` })).toBe(true);
    });
  });
  await banco.sincronizar(telefono);
  const pc = await banco.otroAparatoDe(telefono);
  await banco.en(pc, () => { pc.store.switchProfile(telefono.yo); });
  await banco.sincronizar(pc, telefono);
  const ids = [10_000, 20_000, 40_000].map((monto) => vivos(libro(telefono).movements).find((m) => m.amountMinor === monto)!.id);
  const categoria = vivos(libro(telefono, casa).categories)[0]!.id;
  const hacer = async (x: Aparato, acto: Acto) => { banco.reloj.avanzar(); expect(await banco.en(x, () => Boolean(acto(x.store, ids, casa, categoria)))).toBe(true); };
  const juntar = async () => { for (const x of [telefono, pc]) x.sinSenal = false; for (let i = 0; i < 3; i += 1) await banco.sincronizar(telefono, pc); };
  const gastos = (x: Aparato, id?: string) => vivos(libro(x, id).movements).flatMap((m) => (m.kind === "expense" && !m.refundOf ? [m.amountMinor / 100] : [])).sort((a, b) => a - b);
  return { banco, telefono, pc, casa, libro, hacer, juntar, gastos };
};

describe.each(casos)("$nombre", ({ uno, otro, personal, casa: enLaCasa, devuelto }) => {
  it.each([["primero el teléfono", false], ["primero la PC", true]])("%s: cuenta una vez", async (_orden, alReves) => {
    const { telefono, pc, casa, libro, hacer, juntar, gastos } = await preparar();
    for (const x of [telefono, pc]) x.sinSenal = true;
    const actos: [Aparato, Acto][] = [[telefono, uno], [pc, otro]];
    for (const [x, acto] of alReves ? actos.reverse() : actos) await hacer(x, acto);
    await juntar();
    for (const x of [telefono, pc]) {
      expect(gastos(x)).toEqual(personal);
      expect(gastos(x, casa)).toEqual(enLaCasa);
      expect(accountBalance(libro(x), "sueldo")).toBe(1_000_000 - 70_000 + devuelto * 100);
      for (const id of [telefono.yo, casa]) expect(validateDocumentIntegrity(libro(x, id)).errors).toEqual([]);
    }
  });
});

it("una fusión que pasó a la casa vuelve si uno de sus gastos se reembolsó en otro aparato", async () => {
  const { telefono, pc, casa, libro, hacer, juntar, gastos } = await preparar();
  for (const x of [telefono, pc]) x.sinSenal = true;
  await hacer(telefono, fusiona(0, 1));
  await hacer(telefono, (s, _ids, id, categoria) => s.moveExpenseToHousehold(vivos(libro(telefono).movements).find((m) => m.insteadOf)!.id, { sharedProfileId: id, sharedCategoryId: categoria }));
  await hacer(pc, reembolsa(0));
  await juntar();
  for (const x of [telefono, pc]) {
    expect([gastos(x), gastos(x, casa)]).toEqual([[300, 400], []]);
    expect(accountBalance(libro(x), "sueldo")).toBe(931_000);
  }
});

it("deshacer la fusión después de juntarlos deja el reembolso en su gasto", async () => {
  const { banco, telefono, pc, libro, hacer, juntar, gastos } = await preparar();
  for (const x of [telefono, pc]) x.sinSenal = true;
  await hacer(telefono, fusiona(0, 1));
  await hacer(pc, reembolsa(0));
  await juntar();
  await banco.en(telefono, () => { expect(telefono.store.undo()).toBe(true); });
  await juntar();
  for (const x of [telefono, pc]) {
    expect(gastos(x)).toEqual([100, 200, 400]);
    expect(accountBalance(libro(x), "sueldo")).toBe(931_000);
  }
});
