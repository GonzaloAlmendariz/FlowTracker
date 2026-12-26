/* La fusión de lo que baja de la cuenta con lo que ya hay en el aparato.
 *
 * La nube es una copia, no la fuente. Si bajar pisara lo local, abrir la app
 * en el teléfono después de registrar algo sin conexión borraría lo
 * registrado — y eso es exactamente lo que nadie perdona.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ensureSharedProfiles, reconcileHouses, translateSharedIn, mergeRemoteIntoLocal, loadSession, saveSession, clearSession, fetchRemote, limiteDe, mensajeParaLaPersona } from "../session";
import { emptyDoc, expense } from "../../data/__tests__/helpers";
import type { ProfileDocument } from "../../data/model";

const doc = (movs: unknown[] = [], updatedAt = 10): ProfileDocument =>
  ({ ...emptyDoc({ movements: movs } as Partial<ProfileDocument>), profileId: "p1", meta: { updatedAt, schemaVersion: 3 } }) as ProfileDocument;

describe("bajar de la cuenta sin perder lo de aquí", () => {
  it("un perfil que sólo está en la nube entra tal cual", () => {
    const salida = mergeRemoteIntoLocal(new Map(), [{ profileId: "p1", document: doc([expense({ id: "a", amountMinor: 100, date: "2026-09-01" })]), updatedAt: 10, revision: 1 }]);

    expect(salida).toHaveLength(1);
    expect(salida[0].document.movements).toHaveLength(1);
  });

  /* El caso que de verdad importa: registraste algo en el teléfono sin
     conexión y la nube todavía no lo tiene. Bajar no puede borrarlo. */
  it("lo registrado aquí sobrevive a lo que baja", () => {
    const aqui = doc([expense({ id: "local", amountMinor: 500, date: "2026-09-10" })], 50);
    const nube = doc([expense({ id: "remoto", amountMinor: 300, date: "2026-09-09" })], 40);

    const [fundido] = mergeRemoteIntoLocal(new Map([["p1", aqui]]), [{ profileId: "p1", document: nube, updatedAt: 40, revision: 3 }]);

    const ids = fundido.document.movements.map((m) => m.id);
    expect(ids).toContain("local");
    expect(ids).toContain("remoto");
  });

  it("y da igual cuál de los dos tenga la marca más alta", () => {
    const aqui = doc([expense({ id: "local", amountMinor: 500, date: "2026-09-10" })], 10);
    const nube = doc([expense({ id: "remoto", amountMinor: 300, date: "2026-09-09" })], 999);

    const [fundido] = mergeRemoteIntoLocal(new Map([["p1", aqui]]), [{ profileId: "p1", document: nube, updatedAt: 999, revision: 3 }]);

    expect(fundido.document.movements.map((m) => m.id).sort()).toEqual(["local", "remoto"]);
  });
});

/* El `localStorage` de Node existe pero sus métodos lanzan, así que aquí hace
   falta un almacén de mentira —y también para `sessionStorage`, que es donde
   `saveSession` escribe cuando no se pide «Mantener la sesión iniciada». Lo que se prueba no es el almacén —ése es del
   navegador— sino la lógica de alrededor: que una sesión vencida se lea como
   si no hubiera, y que basura guardada no rompa el arranque. */
const almacenDeMentira = () => {
  const datos = new Map<string, string>();
  return {
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => { datos.set(k, v); },
    removeItem: (k: string) => { datos.delete(k); },
    clear: () => datos.clear(),
    key: (i: number) => [...datos.keys()][i] ?? null,
    get length() { return datos.size; }
  };
};

