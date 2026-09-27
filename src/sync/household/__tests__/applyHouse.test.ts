/* Y5 · Un cambio de la pareja que llegaba mientras estabas en tu perfil
 * personal se descartaba (`continue`), pero el motor avanzaba el cursor igual:
 * ese cambio no volvía nunca y la casa quedaba distinta en cada teléfono. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../../../state/store";
import { MemoryAdapter } from "../../../data/repository";
import type { ProfileDocument } from "../../../data/model";
import { aplicarALaCasa } from "../applyHouse";

function conCasa() {
  const store = new FlowStore(new MemoryAdapter());
  const personal = store.getSnapshot().document.profileId;
  const casa = store.createProfile("Casa", "shared", [personal])!.id;
  store.switchProfile(casa);
  const base = store.getSnapshot().document;
  // Lo que manda la pareja: la casa con una categoría nueva.
  const entrante: ProfileDocument = {
    ...base,
    categories: [...base.categories, { ...base.categories[0], id: "cat-de-la-pareja", name: "Mascotas", updatedAt: base.meta.updatedAt + 1 }],
    meta: { ...base.meta, updatedAt: base.meta.updatedAt + 1 }
  };
  return { store, personal, casa, entrante };
}

describe("lo de la casa entra aunque la casa no esté abierta", () => {
  it("con el perfil personal abierto, lo de la pareja queda en la casa y no en tu libro", () => {
    const { store, personal, casa, entrante } = conCasa();
    store.switchProfile(personal);

    expect(aplicarALaCasa(store, casa, entrante)).toBe("aplicado");

    expect(store.getSnapshot().document.profileId).toBe(personal);
    expect(store.documentOf(casa)!.categories.some((c) => c.id === "cat-de-la-pareja")).toBe(true);
    expect(store.getSnapshot().document.categories.some((c) => c.id === "cat-de-la-pareja")).toBe(false);
  });

  it("no pisa lo que la casa ya tenía: funde", () => {
    const { store, personal, casa, entrante } = conCasa();
    const propia = store.getSnapshot().document.categories.length;
    store.switchProfile(personal);
    aplicarALaCasa(store, casa, { ...entrante, categories: entrante.categories.slice(-1) });
    expect(store.documentOf(casa)!.categories.length).toBe(propia + 1);
  });

  it("con la casa abierta, se funde como siempre", () => {
    const { store, casa, entrante } = conCasa();
    expect(aplicarALaCasa(store, casa, entrante)).toBe("aplicado");
    expect(store.getSnapshot().document.categories.some((c) => c.id === "cat-de-la-pareja")).toBe(true);
  });
});

/* Y12 · Eco: con la casa abierta, aplicar lo que ya se tenía subía el
 * `updatedAt`, la casa lo reempujaba como nuevo, el otro teléfono hacía lo
 * mismo, y así en cada vuelta: un ping-pong de snapshots idénticos. */
describe("aplicar lo que ya se tiene no es un cambio", () => {
  it("con la casa abierta, un documento idéntico no toca nada", async () => {
    const { store, casa } = conCasa();
    const igual = structuredClone(store.getSnapshot().document);
    await new Promise((r) => setTimeout(r, 5));
    const antes = store.getSnapshot().document.meta.updatedAt;
    expect(aplicarALaCasa(store, casa, igual)).toBe("igual");
    expect(store.getSnapshot().document.meta.updatedAt).toBe(antes);
  });
});
