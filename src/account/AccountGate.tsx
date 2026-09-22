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
  const titulo = reponiendo ? "Elige una contraseña nueva"
    : modo === "crear" ? "Crea tu cuenta"
    : modo === "olvidada" ? "Recupera el acceso"
    : "Entra a FlowTracker";
  const explicacion = reponiendo
    ? "El enlace sirve una sola vez. Al guardarla se cerrarán las sesiones abiertas con la anterior."
    : modo === "crear"
      ? "Tus perfiles se guardan en tu cuenta y entran contigo desde cualquier navegador. El servidor puede leerlos: es lo que permite devolverte el acceso si olvidas la contraseña."
      : modo === "olvidada"
        ? "Te mandamos un enlace al correo. Vence en treinta minutos y sirve una sola vez."
        : "Tus ingresos, tus gastos y tu deuda, en un mismo registro.";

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
    if (modo === "crear") await account.register(email, password);
    else await account.login(email, password);
    setPassword("");
  });

  const listo = reponiendo ? password.length >= 8
    : modo === "olvidada" ? Boolean(email.trim())
    : Boolean(email.trim()) && password.length >= 8;

  return (
    <main className="account-gate">
      <section className="account-gate-panel" aria-label={titulo}>
        <FtMark className="account-gate-mark" />
        <h1 className="account-gate-title">{titulo}</h1>
        <p className="account-gate-note">{explicacion}</p>

        <form className="account-form" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
          {!reponiendo && (
            <label>
              Correo
              <input type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false}
                value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
          )}
          {(reponiendo || modo !== "olvidada") && (
            <label>
              {reponiendo ? "Contraseña nueva" : "Contraseña"}
              {/* `current-password` / `new-password` no es decoración: es lo que
                  hace que Safari la guarde y la ofrezca la próxima vez. */}
              <input type="password" autoComplete={reponiendo || modo === "crear" ? "new-password" : "current-password"}
                value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
          )}
          <button className="button-primary" type="submit" disabled={ocupado || !listo}>
            {ocupado ? "Un momento…"
              : reponiendo ? "Guardar y entrar"
              : modo === "crear" ? "Crear cuenta"
              : modo === "olvidada" ? "Enviarme el enlace"
              : "Entrar"}
          </button>
        </form>

        {aviso && <p className="account-gate-note" role="status">{aviso}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}

        {!reponiendo && (
          <div className="account-switch">
            {modo !== "entrar" && <button type="button" onClick={() => { setModo("entrar"); setError(""); setAviso(""); }}>Ya tengo cuenta</button>}
            {modo !== "crear" && <button type="button" onClick={() => { setModo("crear"); setError(""); setAviso(""); }}>Crear una cuenta</button>}
            {modo !== "olvidada" && <button type="button" onClick={() => { setModo("olvidada"); setError(""); setAviso(""); }}>Olvidé mi contraseña</button>}
          </div>
        )}
      </section>
    </main>
  );
}
