/* Banco de pruebas de la casa en DOS aparatos.
 *
 * Cada aparato carga su propia copia de la app (módulos aparte) con su propio
 * `localStorage`, y los dos hablan con el relay de verdad (`handleSyncRequest`)
 * sobre su almacén en memoria. Así se prueba lo que pasa entre dos personas
 * —ediciones a la vez, sin señal, borrados, salir y volver— sin navegador.
 *
 * `en(aparato, tarea)` pone el almacenamiento de ese aparato mientras corre la
 * tarea: todo lo de un aparato tiene que ir dentro. */
import { vi } from "vitest";
// @ts-expect-error el relay es JavaScript sin tipos
import { MemoryRelayStore } from "../../../../worker/relay/memory-store.js";
// @ts-expect-error el relay es JavaScript sin tipos
import { handleSyncRequest } from "../../../../worker/relay/protocol.js";
import type { FlowStore } from "../../../state/store";
import { translateHouseholdPeople } from "../../household/people";
import type { ProfileDocument } from "../../../data/model";

class Almacen {
  [clave: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
  clear() { for (const k of Object.keys(this)) delete this[k]; }
}

export const ORIGEN = "https://flowtracker.example";
const ENV = { SYNC_ALLOWED_ORIGINS: ORIGEN, ACCOUNT_DEV_CODES: "1" };

type Cuenta = typeof import("../../../account/controller").account;

export interface Aparato {
  nombre: string;
  correo: string;
  store: FlowStore;
  account: Cuenta;
  local: Almacen;
  sesion: Almacen;
  /** Sin señal: las peticiones fallan y el navegador lo sabe. */
  sinSenal: boolean;
  /** Subidas y bajadas hechas (para contar peticiones). */
  peticiones: { metodo: string; ruta: string }[];
  yo: string;
}

export interface Banco {
  relay: InstanceType<typeof MemoryRelayStore>;
  reloj: { avanzar(ms?: number): number };
  aparato(nombre: string, correo: string): Promise<Aparato>;
  /** Otro aparato de la MISMA cuenta. */
  otroAparatoDe(base: Aparato): Promise<Aparato>;
  en<T>(a: Aparato, tarea: () => T | Promise<T>): Promise<T>;
  /** Leer algo de un aparato, sin esperar nada. */
  leer<T>(a: Aparato, lectura: () => T): T;
  sincronizar(...aparatos: Aparato[]): Promise<void>;
  /** Corre una vez, justo antes de que el servidor atienda la próxima subida de `a`. */
  antesDeSubir(a: Aparato, tarea: () => Promise<void>): void;
}

export async function montarBanco(inicio = "2026-12-05T12:00:00-05:00"): Promise<Banco> {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date(inicio));
  const relay = new MemoryRelayStore();
  let actual: Aparato | null = null;
  const antes = new Map<Aparato, () => Promise<void>>();

  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("removeEventListener", () => {});
  vi.stubGlobal("dispatchEvent", () => true);
  vi.stubGlobal("location", { reload: vi.fn(), origin: ORIGEN, protocol: "https:", hash: "", pathname: "/", search: "" });
  vi.stubGlobal("navigator", { get onLine() { return !actual?.sinSenal; } });

