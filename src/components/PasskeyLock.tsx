/* La pantalla del cerrojo (fase 4) y su interruptor en Ajustes. */
import { useEffect, useRef, useState } from "react";
import { disableLock, enableLock, lockEnabled, lockSupported, markUnlocked, needsUnlock, unlock } from "../lib/passkeyLock";
import { useSalida } from "../lib/salida";
import { FtMark } from "./Brand";
import { SettingRow } from "./ProductPrimitives";
import { LockKeyhole } from "../vendor/lucide-react";

export function LockGate() {
  const [locked, setLocked] = useState(() => needsUnlock());
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const gate = useRef<HTMLDivElement>(null);
  const salida = useSalida(locked);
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
  /* El foco va a la pantalla, no al botón: así Intro desbloquea y no se ve un
     anillo de teclado que nadie pidió. */
  useEffect(() => { if (locked) gate.current?.focus(); }, [locked]);
  if (!salida.shown) return null;
  const open = async () => {
    if (asking || !locked) return;
    setFailed(false);
    setAsking(true);
    const ok = await unlock();
    setAsking(false);
    if (ok) setLocked(false); else setFailed(true);
  };
  return (
    <div ref={gate} className={`lock-gate cerrojo ${salida.leaving ? "is-leaving" : ""}`.trim()} role="dialog" aria-modal="true" aria-labelledby="lock-gate-title" tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Tab") { event.preventDefault(); gate.current?.querySelector("button")?.focus(); }
        if (event.key === "Enter" && event.target === gate.current) void open();
      }}>
      <FtMark className="cerrojo-marca" aria-hidden="true" />
      <div className="cerrojo-pie">
        <div>
          <h1 id="lock-gate-title">FlowTracker bloqueado</h1>
          {failed
            ? <p role="alert">No se pudo verificar</p>
            : <p>Face ID, Touch ID o código del aparato</p>}
        </div>
        <button type="button" className="button-primary" aria-busy={asking} onClick={() => void open()}>{asking ? "Verificando" : "Desbloquear"}</button>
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
    try { await enableLock(); setOn(true); } catch { setError("No se activó. Inténtalo otra vez y confirma con Face ID, huella o código."); }
  };
  return (
    <>
      <SettingRow icon={LockKeyhole} title="Abrir con Face ID"
        detail={supported === false
          ? "No disponible en este navegador"
          : "Se pide al abrir la app y tras 5 minutos de inactividad. No cifra los datos."}>
        {supported !== false && <button type="button" className="button-secondary" onClick={() => void toggle()}>{on ? "Quitar" : "Activar"}</button>}
      </SettingRow>
      {error && <p className="form-error" role="alert">{error}</p>}
    </>
  );
}
