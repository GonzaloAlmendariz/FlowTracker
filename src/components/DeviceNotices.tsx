/* Plan 2027, fase 4: los avisos del aparato, arriba de Inicio.
 *  · «Hay una versión nueva»: la app recarga sola al volver a primer plano,
 *    salvo con un formulario abierto; entonces lo dice y espera el toque.
 *  · «Guarda un respaldo»: cuando tus datos sólo viven en este teléfono.
 *  · Un perfil que no cabe en la cuenta: no se guarda allá y hay que saberlo. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { account, mensajeSinSubir } from "../account/controller";
import { backupNudge, dismissNudge, lastBackupAt, nudgeDismissedAt, requestPersistentStorage } from "../lib/deviceSafety";

export const UPDATE_READY_EVENT = "flowtracker:update-ready";

export function DeviceNotices({ movements, onBackup }: { movements: number; onBackup: () => void }) {
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const [updateReady, setUpdateReady] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => { void requestPersistentStorage(); }, []);
  useEffect(() => {
    const on = () => setUpdateReady(true);
    window.addEventListener(UPDATE_READY_EVENT, on);
    return () => window.removeEventListener(UPDATE_READY_EVENT, on);
  }, []);
  const nudge = backupNudge({ now: Date.now(), movements, lastBackupAt: lastBackupAt(), lastSyncedAt: estado.lastSyncedAt, dismissedAt: nudgeDismissedAt() });
  void tick;
  const sinSubir = estado.sinSubir ?? [];
  if (!updateReady && !nudge && !sinSubir.length) return null;
  return (
    <div className="device-notices">
      {updateReady && (
        <div className="device-notice is-update" role="status">
          <span><strong>Hay una versión nueva</strong> Guarda lo que estés escribiendo y actualiza.</span>
          <button type="button" className="button-primary" onClick={() => location.reload()}>Actualizar</button>
        </div>
      )}
      {sinSubir.length > 0 && (
        <div className="device-notice" role="status">
          <span><strong>{sinSubir.length === 1 ? `"${sinSubir[0]}" no se está guardando en tu cuenta` : "Hay perfiles que no se están guardando en tu cuenta"}</strong> {mensajeSinSubir(sinSubir)}</span>
          <button type="button" className="button-primary" onClick={() => { onBackup(); setTick((n) => n + 1); }}>Descargar respaldo</button>
        </div>
      )}
      {nudge && !sinSubir.length && (
        <div className="device-notice" role="status">
          <span><strong>Guarda un respaldo</strong> {nudge}</span>
          <span className="device-notice-actions">
            <button type="button" className="button-secondary" onClick={() => { dismissNudge(); setTick((n) => n + 1); }}>Luego</button>
            <button type="button" className="button-primary" onClick={() => { onBackup(); setTick((n) => n + 1); }}>Descargar respaldo</button>
          </span>
        </div>
      )}
    </div>
  );
}
