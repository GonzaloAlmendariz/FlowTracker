/* Anotar desde el buzón de Atajos (ADR-0012): ningún gasto se pierde ni se
 * duplica, aunque se pierda la respuesta del servidor o dos aparatos anoten
 * lo mismo. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const discardCapture = vi.fn<(id: string) => Promise<void>>();
const setCaptureCategories = vi.fn<(lista: string[]) => Promise<void>>(async () => {});
const setCaptureSummary = vi.fn<(resumen: unknown) => Promise<void>>(async () => {});
const setCaptureTotal = vi.fn<(activo: boolean, resumen?: unknown) => Promise<void>>(async () => {});
const captureKeyStatus = vi.fn<() => Promise<{ active: boolean; total?: boolean }>>(async () => ({ active: true, total: false }));
vi.mock("../controller", () => ({
  account: {
    hasSession: () => true,
    captures: async () => [],
    discardCapture: (id: string) => discardCapture(id),
    subscribe: () => () => {},
    getSnapshot: () => ({ phase: "ready" }),
    setCaptureCategories: (lista: string[]) => setCaptureCategories(lista),
    setCaptureSummary: (resumen: unknown) => setCaptureSummary(resumen),
    setCaptureTotal: (activo: boolean, resumen?: unknown) => setCaptureTotal(activo, resumen),
    captureKeyStatus: () => captureKeyStatus()
  }
}));
vi.mock("../../state/useStore", async () => {
  const { FlowStore } = await import("../../state/store");
  const { MemoryAdapter } = await import("../../data/repository");
  return { store: new FlowStore(new MemoryAdapter()) };
});

import { buzon, ESPERA_PARA_LIMPIAR_MS, cambiarTotalDelMes, olvidarCategoriasSubidas, subirCategoriasDelAtajo, subirResumenDelMes } from "../buzon";
import { store } from "../../state/useStore";
import { capturaDelGasto, idDelGasto, type CapturaDelAtajo } from "../../data/captures";

const doc = () => store.getSnapshot().document;
const captura = (over: Partial<CapturaDelAtajo> = {}): CapturaDelAtajo => ({ id: "c1", receivedAt: Date.now(), monto: "12.50", moneda: doc().accounts[0]?.currency, ...over });
const eleccion = () => ({ pagoKey: `acc:${doc().accounts.find((a) => a.deletedAt == null && !a.archived && a.liquidity !== "caja")!.id}`, categoryId: doc().categories.find((c) => c.deletedAt == null && !c.archived)!.id });
const cuantos = (id: string) => doc().movements.filter((m) => m.id === idDelGasto(id)).length;

describe("anotar un gasto del buzón", () => {
  beforeEach(() => { discardCapture.mockReset(); });

  it("anotado, no vuelve a la lista aunque siga en el buzón", async () => {
    const c = captura({ id: "perdida" });
    expect(await buzon.anotar(doc(), c, eleccion())).toBeNull();
    expect(cuantos("perdida")).toBe(1);
    expect(buzon.revisar([doc()], [c]).ocultos.has("perdida")).toBe(true);
  });

  it("anotar dos veces lo mismo (dos toques, o dos aparatos) deja un solo gasto", async () => {
    discardCapture.mockResolvedValue();
    const c = captura({ id: "doble" });
    await buzon.anotar(doc(), c, eleccion());
    await buzon.anotar(doc(), c, eleccion());
    expect(cuantos("doble")).toBe(1);
    // Y sigue en el servidor: todavía se puede deshacer.
    expect(discardCapture).not.toHaveBeenCalled();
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

describe("deshacer lo que se anotó", () => {
  const MAS_TARDE = () => Date.now() + ESPERA_PARA_LIMPIAR_MS + 1;
  beforeEach(() => { discardCapture.mockReset(); });

  it("el gasto vuelve a la lista, sigue en el servidor y se puede anotar otra vez", async () => {
    const c = captura({ id: "vuelve" });
    expect(await buzon.anotar(doc(), c, eleccion())).toBeNull();
    expect(buzon.revisar([doc()], [c], MAS_TARDE())).toEqual({ ocultos: new Set(["vuelve"]), sobran: new Set() });
    expect(store.undo()).toBe(true);
    expect(buzon.revisar([doc()], [c], MAS_TARDE())).toEqual({ ocultos: new Set(), sobran: new Set() });
    expect(discardCapture).not.toHaveBeenCalled();

    expect(await buzon.anotar(doc(), c, eleccion())).toBeNull();
    const vivos = doc().movements.filter((m) => m.deletedAt == null && capturaDelGasto(m.id) === "vuelve");
    expect(vivos).toHaveLength(1);
    expect(vivos[0].id).toBe(`${idDelGasto("vuelve")}~2`);
    expect(buzon.revisar([doc()], [c]).ocultos.has("vuelve")).toBe(true);
  });

  it("si se borra a mano después de anotarlo, no vuelve y sale del servidor", async () => {
    const c = captura({ id: "borrado" });
    await buzon.anotar(doc(), c, eleccion());
    expect(store.removeMovement(idDelGasto("borrado"))).toBe(true);
    expect(buzon.revisar([doc()], [c])).toEqual({ ocultos: new Set(["borrado"]), sobran: new Set(["borrado"]) });
  });

  it("anotado en otro aparato, espera un rato antes de salir del servidor", async () => {
    const c = captura({ id: "ajeno" });
    const gasto = { ...doc().movements.find((m) => m.deletedAt == null)!, id: idDelGasto("ajeno"), createdAt: Date.now() };
    const libro = { ...doc(), movements: [gasto, ...doc().movements] };
    expect(buzon.revisar([libro], [c])).toEqual({ ocultos: new Set(["ajeno"]), sobran: new Set() });
    expect(buzon.revisar([libro], [c], MAS_TARDE()).sobran).toEqual(new Set(["ajeno"]));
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

describe("las cuotas de un gasto con tarjeta", () => {
  it("se anotan con el mismo plan que el registro a mano", async () => {
    discardCapture.mockResolvedValue();
    if (!doc().creditCards.some((c) => c.deletedAt == null && !c.archived)) {
      expect(store.upsertCard({ name: "Visa de prueba", currency: doc().accounts[0]?.currency ?? "PEN", creditLimitMinor: 500_000, closingDay: 20, dueDay: 5, openingDebtMinor: 0, openingAsOf: "2026-01-01" })).toBe(true);
    }
    const tarjeta = doc().creditCards.find((c) => c.deletedAt == null && !c.archived);
    expect(tarjeta).toBeTruthy();
    const c = captura({ id: "en-cuotas", moneda: tarjeta!.currency, monto: "600" });
    expect(await buzon.anotar(doc(), c, { ...eleccion(), pagoKey: `card:${tarjeta!.id}`, cuotas: 6 })).toBeNull();
    const gasto = doc().movements.find((m) => m.id === idDelGasto("en-cuotas"));
    expect(gasto?.kind === "expense" && gasto.installments).toMatchObject({ count: 6 });
    expect(gasto?.kind === "expense" && gasto.installments?.startMonth).toMatch(/^\d{4}-\d{2}$/);
  });

  it("con una cuenta, las cuotas no se aplican aunque vengan elegidas", async () => {
    discardCapture.mockResolvedValue();
    expect(await buzon.anotar(doc(), captura({ id: "sin-cuotas" }), { ...eleccion(), cuotas: 6 })).toBeNull();
    const gasto = doc().movements.find((m) => m.id === idDelGasto("sin-cuotas"));
    expect(gasto?.kind === "expense" && gasto.installments).toBeFalsy();
  });
});

describe("el total del mes del atajo", () => {
  it("no sube nada mientras esté apagado, y sí cuando se enciende", async () => {
    const memoria = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => { memoria.set(k, v); }, removeItem: (k: string) => { memoria.delete(k); } });
    olvidarCategoriasSubidas();
    setCaptureSummary.mockClear();
    captureKeyStatus.mockResolvedValue({ active: true, total: false });
    await subirResumenDelMes(doc());
    expect(setCaptureSummary).not.toHaveBeenCalled();

    await cambiarTotalDelMes(doc(), true, true);
    expect(setCaptureTotal).toHaveBeenLastCalledWith(true, expect.objectContaining({ diaDeInicio: expect.any(Number), gastado: expect.any(Object) }));
    // Ya subió lo de ahora al encender: no lo repite si nada cambió.
    await subirResumenDelMes(doc());
    expect(setCaptureSummary).not.toHaveBeenCalled();
    await subirResumenDelMes(doc(), { forzar: true });
    expect(setCaptureSummary).toHaveBeenCalledTimes(1);

    // Al anotar con el total encendido, el resumen nuevo sube y nombra el gasto, que sigue en el buzón.
    discardCapture.mockReset();
    setCaptureSummary.mockClear();
    expect(await buzon.anotar(doc(), captura({ id: "con-total" }), eleccion())).toBeNull();
    await vi.waitFor(() => expect(setCaptureSummary).toHaveBeenCalledTimes(1));
    expect(discardCapture).not.toHaveBeenCalled();
    expect(setCaptureSummary).toHaveBeenLastCalledWith(expect.objectContaining({ incluidos: expect.arrayContaining(["con-total"]) }));

    await cambiarTotalDelMes(doc(), false, true);
    expect(setCaptureTotal).toHaveBeenLastCalledWith(false, undefined);
    setCaptureSummary.mockClear();
    await subirResumenDelMes(doc(), { forzar: true });
    expect(setCaptureSummary).not.toHaveBeenCalled();
  });
});
