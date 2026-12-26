/* Un perfil creado por error se elimina en todos los aparatos, solo si está vacío. */
import { afterEach, expect, it, vi } from "vitest";
import { montarBanco, montarCasa, type Aparato } from "./banco";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const perfiles = (x: Aparato) => x.store.getSnapshot().registry.profiles.map((profile) => profile.name);

async function conPerfilDeMas() {
  const banco = await montarBanco();
  const tel = await banco.aparato("Ana", "ana@ejemplo.pe");
  banco.reloj.avanzar();
  let demas = "";
  await banco.en(tel, () => { demas = tel.store.createProfile("Prueba", "personal")!.id; });
  await banco.sincronizar(tel);
  const pc = await banco.otroAparatoDe(tel);
  await banco.sincronizar(pc);
  expect(banco.leer(pc, () => perfiles(pc))).toContain("Prueba");
  return { banco, tel, pc, demas };
}

it("se elimina aquí, en el otro aparato y en uno nuevo, y no vuelve", async () => {
  const { banco, tel, pc, demas } = await conPerfilDeMas();
  // En la PC está abierto: pasa al perfil principal.
  await banco.en(pc, () => { pc.store.switchProfile(demas); });
  await banco.en(tel, () => { expect(tel.store.removeBlankProfile(demas)).toBe(true); });
  expect(banco.leer(tel, () => tel.store.getSnapshot().registry.activeProfileId)).toBe(tel.yo);
  await banco.sincronizar(tel, pc, tel, pc);
  for (const x of [tel, pc]) expect(banco.leer(x, () => perfiles(x))).toEqual(["Ana"]);
  expect(banco.leer(pc, () => pc.store.getSnapshot().document.profileId)).toBe(tel.yo);
  const nuevo = await banco.otroAparatoDe(tel);
  await banco.sincronizar(nuevo);
  expect(banco.leer(nuevo, () => perfiles(nuevo))).toEqual(["Ana"]);
});

it("si en otro aparato ya tenía algo registrado, se conserva con sus datos", async () => {
  const { banco, tel, pc, demas } = await conPerfilDeMas();
  await banco.en(pc, () => {
    pc.store.switchProfile(demas);
    expect(pc.store.upsertAccount({ name: "Caja", currency: "PEN", kind: "cash", openingBalanceMinor: 5_000 } as never)).toBe(true);
  });
  await banco.en(tel, () => { expect(tel.store.removeBlankProfile(demas)).toBe(true); });
  await banco.sincronizar(tel, pc, tel, pc);
  for (const x of [tel, pc]) {
    expect(banco.leer(x, () => perfiles(x))).toContain("Prueba");
    expect(banco.leer(x, () => x.store.documentOf(demas)!.accounts.some((account) => account.name === "Caja"))).toBe(true);
  }
});

it("no se ofrece con registros, ni para el perfil principal o los de una casa", async () => {
  const banco = await montarBanco();
  const { g, a, casa } = await montarCasa(banco, { lugar: true });
  await banco.en(g, () => {
    for (const { id } of g.store.getSnapshot().registry.profiles) expect(g.store.canRemoveProfile(id)).toBe(false);
    expect(g.store.removeBlankProfile(casa)).toBe(false);
    const otro = g.store.createProfile("Negocio", "personal")!.id;
    expect(g.store.canRemoveProfile(otro)).toBe(true);
    const { accounts, categories } = g.store.getSnapshot().document;
    expect(g.store.addMovement({ kind: "expense", amountMinor: 1_000, date: "2026-12-05", paymentMethod: "debit", accountId: accounts[0]!.id, categoryId: categories[0]!.id, behavior: "flexible" })).toBe(true);
    expect(g.store.canRemoveProfile(otro)).toBe(false);
  });
  expect(a.yo).toBeTruthy();
});
