/* Comentarios en los gastos de la casa (Gonzalo, 2026-12-12): cada uno deja
 * una nota en un gasto del libro compartido, con su nombre y hora. Sólo quien
 * la escribió la cambia o la borra, y en el libro personal no existen. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { MOVEMENT_COMMENT_MAX } from "../../data/model";
import { emptyDoc, expense } from "../../data/__tests__/helpers";
import { mergeDocuments } from "../../sync/merge";
import { toLocalProfiles, toPeople } from "../../sync/household/people";
import { backfillDocument } from "../../data/migrate";
import { isValidDocumentShape } from "../../data/schema";

const casaConGasto = () => {
  const store = new FlowStore(new MemoryAdapter());
  const mine = store.getSnapshot().registry.activeProfileId;
  store.createProfile("Rocco", "personal");
  const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
  store.createProfile("Casa", "shared", [mine, rocco]);
  const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
  store.switchProfile(casa);
  store.upsertAccount({ name: "Cuenta común", currency: "PEN", holderProfileIds: [mine, rocco] });
  const despensa = store.householdCategories(casa)[0]!;
  store.switchProfile(mine);
  expect(store.addHouseholdAdvance({ sharedProfileId: casa, payerProfileId: mine, amountMinor: 140, date: "2026-09-28", note: "Cena", sharedCategoryId: despensa.id, behavior: "flexible", instrument: { method: "debit", accountId: "acc-bank" } } as never)).toBe(true);
  store.switchProfile(casa);
  const gasto = store.getSnapshot().document.movements.find((m) => m.kind === "expense" && m.deletedAt == null)!;
  const vivos = () => (store.getSnapshot().document.movementComments ?? []).filter((c) => c.deletedAt == null);
  return { store, mine, rocco, casa, gasto, vivos };
};

describe("comentar un gasto de la casa", () => {
  it("guarda el texto limpio, con quien lo escribió", () => {
    const { store, mine, gasto, vivos } = casaConGasto();
    expect(store.addMovementComment(gasto.id, "  Era para la cena del sábado  ")).toBe(true);
    expect(vivos()).toHaveLength(1);
    expect(vivos()[0]).toMatchObject({ movementId: gasto.id, authorProfileId: mine, text: "Era para la cena del sábado" });
  });

  it("no acepta un comentario vacío ni uno demasiado largo", () => {
    const { store, gasto, vivos } = casaConGasto();
    expect(store.addMovementComment(gasto.id, "   ")).toBe(false);
    expect(store.addMovementComment(gasto.id, "a".repeat(MOVEMENT_COMMENT_MAX + 1))).toBe(false);
    expect(vivos()).toHaveLength(0);
  });

  it("no comenta un gasto borrado", () => {
    const { store, vivos } = casaConGasto();
    expect(store.addMovementComment("no-existe", "Hola")).toBe(false);
    expect(vivos()).toHaveLength(0);
  });

  it("en el libro personal no hay comentarios", () => {
    const { store, mine } = casaConGasto();
    store.switchProfile(mine);
    const propio = store.getSnapshot().document.movements.find((m) => m.deletedAt == null)!;
    expect(store.addMovementComment(propio.id, "Nota")).toBe(false);
    expect(store.getSnapshot().document.movementComments ?? []).toHaveLength(0);
  });

  it("quien lo escribió lo cambia y lo borra", () => {
    const { store, gasto, vivos } = casaConGasto();
    store.addMovementComment(gasto.id, "Primera versión");
    const id = vivos()[0]!.id;
    expect(store.editMovementComment(id, "Segunda versión")).toBe(true);
    expect(vivos()[0]).toMatchObject({ text: "Segunda versión" });
    expect(vivos()[0]!.editedAt).toBeTypeOf("number");
    expect(store.editMovementComment(id, "   ")).toBe(false);
    expect(store.removeMovementComment(id)).toBe(true);
    expect(vivos()).toHaveLength(0);
  });

  it("el comentario de otra persona no se cambia ni se borra desde aquí", () => {
    const { store, rocco, gasto, vivos } = casaConGasto();
    const doc = store.getSnapshot().document;
    const ajeno = { id: "cmt-rocco", movementId: gasto.id, authorProfileId: rocco, text: "Lo pagué yo", createdAt: 1, updatedAt: 1 };
    // Llega por el sync: se escribe tal cual en el libro, como haría la fusión.
    (store as unknown as { commit: (d: typeof doc) => boolean }).commit({ ...doc, movementComments: [ajeno] });
    expect(store.editMovementComment("cmt-rocco", "Otro texto")).toBe(false);
    expect(store.removeMovementComment("cmt-rocco")).toBe(false);
    expect(vivos()).toEqual([expect.objectContaining({ id: "cmt-rocco", text: "Lo pagué yo" })]);
  });

  it("un deshacer quita el comentario recién escrito", () => {
    const { store, gasto, vivos } = casaConGasto();
    store.addMovementComment(gasto.id, "Me equivoqué de gasto");
    expect(store.undo()).toBe(true);
    expect(vivos()).toHaveLength(0);
  });
});

describe("los comentarios viajan por el sync", () => {
  const conComentario = (id: string, autor: string, t: number) =>
    ({ id, movementId: "g1", authorProfileId: autor, text: `de ${autor}`, createdAt: t, updatedAt: t });

  it("dos comentarios escritos a la vez en dos aparatos sobreviven los dos", () => {
    const base = { movements: [expense({ id: "g1", amountMinor: 100 })] };
    const aqui = emptyDoc({ ...base, movementComments: [conComentario("c1", "yo", 10)] });
    const alla = emptyDoc({ ...base, movementComments: [conComentario("c2", "otro", 11)] });
    const ids = mergeDocuments(aqui, alla).movementComments.map((c) => c.id).sort();
    expect(ids).toEqual(["c1", "c2"]);
  });

  it("el autor cruza como persona de la casa y vuelve como perfil del otro aparato", () => {
    const doc = emptyDoc({ movements: [expense({ id: "g1", amountMinor: 100 })], movementComments: [conComentario("c1", "yo-local", 1)] });
    const enviado = toPeople(doc, { "yo-local": "persona-gonzalo" });
    expect(enviado.movementComments[0]!.authorProfileId).toBe("persona-gonzalo");
    const recibido = toLocalProfiles(enviado, { "su-perfil": "persona-gonzalo" });
    expect(recibido.movementComments[0]!.authorProfileId).toBe("su-perfil");
  });

  it("un libro guardado antes de los comentarios sigue abriendo y queda con la lista vacía", () => {
    const viejo = emptyDoc() as unknown as Record<string, unknown>;
    delete viejo.movementComments;
    expect(isValidDocumentShape(viejo)).toBe(true);
    expect(backfillDocument(viejo as never, 1).movementComments).toEqual([]);
  });
});
