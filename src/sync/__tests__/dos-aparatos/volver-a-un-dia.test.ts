/* Volver a un día anterior y «Deshacer» con la casa de por medio (R-44): un aporte
 * o un gasto de la casa está en los dos libros o en ninguno. Datos inventados. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { accountBalance } from "../../../data/selectors";
import { MemoryAdapter } from "../../../data/repository";
import { FlowStore } from "../../../state/store";
import { alinearConLaCasa } from "../../household/alinear";
import { montarBanco, montarCasa, vivos } from "./banco";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const HOY = "2026-12-05";

async function montar() {
  const banco = await montarBanco();
  const { g, a, casa, documento, abrir } = await montarCasa(banco);
  await abrir(g, g.yo);
  await banco.en(g, () => {
    expect(g.store.upsertAccount({ id: "sueldo", name: "Sueldo", currency: "PEN", kind: "bank", openingBalanceMinor: 100_000, openingAsOf: "2026-11-01" })).toBe(true);
    expect(g.store.addMovement({ kind: "expense", amountMinor: 1_000, date: HOY, paymentMethod: "debit", accountId: "sueldo", categoryId: vivos(documento(g, g.yo).categories)[0]!.id, behavior: "flexible", note: "Cine" })).toBe(true);
  });
  await banco.sincronizar(g, a, g);
  const juntar = async () => { banco.reloj.avanzar(); await banco.sincronizar(g, a, g); };
  const saldo = () => accountBalance(documento(g, g.yo), "sueldo");
  const deLaCasa = () => vivos(documento(a).movements).map((m) => m.amountMinor).sort();
  const copia = (id = g.yo) => structuredClone(documento(g, id));
  const aporta = (amountMinor: number) => banco.en(g, () => { expect(g.store.addContribution({ amountMinor, date: HOY, fromAccountId: "sueldo", fromProfileId: g.yo, toProfileId: casa })).toBe(true); });
  const vuelve = (doc: ReturnType<typeof copia>) => banco.en(g, () => { expect(g.store.restoreActive(doc), g.store.getSnapshot().notice?.message).toBe(true); });
  return { banco, g, a, casa, documento, abrir, juntar, saldo, deLaCasa, copia, aporta, vuelve };
}

describe("volver a un día anterior", () => {
  it("en el libro personal, el aporte que la casa cuenta se conserva y se dice", async () => {
    const m = await montar();
    const antes = m.copia();
    m.banco.reloj.avanzar();
    await m.aporta(30_000);
    await m.juntar();
    expect(m.banco.leer(m.g, () => m.g.store.afterRestoring(antes)).conservados.map((q) => q.amountMinor)).toEqual([30_000]);
    await m.vuelve(antes);
    expect(m.saldo()).toBe(69_000);
    await m.juntar();
    expect(m.saldo()).toBe(69_000);
    expect(m.deLaCasa()).toEqual([30_000]);
  });

  it("la otra persona restaura la casa después de que eliminaste el aporte: vuelve en los dos libros", async () => {
    const m = await montar();
    await m.aporta(30_000);
    await m.juntar();
    const [mio] = vivos(m.documento(m.g, m.g.yo).movements).filter((q) => q.linkId), [suyo] = vivos(m.documento(m.g).movements).filter((q) => q.linkId === mio!.linkId);
    const personal = { ...m.documento(m.g, m.g.yo), movements: [{ ...mio!, deletedAt: mio!.updatedAt + 10, updatedAt: mio!.updatedAt + 10, fieldUpdatedAt: { "*": mio!.updatedAt, deletedAt: mio!.updatedAt + 10 } }] };
    // Un registro repuesto entero lleva una sola marca, la de todo.
    const casa = (t: number) => ({ ...m.documento(m.g), movements: [{ ...suyo!, updatedAt: t, fieldUpdatedAt: { "*": t } }] });
    expect(vivos(alinearConLaCasa(personal, casa(mio!.updatedAt + 20)).document.movements)).toHaveLength(1);
    expect(vivos(alinearConLaCasa(personal, casa(mio!.updatedAt + 5)).document.movements)).toHaveLength(0);
  });

  it("restaurar todo conserva el monto que la otra persona ya corrigió en la casa", async () => {
    const m = await montar();
    await m.banco.en(m.g, () => { expect(m.g.store.addHouseholdAdvance({
      sharedProfileId: m.casa, payerProfileId: m.g.yo, amountMinor: 30_000, date: HOY, note: "Gas", behavior: "flexible",
      sharedCategoryId: vivos(m.documento(m.g).categories)[0]!.id, instrument: { method: "debit", accountId: "sueldo" }
    })).toBeTruthy(); });
    await m.juntar();
    const respaldo = structuredClone(m.banco.leer(m.g, () => m.g.store.exportEverything()));
    const mio = () => vivos(m.documento(m.g, m.g.yo).movements).find((q) => q.linkId)!;
    m.banco.reloj.avanzar();
    await m.abrir(m.a, m.casa);
    await m.banco.en(m.a, () => { const enCasa = vivos(m.documento(m.a).movements).find((q) => q.kind === "expense")!; expect(m.a.store.editHouseholdAdvance({ movementId: enCasa.id, amountMinor: 25_000, date: HOY, note: "Gas" })).toBe(true); });
    m.banco.reloj.avanzar();
    m.g.sinSenal = true;
    await m.banco.en(m.g, () => { expect(m.g.store.editMovement(mio().id, { ...mio(), note: "diciembre" } as never)).toBe(true); });
    m.banco.reloj.avanzar();
    await m.banco.en(m.g, () => { expect(m.g.store.restoreEverything(respaldo)).toBe(true); });
    m.g.sinSenal = false;
    await m.juntar();
    await m.juntar();
    expect(m.deLaCasa()).toEqual([25_000, 25_000]);
    expect(mio().amountMinor).toBe(25_000);
    expect(m.saldo()).toBe(74_000);
  });

  it("lo que la casa ya eliminó no vuelve a restar", async () => {
    const m = await montar();
    await m.aporta(30_000);
    await m.juntar();
    const antes = m.copia();
    m.banco.reloj.avanzar();
    await m.banco.en(m.g, () => { m.g.store.removeMovement(vivos(m.documento(m.g, m.g.yo).movements).find((q) => q.linkId)!.id); });
    await m.juntar();
    await m.vuelve(antes);
    await m.juntar();
    expect(m.saldo()).toBe(99_000);
    expect(m.deLaCasa()).toEqual([]);
  });

  it("un gasto que después pasó a la casa no cuenta en los dos libros", async () => {
    const m = await montar();
    const antes = m.copia();
    m.banco.reloj.avanzar();
    const cine = vivos(antes.movements).find((q) => q.note === "Cine")!.id;
    await m.banco.en(m.g, () => { expect(m.g.store.moveExpenseToHousehold(cine, { sharedProfileId: m.casa, sharedCategoryId: vivos(m.documento(m.g).categories)[0]!.id })).toBe(true); });
    await m.juntar();
    await m.vuelve(antes);
    await m.juntar();
    expect(m.saldo()).toBe(99_000);
    expect(m.deLaCasa()).toEqual([1_000, 1_000]);
  });

  it("conserva la cuenta creada después si un aporte salió de ella", async () => {
    const m = await montar();
    const antes = m.copia();
    m.banco.reloj.avanzar();
    await m.banco.en(m.g, () => {
      m.g.store.upsertAccount({ id: "nueva", name: "Nueva", currency: "PEN", kind: "bank", openingBalanceMinor: 50_000, openingAsOf: "2026-11-01" });
      expect(m.g.store.addContribution({ amountMinor: 20_000, date: HOY, fromAccountId: "nueva", toProfileId: m.casa })).toBe(true);
    });
    await m.vuelve(antes);
    await m.juntar();
    expect(accountBalance(m.documento(m.g, m.g.yo), "nueva")).toBe(30_000);
  });

  it("desde la casa, el libro personal la sigue", async () => {
    const m = await montar();
    const antes = m.copia(m.casa);
    m.banco.reloj.avanzar();
    await m.aporta(30_000);
    await m.juntar();
    await m.abrir(m.g, m.casa);
    await m.vuelve(antes);
    await m.juntar();
    expect(m.saldo()).toBe(99_000);
    expect(m.deLaCasa()).toEqual([]);
  });
});

it("un respaldo con las dos mitades distintas se restaura cuadrado", async () => {
  const m = await montar();
  await m.aporta(30_000);
  await m.juntar();
  const antes = m.copia(m.casa);
  const sinAporte = { ...antes, movements: antes.movements.map((q) => ({ ...q, deletedAt: Date.now() + 1, updatedAt: Date.now() + 1 })) };
  const archivo = structuredClone(m.banco.leer(m.g, () => m.g.store.exportEverything()));
  archivo.profiles[m.casa] = sinAporte;
  const vacio = new FlowStore(new MemoryAdapter());
  expect(vacio.restoreFile(archivo)).not.toBeNull();
  expect(accountBalance(vacio.documentOf(m.g.yo)!, "sueldo")).toBe(99_000);
});

it("«Deshacer» en la casa no devuelve a la cuenta un aporte que la casa ya no tiene", async () => {
  const m = await montar();
  await m.aporta(5_000);
  await m.juntar();
  const antes = m.copia(m.casa);
  m.banco.reloj.avanzar();
  await m.aporta(30_000);
  await m.juntar();
  await m.abrir(m.g, m.casa);
  await m.vuelve(antes);
  m.banco.reloj.avanzar();
  // La foto de este acto guarda el libro personal antes de seguir a la casa.
  await m.banco.en(m.g, () => { expect(m.g.store.removeMovement(vivos(m.documento(m.g).movements)[0]!.id)).toBe(true); });
  await m.juntar();
  await m.banco.en(m.g, () => { expect(m.g.store.undo()).toBe(true); });
  await m.juntar();
  expect(m.saldo()).toBe(94_000);
  expect(m.deLaCasa()).toEqual([5_000]);
});
