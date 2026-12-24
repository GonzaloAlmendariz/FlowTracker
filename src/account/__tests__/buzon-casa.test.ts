/* Un gasto del buzón anotado en la casa o a medias (REG-02). */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../controller", () => ({
  account: { hasSession: () => true, captures: async () => [], discardCapture: async () => {}, subscribe: () => () => {}, getSnapshot: () => ({ phase: "ready" }) }
}));
vi.mock("../../state/useStore", async () => {
  const { FlowStore } = await import("../../state/store");
  const { MemoryAdapter } = await import("../../data/repository");
  return { store: new FlowStore(new MemoryAdapter()) };
});

import { buzon, ESPERA_PARA_LIMPIAR_MS } from "../buzon";
import { store } from "../../state/useStore";
import type { CapturaDelAtajo } from "../../data/captures";
import type { Movement } from "../../data/model";

const doc = () => store.getSnapshot().document;
const vivos = (movements: readonly Movement[], captura: string) => movements.filter((m) => m.deletedAt == null && m.id.includes(`atajo-${captura}`));
const captura = (id: string, over: Partial<CapturaDelAtajo> = {}): CapturaDelAtajo => ({ id, receivedAt: Date.now(), monto: "64.01", moneda: "PEN", comercio: "Plaza Vea", ...over });

const mine = doc().profileId;
store.createProfile("Rocco", "personal");
const rocco = store.getSnapshot().registry.profiles.find((p) => p.name === "Rocco")!.id;
store.createProfile("Casa", "shared", [mine, rocco]);
const casa = store.getSnapshot().registry.profiles.find((p) => p.name === "Casa")!.id;
store.switchProfile(mine);
const pagoKey = `acc:${doc().accounts.find((a) => a.liquidity !== "caja" && a.currency === "PEN")!.id}`;
const enLaCasa = { pagoKey, categoryId: store.householdCategories(casa)[0]!.id, tipo: "casa" as const, casaId: casa };

describe("anotar en la casa un gasto del buzón", () => {
  beforeEach(() => { expect(doc().profileId).toBe(mine); });

  it("escribe los dos libros con identificadores que salen del aviso", async () => {
    const c = captura("c1");
    expect(await buzon.anotar(doc(), c, enLaCasa)).toBeNull();
    expect(vivos(doc().movements, "c1")).toMatchObject([{ id: "atajo-c1", kind: "transfer", amountMinor: 6401, forHousehold: { profileId: casa } }]);
    expect(vivos(store.documentOf(casa)!.movements, "c1").map((m) => m.id).sort()).toEqual(["casa-atajo-c1", "casa-atajo-c1-aporte"]);
    expect(buzon.revisar([doc()], [c]).ocultos.has("c1")).toBe(true);
    // Otro toque, u otro aparato con el libro al día: no se repite.
    expect(await buzon.anotar(doc(), c, enLaCasa)).toBeNull();
    expect(vivos(store.documentOf(casa)!.movements, "c1")).toHaveLength(2);
  });

  it("«Deshacer» lo quita de los dos libros y se puede anotar otra vez", async () => {
    const c = captura("c2");
    await buzon.anotar(doc(), c, enLaCasa);
    expect(store.undo()).toBe(true);
    expect([...vivos(doc().movements, "c2"), ...vivos(store.documentOf(casa)!.movements, "c2")]).toEqual([]);
    expect(buzon.revisar([doc()], [c]).ocultos.has("c2")).toBe(false);
    expect(await buzon.anotar(doc(), c, enLaCasa)).toBeNull();
    expect(vivos(doc().movements, "c2")).toHaveLength(1);
    expect(vivos(store.documentOf(casa)!.movements, "c2")).toHaveLength(2);
  });

  it("la casa ve con qué se pagó solo si se eligió mostrarlo", async () => {
    const gasto = (id: string) => vivos(store.documentOf(casa)!.movements, id).find((m) => m.kind === "expense");
    await buzon.anotar(doc(), captura("m1"), { ...enLaCasa, mostrarMedio: true });
    await buzon.anotar(doc(), captura("m2", { monto: "31.20" }), { ...enLaCasa, mostrarMedio: false });
    expect(gasto("m1")).toMatchObject({ paidWith: { ownerProfileId: mine } });
    expect(gasto("m2")).not.toHaveProperty("paidWith.label");
  });

  it("una subcategoría que no es de la casa no se anota", async () => {
    expect(await buzon.anotar(doc(), captura("c3"), { ...enLaCasa, categoryId: "no-existe" })).toBeTruthy();
    expect(vivos(doc().movements, "c3")).toEqual([]);
  });

  it("a medias deja por cobrar la mitad", async () => {
    const categoryId = doc().categories.find((x) => x.deletedAt == null && !x.archived)!.id;
    expect(await buzon.anotar(doc(), captura("c4"), { pagoKey, categoryId, tipo: "medias", conQuien: "Rocco" })).toBeNull();
    expect(vivos(doc().movements, "c4")).toMatchObject([{ id: "atajo-c4", amountMinor: 6401, reimbursable: true, owedBy: "Rocco", owedMinor: 3200 }]);
  });

  it("anotado como personal y pasado a la casa, el buzón de otro aparato no lo vuelve a ofrecer", async () => {
    const c = captura("c5");
    const categoryId = doc().categories.find((x) => x.deletedAt == null && !x.archived)!.id;
    await buzon.anotar(doc(), c, { pagoKey, categoryId });
    expect(store.moveExpenseToHousehold("atajo-c5", { sharedProfileId: casa, sharedCategoryId: enLaCasa.categoryId })).toBe(true);
    expect(vivos(doc().movements, "c5").map((m) => m.id)).toEqual(["atajo-c5~2"]);
    expect(buzon.revisar([doc()], [c], Date.now() + ESPERA_PARA_LIMPIAR_MS + 1).ocultos.has("c5")).toBe(true);
  });
});
