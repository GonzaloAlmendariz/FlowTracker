/* Tu cuenta, ya estando dentro (ADR-0010).
 *
 * Entrar, crearla y reponer la contraseña olvidada NO viven aquí: viven en la
 * puerta (`AccountGate`), porque sin sesión no hay Ajustes que abrir. Aquí
 * queda lo que sólo se puede hacer desde dentro —ver el estado, forzar una
 * sincronización, cambiar la contraseña sabiendo la actual y cerrar la
 * sesión—, que fue el encargo de Gonzalo: «en ajustes lo que debería haber en
 * cuenta es cambiar de contraseña […] cosas relacionadas con la cuenta en sí
 * misma, no el ingreso de la misma».
 *
 * Lo que la pantalla dice sin adornos, porque es la consecuencia de ADR-0010:
 * los datos se guardan en el servidor y el servidor puede leerlos. Ése fue el
 * precio acordado a cambio de poder reponer una contraseña olvidada.
 */

import { useCallback, useState, useSyncExternalStore } from "react";
import { SectionHeading } from "../components/ProductPrimitives";
import { account } from "./controller";
import { mensajeParaLaPersona } from "./session";

export function AccountSettings() {
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const [cambiando, setCambiando] = useState(false);
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const hacer = useCallback(async (accion: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true); setError(""); setAviso("");
    try { await accion(); }
    catch (causa) { setError(mensajeParaLaPersona(causa, "No se pudo completar.")); }
    finally { setOcupado(false); }
  }, [ocupado]);

  const situacion = estado.phase === "working" ? "Sincronizando…"
    : estado.phase === "offline" ? "Sin conexión"
    : estado.phase === "error" ? "Con un problema"
    : "Al día";

  return (
    <section className="paper-section route-surface settings-section account-settings" aria-label="Tu cuenta" aria-busy={estado.phase === "working"}>
      <SectionHeading eyebrow="TU CUENTA" title={estado.email ?? "Tu cuenta"} />

      <dl className="account-state">
        <div><dt>Estado</dt><dd>{situacion}</dd></div>
        <div><dt>Última sincronización</dt><dd>{estado.lastSyncedAt ? new Date(estado.lastSyncedAt).toLocaleString("es-PE") : "Todavía ninguna"}</dd></div>
      </dl>

      <p className="account-note">
        Tus perfiles se guardan en tu cuenta, así que entran contigo desde cualquier navegador.
        Este servidor puede leerlos: es lo que permite devolverte el acceso si olvidas la contraseña.
      </p>
      {estado.message && <p className={estado.phase === "error" ? "form-error" : "account-note"} role={estado.phase === "error" ? "alert" : undefined}>{estado.message}</p>}

      {cambiando ? (
        <form className="account-form" onSubmit={(e) => { e.preventDefault(); void hacer(async () => {
          await account.changePassword(actual, nueva);
          setActual(""); setNueva(""); setCambiando(false);
          setAviso("Contraseña cambiada. Las sesiones abiertas en otros aparatos se cerraron.");
        }); }}>
          <p className="account-note">Cambiarla cierra las sesiones abiertas en otros aparatos. Ésta sigue abierta.</p>
          <label>Contraseña actual<input type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} /></label>
          <label>Contraseña nueva<input type="password" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} /></label>
          <div className="panel-actions">
            <button className="button-primary" type="submit" disabled={ocupado || !actual || nueva.length < 8}>Guardar la nueva</button>
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => { setCambiando(false); setActual(""); setNueva(""); setError(""); }}>Cancelar</button>
          </div>
        </form>
      ) : (
        <div className="panel-actions">
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void hacer(() => account.syncNow())}>Sincronizar ahora</button>
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => { setCambiando(true); setAviso(""); setError(""); }}>Cambiar contraseña</button>
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void hacer(async () => {
            await account.revokeOtherSessions();
            setAviso("Listo: las sesiones abiertas en otros aparatos se cerraron. Ésta sigue abierta.");
          })}>Cerrar las otras sesiones</button>
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void hacer(() => account.logout())}>Cerrar sesión</button>
        </div>
      )}

      {aviso && <p className="account-note" role="status">{aviso}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
