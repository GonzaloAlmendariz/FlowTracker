/* E8 · La sync de cuenta sólo corría al arrancar o después de una edición:
 * - un cambio hecho mientras había una subida en vuelo esperaba a la próxima
 *   edición (syncNow devolvía la corrida en curso y nada más);
 * - volver a tener red no sincronizaba («lo registrado aquí sube en cuanto
 *   vuelva» no era cierto);
 * - con el teléfono guardado enseguida, el gasto esperaba a la próxima apertura
 *   (VEL-18): sólo se atendía `pagehide`, que al cerrar desde el selector de
 *   apps no llega;
 * - la sesión vencida se reconocía buscando «sesión» en el texto del error. */
import { beforeEach, describe, expect, it, vi } from "vitest";

class Almacen {
  [clave: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
  clear() { for (const k of Object.keys(this)) delete this[k]; }
}
const eventos = new EventTarget();
vi.stubGlobal("localStorage", new Almacen());
vi.stubGlobal("sessionStorage", new Almacen());
vi.stubGlobal("window", globalThis);
vi.stubGlobal("addEventListener", eventos.addEventListener.bind(eventos));
vi.stubGlobal("removeEventListener", eventos.removeEventListener.bind(eventos));
vi.stubGlobal("location", { reload: vi.fn(), origin: "https://flowtracker.example", protocol: "https:", hash: "" });
vi.stubGlobal("navigator", { onLine: true });
const pagina = Object.assign(new EventTarget(), { visibilityState: "visible" });
vi.stubGlobal("document", pagina);

let soloVale: string | null = null;
let modo: "normal" | "vencida" = "normal";
let soltarSubida: (() => void) | null = null;
let retenerSubida = false;
const subidas: string[] = [];
const respuesta = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
  if (modo === "vencida" || (soloVale && (init?.headers as Record<string, string>)?.Authorization !== `Bearer ${soloVale}`)) return respuesta({ error: { code: "invalid-session", message: "Token expirado." } }, 401);
  if (String(url).endsWith("/accounts/data") && (init?.method ?? "GET") === "GET") return respuesta({ registry: null, documents: [], houses: [] });
  if (String(url).endsWith("/accounts/data")) {
    subidas.push(String(init?.body));
    if (retenerSubida) await new Promise<void>((r) => { soltarSubida = r; });
    return respuesta({ saved: [] });
  }
  return new Response(null, { status: 204 });
}));

const gasto = (nota: string) => ({ kind: "expense", amountMinor: 1_500, date: "2026-09-10", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", note: nota }) as never;

describe("cuándo se sincroniza la cuenta", () => {
  beforeEach(() => { modo = "normal"; retenerSubida = false; subidas.length = 0; });

  it("un cambio hecho durante una subida en vuelo sube al terminar esa subida", async () => {
    const { account } = await import("../controller");
    const { store } = await import("../../state/useStore");
    await account.adoptar({ token: "t", email: "g@ejemplo.pe", expiresAt: Date.now() + 1e9, remember: true });
    subidas.length = 0;

    store.addMovement(gasto("primero"));
    retenerSubida = true;
    const primera = account.syncNow();
    await vi.waitFor(() => expect(soltarSubida).not.toBeNull());
    store.addMovement(gasto("durante la subida"));
    void account.syncNow();
    retenerSubida = false;
    soltarSubida!();
    await primera;
    await vi.waitFor(() => expect(subidas.some((s) => s.includes("durante la subida"))).toBe(true));
  });

  it("volver a tener red sincroniza", async () => {
    const { account } = await import("../controller");
    const { store } = await import("../../state/useStore");
    store.addMovement(gasto("sin red"));
    subidas.length = 0;
    eventos.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(subidas.some((s) => s.includes("sin red"))).toBe(true));
    void account;
  });

  it("al pasar a segundo plano sube al momento lo recién registrado", async () => {
    const { store } = await import("../../state/useStore");
    store.addMovement(gasto("antes de guardar el teléfono"));
    subidas.length = 0;
    vi.useFakeTimers(); // el retardo normal no cuenta: tiene que salir por la señal
    try {
      pagina.visibilityState = "hidden";
      pagina.dispatchEvent(new Event("visibilitychange"));
      await vi.waitFor(() => expect(subidas.some((s) => s.includes("antes de guardar el teléfono"))).toBe(true));
      // Sin nada esperando, salir otra vez no envía nada.
      await vi.advanceTimersByTimeAsync(5_000);
      subidas.length = 0;
      pagina.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(50);
      expect(subidas).toEqual([]);
    } finally {
      vi.useRealTimers();
      pagina.visibilityState = "visible";
    }
  });

  it("sin salir, sube al segundo y varios cambios seguidos van juntos", async () => {
    const { store } = await import("../../state/useStore");
    subidas.length = 0;
    store.addMovement(gasto("seguido uno"));
    store.addMovement(gasto("seguido dos"));
    await vi.waitFor(() => expect(subidas.length).toBeGreaterThan(0), { timeout: 2_500 });
    expect(subidas[0]).toContain("seguido uno");
    expect(subidas[0]).toContain("seguido dos");
  });

  it("cambiar la contraseña con una vuelta en camino, o en otra pestaña, no cierra la sesión nueva", async () => {
    const { account } = await import("../controller");
    const { loadSession, saveSession } = await import("../session");
    const nueva = { token: "nuevo", email: "g@ejemplo.pe", expiresAt: Date.now() + 1e9, remember: true };
    await account.adoptar({ ...nueva, token: "viejo" });
    saveSession(nueva); // la guardó el cambio de contraseña de otra pestaña
    soloVale = "nuevo";
    await account.syncNow();
    await vi.waitFor(() => expect(account.getSnapshot().phase).toBe("ready"));
    expect(loadSession()?.token).toBe("nuevo");
    soloVale = null;
  });

  it("una sesión vencida se reconoce por su código, diga lo que diga el texto", async () => {
    const { account } = await import("../controller");
    modo = "vencida";
    await account.syncNow();
    expect(account.getSnapshot().phase).toBe("anonymous");
  });
});
