/* ⌘Z reponía una FOTO del documento: su marca vieja y sin lápidas. La sync
 * funde por registro y por fecha, así que lo deshecho se revertía en la
 * siguiente corrida: un gasto deshecho volvía desde la nube (no tenía lápida)
 * y una edición deshecha perdía contra la versión remota, más nueva (E2).
 * Ahora deshacer escribe el cambio INVERSO con marcas nuevas. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { mergeDocuments } from "../../sync/merge";

const gasto = { kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_500 } as const;
const vivos = <T extends { deletedAt?: number }>(doc: { movements: T[] }) => doc.movements.filter((m) => m.deletedAt == null);
const espera = () => new Promise((r) => setTimeout(r, 3));

describe("lo deshecho no vuelve con la sincronización", () => {
  it("un alta deshecha no resucita desde la nube", async () => {
    const s = new FlowStore(new MemoryAdapter());
    s.addMovement(gasto);
    const enLaNube = s.getSnapshot().document; // la sync ya lo subió
    await espera();
    expect(s.undo()).toBe(true);

    const fundido = mergeDocuments(s.getSnapshot().document, enLaNube);
    expect(vivos(fundido)).toHaveLength(0);
  });

  it("una edición deshecha no pierde contra la versión que ya subió", async () => {
    const s = new FlowStore(new MemoryAdapter());
    s.addMovement({ ...gasto, note: "antes" });
    const id = s.getSnapshot().document.movements[0].id;
    await espera();
    s.editMovement(id, { ...gasto, note: "después" } as never);
    const enLaNube = s.getSnapshot().document;
    await espera();
    expect(s.undo()).toBe(true);

    const fundido = mergeDocuments(s.getSnapshot().document, enLaNube);
    expect(vivos(fundido)[0].note).toBe("antes");
  });

  it("un borrado deshecho no vuelve a borrarse", async () => {
    const s = new FlowStore(new MemoryAdapter());
    s.addMovement(gasto);
    const id = s.getSnapshot().document.movements[0].id;
    await espera();
    s.removeMovement(id);
    const enLaNube = s.getSnapshot().document;
    await espera();
    expect(s.undo()).toBe(true);

    const fundido = mergeDocuments(s.getSnapshot().document, enLaNube);
    expect(vivos(fundido)).toHaveLength(1);
  });
});

describe("un respaldo restaurado no se «des-restaura» con la nube", () => {
  it("lo creado después del respaldo no vuelve al fundir con la nube", async () => {
    const s = new FlowStore(new MemoryAdapter());
    s.addMovement(gasto);
    const respaldo = s.exportEverything();
    await espera();
    s.addMovement({ ...gasto, amountMinor: 9_999 });
    const enLaNube = s.getSnapshot().document;
    await espera();

    expect(s.restoreEverything(respaldo)).toBe(true);

    const fundido = mergeDocuments(s.getSnapshot().document, enLaNube);
    expect(vivos(fundido).map((m) => m.amountMinor)).toEqual([1_500]);
  });
});
