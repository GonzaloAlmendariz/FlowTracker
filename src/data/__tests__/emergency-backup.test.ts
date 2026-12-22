/* El archivo de la pantalla de error: qué lleva, y que se pueda restaurar.
 * Datos inventados. */
import { seededBefore20261222 } from "../categorySeeds";
import { describe, expect, it, vi } from "vitest";
import { MemoryAdapter } from "../repository";
import { FlowStore } from "../../state/store";
import { armarArchivoDeEmergencia } from "../emergencyBackup";
import { leerArchivoDeEmergencia } from "../emergencyRestore";
import { REGISTRY_KEY, profileKey } from "../model";

const comoStorage = (datos: Record<string, string>) => {
  const claves = Object.keys(datos);
  return { length: claves.length, key: (i: number) => claves[i] ?? null, getItem: (k: string) => datos[k] ?? null };
};
const aparato = () => {
  const adapter = new MemoryAdapter();
  const store = new FlowStore(adapter);
  store.loadDemoData();
  store.createProfile("Segundo", "personal");
  return { adapter, store };
};
const volcar = (adapter: MemoryAdapter, extra: Record<string, string> = {}) =>
  armarArchivoDeEmergencia(comoStorage({ ...Object.fromEntries(adapter.keys().map((k) => [k, adapter.read(k)!])), ...extra }));

