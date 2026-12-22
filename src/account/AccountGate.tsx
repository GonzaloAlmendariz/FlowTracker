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
import { Check, Eye, EyeOff, MailCheck } from "../vendor/lucide-react";
import { FtMark } from "../components/Brand";
import { account } from "./controller";
import { abiertaComoApp, aparatoConocido, guardarVerificacion, olvidarVerificacion, puedeInstalarEnIphone, verificacionPendiente } from "./device";
import { ArteReparto, ArteUnion } from "./EntradaArte";
import { InstallSteps } from "./InstallSteps";
import { pedirRevisarEnlace } from "./enlaceVivo";
import { RESET_EVENT, clearInvitationToken, clearResetToken, confirmPasswordReset, mensajeParaLaPersona, previewInvitation, requestPasswordReset, takeInvitationToken, takeResetToken, type VistaInvitacion } from "./session";

type Modo = "entrar" | "crear" | "olvidada" | "verificar";

const fechaDia = (ms: number) => new Date(ms).toLocaleDateString("es-PE", { day: "numeric", month: "long" }).replace(/ /g, "\u00a0");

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
  const [codigoEnfocado, setCodigoEnfocado] = useState(false);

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
    : invitacion && modo === "crear" ? "Crea tu cuenta"
    : modo === "crear" ? "Crear una cuenta"
    : modo === "olvidada" ? "Recuperar el acceso"
    : "Iniciar sesión";
  /* Que el servidor puede leer los perfiles se dice ANTES de escribir nada
     (ADR-0010), y a quien llega invitado también. */
  const explicacion = reponiendo
    ? "El enlace sirve una sola vez. Al guardarla se cerrarán las sesiones abiertas con la anterior."
    : mostrarInstalar
      ? "Se abre como cualquier app y te evita entrar dos veces. Si ya la tienes, ábrela desde su ícono."
    : modo === "verificar"
      ? <>Escribe el código de seis cifras que enviamos a <strong>{email.trim() || "tu correo"}</strong>.</>
    : invitacion && modo === "crear"
      ? "Al terminar entrarás directamente a la casa. El servidor puede leer tus perfiles: así recuperas el acceso si olvidas la contraseña."
    : invitacion && modo === "entrar"
      ? "Entrarás directamente a la casa."
    : modo === "crear" && recienInstalada
      ? "Si te invitaron a una casa, usa el correo de la invitación. El servidor puede leer tus perfiles: así recuperas el acceso si olvidas la contraseña."
    : modo === "crear"
      ? "Tus perfiles te acompañan en cualquier navegador. El servidor puede leerlos: así recuperas el acceso si olvidas la contraseña."
      : modo === "olvidada"
        ? "Te enviaremos un enlace a tu correo. Vence en treinta minutos y sirve una sola vez."
        : null;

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

  const conInvitacion = invitacion != null && !reponiendo;
  /* Con una invitación, el título de la pantalla es la invitación. */
  const Titulo = conInvitacion ? "h2" : "h1";

  /* Dos caras de una sola tarjeta: a la izquierda qué es esto (la marca, o
     quién te invita y a qué), a la derecha lo que hay que hacer. En el teléfono
     la primera va arriba. Una acción principal, y las demás en una fila de
     botones iguales debajo. */
  return (
    <main className="account-gate entrada">
      <div className={`entrada-marco${conInvitacion ? " con-invitacion" : ""}`}>
        <header className="entrada-cara">
          <div className="entrada-marca"><FtMark aria-hidden="true" /><span>FlowTracker</span></div>
          {conInvitacion ? (
            <div className="gate-invite entrada-invitacion">
              <ArteUnion de={invitacion.inviterName} />
              <h1>{invitacion.inviterName ?? "Alguien"} te invitó a {invitacion.label}</h1>
              <p>Para llevar juntos los gastos de la casa y los aportes de cada uno. Vence el {fechaDia(invitacion.expiresAt)}.</p>
            </div>
          ) : <>
            <ArteReparto />
            <p className="entrada-lema">Tus ingresos, gastos y deudas en un solo registro.</p>
          </>}
        </header>

        <section className="entrada-panel" aria-label={titulo}>
          <div className="entrada-titulo" key={titulo}>
            <Titulo>{titulo}</Titulo>
            {explicacion && <p>{explicacion}</p>}
          </div>
          {invitacionFallida && !reponiendo && <p className="form-error" role="alert">{invitacionFallida}</p>}

          {mostrarInstalar ? <InstallSteps email={invitacion?.inviteeEmail} onUseHere={() => setInstalando(false)} /> : <>
          <form className="account-form entrada-form" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
            {modo === "verificar" && !reponiendo && (
              <label className="entrada-codigo">
                <span>Código</span>
                {/* Un solo campo de verdad —así el iPhone lo rellena desde el
                    correo y se puede pegar entero—, dibujado en seis casillas. */}
                <span className="entrada-casillas">
                  <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" autoFocus
                    onFocus={() => setCodigoEnfocado(true)} onBlur={() => setCodigoEnfocado(false)}
                    value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/[^\d]/g, "").slice(0, 6))} />
                  {Array.from({ length: 6 }, (_, i) => (
                    <span key={i} aria-hidden="true" className={codigoEnfocado && i === Math.min(codigo.length, 5) ? "es-actual" : undefined}>{codigo[i] ?? ""}</span>
                  ))}
                </span>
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
              <div className="field entrada-clave">
                <label htmlFor="gate-clave">{reponiendo ? "Contraseña nueva" : "Contraseña"}</label>
                <span>
                  {/* `current-password` / `new-password` no es decoración: es lo
                      que hace que Safari la guarde y la ofrezca la próxima vez. */}
                  <input id="gate-clave" type={verClave ? "text" : "password"} autoComplete={reponiendo || modo === "crear" ? "new-password" : "current-password"}
                    placeholder={reponiendo || modo === "crear" ? "Al menos 8 caracteres" : ""} value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" aria-pressed={verClave} aria-controls="gate-clave" aria-label="Mostrar la contraseña" title={verClave ? "Ocultar la contraseña" : "Mostrar la contraseña"} onClick={() => setVerClave((v) => !v)}>
                    {verClave ? <EyeOff size={20} strokeWidth={1.8} aria-hidden="true" /> : <Eye size={20} strokeWidth={1.8} aria-hidden="true" />}
                  </button>
                </span>
              </div>
            )}
            {!reponiendo && modo !== "olvidada" && modo !== "verificar" && (
              <label className="entrada-recordar">
                <span><strong>Mantener la sesión iniciada</strong><small>Desactívalo en un aparato que no es tuyo.</small></span>
                <button type="button" role="switch" aria-checked={recordar} className={`toggle ${recordar ? "on" : ""}`} onClick={() => setRecordar((v) => !v)} aria-label="Mantener la sesión iniciada"><span /></button>
              </label>
            )}
            {aviso && <p className="entrada-aviso" role="status">{modo === "olvidada" ? <MailCheck size={18} strokeWidth={1.8} aria-hidden="true" /> : <Check size={18} strokeWidth={2} aria-hidden="true" />}<span>{aviso}</span></p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button-primary gate-submit entrada-enviar" type="submit" disabled={ocupado || !listo}>
              {ocupado ? "Un momento…"
                : reponiendo ? "Guardar y entrar"
                : modo === "verificar" ? "Confirmar y entrar"
                : modo === "crear" ? "Crear cuenta"
                : modo === "olvidada" ? "Enviarme el enlace"
                : "Entrar"}
            </button>
          </form>

          {!reponiendo && (
            <div className="entrada-otras">
              {modo === "verificar" ? <>
                <button type="button" className="button-secondary" disabled={ocupado || esperaReenvio > 0} onClick={reenviar}>
                  {esperaReenvio > 0 ? `Otro código en ${esperaReenvio} s` : "Enviar otro código"}
                </button>
                <button type="button" className="button-secondary" onClick={() => { olvidarVerificacion(); cambiarModo(invitacion || recienInstalada ? "crear" : "entrar"); setCodigo(""); }}>Usar otro correo</button>
              </> : modo === "entrar" ? <>
                <button type="button" className="button-secondary" onClick={() => cambiarModo("olvidada")}>Olvidé mi contraseña</button>
                <button type="button" className="button-secondary" onClick={() => cambiarModo("crear")}>Crear una cuenta</button>
              </> : (
                <button type="button" className="button-secondary" onClick={() => cambiarModo("entrar")}>{modo === "crear" ? "Ya tengo cuenta" : "Volver a iniciar sesión"}</button>
              )}
              {instalable && !invitacion && modo !== "verificar" && (
                <button type="button" className="button-secondary es-ancho" onClick={() => setInstalando(true)}>Ponerla en mi pantalla de inicio</button>
              )}
            </div>
          )}
          {!reponiendo && modo === "verificar" && (
            <p className="entrada-ayuda">Si no lo ves, revisa Promociones o Spam. Si ese correo ya tenía cuenta, en vez del código te llegó un enlace para entrar.</p>
          )}
          </>}
        </section>
      </div>
    </main>
  );
}
