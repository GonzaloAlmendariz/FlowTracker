/* La pantalla del cerrojo (fase 4) y su interruptor en Ajustes. */
import { useEffect, useState } from "react";
import { disableLock, enableLock, lockEnabled, lockSupported, markUnlocked, needsUnlock, unlock } from "../lib/passkeyLock";
import { FtMark } from "./Brand";
import { SettingRow } from "./ProductPrimitives";
import { IconConfirmed } from "../visual-kit/icons";

export function LockGate() {
  const [locked, setLocked] = useState(() => needsUnlock());
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    /* Mientras la app está a la vista, el reloj del cerrojo se renueva; al
       volver de segundo plano tras más de cinco minutos, se cierra. */
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); if (lockEnabled() && !locked) markUnlocked(); return; }
      if (hiddenAt && needsUnlock()) setLocked(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [locked]);
  useEffect(() => {
    if (!locked) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, [locked]);
  if (!locked) return null;
  const open = async () => { setFailed(false); if (await unlock()) setLocked(false); else setFailed(true); };
  return (
    <div className="lock-gate" role="dialog" aria-modal="true" aria-labelledby="lock-gate-title">
      <div className="lock-gate-card">
        <FtMark className="lock-gate-mark" />
        <h1 id="lock-gate-title">FlowTracker está cerrado</h1>
        <p>Ábrelo con Face ID, Touch ID o el código de este aparato.</p>
        <button type="button" className="button-primary" autoFocus onClick={() => void open()}>Abrir</button>
        {failed && <p className="form-error" role="alert">No se pudo verificar. Inténtalo de nuevo.</p>}
      </div>
    </div>
  );
}

export function LockSetting() {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [on, setOn] = useState(lockEnabled());
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void lockSupported().then(setSupported); }, []);
  const toggle = async () => {
    setError(null);
    if (on) { disableLock(); setOn(false); return; }
    try { await enableLock(); setOn(true); } catch { setError("No se creó la llave: se canceló o el aparato no la ofrece."); }
  };
  return (
    <>
      <SettingRow icon={IconConfirmed} title="Abrir con Face ID"
        detail={supported === false
          ? "Este navegador no ofrece llaves de acceso con Face ID o huella."
          : "Pide Face ID, huella o el código del aparato al abrir la app y al volver tras 5 minutos. Cierra la pantalla; no cifra los datos guardados."}>
        {supported !== false && <button type="button" className={on ? "button-secondary" : "button-primary"} onClick={() => void toggle()}>{on ? "Quitar" : "Activar"}</button>}
      </SettingRow>
      {error && <p className="form-error" role="alert">{error}</p>}
    </>
  );
}