describe("archivo de emergencia", () => {
  it("lleva los perfiles y nada que abra la cuenta", () => {
    const { adapter, store } = aparato();
    const archivo = volcar(adapter, {
      "flowtracker.v3.account": '{"token":"secreto-de-sesion"}',
      "flowtracker.v3.account.reset": "codigo-del-correo",
      "flowtracker.v3.account.invitation": "codigo-de-invitacion",
      "flowtracker.buzon.clave": '{"clave":"fta_secreta"}',
      "flowtracker.passkeyLock": "id-de-la-llave",
      "flowtracker.v4.keys.x": "clave-sellada",
      "flowtracker.cualquier-clave-futura": "no-revisada",
      "ajena": "x"
    });
    expect(Object.keys(archivo.datos).sort()).toEqual([REGISTRY_KEY, ...store.getSnapshot().registry.profiles.map((p) => profileKey(p.id))].sort());
    expect(JSON.stringify(archivo)).not.toMatch(/secret|codigo-|sellada|id-de-la-llave|no-revisada/);
  });

  it("restaura todo en un aparato vacío", () => {
    const { adapter, store } = aparato();
    /* Otro momento: con el reloj quieto, los dos perfiles sembrados salían con el
       mismo id y no se veía que el del aparato nuevo sobraba. */
    vi.useFakeTimers({ now: Date.now() + 60_000 });
    const nuevo = new FlowStore(new MemoryAdapter());
    vi.useRealTimers();
    expect(nuevo.restoreFile(JSON.parse(JSON.stringify(volcar(adapter))))).toMatchObject({ partial: false });
    const vivos = (s: FlowStore) => s.getSnapshot().registry.profiles.map((p) => [p.name, s.documentOf(p.id)!.movements.map((m) => [m.id, m.amountMinor])]);
    expect(vivos(nuevo)).toEqual(vivos(store));
  });

  it.each(["pending", "later"])("la pregunta de los primeros pasos no hace que ese perfil vacío se quede (%s)", (firstSteps) => {
    const { adapter, store } = aparato();
    vi.useFakeTimers({ now: Date.now() + 60_000 });
    const vacio = new MemoryAdapter();
    const id = new FlowStore(vacio).getSnapshot().document.profileId;
    const sembrado = JSON.parse(vacio.read(profileKey(id))!);
    const t = Date.now() + 5_000;
    vacio.write(profileKey(id), JSON.stringify({ ...sembrado, preferences: { ...sembrado.preferences, firstSteps, ...(firstSteps === "later" ? { updatedAt: t, fieldUpdatedAt: { firstSteps: t } } : {}) } }));
    const nuevo = new FlowStore(vacio);
    vi.useRealTimers();
    expect(nuevo.getSnapshot().document.preferences).toMatchObject({ firstSteps });
    nuevo.restoreFile(volcar(adapter));
    expect(nuevo.getSnapshot().registry.profiles.map((p) => p.id)).toEqual(store.getSnapshot().registry.profiles.map((p) => p.id));
  });

  it("un perfil del aparato donde ya se anotó algo se queda", () => {
    const { adapter, store } = aparato();
    vi.useFakeTimers({ now: Date.now() + 60_000 });
    const nuevo = new FlowStore(new MemoryAdapter());
    vi.useRealTimers();
    const d = nuevo.getSnapshot().document;
    expect(nuevo.addMovement({ kind: "expense", amountMinor: 900, date: "2026-12-01", paymentMethod: "debit", accountId: d.accounts[0].id, categoryId: d.categories[0].id, behavior: "flexible" })).toBe(true);
    nuevo.restoreFile(volcar(adapter));
    expect(nuevo.getSnapshot().registry.profiles).toHaveLength(store.getSnapshot().registry.profiles.length + 1);
    expect(nuevo.documentOf(d.profileId)!.movements).toHaveLength(1);
  });

  it("aparta los movimientos que no se entienden y lo dice", () => {
    const { adapter, store } = aparato();
    const conDatos = store.getSnapshot().registry.profiles.find((p) => store.documentOf(p.id)!.movements.length > 2)!;
    const roto = structuredClone(store.documentOf(conDatos.id)!);
    const total = roto.movements.length;
    delete (roto.movements[0] as { date?: string }).date;
    (roto.movements as unknown[])[1] = null;
    const nuevo = new FlowStore(new MemoryAdapter());
    const r = nuevo.restoreFile(volcar(adapter, { [profileKey(conDatos.id)]: JSON.stringify(roto) }));
    expect(r).toMatchObject({ partial: true });
    expect(r!.message).toContain("2 movimientos no se pudieron leer");
    expect(nuevo.documentOf(conDatos.id)!.movements).toHaveLength(total - 2);
  });

  it("si se aparta un gasto, su devolución también, y lo demás entra", () => {
    const { adapter, store } = aparato();
    const perfil = store.getSnapshot().registry.profiles.find((p) => store.documentOf(p.id)!.movements.some((m) => m.kind === "expense" && m.refundOf))!;
    const roto = structuredClone(store.documentOf(perfil.id)!);
    const devolucion = roto.movements.find((m) => m.kind === "expense" && m.refundOf) as { id: string; refundOf: string };
    (roto.movements.find((m) => m.id === devolucion.refundOf) as { date: string }).date = "sin fecha";
    const nuevo = new FlowStore(new MemoryAdapter());
    expect(nuevo.restoreFile(volcar(adapter, { [profileKey(perfil.id)]: JSON.stringify(roto) }))).toMatchObject({ partial: true });
    const quedan = nuevo.documentOf(perfil.id)!.movements.map((m) => m.id);
    expect(quedan).toHaveLength(roto.movements.length - 2);
    expect(quedan).not.toContain(devolucion.id);
  });

  it("el perfil sin usar se va, también si nació con las categorías anteriores al 2026-12-22", () => {
    const { adapter, store } = aparato();
    const esperados = store.getSnapshot().registry.profiles.map((p) => p.id).sort();
    for (const viejo of [false, true]) {
      const memoria = new MemoryAdapter();
      const primero = new FlowStore(memoria).getSnapshot();
      const propio = primero.registry.profiles[0]!;
      if (viejo) memoria.write(profileKey(propio.id), JSON.stringify({ ...primero.document, ...seededBefore20261222(propio.createdAt) }));
      const nuevo = new FlowStore(memoria);
      expect(nuevo.getSnapshot().document.categories).toHaveLength(viejo ? 9 : 39);
      nuevo.restoreFile(volcar(adapter));
      expect(nuevo.getSnapshot().registry.profiles.map((p) => p.id).sort()).toEqual(esperados);
    }
  });

  it("un perfil roto no borra el que ya estaba en el aparato", () => {
    const { adapter, store } = aparato();
    const [uno, otro] = store.getSnapshot().registry.profiles;
    const r = store.restoreFile(volcar(adapter, { [profileKey(otro.id)]: "{roto" }));
    expect(r!.message).toContain(`no se pudo leer "${otro.name}"`);
    expect(store.getSnapshot().registry.profiles.map((p) => p.id).sort()).toEqual([uno.id, otro.id].sort());
    expect(store.documentOf(otro.id)).toBeTruthy();
  });

  it("lo que no es un respaldo se rechaza sin tocar nada", () => {
    const { store } = aparato();
    const antes = JSON.stringify(store.exportEverything().profiles);
    for (const malo of [null, {}, { schema: "flowtracker.local-storage-dump" }, { schema: "flowtracker.local-storage-dump", datos: {} }]) {
      expect(leerArchivoDeEmergencia(malo).ok).toBe(false);
      expect(store.restoreFile(malo as never)).toBeNull();
    }
    expect(JSON.stringify(store.exportEverything().profiles)).toBe(antes);
  });
});

describe("Restaurar respaldo elige el botón por la persona", () => {
  it("un archivo con todos los perfiles dice cuál es su botón", async () => {
    vi.stubGlobal("window", globalThis);
    const { readBackupFile } = await import("../../routes/appShared");
    const { adapter, store } = aparato();
    for (const contenido of [store.exportEverything(), volcar(adapter)]) {
      await expect(readBackupFile(new File([JSON.stringify(contenido)], "r.json"))).rejects.toThrow('Usa "Restaurar todos los perfiles"');
    }
    vi.unstubAllGlobals();
  });
});
