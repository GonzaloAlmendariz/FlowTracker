/* Un perfil que el servidor rechaza por tamaño no puede detener a los demás, ni
 * dejar que cerrar sesión borre lo que sólo está aquí. Y las copias de días
 * anteriores se traen y se aplican sin que la sincronización las deshaga. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

class Almacen {
  [clave: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
  key(i: number) { return Object.keys(this)[i] ?? null; }
  get length() { return Object.keys(this).length; }
}
vi.stubGlobal("localStorage", new Almacen());
vi.stubGlobal("sessionStorage", new Almacen());
vi.stubGlobal("window", globalThis);
const reload = vi.fn();
vi.stubGlobal("location", { reload, origin: "https://flowtracker.example", protocol: "https:", hash: "" });
vi.stubGlobal("navigator", { onLine: true });

type Fila = { document: Record<string, unknown> & { profileId: string; movements: { deletedAt?: number }[]; meta: { schemaVersion: number } }; updatedAt: number; revision: number };
const servidor = { registry: null as unknown, docs: new Map<string, Fila>(), noCabe: new Set<string>(), copia: undefined as Fila["document"] | undefined };
const posts: { documents: { profileId: string }[]; registry?: { profiles: { id: string }[] } }[] = [];
const respuesta = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
  const ruta = String(url);
  if (/\/copies\/[^/]+$/.test(ruta)) return respuesta({ copies: [{ dia: "2026-12-20", storedAt: 1 }] });
  if (/\/copies\/[^/]+\/2026-12-20$/.test(ruta)) return respuesta({ storedAt: 1, document: servidor.copia });
  if (!ruta.endsWith("/accounts/data")) return new Response(null, { status: 204 });
  if ((init?.method ?? "GET") === "GET") return respuesta({ registry: servidor.registry, houses: [], documents: [...servidor.docs].map(([profileId, f]) => ({ profileId, ...structuredClone(f) })) });
  const cuerpo = JSON.parse(String(init?.body));
  posts.push(cuerpo);
  const saved: unknown[] = [];
  for (const d of cuerpo.documents) {
    if (servidor.noCabe.has(d.profileId)) return respuesta({ error: { code: "document-too-large", message: "Ese perfil es demasiado grande para subirlo de una vez." } }, 413);
    const revision = (servidor.docs.get(d.profileId)?.revision ?? 0) + 1;
    servidor.docs.set(d.profileId, { document: d.document, updatedAt: d.updatedAt, revision });
    saved.push({ profileId: d.profileId, revision });
  }
  if (cuerpo.registry) servidor.registry = cuerpo.registry;
  return respuesta({ saved, conflicts: [] });
}));

let account: typeof import("../controller")["account"];
let store: typeof import("../../state/useStore")["store"];
let grande: string;
let otro: string;
const gasto = (amountMinor: number) => {
  const d = store.getSnapshot().document;
  return store.addMovement({ kind: "expense", amountMinor, date: "2026-09-10", paymentMethod: "debit", accountId: d.accounts[0].id, categoryId: d.categories[0].id, behavior: "flexible" });
};
const vivos = () => store.getSnapshot().document.movements.filter((m) => m.deletedAt == null).length;

beforeAll(async () => {
  ({ account } = await import("../controller"));
  ({ store } = await import("../../state/useStore"));
  grande = store.getSnapshot().registry.profiles[0].id;
  store.createProfile("Otro perfil", "personal");
  otro = store.getSnapshot().registry.profiles.find((p) => p.id !== grande)!.id;
  store.switchProfile(grande);
  await account.adoptar({ token: "t", email: "g@ejemplo.pe", expiresAt: Date.now() + 1e9, remember: true });
  await account.syncNow();
});
beforeEach(() => { posts.length = 0; });

describe("un perfil que no cabe en la cuenta", () => {
  it("los demás suben igual, se dice cuál es, y no se insiste mientras no cambie", async () => {
    servidor.noCabe.add(grande);
    expect(gasto(1_500)).toBe(true);
    store.switchProfile(otro);
    expect(gasto(2_500)).toBe(true);
    await account.syncNow();
    expect(servidor.docs.get(otro)!.document.movements).toHaveLength(1);
    const nombre = store.getSnapshot().registry.profiles.find((p) => p.id === grande)!.name;
    expect(account.getSnapshot()).toMatchObject({ phase: "error", sinSubir: [nombre] });
    expect(account.getSnapshot().message).toContain(`"${nombre}" supera el tamaño máximo de tu cuenta`);

    posts.length = 0;
    await account.syncNow();
    expect(posts.flatMap((p) => p.documents)).toEqual([]);
    expect(account.getSnapshot().sinSubir).toEqual([nombre]);
  });

  it("cerrar sesión no borra lo que no subió", async () => {
    await expect(account.logout()).rejects.toThrow();
    expect(reload).not.toHaveBeenCalled();
    expect(Object.keys(localStorage).some((k) => k.includes(grande))).toBe(true);
  });

  it("un perfil nuevo que no cabe no se anuncia a los otros aparatos", async () => {
    store.createProfile("Nuevo", "personal");
    const nuevo = store.getSnapshot().registry.profiles.at(-1)!.id;
    servidor.noCabe.add(nuevo);
    await account.syncNow();
    expect((servidor.registry as { profiles: { id: string }[] }).profiles.some((p) => p.id === nuevo)).toBe(false);
    servidor.noCabe.delete(nuevo);
    store.switchProfile(nuevo);
    gasto(300);
    await account.syncNow();
    expect((servidor.registry as { profiles: { id: string }[] }).profiles.some((p) => p.id === nuevo)).toBe(true);
  });

  it("cuando vuelve a caber, sube y el aviso se va", async () => {
    servidor.noCabe.clear();
    store.switchProfile(grande);
    gasto(700);
    await account.syncNow();
    expect(account.getSnapshot().phase).toBe("ready");
    expect(account.getSnapshot().sinSubir).toBeUndefined();
    expect(servidor.docs.get(grande)!.document.movements).toHaveLength(2);
  });
});

/** Sin espacio para ese perfil; devuelve cómo volver a tenerlo. */
const llenarNavegador = () => {
  const original = Almacen.prototype.setItem;
  Almacen.prototype.setItem = function (k, v) {
    if (k.includes(otro)) throw new DOMException("lleno", "QuotaExceededError");
    original.call(this, k, v);
  };
  return () => { Almacen.prototype.setItem = original; };
};

