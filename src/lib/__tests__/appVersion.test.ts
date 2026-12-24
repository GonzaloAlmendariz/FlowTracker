/* Cuándo entra la versión nueva: sola al abrir o volver sin haber tocado nada,
 * nunca con algo a medio escribir ni antes de que su copia esté completa. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const html = (v: string) => `<!doctype html><script type="module" src="/assets/index-${v}.js"></script>`;

async function montar() {
  const ventana = new EventTarget();
  const sw = Object.assign(new EventTarget(), { controller: {} as object | null, getRegistration: vi.fn(async () => ({ update })) });
  const update = vi.fn(async () => {});
  const pagina = Object.assign(new EventTarget(), {
    visibilityState: "visible",
    activeElement: null as unknown,
    dialogos: [] as Array<{ closest: () => null }>,
    querySelector: () => ({ getAttribute: () => "/assets/index-uno.js" }),
    querySelectorAll(this: { dialogos: unknown[] }) { return this.dialogos; }
  });
  const recargar = vi.fn();
  const guardada = { v: "uno" };
  vi.stubGlobal("window", ventana);
  vi.stubGlobal("document", pagina);
  vi.stubGlobal("navigator", { serviceWorker: sw });
  vi.stubGlobal("location", { reload: recargar });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(html(guardada.v))));
  vi.resetModules();
  const modulo = await import("../appVersion");
  const aviso = vi.fn();
  ventana.addEventListener(modulo.UPDATE_READY_EVENT, aviso);
  modulo.vigilarVersion();
  const llega = (v: string) => { guardada.v = v; sw.dispatchEvent(new Event("controllerchange")); return vi.advanceTimersByTimeAsync(10); };
  const volver = () => { pagina.dispatchEvent(new Event("visibilitychange")); return vi.advanceTimersByTimeAsync(10); };
  return { modulo, ventana, pagina, sw, update, recargar, aviso, llega, volver };
}

describe("la versión nueva", () => {
  beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });

  it("recién abierta la app y sin tocar nada, entra sola", async () => {
    const t = await montar();
    await t.llega("dos");
    expect(t.recargar).toHaveBeenCalledTimes(1);
  });

  it("la primera instalación no recarga: la copia es la misma que corre", async () => {
    const t = await montar();
    await t.llega("uno");
    expect(t.recargar).not.toHaveBeenCalled();
    expect(t.modulo.hayVersionLista()).toBe(false);
  });

  it("si ya se está usando, avisa y entra al volver", async () => {
    const t = await montar();
    t.ventana.dispatchEvent(new Event("pointerdown"));
    await t.llega("dos");
    expect(t.recargar).not.toHaveBeenCalled();
    expect(t.aviso).toHaveBeenCalled();
    expect(t.modulo.hayVersionLista()).toBe(true);
    await t.volver();
    expect(t.recargar).toHaveBeenCalledTimes(1);
  });

  it("si tardó en bajar, no recarga lo que se está mirando", async () => {
    const t = await montar();
    await vi.advanceTimersByTimeAsync(24_000);
    await t.llega("dos");
    expect(t.recargar).not.toHaveBeenCalled();
    expect(t.aviso).toHaveBeenCalled();
  });

  it("con un formulario abierto no recarga ni al volver", async () => {
    const t = await montar();
    t.pagina.dialogos = [{ closest: () => null }];
    await t.llega("dos");
    await t.volver();
    expect(t.recargar).not.toHaveBeenCalled();
    expect(t.aviso).toHaveBeenCalled();
  });

  it("al volver busca si hay otra versión, y sin copia nueva no recarga", async () => {
    const t = await montar();
    await t.volver();
    expect(t.update).toHaveBeenCalledTimes(1);
    expect(t.recargar).not.toHaveBeenCalled();
  });
});
