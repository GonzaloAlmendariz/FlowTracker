/* Restaurar un perfil tiene que resistir la sincronización.
 *
 * Con cuenta, lo restaurado con sus fechas viejas perdía contra lo que ya
 * estaba en la nube: la app decía «Respaldo restaurado» y al sincronizar los
 * movimientos volvían a desaparecer. Datos inventados. */
import { describe, expect, it } from "vitest";
import { mergeDocuments } from "../../sync/merge";
import { MemoryAdapter } from "../../data/repository";
import { FlowStore } from "../store";

const vivos = (s: { movements: Array<{ id: string; deletedAt?: number }> }) => s.movements.filter((m) => m.deletedAt == null).map((m) => m.id).sort();

describe("restaurar el perfil abierto", () => {
  it("lo borrado vuelve y lo posterior se va, también después de fundir con la nube", async () => {
    const store = new FlowStore(new MemoryAdapter());
    store.loadDemoData();
    const respaldo = structuredClone(store.getSnapshot().document);
    await new Promise((r) => setTimeout(r, 3));
    expect(store.removeMovements(respaldo.movements.slice(0, 5).map((m) => m.id))).toBeTruthy();
    const d = store.getSnapshot().document;
    expect(store.addMovement({ kind: "expense", amountMinor: 900, date: "2026-12-01", paymentMethod: "debit", accountId: d.accounts[0].id, categoryId: d.categories[0].id, behavior: "flexible" })).toBe(true);
    const nube = structuredClone(store.getSnapshot().document);
    await new Promise((r) => setTimeout(r, 3));

    expect(store.restoreActive(respaldo)).toBe(true);
    expect(vivos(store.getSnapshot().document)).toEqual(vivos(respaldo));
    expect(vivos(mergeDocuments(store.getSnapshot().document, nube))).toEqual(vivos(respaldo));
    expect(vivos(mergeDocuments(nube, store.getSnapshot().document))).toEqual(vivos(respaldo));
  });

  it("no pone un perfil encima de otro", () => {
    const store = new FlowStore(new MemoryAdapter());
    store.loadDemoData();
    const uno = structuredClone(store.getSnapshot().document);
    const otro = store.createProfile("Otro", "personal");
    expect(otro).toBeTruthy();
    const abierto = store.getSnapshot().document.profileId;
    const ajeno = abierto === uno.profileId ? structuredClone(store.documentOf(store.getSnapshot().registry.profiles.find((p) => p.id !== abierto)!.id)!) : uno;
    const antes = JSON.stringify(store.getSnapshot().document);
    expect(store.restoreActive(ajeno)).toBe(false);
    expect(store.getSnapshot().notice?.message).toMatch(/^Ese respaldo es de "/);
    expect(JSON.stringify(store.getSnapshot().document)).toBe(antes);
  });
});
