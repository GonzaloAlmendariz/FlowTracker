/* X1 · Un acto de la casa escribe DOS libros como una sola transacción: el
 * ajeno primero, el activo al final, y si el activo falla se devuelve el
 * ajeno. La devolución se guardaba con la marca VIEJA, así que otra pestaña
 * que ya había leído la pierna nueva ignoraba el aviso («no es más nuevo») y
 * se quedaba con un medio acto; su siguiente escritura lo volvía permanente. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter, type StorageAdapter } from "../../data/repository";
import { profileKey } from "../../data/model";

const espera = () => new Promise((r) => setTimeout(r, 3));

const discoQueFalla = () => {
  const memoria = new MemoryAdapter();
  let fallarClave: string | null = null;
  const adapter: StorageAdapter = {
    read: (key) => memoria.read(key),
    write: (key, value) => {
      if (key === fallarClave) { fallarClave = null; return { ok: false, quota: true }; }
      return memoria.write(key, value);
    },
    remove: (key) => memoria.remove(key),
    keys: () => memoria.keys()
  };
  return { adapter, fallarLaProxima: (key: string) => { fallarClave = key; } };
};

describe("un acto de dos libros es todo o nada, también para otra pestaña", () => {
  it("si el libro propio no se guarda, la pestaña con la casa abierta no se queda con la pierna huérfana", async () => {
    const { adapter, fallarLaProxima } = discoQueFalla();
    const a = new FlowStore(adapter);
    const mine = a.getSnapshot().registry.activeProfileId;
    a.createProfile("Renzo", "personal");
    const renzo = a.getSnapshot().registry.profiles.find((p) => p.name === "Renzo")!.id;
    a.createProfile("Casa", "shared", [mine, renzo]);
    const casa = a.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
    a.switchProfile(mine);

    const b = new FlowStore(adapter);
    b.switchProfile(casa);
    await espera();
    const vivos = (store: FlowStore) => store.getSnapshot().document.movements.filter((m) => m.deletedAt == null).length;
    const antes = vivos(b);

    fallarLaProxima(profileKey(mine));
    const cat = a.householdCategories(casa)[0].id;
    expect(a.addHouseholdAdvance({ sharedProfileId: casa, payerProfileId: mine, amountMinor: 12_000, date: "2026-09-10", sharedCategoryId: cat, behavior: "flexible", instrument: { method: "debit", accountId: "acc-bank" } } as never)).toBe(false);
    await espera();

    expect(vivos(b)).toBe(antes);
    // Y lo siguiente que escribe esa pestaña no resucita el medio acto.
    const comun = b.getSnapshot().document.accounts[0]?.id;
    if (comun) {
      b.upsertAccount({ ...b.getSnapshot().document.accounts[0], name: "Renombrada" });
      await espera();
    }
    const disco = new FlowStore(adapter).documentOf(casa)!;
    expect(disco.movements.filter((m) => m.deletedAt == null)).toHaveLength(antes);
  });
});