  const poner = (a: Aparato | null) => {
    actual = a;
    vi.stubGlobal("localStorage", a?.local ?? new Almacen());
    vi.stubGlobal("sessionStorage", a?.sesion ?? new Almacen());
  };

  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const a = actual!;
    const metodo = init?.method ?? "GET";
    const ruta = String(url).replace(`${ORIGEN}/api/sync/v1/accounts`, "");
    a.peticiones.push({ metodo, ruta });
    if (a.sinSenal) throw new TypeError("Failed to fetch");
    if (metodo === "POST" && ruta === "/data" && antes.has(a)) {
      const tarea = antes.get(a)!;
      antes.delete(a);
      await tarea();
      poner(a);
    }
    const peticion = new Request(url, { ...init, headers: { Origin: ORIGEN, ...(init?.headers as Record<string, string>) } });
    return handleSyncRequest(peticion, ENV, relay) as Promise<Response>;
  });

  const reposar = async (a: Aparato) => {
    const interno = a.account as unknown as { enVuelo: Promise<void> | null };
    for (let i = 0; i < 12 && interno.enVuelo; i += 1) await interno.enVuelo;
  };

  const banco: Banco = {
    relay,
    reloj: { avanzar(ms = 1_000) { vi.setSystemTime(Date.now() + ms); return Date.now(); } },
    async en(a, tarea) {
      const previo = actual;
      poner(a);
      try {
        const r = await tarea();
        await reposar(a);
        return r;
      } finally { poner(previo); }
    },
    leer(a, lectura) {
      const previo = actual;
      poner(a);
      try { return lectura(); } finally { poner(previo); }
    },
    async sincronizar(...aparatos) {
      for (const a of aparatos) {
        banco.reloj.avanzar();
        await banco.en(a, () => a.account.syncNow());
      }
    },
    antesDeSubir(a, tarea) { antes.set(a, tarea); },
    async aparato(nombre, correo) {
      const a = { nombre, correo, local: new Almacen(), sesion: new Almacen(), sinSenal: false, peticiones: [] } as unknown as Aparato;
      vi.resetModules();
      // El id de un perfil nace del reloj: dos personas nunca estrenan la app en el mismo milisegundo.
      banco.reloj.avanzar(12_345);
      await banco.en(a, async () => {
        a.store = (await import("../../../state/useStore")).store;
        a.account = (await import("../../../account/controller")).account;
        const alta = await a.account.register(correo, "una-clave-larga");
        await a.account.verify(correo, alta.devCode!);
        a.yo = a.store.getSnapshot().registry.activeProfileId;
        a.store.upsertProfile({ id: a.yo, name: nombre });
        await a.account.syncNow();
      });
      return a;
    },
    async otroAparatoDe(base) {
      const a = { nombre: base.nombre, correo: base.correo, local: new Almacen(), sesion: new Almacen(), sinSenal: false, peticiones: [], yo: base.yo } as unknown as Aparato;
      vi.resetModules();
      await banco.en(a, async () => {
        a.store = (await import("../../../state/useStore")).store;
        a.account = (await import("../../../account/controller")).account;
        await a.account.login(base.correo, "una-clave-larga");
      });
      return a;
    }
  };
  return banco;
}

export const vivos = <T extends { deletedAt?: number }>(lista: T[] | undefined): T[] => (lista ?? []).filter((r) => r.deletedAt == null);

/** La casa montada como la usa una pareja: él la crea, la invita y ella entra.
 *
 *  `lugar`: él ya le había hecho un sitio a mano antes de invitarla, así que la
 *  casa la nombra con un identificador que no es el del perfil de ella. */
export async function montarCasa(banco: Banco, { lugar = false }: { lugar?: boolean } = {}) {
  const g = await banco.aparato("Gonzalo", "g@ejemplo.pe");
  const a = await banco.aparato("Ale", "a@ejemplo.pe");
  banco.reloj.avanzar(60_000);
  let casa = "";
  let codigo = "";
  let sitio: string | undefined;
  await banco.en(g, async () => {
    if (lugar) { sitio = g.store.createProfile("Ale", "personal")!.id; banco.reloj.avanzar(); }
    const perfil = g.store.createProfile("Casita", "shared", sitio ? [g.yo, sitio] : [g.yo])!;
    casa = perfil.id;
    if (!g.store.upsertAccount({ name: "Cuenta común", currency: "PEN", kind: "bank", openingBalanceMinor: 100_000, openingAsOf: "2026-11-01", holderProfileIds: sitio ? [g.yo, sitio] : [g.yo] })) {
      throw new Error(g.store.getSnapshot().notice?.message ?? "No se creó la cuenta común.");
    }
    codigo = (await g.account.invite({ profileId: casa, label: "Casita", inviterName: "Gonzalo", ...(sitio ? { memberProfileId: sitio } : {}) })).token;
  });
  banco.reloj.avanzar();
  await banco.en(a, () => a.account.acceptInvitation(codigo));
  await banco.sincronizar(g, a, g);
  const documento = (x: Aparato, id = casa): ProfileDocument => banco.leer(x, () => x.store.documentOf(id)!);
  const abrir = (x: Aparato, id: string) => banco.en(x, () => { x.store.switchProfile(id); });
  /** Cómo llama la casa de `x` a una persona. */
  const persona = (x: Aparato, quien: Aparato) => (x === g && quien === a ? sitio ?? a.yo : quien.yo);
  /** El libro de la casa de `x`, con los nombres de la casa: comparable. */
  const deLaCasa = (x: Aparato): ProfileDocument => {
    const doc = documento(x);
    return x === a && sitio ? translateHouseholdPeople(doc, { [a.yo]: sitio }) : doc;
  };
  return { g, a, casa, documento, abrir, persona, deLaCasa };
}
