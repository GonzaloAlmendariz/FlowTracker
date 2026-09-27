/* Con cuenta, cada sincronización (≈4 s después de cualquier acción) vaciaba
 * la pila de deshacer: el registro remoto hacía que se re-aplicaran TODOS los
 * perfiles, y aplicar uno no activo hacía `undoStack = []`. ⌘Z respondía «No
 * hay nada que deshacer» justo después de equivocarse. */
import { describe, expect, it, vi } from "vitest";

class Almacen {
  [clave: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
  clear() { for (const k of Object.keys(this)) delete this[k]; }
}
vi.stubGlobal("localStorage", new Almacen());
vi.stubGlobal("sessionStorage", new Almacen());
vi.stubGlobal("window", globalThis);
vi.stubGlobal("location", { reload: vi.fn(), origin: "https://flowtracker.example", protocol: "https:", hash: "" });
vi.stubGlobal("navigator", { onLine: true });

/* El servidor guarda lo último que se subió y lo devuelve tal cual: la
   situación normal de un solo aparato. */
let enServidor: { registry: unknown; documents: unknown[] } = { registry: null, documents: [] };
const respuesta = (cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: 200, headers: { "Content-Type": "application/json" } });
vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
  if (String(url).endsWith("/accounts/data") && (init?.method ?? "GET") === "GET") return respuesta({ ...enServidor, houses: [] });
  if (String(url).endsWith("/accounts/data")) {
    const cuerpo = JSON.parse(String(init?.body));
    enServidor = { registry: cuerpo.registry, documents: cuerpo.documents.map((d: { profileId: string; document: unknown; updatedAt: number }) => ({ ...d, revision: 1 })) };
    return respuesta({ saved: [] });
  }
  return new Response(null, { status: 204 });
}));

describe("sincronizar no borra lo que se puede deshacer", () => {
  it("tras una sincronización, ⌘Z sigue deshaciendo el último movimiento", async () => {
    const { account } = await import("../controller");
    const { store } = await import("../../state/useStore");
    store.createProfile("Otro perfil", "personal");
    const activo = store.getSnapshot().registry.profiles[0].id;
    store.switchProfile(activo);
    await account.adoptar({ token: "t", email: "g@ejemplo.pe", expiresAt: Date.now() + 1e9, remember: true });

    expect(store.addMovement({ kind: "expense", amountMinor: 1_500, date: "2026-09-10", paymentMethod: "debit", accountId: store.getSnapshot().document.accounts[0].id, categoryId: store.getSnapshot().document.categories[0].id, behavior: "flexible" })).toBe(true);
    const vivos = () => store.getSnapshot().document.movements.filter((m) => m.deletedAt == null).length;
    const conGasto = vivos();
    await account.syncNow();
    await account.syncNow();

    expect(store.getSnapshot().canUndo).toBe(true);
    expect(store.undo()).toBe(true);
    expect(vivos()).toBe(conGasto - 1);
  });
});
