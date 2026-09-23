/* La puerta (ADR-0010, decisión de Gonzalo del 2026-09-20).
 *
 * «El entrar a tu cuenta debería ser un requisito para entrar a la aplicación
 * […] solo debería haber una pantalla de inicio con el logo y este, el correo
 * y la contraseña.»
 *
 * Así que esto NO es una pantalla más: es lo único que existe mientras no haya
 * sesión. Nada del producto se monta detrás — ni rutas, ni datos, ni el store
 * dibujado —, y por eso el corte vive por encima de `App` y no dentro.
 *
 * Una cosa que la puerta NO hace: pedir red. La sesión se guarda en el
 * aparato con su vencimiento, así que abrir la app sin señal entra igual y la
 * cuenta se pone al día después. Una puerta que dependiera del servidor
 * dejaría a alguien fuera de sus propios datos en el metro.
 */

import { useCallback, useEffect, useState } from "react";
import { FtMark } from "../components/Brand";
import { account } from "./controller";
import { RESET_EVENT, clearResetToken, confirmPasswordReset, mensajeParaLaPersona, requestPasswordReset, takeResetToken } from "./session";

type Modo = "entrar" | "crear" | "olvidada";

export function AccountGate() {
  const [modo, setModo] = useState<Modo>("entrar");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  /* «Recordarme y no cerrar sesión» (Gonzalo, antes del deploy): activado por
     defecto; se apaga en un aparato ajeno. */
  const [recordar, setRecordar] = useState(true);
  const [verClave, setVerClave] = useState(false);

  /* El código del enlace del correo lo recoge `captureResetToken` al arrancar,
     antes de que el enrutador descarte una ruta que no conoce. */
  const [tokenDelCorreo, setTokenDelCorreo] = useState(() => takeResetToken());
  useEffect(() => {
    const alLlegar = () => setTokenDelCorreo(takeResetToken());
    window.addEventListener(RESET_EVENT, alLlegar);
    return () => window.removeEventListener(RESET_EVENT, alLlegar);
  }, []);

  const hacer = useCallback(async (accion: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true); setError(""); setAviso("");
    try { await accion(); }
    catch (causa) { setError(mensajeParaLaPersona(causa, "No se pudo completar.")); }
    finally { setOcupado(false); }
  }, [ocupado]);

  const reponiendo = Boolean(tokenDelCorreo);
  const titulo = reponiendo ? "Nueva contraseña"
    : modo === "crear" ? "Crear una cuenta"
    : modo === "olvidada" ? "Recuperar el acceso"
    : "Iniciar sesión";
  const explicacion = reponiendo
    ? "El enlace sirve una sola vez. Al guardarla se cerrarán las sesiones abiertas con la anterior."
    : modo === "crear"
      ? "Tus perfiles se guardan en tu cuenta y te acompañan en cualquier navegador. El servidor puede leerlos: es lo que permite recuperar el acceso si olvidas la contraseña."
      : modo === "olvidada"
        ? "Te enviaremos un enlace a tu correo. Vence en treinta minutos y sirve una sola vez."
        : "Tus ingresos, gastos y deudas en un solo registro.";

  const enviar = () => void hacer(async () => {
    if (reponiendo) {
      const sesion = await confirmPasswordReset(tokenDelCorreo, password);
      /* El código se borra ANTES de adoptar la sesión. Adoptarla monta el
         producto, y `Root` cierra la sesión si encuentra un código sin usar
         —para que el enlace del correo funcione estando ya dentro—: dejarlo
         ahí un instante expulsaba a quien acababa de reponer su contraseña. */
      clearResetToken(); setTokenDelCorreo("");
      await account.adoptar(sesion);
      setPassword("");
      return;
    }
    if (modo === "olvidada") { await requestPasswordReset(email); setAviso("Si ese correo tiene cuenta, el enlace ya va en camino."); return; }
    if (modo === "crear") await account.register(email, password, recordar);
    else await account.login(email, password, recordar);
    setPassword("");
  });

  const listo = reponiendo ? password.length >= 8
    : modo === "olvidada" ? Boolean(email.trim())
    : Boolean(email.trim()) && password.length >= 8;

  const cambiarModo = (siguiente: Modo) => { setModo(siguiente); setError(""); setAviso(""); };

  /* Rehecha antes del deploy (Gonzalo: «le falta muchísimo para verse
     profesional, elegante, de un ingreso a una app»): la marca con su nombre,
     un título, el formulario con sus campos de la casa y una sola acción
     principal. Los enlaces secundarios, abajo y en voz baja. */
  return (
    <main className="account-gate gate">
      <div className="gate-frame">
        <header className="gate-brand">
          <FtMark className="account-gate-mark gate-mark" />
          <span className="gate-wordmark">FlowTracker</span>
        </header>

        <section className="account-gate-panel gate-panel" aria-label={titulo}>
          <h1 className="account-gate-title gate-title">{titulo}</h1>
          <p className="account-gate-note gate-lead">{explicacion}</p>

          <form className="account-form gate-form" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
            {!reponiendo && (
              <label className="field">
                <span>Correo</span>
                <input type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false}
                  placeholder="tu@correo.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
            )}
            {(reponiendo || modo !== "olvidada") && (
              <div className="field gate-password">
                <label htmlFor="gate-clave">{reponiendo ? "Contraseña nueva" : "Contraseña"}</label>
                <span className="gate-password-row">
                  {/* `current-password` / `new-password` no es decoración: es lo
                      que hace que Safari la guarde y la ofrezca la próxima vez. */}
                  <input id="gate-clave" type={verClave ? "text" : "password"} autoComplete={reponiendo || modo === "crear" ? "new-password" : "current-password"}
                    placeholder={reponiendo || modo === "crear" ? "Al menos 8 caracteres" : ""} value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" className="gate-reveal" aria-pressed={verClave} aria-controls="gate-clave" onClick={() => setVerClave((v) => !v)}>{verClave ? "Ocultar" : "Mostrar"}</button>
                </span>
              </div>
            )}
            {!reponiendo && modo === "entrar" && (
              <button type="button" className="gate-link gate-forgot" onClick={() => cambiarModo("olvidada")}>Olvidé mi contraseña</button>
            )}
            {!reponiendo && modo !== "olvidada" && (
              <label className="gate-remember">
                <span className="gate-remember-copy"><strong>Mantener la sesión iniciada</strong><small>Desactívalo en un aparato que no es tuyo.</small></span>
                <button type="button" role="switch" aria-checked={recordar} className={`toggle ${recordar ? "on" : ""}`} onClick={() => setRecordar((v) => !v)} aria-label="Mantener la sesión iniciada"><span /></button>
              </label>
            )}
            <button className="button-primary gate-submit" type="submit" disabled={ocupado || !listo}>
              {ocupado ? "Un momento…"
                : reponiendo ? "Guardar y entrar"
                : modo === "crear" ? "Crear cuenta"
                : modo === "olvidada" ? "Enviarme el enlace"
                : "Entrar"}
            </button>
          </form>

          {aviso && <p className="account-gate-note gate-status" role="status">{aviso}</p>}
          {error && <p className="form-error" role="alert">{error}</p>}

          {!reponiendo && (
            <div className="account-switch gate-switch">
              {modo === "entrar"
                ? <><span>¿No tienes cuenta?</span><button type="button" className="gate-link" onClick={() => cambiarModo("crear")}>Crear una cuenta</button></>
                : <><span>{modo === "crear" ? "¿Ya tienes cuenta?" : "¿Recordaste la contraseña?"}</span><button type="button" className="gate-link" onClick={() => cambiarModo("entrar")}>Ya tengo cuenta</button></>}
            </div>
          )}
        </section>

      </div>
    </main>
  );
}