describe("la sesión guardada", () => {
  beforeEach(() => { vi.stubGlobal("localStorage", almacenDeMentira()); vi.stubGlobal("sessionStorage", almacenDeMentira()); });
  it("va y vuelve", () => {
    clearSession();
    saveSession({ token: "t", email: "a@b.pe", expiresAt: Date.now() + 10_000 });
    expect(loadSession()?.email).toBe("a@b.pe");
  });

  /* Una sesión vencida es peor que ninguna: deja la app creyendo que hay
     cuenta y fallando en cada petición sin decir por qué. */
  it("una sesión vencida se lee como si no hubiera", () => {
    clearSession();
    saveSession({ token: "t", email: "a@b.pe", expiresAt: Date.now() - 1 });
    expect(loadSession()).toBeUndefined();
  });

  it("y basura guardada no rompe el arranque", () => {
    localStorage.setItem("flowtracker.v3.account", "{no es json");
    expect(loadSession()).toBeUndefined();
    clearSession();
  });

  /* Safari en navegación privada, o con el almacenamiento lleno, hace que
     `setItem` lance. La app tiene que seguir de pie sin sesión guardada, no
     caerse al arrancar. */
  it("y un almacenamiento que lanza deja la app sin sesión, no rota", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("denegado"); }, setItem: () => { throw new Error("denegado"); }, removeItem: () => { throw new Error("denegado"); } });

    expect(() => saveSession({ token: "t", email: "a@b.pe", expiresAt: Date.now() + 1000 })).not.toThrow();
    expect(loadSession()).toBeUndefined();
    expect(() => clearSession()).not.toThrow();
  });
});

/* Las dos capas que impiden que un error del MOTOR llegue a la pantalla.
 *
 * En Ajustes › Cuenta se llegó a leer «t is not iterable», con el nombre de
 * variable ya minificado, donde debía decir qué pasó con la cuenta. La
 * cadena era: la API devolvía HTML donde se esperaba JSON, `response.json()`
 * fallaba, el código seguía con un objeto vacío y el primer `for … of` sobre
 * un campo ausente reventaba.
 *
 * Se pinan las DOS capas por separado a propósito: cada una basta para que
 * la pantalla no lo muestre, así que el check de navegador no distingue cuál
 * funciona y quitar una no pondría nada en rojo. */
describe("un error del motor no llega a la pantalla", () => {
  // `base()` arma la URL desde `window.location`, que en node no existe.
  const conVentana = () => vi.stubGlobal("window", { location: { origin: "https://ejemplo.test" } });

  it("un 200 que no trae JSON se declara fallo de contacto, no respuesta vacía", async () => {
    conVentana();
    vi.stubGlobal("fetch", async () => new Response("<!doctype html><html></html>", { status: 200, headers: { "Content-Type": "text/html" } }));
    await expect(fetchRemote("token")).rejects.toThrow(/No se pudo conectar con FlowTracker\. Revisa tu internet/);
    vi.unstubAllGlobals();
  });

  it("un fallo del servidor con JSON conserva el mensaje que el servidor escribió", async () => {
    conVentana();
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: { message: "Tu sesión venció." } }), { status: 401, headers: { "Content-Type": "application/json" } }));
    await expect(fetchRemote("token")).rejects.toThrow("Tu sesión venció.");
    vi.unstubAllGlobals();
  });

  it("mensajeParaLaPersona enseña lo que escribimos nosotros", () => {
    expect(mensajeParaLaPersona(new Error("Correo o contraseña incorrectos."), "respaldo")).toBe("Correo o contraseña incorrectos.");
  });

  it("y calla lo que dice el motor: un TypeError nunca se enseña", () => {
    const antes = console.error;
    console.error = () => {};
    expect(mensajeParaLaPersona(new TypeError("t is not iterable"), "No se pudo sincronizar.")).toBe("No se pudo sincronizar.");
    expect(mensajeParaLaPersona("algo suelto", "No se pudo sincronizar.")).toBe("No se pudo sincronizar.");
    expect(mensajeParaLaPersona(new Error(""), "No se pudo sincronizar.")).toBe("No se pudo sincronizar.");
    console.error = antes;
  });
});

/* La invitación aceptada no se pierde (antes del deploy): el espacio
 * compartido se daba de alta una sola vez y la sincronización del inicio de
 * sesión —con un registro sin él— lo borraba para siempre. Ahora el permiso
 * del servidor lo repone. */
