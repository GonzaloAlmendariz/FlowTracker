// Durable IndexedDB mirror (C3 · Dexie). localStorage stays the SYNC source of truth the
// store reads at boot; Dexie is an async durable mirror that (a) survives a localStorage
// clear / private-mode reset and (b) recovers data on next boot. It does NOT lift the
// ~5 MB localStorage ceiling: it mirrors only what localStorage already accepted, so a
// write that hits the quota fails before it reaches Dexie (the store reports it). This keeps the sync StorageAdapter contract
// intact — no async rewrite of the store — while genuinely adopting Dexie.

import Dexie, { type Table } from "dexie";
import { REGISTRY_KEY, profileKey } from "./model";
import { LocalStorageAdapter } from "./repository";

interface KV { key: string; value?: string; deleted?: boolean }

class FlowTrackerDB extends Dexie {
  kv!: Table<KV, string>;
  constructor() {
    super("flowtracker");
    this.version(1).stores({ kv: "key" });
  }
}

const db = new FlowTrackerDB();
const OWNED_PREFIX = /^(flow-catcher|flowtracker)\./; // our persistence keys only
/* The account session and the one-shot codes (reset link, invitation) are not ledger
   data. Mirroring them made logout and a redeemed invitation come back on the next
   boot, and left the bearer token on disk after «no recordar». They stay out, and any
   row an earlier build mirrored is purged on hydrate. Tampoco entra el registro a
   medio escribir: el espejo lo repondría después de guardado o descartado. */
const NEVER_MIRRORED = /^flowtracker\.v3\.(account|registro-pendiente)(\.|$)/;
const OWNED = { test: (key: string) => OWNED_PREFIX.test(key) && !NEVER_MIRRORED.test(key) && key !== CLAVE_ESPEJO_POR_VACIAR };
/** El libro se borró de este aparato a propósito y el espejo puede conservarlo. */
export const CLAVE_ESPEJO_POR_VACIAR = "flowtracker.espejo-por-vaciar";
const pendingByKey = new Map<string, Promise<void>>();

// Keep writes for one key ordered. IndexedDB requests can otherwise complete out of
// order and later restore an older profile after localStorage is cleared.
const enqueueMirror = (key: string, operation: () => Promise<unknown>): void => {
  const previous = pendingByKey.get(key) ?? Promise.resolve();
  const pending = previous.catch(() => {}).then(operation).then(() => {}).catch(() => {});
  pendingByKey.set(key, pending);
  void pending.finally(() => {
    if (pendingByKey.get(key) === pending) pendingByKey.delete(key);
  });
};

export const mirrorToDexie = (key: string, value: string): void => {
  enqueueMirror(key, () => db.kv.put({ key, value, deleted: false }));
};

// Keep a durable tombstone instead of deleting the mirror row. That distinguishes an
// intentional adapter removal from a recoverable localStorage clear on the next boot.
export const removeFromDexie = (key: string): void => {
  enqueueMirror(key, () => db.kv.put({ key, deleted: true }));
};

const seLee = (texto: string | undefined | null): boolean => {
  if (texto == null) return false;
  try { JSON.parse(texto); return true; } catch { return false; }
};

/** El registro y el libro de cada perfil están en localStorage y se leen: el
 *  espejo no tiene nada que reponer. Una preferencia suelta no basta. */
const librosEnteros = (): boolean => {
  try {
    const registro = JSON.parse(localStorage.getItem(REGISTRY_KEY) ?? "null") as { profiles?: { id: string }[] } | null;
    return Boolean(registro?.profiles?.length) && registro!.profiles!.every(({ id }) => seLee(localStorage.getItem(profileKey(id))));
  } catch { return false; }
};

/* En el motor de Safari, IndexedDB a veces no contesta nunca después de recargar,
   ni con un error, y la app se quedaba en la pantalla de carga. Con los libros
   enteros en localStorage, que es lo que manda, se abre sin el espejo y lo que
   conteste después no se usa. Si falta alguno se sigue esperando: el espejo puede
   ser la única copia, y abrir sin él crearía un libro vacío y lo guardaría encima. */
const ESPERA_MS = 1_500;
const leerEspejo = async (): Promise<KV[] | null> => {
  const lectura = Promise.all([...pendingByKey.values()]).then(() => db.kv.toArray());
  if (!librosEnteros()) return lectura;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tarde = new Promise<null>((listo) => { reloj = setTimeout(() => listo(null), ESPERA_MS); });
  return Promise.race([lectura, tarde]).finally(() => clearTimeout(reloj));
};

// Boot step (run before the store reads localStorage): recover any keys missing from
// localStorage from Dexie, then seed Dexie with any owned localStorage keys it lacks.
export async function hydrateFromDexie(): Promise<void> {
  try {
    if (localStorage.getItem(CLAVE_ESPEJO_POR_VACIAR) != null) {
      /* Nada de lo que haya en el espejo se repone. La marca se va cuando quedó
         vacío; lo que se guarde desde aquí entra después, en su orden. */
      void db.kv.clear().then(() => localStorage.removeItem(CLAVE_ESPEJO_POR_VACIAR)).catch(() => {});
      return;
    }
    const all = await leerEspejo();
    if (!all) return;
    /* Lo que se escribe en el espejo desde aquí no se espera: también se puede
       colgar. Va por la cola, así lo que la app guarde después queda encima. */
    const stale = all.filter((row) => NEVER_MIRRORED.test(row.key)).map((row) => row.key);
    for (const key of stale) enqueueMirror(key, () => db.kv.delete(key));
    const rows = all.filter((row) => !NEVER_MIRRORED.test(row.key));
    const byKey = new Map(rows.map((row) => [row.key, row]));

    // Existing localStorage is authoritative. Refresh a stale/tombstoned mirror before
    // considering recovery of keys that are absent locally.
    for (const key of Object.keys(localStorage)) {
      if (!OWNED.test(key)) continue;
      const value = localStorage.getItem(key);
      const mirrored = byKey.get(key);
      /* Salvo que lo local esté roto y el espejo no: entonces el espejo repara
         lo local, en vez de pisar la única copia sana con la corrupta (E5). */
      if (value != null && mirrored && !mirrored.deleted && !seLee(value) && seLee(mirrored.value)) {
        localStorage.setItem(key, mirrored.value!);
        continue;
      }
      if (value != null && (mirrored?.deleted || mirrored?.value !== value)) {
        mirrorToDexie(key, value);
        byKey.set(key, { key, value, deleted: false });
      }
    }
    for (const { key, value, deleted } of byKey.values()) {
      if (!deleted && value != null && localStorage.getItem(key) == null) localStorage.setItem(key, value);
    }
  } catch {
    /* IndexedDB unavailable (private mode / disabled): the app runs on localStorage alone. */
  }
}

// localStorage adapter that also mirrors every owned write/remove to the durable Dexie store.
export class DurableLocalAdapter extends LocalStorageAdapter {
  override write(key: string, value: string) {
    const result = super.write(key, value);
    if (result.ok && OWNED.test(key)) mirrorToDexie(key, value);
    return result;
  }
  override remove(key: string) {
    const result = super.remove(key);
    if (result.ok && OWNED.test(key)) removeFromDexie(key);
    return result;
  }
}
