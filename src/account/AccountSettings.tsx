/* Tu cuenta (ADR-0010).
 *
 * Una sola superficie para las cuatro cosas que se hacen con una cuenta:
 * entrar, crearla, salir, y pedir una contraseña nueva. Están juntas porque
 * son la misma decisión vista desde sitios distintos, y separarlas en
 * pantallas obligaría a adivinar en cuál estás.
 *
 * Lo que la pantalla dice sin adornos, porque es la consecuencia de ADR-0010
 * y el usuario tiene derecho a saberla antes de escribir nada: con cuenta,
 * los datos se guardan en el servidor y el servidor puede leerlos. Ése fue el
 * precio acordado a cambio de poder reponer una contraseña olvidada.
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { SectionHeading } from "../components/ProductPrimitives";
import { account } from "./controller";
import { RESET_EVENT, clearResetToken, confirmPasswordReset, requestPasswordReset, takeResetToken } from "./session";

type Modo = "entrar" | "crear" | "olvidada";

export function AccountSettings() {
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const [modo, setModo] = useState<Modo>("entrar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  /* El código del enlace lo recoge `captureResetToken` al arrancar, antes de
     que el enrutador descarte una ruta que no conoce. Aquí sólo se lee. */
  const [tokenDelCorreo, setTokenDelCorreo] = useState(() => takeResetToken());
  /* Y si llega mientras la app ya está abierta, se atiende igual. */
  useEffect(() => {
    const alLlegar = () => setTokenDelCorreo(takeResetToken());
    window.addEventListener(RESET_EVENT, alLlegar);
    return () => window.removeEventListener(RESET_EVENT, alLlegar);
  }, []);

  const hacer = useCallback(async (accion: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true); setError(""); setAviso("");
    try { await accion(); }
    catch (causa) { setError(causa instanceof Error ? causa.message : "No se pudo completar."); }
    finally { setOcupado(false); }
  }, [ocupado]);

  if (tokenDelCorreo) return (
    <section className="paper-section route-surface settings-section account-settings" aria-label="Elegir una contraseña nueva">
      <SectionHeading eyebrow="TU CUENTA" title="Elige una contraseña nueva" />
      <p>El enlace sirve una sola vez. Al guardarla se cerrarán las sesiones abiertas con la anterior.</p>
      <form className="account-form" onSubmit={(e) => { e.preventDefault(); void hacer(async () => {
        const sesion = await confirmPasswordReset(tokenDelCorreo, password);
        await account.adoptar(sesion);
        clearResetToken(); setTokenDelCorreo(""); setPassword("");
      }); }}>
        <label>Contraseña nueva<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <button className="button-primary" type="submit" disabled={ocupado || password.length < 8}>Guardar y entrar</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );

  if (estado.phase !== "anonymous") return (
    <section className="paper-section route-surface settings-section account-settings" aria-label="Tu cuenta" aria-busy={estado.phase === "working"}>
      <SectionHeading eyebrow="TU CUENTA" title={estado.email ?? "Sesión iniciada"} />
      <dl className="account-state">
        <div><dt>Estado</dt><dd>{estado.phase === "working" ? "Sincronizando…" : estado.phase === "offline" ? "Sin conexión" : estado.phase === "error" ? "Con un problema" : "Al día"}</dd></div>
        <div><dt>Última vez</dt><dd>{estado.lastSyncedAt ? new Date(estado.lastSyncedAt).toLocaleString("es-PE") : "Todavía ninguna"}</dd></div>
      </dl>
      <p className="account-note">
        Tus perfiles se guardan en tu cuenta, así que entran contigo desde cualquier navegador.
        Este servidor puede leerlos: es lo que permite devolverte el acceso si olvidas la contraseña.
      </p>
      {estado.message && <p className={estado.phase === "error" ? "form-error" : "account-note"} role={estado.phase === "error" ? "alert" : undefined}>{estado.message}</p>}
      <div className="panel-actions">
        <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void hacer(() => account.syncNow())}>Sincronizar ahora</button>
        <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void hacer(() => account.logout())}>Cerrar sesión</button>
      </div>
    </section>
  );

  return (
    <section className="paper-section route-surface settings-section account-settings" aria-label="Tu cuenta">
      <SectionHeading eyebrow="TU CUENTA" title={modo === "crear" ? "Crear una cuenta" : modo === "olvidada" ? "Recuperar el acceso" : "Entrar a tu cuenta"} />
      <p className="account-note">
        {modo === "crear"
          ? "Con cuenta, tus perfiles dejan de depender de este navegador: entras desde tu Mac, tu teléfono o cualquier otro y están ahí. Se guardan en el servidor, que puede leerlos — es lo que permite devolverte el acceso si olvidas la contraseña."
          : modo === "olvidada"
            ? "Te mandamos un enlace al correo. Vence en treinta minutos y sirve una sola vez."
            : "Sin cuenta la app funciona igual, pero los datos viven sólo en este navegador."}
      </p>

      <form className="account-form" onSubmit={(e) => { e.preventDefault(); void hacer(async () => {
        if (modo === "olvidada") { await requestPasswordReset(email); setAviso("Si ese correo tiene cuenta, el enlace ya va en camino."); return; }
        if (modo === "crear") await account.register(email, password);
        else await account.login(email, password);
        setPassword("");
      }); }}>
        <label>Correo<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {modo !== "olvidada" && (
          <label>
            Contraseña
            {/* `current-password` / `new-password` no es decoración: es lo que
                hace que Safari la guarde y la ofrezca después. */}
            <input type="password" autoComplete={modo === "crear" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        )}
        <button className="button-primary" type="submit" disabled={ocupado || !email.trim() || (modo !== "olvidada" && password.length < 8)}>
          {ocupado ? "Un momento…" : modo === "crear" ? "Crear cuenta" : modo === "olvidada" ? "Enviarme el enlace" : "Entrar"}
        </button>
      </form>

      {aviso && <p className="account-note" role="status">{aviso}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="account-switch">
        {modo !== "entrar" && <button type="button" className="row-action" onClick={() => { setModo("entrar"); setError(""); setAviso(""); }}>Ya tengo cuenta</button>}
        {modo !== "crear" && <button type="button" className="row-action" onClick={() => { setModo("crear"); setError(""); setAviso(""); }}>Crear una cuenta</button>}
        {modo !== "olvidada" && <button type="button" className="row-action" onClick={() => { setModo("olvidada"); setError(""); setAviso(""); }}>Olvidé mi contraseña</button>}
      </div>
    </section>
  );
}
