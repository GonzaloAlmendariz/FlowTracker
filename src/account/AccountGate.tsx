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
import { abiertaComoApp, aparatoConocido, guardarVerificacion, olvidarVerificacion, puedeInstalarEnIphone, verificacionPendiente } from "./device";
import { InstallSteps } from "./InstallSteps";
import { pedirRevisarEnlace } from "./enlaceVivo";
import { RESET_EVENT, clearInvitationToken, clearResetToken, confirmPasswordReset, mensajeParaLaPersona, previewInvitation, requestPasswordReset, takeInvitationToken, takeResetToken, type VistaInvitacion } from "./session";

type Modo = "entrar" | "crear" | "olvidada" | "verificar";

const fechaLarga = (ms: number) => new Date(ms).toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" });

export function AccountGate() {
  /* Un código a medio escribir manda sobre todo lo demás: se vuelve a él aunque
     iOS haya cerrado la app mientras se buscaba en el correo. Y quien abre la
     app recién instalada, en un aparato donde nadie entró, casi siempre viene
     a crear su cuenta: "Iniciar sesión" lo dejaba ante una puerta ajena. */
  const [pendiente] = useState(verificacionPendiente);
  const [recienInstalada] = useState(() => abiertaComoApp() && !aparatoConocido());
  const [modo, setModo] = useState<Modo>(pendiente ? "verificar" : recienInstalada ? "crear" : "entrar");
  const [email, setEmail] = useState(pendiente?.email ?? "");
  const [codigo, setCodigo] = useState("");
  /* Pedir otro código tiene su espera: el servidor no manda dos en menos de
     un minuto, y un botón que no hace nada parece roto. */
  const [esperaReenvio, setEsperaReenvio] = useState(0);
  useEffect(() => {
    if (esperaReenvio <= 0) return;
    const t = setTimeout(() => setEsperaReenvio((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [esperaReenvio]);

  /* Quien llega desde el enlace de una invitación ve A QUÉ lo invitan antes
     de nada, con su correo ya escrito. Antes veía la pantalla de entrada de
     siempre, sin una palabra de la invitación, y no sabía qué hacer. */
  const [invitacion, setInvitacion] = useState<VistaInvitacion | null>(null);
  const [invitacionFallida, setInvitacionFallida] = useState("");
  /* "invitado": se llegó por una invitación desde el iPhone y conviene instalar
     ANTES de crear la cuenta; después habría que entrar dos veces. Sólo si la
     invitación lleva su correo: sin él, la app instalada no la encontraría. */
  const [instalable] = useState(puedeInstalarEnIphone);
  const [instalando, setInstalando] = useState(false);
  useEffect(() => {
    const leer = () => {
      const token = takeInvitationToken();
      if (!token) return;
      previewInvitation(token)
        .then((vista) => {
          setInvitacion(vista); setInvitacionFallida("");
          /* Con un código ya pedido para ese correo, se sigue ahí. */
          const aMedias = verificacionPendiente();
          if (aMedias && (!vista.inviteeEmail || aMedias.email.toLowerCase() === vista.inviteeEmail)) return;
          if (vista.inviteeEmail) setEmail(vista.inviteeEmail);
          setModo("crear");
          setInstalando(puedeInstalarEnIphone() && Boolean(vista.inviteeEmail));
        })
        .catch((causa) => { clearInvitationToken(); setInvitacionFallida(mensajeParaLaPersona(causa, "No se pudo leer la invitación.")); });
    };
    leer();
    window.addEventListener(RESET_EVENT, leer);
    return () => window.removeEventListener(RESET_EVENT, leer);
  }, []);
  const [password, setPassword] = useState("");
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  /* «Recordarme y no cerrar sesión» (Gonzalo, antes del deploy): activado por
     defecto; se apaga en un aparato ajeno. */
  const [recordar, setRecordar] = useState(pendiente?.remember ?? true);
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
  const mostrarInstalar = instalando && !reponiendo && modo !== "verificar";
  const titulo = reponiendo ? "Nueva contraseña"
    : mostrarInstalar ? "Pon FlowTracker en tu iPhone"
    : modo === "verificar" ? "Confirma tu correo"
    : invitacion && modo === "crear" ? `Únete a ${invitacion.label}`
    : modo === "crear" ? "Crear una cuenta"
    : modo === "olvidada" ? "Recuperar el acceso"
    : "Iniciar sesión";
  const explicacion = reponiendo
    ? "El enlace sirve una sola vez. Al guardarla se cerrarán las sesiones abiertas con la anterior."
    : mostrarInstalar
      ? "Se abre como cualquier app y te evita entrar dos veces. Si ya la tienes en tu pantalla de inicio, ábrela desde ahí."
    : modo === "verificar"
      ? `Te enviamos un código de seis cifras a ${email.trim() || "tu correo"}. Escríbelo para terminar. Si no lo ves, revisa Promociones o Spam. Si ese correo ya tenía cuenta, en vez del código te llegó un enlace para entrar.`
    : invitacion && modo === "crear"
      ? "Crea tu cuenta con este correo. Al terminar entrarás directamente a la casa."
    : invitacion
      ? "Inicia sesión y entrarás directamente a la casa."
    : modo === "crear" && recienInstalada
      ? "Si te invitaron a una casa, usa el correo al que te llegó la invitación: te espera al entrar."
    : modo === "crear"
      ? "Tus perfiles se guardan en tu cuenta y te acompañan en cualquier navegador. El servidor puede leerlos: es lo que permite recuperar el acceso si olvidas la contraseña."
      : modo === "olvidada"
        ? "Te enviaremos un enlace a tu correo. Vence en treinta minutos y sirve una sola vez."
        : "Tus ingresos, gastos y deudas en un solo registro.";

  const esperarCodigo = () => {
    guardarVerificacion({ email, remember: recordar });
    setModo("verificar"); setEsperaReenvio(45);
  };

  const enviar = () => void hacer(async () => {
    if (reponiendo) {
      const sesion = await confirmPasswordReset(tokenDelCorreo, password);
      /* El código se borra ANTES de adoptar la sesión. Adoptarla monta el
         producto, y `Root` cierra la sesión si encuentra un código sin usar
         —para que el enlace del correo funcione estando ya dentro—: dejarlo
         ahí un instante expulsaba a quien acababa de reponer su contraseña. */
      clearResetToken(); setTokenDelCorreo("");
      await account.adoptar(sesion);
      pedirRevisarEnlace("clave");
      setPassword("");
      return;
    }
    if (modo === "olvidada") { await requestPasswordReset(email); setAviso("Si ese correo tiene cuenta, el enlace ya va en camino."); return; }
    if (modo === "verificar") {
      await account.verify(email, codigo, recordar);
      olvidarVerificacion();
      setPassword(""); setCodigo("");
      return;
    }
    if (modo === "crear") {
      const creada = await account.register(email, password, recordar);
      if (creada.devCode) setCodigo(creada.devCode);
      esperarCodigo();
      return;
    }
    try {
      await account.login(email, password, recordar);
    } catch (causa) {
      /* Una cuenta creada y sin confirmar: el servidor ya mandó otro código,
         así que se pasa directo a escribirlo en vez de sólo avisar. */
      if ((causa as { code?: string }).code === "email-unverified") {
        const devCode = (causa as { devCode?: string }).devCode;
        if (devCode) setCodigo(devCode);
        esperarCodigo();
        return;
      }
      throw causa;
    }
    olvidarVerificacion();
    setPassword("");
  });

  const reenviar = () => void hacer(async () => {
    const r = await account.resendCode(email);
    if (r.devCode) setCodigo(r.devCode);
    guardarVerificacion({ email, remember: recordar });
    setEsperaReenvio(45);
    setAviso("Te enviamos un código nuevo. El anterior ya no sirve.");
  });

  const listo = reponiendo ? password.length >= 8
    : modo === "verificar" ? codigo.replace(/\D/g, "").length === 6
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
          {invitacion && !reponiendo && modo !== "verificar" && (
            <div className="gate-invite" role="note">
              <span className="gate-invite-mark" aria-hidden="true">{(invitacion.label.trim()[0] ?? "C").toLocaleUpperCase("es-PE")}</span>
              <p><strong>{invitacion.inviterName ?? "Alguien"} te invitó a {invitacion.label}</strong>
                <small>Para llevar juntos los gastos de la casa y los aportes de cada uno. Vence el {fechaLarga(invitacion.expiresAt)}.</small></p>
            </div>
          )}
          {invitacionFallida && !reponiendo && (
            <p className="form-error gate-invite-error" role="alert">{invitacionFallida}</p>
          )}
          <h1 className="account-gate-title gate-title">{titulo}</h1>
          <p className="account-gate-note gate-lead">{explicacion}</p>

          {mostrarInstalar ? <InstallSteps email={invitacion?.inviteeEmail} onUseHere={() => setInstalando(false)} /> : <>
          <form className="account-form gate-form" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
            {modo === "verificar" && !reponiendo && (
              <label className="field gate-code">
                <span>Código</span>
                <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={7} placeholder="000000" autoFocus
                  value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/[^\d]/g, "").slice(0, 6))} />
              </label>
            )}
            {!reponiendo && modo !== "verificar" && (
              <label className="field">
                <span>Correo</span>
                <input type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false}
                  placeholder="tu@correo.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
            )}
            {(reponiendo || (modo !== "olvidada" && modo !== "verificar")) && (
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
              <button type="button" className="button-secondary gate-forgot" onClick={() => cambiarModo("olvidada")}>Olvidé mi contraseña</button>
            )}
            {!reponiendo && modo !== "olvidada" && modo !== "verificar" && (
              <label className="gate-remember">
                <span className="gate-remember-copy"><strong>Mantener la sesión iniciada</strong><small>Desactívalo en un aparato que no es tuyo.</small></span>
                <button type="button" role="switch" aria-checked={recordar} className={`toggle ${recordar ? "on" : ""}`} onClick={() => setRecordar((v) => !v)} aria-label="Mantener la sesión iniciada"><span /></button>
              </label>
            )}
            <button className="button-primary gate-submit" type="submit" disabled={ocupado || !listo}>
              {ocupado ? "Un momento…"
                : reponiendo ? "Guardar y entrar"
                : modo === "verificar" ? "Confirmar y entrar"
                : modo === "crear" ? "Crear cuenta"
                : modo === "olvidada" ? "Enviarme el enlace"
                : "Entrar"}
            </button>
          </form>

          {aviso && <p className="account-gate-note gate-status" role="status">{aviso}</p>}
          {error && <p className="form-error" role="alert">{error}</p>}

          {!reponiendo && modo === "verificar" && (
            <div className="account-switch gate-switch gate-switch-stack">
              <button type="button" className="button-secondary" disabled={ocupado || esperaReenvio > 0} onClick={reenviar}>
                {esperaReenvio > 0 ? `Enviar otro código (${esperaReenvio} s)` : "Enviar otro código"}
              </button>
              <button type="button" className="button-secondary" onClick={() => { olvidarVerificacion(); cambiarModo(invitacion || recienInstalada ? "crear" : "entrar"); setCodigo(""); }}>Usar otro correo</button>
            </div>
          )}

          {!reponiendo && modo !== "verificar" && (
            <div className="account-switch gate-switch">
              {modo === "entrar"
                ? <><span>¿No tienes cuenta?</span><button type="button" className="button-secondary" onClick={() => cambiarModo("crear")}>Crear una cuenta</button></>
                : <><span>{modo === "crear" ? "¿Ya tienes cuenta?" : "¿Recordaste la contraseña?"}</span><button type="button" className="button-secondary" onClick={() => cambiarModo("entrar")}>Ya tengo cuenta</button></>}
            </div>
          )}
          {instalable && !invitacion && !reponiendo && modo !== "verificar" && (
            <button type="button" className="button-secondary gate-install-open" onClick={() => setInstalando(true)}>Ponerla en mi pantalla de inicio</button>
          )}
          </>}
        </section>

      </div>
    </main>
  );
}