describe("ensureSharedProfiles — el permiso del servidor manda", () => {
  const registry = { schemaVersion: 3 as const, activeProfileId: "p", profiles: [{ id: "p", name: "Rocco", kind: "personal" as const, currency: "PEN", locale: "es-PE", createdAt: 1, updatedAt: 1 }] };
  const doc = (profileId: string, extra: Record<string, unknown> = {}) => ({ profileId, document: {} as never, updatedAt: 1, revision: 1, ...extra });

  it("repone el espacio compartido que falta, con su nombre", () => {
    const out = ensureSharedProfiles(registry, [doc("p"), doc("casa", { sharedFrom: "gonzalo@x.pe", label: "La casa" })]);
    expect(out.profiles.map((p) => `${p.name}:${p.kind}`)).toEqual(["Rocco:personal", "La casa:shared"]);
  });

  it("no toca lo que ya está, ni lo que no es compartido", () => {
    expect(ensureSharedProfiles(registry, [doc("p"), doc("otro")])).toBe(registry);
    const ya = { ...registry, profiles: [...registry.profiles, { ...registry.profiles[0], id: "casa", name: "Mi casa", kind: "shared" as const }] };
    expect(ensureSharedProfiles(ya, [doc("casa", { sharedFrom: "g@x.pe", label: "La casa" })])).toBe(ya);
  });
});

/* «La invitación a la cuenta compartida aún no funciona» (Gonzalo). Aun
 * aceptada, Rocco veía una casa sin nadie: su aparato no sabía quién era
 * Gonzalo, ni que él mismo era el «Rocco» que el libro ya nombraba. */
describe("reconcileHouses — quién vive en cada casa lo dice el servidor", () => {
  const perfil = (id: string, name: string, extra: Record<string, unknown> = {}) =>
    ({ id, name, kind: "personal" as const, currency: "PEN", locale: "es-PE", createdAt: 1, updatedAt: 1, ...extra });

  it("del lado del invitado: Gonzalo entra como perfil que no se abre, y él queda como integrante", () => {
    const registro = { schemaVersion: 3 as const, activeProfileId: "r2", profiles: [perfil("r2", "Rocco"), { ...perfil("casa", "La casa"), kind: "shared" as const }] };
    const out = reconcileHouses(registro, [{ profileId: "casa", me: "r1", meLocal: "r2", members: [{ id: "g", name: "Gonzalo" }, { id: "r1", name: "Rocco" }] }], 5);

    expect(out.profiles.find((p) => p.id === "g")).toMatchObject({ name: "Gonzalo", remote: true });
    const casa = out.profiles.find((p) => p.id === "casa")!;
    expect(casa.linkedProfileIds).toEqual(["g", "r2"]);
    // El libro lo llama «r1»; este aparato, «r2».
    expect(casa.personMap).toEqual({ r2: "r1" });
    // Y no aparece un «r1» suelto.
    expect(out.profiles.some((p) => p.id === "r1")).toBe(false);
  });

  it("del lado del dueño: el lugar que ocupó Rocco deja de abrirse aquí", () => {
    const registro = { schemaVersion: 3 as const, activeProfileId: "g", ownerProfileId: "g", profiles: [perfil("g", "Gonzalo"), perfil("r1", "Rocco"), { ...perfil("casa", "La casa"), kind: "shared" as const, linkedProfileIds: ["g", "r1"] }] };
    const out = reconcileHouses(registro, [{ profileId: "casa", owned: true, members: [{ id: "r1", name: "Rocco", email: "rocco@x.pe" }] }], 5);

    expect(out.profiles.find((p) => p.id === "r1")?.remote).toBe(true);
    expect(out.profiles.find((p) => p.id === "casa")?.linkedProfileIds).toEqual(["g", "r1"]);
  });

  it("sin lugar previo, el invitado aparece en la casa del dueño", () => {
    const registro = { schemaVersion: 3 as const, activeProfileId: "g", profiles: [perfil("g", "Gonzalo"), { ...perfil("casa", "La casa"), kind: "shared" as const, linkedProfileIds: ["g"] }] };
    const out = reconcileHouses(registro, [{ profileId: "casa", owned: true, members: [{ id: "a", name: "Ana" }] }], 5);
    expect(out.profiles.find((p) => p.id === "a")).toMatchObject({ name: "Ana", remote: true });
    expect(out.profiles.find((p) => p.id === "casa")?.linkedProfileIds).toEqual(["g", "a"]);
  });

  it("el nombre y la foto que la persona se puso después reemplazan a los del día que entró", () => {
    const registro = { schemaVersion: 3 as const, activeProfileId: "g", profiles: [perfil("g", "Gonzalo"), perfil("r1", "Personal", { remote: true }), { ...perfil("casa", "La casa"), kind: "shared" as const, linkedProfileIds: ["g", "r1"] }] };
    const out = reconcileHouses(registro, [{ profileId: "casa", owned: true, members: [{ id: "r1", name: "Renzito", avatar: "data:image/png;base64,AAA" }] }], 5);
    expect(out.profiles.find((p) => p.id === "r1")).toMatchObject({ name: "Renzito", avatar: "data:image/png;base64,AAA", remote: true });
  });

  it("si ya está todo, devuelve el mismo registro (y así no se vuelve a guardar)", () => {
    const registro = { schemaVersion: 3 as const, activeProfileId: "r2", profiles: [perfil("r2", "Rocco"), perfil("g", "Gonzalo", { remote: true }), { ...perfil("casa", "La casa"), kind: "shared" as const, linkedProfileIds: ["g", "r2"], personMap: { r2: "r1" } }] };
    expect(reconcileHouses(registro, [{ profileId: "casa", me: "r1", meLocal: "r2", members: [{ id: "g", name: "Gonzalo" }, { id: "r1", name: "Rocco" }] }])).toBe(registro);
    expect(reconcileHouses(registro, undefined)).toBe(registro);
  });
});

