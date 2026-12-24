/* Plan 2027, fase 4: que los datos del teléfono no se pierdan.
 *
 * La web añadida a la pantalla de inicio guarda sus datos aparte de Safari, y
 * el navegador puede vaciar ese almacenamiento si no se pidió conservarlo. Se
 * pide una vez (`navigator.storage.persist()`), y la app avisa cuando lo único
 * que existe de tus datos es este aparato: sin una cuenta que haya
 * sincronizado hace poco y sin un respaldo reciente.
 *
 * `backupNudge` es pura y se prueba sin navegador. */

const LAST_BACKUP = "flowtracker.lastBackupAt";
const DISMISSED = "flowtracker.backupNudgeDismissedAt";
const DAY = 86_400_000;

export const BACKUP_STALE_DAYS = 30;
export const SYNC_FRESH_DAYS = 14;
export const NUDGE_SNOOZE_DAYS = 7;

export interface BackupNudgeInput {
  now: number;
  movements: number;
  lastBackupAt?: number;
  lastSyncedAt?: number;
  dismissedAt?: number;
}

/** Devuelve el texto del aviso, o null si no hace falta avisar. */
export function backupNudge({ now, movements, lastBackupAt, lastSyncedAt, dismissedAt }: BackupNudgeInput): string | null {
  if (movements < 10) return null;
  if (lastSyncedAt && now - lastSyncedAt < SYNC_FRESH_DAYS * DAY) return null;
  if (lastBackupAt && now - lastBackupAt < BACKUP_STALE_DAYS * DAY) return null;
  if (dismissedAt && now - dismissedAt < NUDGE_SNOOZE_DAYS * DAY) return null;
  if (!lastBackupAt) return "Tus datos solo están en este aparato y todavía no guardas un respaldo.";
  const days = Math.floor((now - lastBackupAt) / DAY);
  return `Tu último respaldo es de hace ${days} días y tus datos solo están en este aparato.`;
}

const read = (key: string) => {
  try { const value = Number(localStorage.getItem(key)); return Number.isFinite(value) && value > 0 ? value : undefined; } catch { return undefined; }
};
const write = (key: string, value: number) => { try { localStorage.setItem(key, String(value)); } catch { /* sin almacenamiento, sin recuerdo */ } };

export const lastBackupAt = () => read(LAST_BACKUP);
const alRespaldar = new Set<() => void>();
export const onBackup = (listener: () => void): (() => void) => {
  alRespaldar.add(listener);
  return () => { alRespaldar.delete(listener); };
};
export const markBackup = (at = Date.now()) => { write(LAST_BACKUP, at); alRespaldar.forEach((listener) => listener()); };
export const nudgeDismissedAt = () => read(DISMISSED);
export const dismissNudge = (at = Date.now()) => write(DISMISSED, at);

/** ¿Prometió el navegador no vaciar lo guardado? `null` si no lo dice. */
export async function almacenamientoConservado(): Promise<boolean | null> {
  try { return (await navigator.storage?.persisted?.()) ?? null; } catch { return null; }
}

/** Pide conservar el almacenamiento. Devuelve si quedó persistente (o null si el navegador no lo dice). */
export async function requestPersistentStorage(): Promise<boolean | null> {
  const storage = typeof navigator !== "undefined" ? navigator.storage : undefined;
  if (!storage?.persist) return null;
  try {
    if (await storage.persisted?.()) return true;
    return await storage.persist();
  } catch {
    return null;
  }
}
