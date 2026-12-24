/* Los datos de todos los perfiles como estaban antes de restaurar un archivo.
 *
 * Restaurar reemplaza todo y no se deshace, así que lo anterior se guarda en este
 * aparato por unos días. Vive en su propia base de IndexedDB, que se borra con lo
 * demás al cerrar sesión o entrar con otra cuenta (`BASES_LOCALES`). Las fotos de
 * los vouchers no entran: restaurar no las toca. */
import Dexie, { type Table } from "dexie";
import type { FullBackup } from "./store";

export const PREVIOUS_STATE_DAYS = 7;
const DAY = 86_400_000;
/** Restaurar varias veces seguidas no borra la primera copia. */
const MAX_COPIES = 3;

export interface PreviousState { id: string; savedAt: number; backup: FullBackup }

class PreviousStateDB extends Dexie {
  copies!: Table<PreviousState, string>;
  constructor() {
    super("flowtracker-previous-state");
    this.version(1).stores({ copies: "id, savedAt" });
  }
}
let db: PreviousStateDB | null = null;
const open = (): PreviousStateDB => (db ??= new PreviousStateDB());

const listeners = new Set<() => void>();
export const onPreviousStateChange = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Las que siguen vigentes, de la más nueva a la más antigua. */
export const stillKept = <T extends { savedAt: number }>(copies: readonly T[], now: number): T[] =>
  copies.filter((copy) => now - copy.savedAt < PREVIOUS_STATE_DAYS * DAY).sort((a, b) => b.savedAt - a.savedAt).slice(0, MAX_COPIES);

export const previousStateUntil = (savedAt: number): number => savedAt + PREVIOUS_STATE_DAYS * DAY;

/** Falla si el navegador no deja guardar: quien restaura decide si sigue sin copia. */
export async function savePreviousState(backup: FullBackup, now = Date.now()): Promise<void> {
  const { copies } = open();
  await copies.put({ id: `antes-${now}`, savedAt: now, backup });
  await prune(now);
  listeners.forEach((listener) => listener());
}

async function prune(now: number): Promise<PreviousState[]> {
  const { copies } = open();
  const all = await copies.toArray();
  const kept = stillKept(all, now);
  const ids = new Set(kept.map((copy) => copy.id));
  await copies.bulkDelete(all.filter((copy) => !ids.has(copy.id)).map((copy) => copy.id));
  return kept;
}

export const previousStates = async (now = Date.now()): Promise<PreviousState[]> => {
  try { return await prune(now); } catch { return []; }
};