describe("translateSharedIn — el libro de la casa cruza con los nombres de cada aparato", () => {
  it("lo que Rocco aporta sale con el identificador del libro y vuelve con el suyo", () => {
    const casa = { id: "casa", name: "La casa", kind: "shared" as const, currency: "PEN", locale: "es-PE", createdAt: 1, updatedAt: 1, personMap: { r2: "r1" } };
    const local = { ...doc(), profileId: "casa", movements: [{ ...expense({ id: "x", amountMinor: 100, date: "2026-09-01" }), paidBy: "r2" }] } as ProfileDocument;

    const salida = translateSharedIn(local, casa, "casa");
    expect(salida.movements[0]).toMatchObject({ paidBy: "r1" });
    expect(translateSharedIn(salida, casa, "local").movements[0]).toMatchObject({ paidBy: "r2" });
  });

  it("sin mapa no toca nada", () => {
    const d = doc();
    expect(translateSharedIn(d, undefined, "casa")).toBe(d);
  });
});

/* Una conexión que se abre y no contesta dejaba la app en «Sincronizando» (R-05). */
describe("el servidor no contesta", () => {
  it("se espera más con un libro grande, y siempre hay un límite", () => {
    expect(limiteDe(undefined)).toBe(30_000);
    expect(limiteDe("x".repeat(2_000_000))).toBe(230_000);
  });

  it.each([
    ["sin respuesta", () => Promise.reject(new DOMException("tarde", "TimeoutError"))],
    ["respuesta a medias", () => Promise.resolve({ status: 200, ok: true, headers: new Headers(), json: () => Promise.reject(new DOMException("tarde", "TimeoutError")) })]
  ])("%s: es falta de conexión y se reintenta", async (_que, responder) => {
    const pedido = vi.fn((_url: string, _init: RequestInit) => responder());
    vi.stubGlobal("fetch", pedido);
    vi.stubGlobal("window", { location: { origin: "https://flowtracker.example", protocol: "https:" } });
    vi.stubGlobal("location", { origin: "https://flowtracker.example", protocol: "https:" });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(fetchRemote("un-codigo")).rejects.toMatchObject({ code: "offline" });
      expect(pedido.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal);
    } finally { vi.unstubAllGlobals(); vi.restoreAllMocks(); }
  });
});