describe("un perfil de la cuenta que no cabe en el navegador", () => {
  it("se dice cuál es y por qué, y lo que se registra aquí se conserva", async () => {
    servidor.noCabe.clear();
    await account.syncNow();
    const fila = servidor.docs.get(otro)!;
    store.switchProfile(grande);
    const nombre = store.getSnapshot().registry.profiles.find((p) => p.id === otro)!.name;
    const [uno] = fila.document.movements as { id?: string }[];
    servidor.docs.set(otro, { ...fila, revision: fila.revision + 1, updatedAt: fila.updatedAt + 1, document: { ...fila.document, movements: [...fila.document.movements, { ...uno, id: "mov-del-otro" }] } } as Fila);
    const vaciar = llenarNavegador();
    const antes = vivos();
    try {
      await account.syncNow();
      expect(account.getSnapshot()).toMatchObject({ phase: "error" });
      expect(account.getSnapshot().message).toBe(`No hay espacio en este navegador para "${nombre}". Los datos de tu cuenta se conservan y puedes verlos en otro aparato.`);
      expect(store.getSnapshot().notice).toBeNull();
      expect(vivos()).toBe(antes);
      expect(servidor.docs.get(otro)!.document.movements).toHaveLength(fila.document.movements.length + 1);
    } finally { vaciar(); }
    await account.syncNow();
    expect(store.documentOf(otro)!.movements.some((m) => m.id === "mov-del-otro")).toBe(true);
  });
});

describe("volver a un día anterior", () => {
  it("lo borrado y ya sincronizado vuelve, y la siguiente sincronización no lo quita", async () => {
    servidor.copia = structuredClone(servidor.docs.get(grande)!.document);
    store.removeMovements(store.getSnapshot().document.movements.map((m) => m.id));
    await account.syncNow();
    expect(vivos()).toBe(0);

    const [copia] = await account.previousCopies(grande);
    expect(store.restoreActive(await account.previousCopy(grande, copia.dia))).toBe(true);
    expect(vivos()).toBe(2);
    await account.syncNow();
    await account.syncNow();
    expect(vivos()).toBe(2);
    expect(servidor.docs.get(grande)!.document.movements.filter((m) => m.deletedAt == null)).toHaveLength(2);
  });

  it("una copia de una versión más nueva de la app no se aplica", async () => {
    servidor.copia = { ...servidor.copia!, meta: { ...servidor.copia!.meta, schemaVersion: 99 } };
    await expect(account.previousCopy(grande, "2026-12-20")).rejects.toThrow(/versión más nueva/);
  });
});
