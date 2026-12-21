/* Anotar desde el buzón de Atajos (ADR-0012): ningún gasto se pierde ni se
 * duplica, aunque se pierda la respuesta del servidor o dos aparatos anoten
 * lo mismo. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const discardCapture = vi.fn<(id: string) => Promise<void>>();
const setCaptureCategories = vi.fn<(lista: string[]) => Promise<void>>(async () => {});
vi.mock("../controller", () => ({
  account: {
    hasSession: () => true,
    captures: async () => [],
    discardCapture: (id: string) => discardCapture(id),
    subscribe: () => () => {},
    getSnapshot: () => ({ phase: "ready" }),
    setCaptureCategories: (lista: string[]) => setCaptureCategories(lista)
  }
}));
vi.mock("../../state/useStore", async () => {
  const { FlowStore } = await import("../../state/store");
  const { MemoryAdapter } = await import("../../data/repository");
  return { store: new FlowStore(new MemoryAdapter()) };
});

import { buzon, olvidarCategoriasSubidas, subirCategoriasDelAtajo } from "../buzon";
import { store } from "../../state/useStore";
import { idDelGasto, type CapturaDelAtajo } from "../../data/captures";

const doc = () => store.getSnapshot().document;
const captura = (over: Partial<CapturaDelAtajo> = {}): CapturaDelAtajo => ({ id: "c1", receivedAt: Date.now(), monto: "12.50", moneda: doc().accounts[0]?.currency, ...over });
const eleccion = () => ({ pagoKey: `acc:${doc().accounts.find((a) => a.deletedAt == null && !a.archived && a.liquidity !== "caja")!.id}`, categoryId: doc().categories.find((c) => c.deletedAt == null && !c.archived)!.id });
const cuantos = (id: string) => doc().movements.filter((m) => m.id === idDelGasto(id)).length;

describe("anotar un gasto del buzón", () => {
  beforeEach(() => { discardCapture.mockReset(); });

  it("si se pierde la respuesta del servidor, el gasto ya quedó anotado y no vuelve a la lista", async () => {
    discardCapture.mockRejectedValue(new Error("sin red"));
    const c = captura({ id: "perdida" });
    expect(await buzon.anotar(doc(), c, eleccion())).toBeNull();
    expect(cuantos("perdida")).toBe(1);
    expect(buzon.getSnapshot().items.some((i) => i.id === "perdida")).toBe(false);
  });

  it("anotar dos veces lo mismo (dos toques, o dos aparatos) deja un solo gasto", async () => {
    discardCapture.mockResolvedValue();
    const c = captura({ id: "doble" });
    await buzon.anotar(doc(), c, eleccion());
    await buzon.anotar(doc(), c, eleccion());
    expect(cuantos("doble")).toBe(1);
    // La segunda vez sólo limpia el buzón.
    expect(discardCapture).toHaveBeenCalledWith("doble");
  });

  it("si el libro lo rechaza, nada sale del buzón", async () => {
    discardCapture.mockResolvedValue();
    const fallo = await buzon.anotar(doc(), captura({ id: "malo" }), { ...eleccion(), categoryId: "no-existe" });
    expect(fallo).toBeTruthy();
    expect(discardCapture).not.toHaveBeenCalled();
    expect(cuantos("malo")).toBe(0);
  });

  it("el libro no acepta otro movimiento con un id que ya tiene", () => {
    const id = idDelGasto("doble");
    const gasto = { ...doc().movements.find((m) => m.id === id)! } as Record<string, unknown>;
    delete gasto.id; delete gasto.createdAt; delete gasto.updatedAt;
    expect(store.addMovement(gasto as never, { id })).toBe(false);
    expect(cuantos("doble")).toBe(1);
  });
});

describe("la lista de categorías del atajo", () => {
  it("se vuelve a subir después de crear o apagar el enlace, aunque no haya cambiado", async () => {
    const memoria = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => { memoria.set(k, v); }, removeItem: (k: string) => { memoria.delete(k); } });
    setCaptureCategories.mockClear();
    await subirCategoriasDelAtajo(doc());
    await subirCategoriasDelAtajo(doc());
    expect(setCaptureCategories).toHaveBeenCalledTimes(1);
    olvidarCategoriasSubidas();
    await subirCategoriasDelAtajo(doc());
    expect(setCaptureCategories).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});
