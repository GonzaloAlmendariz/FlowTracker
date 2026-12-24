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

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Eye, EyeOff, LinkIcon, Lock, MailCheck } from "../vendor/lucide-react";
import { FtMark } from "../components/Brand";
import { FieldError, focusFirstInvalid } from "../components/FormFeedback";
import { ToqueIPhone } from "../components/ProductPrimitives";
import { account } from "./controller";
import { OtraCuentaSinCopia, duenoOculto, leerCierre, type SinCopia } from "./localWipe";
import { abiertaComoApp, aparatoConocido, guardarVerificacion, olvidarVerificacion, puedeInstalarEnIphone, verificacionPendiente } from "./device";
import { ArteFlujo, ArteUnion } from "./EntradaArte";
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
  /* Mientras se lee, la pantalla ya es la de una invitación: antes salía
     "Iniciar sesión" y a medio segundo cambiaba entera. */
  const [leyendo, setLeyendo] = useState(() => Boolean(takeInvitationToken()));
  /* "invitado": se llegó por una invitación desde el iPhone y conviene instalar
     ANTES de crear la cuenta; después habría que entrar dos veces. Sólo si la
     invitación lleva su correo: sin él, la app instalada no la encontraría. */
  const [instalable] = useState(puedeInstalarEnIphone);
  const [instalando, setInstalando] = useState(false);
  useEffect(() => {
    const leer = () => {
      const token = takeInvitationToken();
      if (!token) return;
      setLeyendo(true);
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
        .catch((causa) => { clearInvitationToken(); setInvitacionFallida(mensajeParaLaPersona(causa, "No se pudo leer la invitación.")); })
        .finally(() => setLeyendo(false));
    };
    leer();
    window.addEventListener(RESET_EVENT, leer);
    return () => window.removeEventListener(RESET_EVENT, leer);
  }, []);
  const [password, setPassword] = useState("");
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [faltas, setFaltas] = useState<{ email?: string; clave?: string; codigo?: string }>({});
  const casillas = useRef<HTMLInputElement>(null);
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

  /* Por qué se cerró la sesión y qué falta subir. Se cuenta una vez: detrás de
     la puerta nada cambia. */
  const [cierre] = useState(() => {
    const motivo = leerCierre();
    const { registros = 0 } = account.sinSubirAqui();
    const correo = duenoOculto();
    if (!motivo && !(registros && correo)) return null;
    return { titulo: motivo === "vencida" ? "Sesión vencida" : "Sesión cerrada", registros, correo };
  });
  /* Entró otra cuenta y aquí queda algo de la anterior que no está en otra parte. */
  const [ajena, setAjena] = useState<OtraCuentaSinCopia | null>(null);

  const hacer = useCallback(async (accion: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true); setError(""); setAviso(""); setFaltas({});
    try { await accion(); }
    catch (causa) {
      if (causa instanceof OtraCuentaSinCopia) { setPassword(""); setCodigo(""); olvidarVerificacion(); setAjena(causa); }
      else setError(mensajeParaLaPersona(causa, "No se pudo completar."));
    }
    finally { setOcupado(false); }
  }, [ocupado]);

  const reponiendo = Boolean(tokenDelCorreo);
  const claveNueva = reponiendo || modo === "crear";
  const mostrarInstalar = instalando && !reponiendo && modo !== "verificar";
  const titulo = ajena ? "Datos de otra cuenta"
    : reponiendo ? "Nueva contraseña"
    : mostrarInstalar ? "Instalar en tu iPhone"
    : modo === "verificar" ? "Confirma tu correo"
    : invitacion && modo === "crear" ? "Crea tu cuenta"
    : modo === "crear" ? "Crear una cuenta"
    : modo === "olvidada" ? "Recuperar contraseña"
    : "Iniciar sesión";
  /* Que el servidor puede leer los datos se dice ANTES de escribir nada
     (ADR-0010), y a quien llega invitado también. Lo demás sobra: Gonzalo pidió
     etiquetas de banco, no frases que expliquen (2026-12-22). */
  const lectura = <>Tus datos se guardan en tu cuenta. <span className="acceso-junto">El servidor puede leerlos.</span></>;
  const explicacion = ajena ? "Este aparato guarda datos que no tienen copia."
    : reponiendo ? "Se cerrarán tus otras sesiones."
    : mostrarInstalar ? "Si ya está instalada, ábrela desde su ícono."
    : modo === "verificar" ? <>Código de 6 cifras enviado a <strong>{email.trim() || "tu correo"}</strong></>
    : modo === "crear" ? (recienInstalada && !invitacion ? <>Si te invitaron, usa el correo de la invitación. {lectura}</> : lectura)
    : modo === "olvidada" ? "Te enviaremos un enlace. Vence en 30 minutos."
    : null;

  const esperarCodigo = () => {
    guardarVerificacion({ email, remember: recordar });
    setModo("verificar"); setEsperaReenvio(45);
  };

  /* Con la sexta cifra se comprueba solo. Si no era, las casillas se vacían
     para escribirlo de nuevo sin borrar una por una. */
  const verificar = (cifras: string) => void hacer(async () => {
    try { await account.verify(email, cifras, recordar); }
    catch (causa) { setCodigo(""); casillas.current?.focus(); throw causa; }
    olvidarVerificacion();
    setPassword(""); setCodigo("");
  });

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
    if (modo === "olvidada") { await requestPasswordReset(email); setAviso("Si el correo tiene cuenta, te llegará el enlace."); return; }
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
    setAviso("Código nuevo enviado. El anterior ya no sirve.");
  });

  /* El botón nunca se apaga: apagado no decía qué faltaba. Al tocarlo se
     señala el campo, con lo que hay que escribir en él. */
  const alEnviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    if (modo === "verificar" && !reponiendo) {
      if (codigo.length === 6) { verificar(codigo); return; }
      setFaltas({ codigo: "Escribe las seis cifras." }); casillas.current?.focus();
      return;
    }
    const correo = email.trim();
    const nuevas = {
      email: reponiendo ? undefined : !correo ? "Escribe tu correo." : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo) ? "Correo no válido." : undefined,
      clave: !reponiendo && modo === "olvidada" ? undefined
        : reponiendo || modo === "crear" ? (password.length < 8 ? "Mínimo 8 caracteres." : undefined)
        : !password ? "Escribe tu contraseña." : undefined
    };
    if (nuevas.email || nuevas.clave) { setError(""); setFaltas(nuevas); focusFirstInvalid(formulario); return; }
    enviar();
  };

  const cambiarModo = (siguiente: Modo) => { setModo(siguiente); setError(""); setAviso(""); setFaltas({}); };

  const abriendo = leyendo && !invitacion && !reponiendo && modo !== "verificar";
  const conInvitacion = (invitacion != null || abriendo) && !reponiendo;
  /* Con una invitación, el título de la pantalla es la invitación. */
  const Titulo = conInvitacion ? "h2" : "h1";

  /* Dos caras de una sola tarjeta: a la izquierda qué es esto (la marca, o
     quién te invita y a qué), a la derecha lo que hay que hacer. En el teléfono
     la primera va arriba. Una acción principal, y las demás en una fila de
     botones iguales debajo. */
  return (
    <main className="account-gate acceso">
      <div className={`acceso-marco${conInvitacion ? " con-invitacion" : ""}`}>
        <header className="acceso-cara">
          <div className="acceso-marca"><FtMark aria-hidden="true" /><span>FlowTracker</span></div>
          {conInvitacion ? (
            <div className="gate-invite acceso-invitacion">
              <ArteUnion de={invitacion?.inviterName} esperando={!invitacion} />
              {invitacion ? <>
                <h1>{invitacion.inviterName ?? "Alguien"} te invitó a {invitacion.label}</h1>
                <p>Gastos compartidos de la casa. <span className="acceso-junto">Vence el {fechaDia(invitacion.expiresAt)}.</span></p>
              </> : <h1 role="status">Abriendo la invitación</h1>}
            </div>
          ) : <>
            <ArteFlujo />
            <p className="acceso-lema">Ingresos y gastos en orden</p>
          </>}
        </header>

        {abriendo ? (
          <section className="acceso-panel acceso-espera" aria-hidden="true"><i /><i /><i /><i /></section>
        ) : (
        <section className="acceso-panel" aria-label={titulo}>
          <div className="acceso-titulo" key={titulo}>
            <Titulo>{titulo}</Titulo>
            {explicacion && <p>{explicacion}</p>}
          </div>
          {invitacionFallida && !reponiendo && <p className="acceso-aviso es-neutro" role="alert"><LinkIcon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{invitacionFallida}</span></p>}

          {ajena ? <OtraCuenta sinCopia={ajena.sinCopia} ocupado={ocupado} error={error}
            onVolver={() => { void account.noAdoptar(ajena.sesion); setAjena(null); setEmail(""); cambiarModo("entrar"); }}
            onBorrar={() => void hacer(() => account.adoptar(ajena.sesion, { borrarAjenos: true }))} />
          : mostrarInstalar ? <InstallSteps email={invitacion?.inviteeEmail} onUseHere={() => setInstalando(false)} /> : <>
          {cierre && modo === "entrar" && !reponiendo && !invitacion && (
            <div className="acceso-aviso es-neutro" role="status"><Lock size={18} strokeWidth={1.8} aria-hidden="true" /><span><strong>{cierre.titulo}</strong>
              {cierre.registros > 0 && <> {cierre.registros === 1 ? "1 registro sin subir en este aparato. Se sube" : `${cierre.registros} registros sin subir en este aparato. Se suben`} al entrar{cierre.correo ? ` con ${cierre.correo}` : ""}.</>}</span></div>
          )}
          <form className="account-form acceso-form" noValidate onSubmit={alEnviar}>
            {modo === "verificar" && !reponiendo && (
              <label className={`acceso-codigo${(error || faltas.codigo) && !codigo ? " is-error" : ""}`}>
                <span>Código</span>
                {/* Un solo campo de verdad —así el iPhone lo rellena desde el
                    correo y se puede pegar entero—, dibujado en seis casillas. */}
                <span className="acceso-casillas">
                  <input ref={casillas} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" autoFocus aria-invalid={Boolean(faltas.codigo)} aria-describedby={faltas.codigo ? "gate-codigo-falta" : undefined}
                    onFocus={() => setCodigoEnfocado(true)} onBlur={() => setCodigoEnfocado(false)}
                    value={codigo} onChange={(e) => {
                      const cifras = e.target.value.replace(/[^\d]/g, "").slice(0, 6);
                      setCodigo(cifras);
                      if (cifras) { setError(""); setFaltas({}); }
                      if (cifras.length === 6 && codigo.length < 6) verificar(cifras);
                    }} />
                  {Array.from({ length: 6 }, (_, i) => (
                    <span key={i} aria-hidden="true" className={codigoEnfocado && i === Math.min(codigo.length, 5) ? "es-actual" : undefined}>{codigo[i] ?? ""}</span>
                  ))}
                </span>
                <FieldError id="gate-codigo-falta">{faltas.codigo}</FieldError>
              </label>
            )}
            {!reponiendo && modo !== "verificar" && (
              <label className={`field${faltas.email ? " is-error" : ""}`}>
                <span>Correo</span>
                <input type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false}
                  placeholder="tu@correo.com" value={email} aria-invalid={Boolean(faltas.email)} aria-describedby={faltas.email ? "gate-correo-falta" : undefined}
                  onChange={(e) => { setEmail(e.target.value); if (faltas.email) setFaltas((f) => ({ ...f, email: undefined })); }} />
                <FieldError id="gate-correo-falta">{faltas.email}</FieldError>
              </label>
            )}
            {(reponiendo || (modo !== "olvidada" && modo !== "verificar")) && (
              <div className={`field acceso-clave${faltas.clave ? " is-error" : ""}`}>
                <label htmlFor="gate-clave">{reponiendo ? "Contraseña nueva" : "Contraseña"}</label>
                <span>
                  {/* `current-password` / `new-password` no es decoración: es lo
                      que hace que Safari la guarde y la ofrezca la próxima vez. */}
                  <input id="gate-clave" type={verClave ? "text" : "password"} autoComplete={claveNueva ? "new-password" : "current-password"}
                    value={password} aria-invalid={Boolean(faltas.clave)} aria-describedby={faltas.clave ? "gate-clave-falta" : claveNueva ? "gate-clave-regla" : undefined}
                    onChange={(e) => { setPassword(e.target.value); if (faltas.clave) setFaltas((f) => ({ ...f, clave: undefined })); }} />
                  <button type="button" aria-pressed={verClave} aria-controls="gate-clave" aria-label="Mostrar la contraseña" title={verClave ? "Ocultar la contraseña" : "Mostrar la contraseña"} onClick={() => setVerClave((v) => !v)}>
                    {verClave ? <EyeOff size={20} strokeWidth={1.8} aria-hidden="true" /> : <Eye size={20} strokeWidth={1.8} aria-hidden="true" />}
                  </button>
                </span>
                {faltas.clave ? <FieldError id="gate-clave-falta">{faltas.clave}</FieldError>
                  : claveNueva && <small id="gate-clave-regla" className={`acceso-regla${password.length >= 8 ? " es-cumplida" : ""}`}><Check size={14} strokeWidth={2.4} aria-hidden="true" />Mínimo 8 caracteres</small>}
              </div>
            )}
            {!reponiendo && modo !== "olvidada" && modo !== "verificar" && (
              <label className="acceso-recordar">
                <span>Mantener la sesión iniciada</span>
                <button type="button" role="switch" aria-checked={recordar} className={`toggle ${recordar ? "on" : ""}`} onClick={() => setRecordar((v) => !v)} aria-label="Mantener la sesión iniciada"><span /><ToqueIPhone /></button>
              </label>
            )}
            {aviso && <p className="acceso-aviso" role="status">{modo === "olvidada" ? <MailCheck size={18} strokeWidth={1.8} aria-hidden="true" /> : <Check size={18} strokeWidth={2} aria-hidden="true" />}<span>{aviso}</span></p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button-primary gate-submit acceso-enviar" type="submit" disabled={ocupado}>
              {ocupado ? "Un momento"
                : reponiendo ? "Guardar y entrar"
                : modo === "verificar" ? "Confirmar y entrar"
                : modo === "crear" ? "Crear cuenta"
                : modo === "olvidada" ? "Enviarme el enlace"
                : "Entrar"}
            </button>
          </form>

          {!reponiendo && (
            <div className="acceso-otras">
              {modo === "verificar" ? <>
                <button type="button" className="button-secondary" disabled={ocupado || esperaReenvio > 0} onClick={reenviar}>
                  {esperaReenvio > 0 ? `Otro código en ${esperaReenvio} s` : "Enviar otro código"}
                </button>
                <button type="button" className="button-secondary" onClick={() => { olvidarVerificacion(); cambiarModo(invitacion || recienInstalada ? "crear" : "entrar"); setCodigo(""); }}>Usar otro correo</button>
              </> : modo === "entrar" ? <>
                <button type="button" className="button-secondary" onClick={() => cambiarModo("olvidada")}>Olvidé mi contraseña</button>
                <button type="button" className="button-secondary" onClick={() => cambiarModo("crear")}>Crear una cuenta</button>
              </> : (
                <button type="button" className="button-secondary" onClick={() => cambiarModo("entrar")}>{modo === "crear" ? "Ya tengo cuenta" : "Volver"}</button>
              )}
              {instalable && !invitacion && modo !== "verificar" && (
                <button type="button" className="button-secondary es-ancho" onClick={() => setInstalando(true)}>Instalar en tu iPhone</button>
              )}
            </div>
          )}
          {!reponiendo && modo === "verificar" && (
            <p className="acceso-ayuda">Si no llega, revisa Promociones o Spam. Si ya tenías cuenta, te enviamos un enlace para entrar.</p>
          )}
          </>}
        </section>
        )}
      </div>
    </main>
  );
}

/** Lo que la otra cuenta tiene solo en este aparato: cuánto, y sin nombres ni montos. */
export function OtraCuenta({ sinCopia, ocupado, error, onVolver, onBorrar }: { sinCopia: SinCopia; ocupado: boolean; error?: string; onVolver: () => void; onBorrar: () => void }) {
  const { fotos, registros, cambios, deOtraCasa } = sinCopia;
  const filas = [
    registros ? ["Registros sin subir", registros] : cambios ? ["Cambios sin subir", registros === undefined ? "Por comprobar" : "Sí"] : null,
    deOtraCasa ? ["Registros de una casa anterior", deOtraCasa] : null,
    fotos ? ["Fotos de vouchers", fotos] : null
  ].filter((fila): fila is [string, string | number] => fila != null);
  return (
    <div className="acceso-ajena">
      <dl>{filas.map(([nombre, valor]) => <div key={nombre}><dt>{nombre}</dt><dd>{valor}</dd></div>)}</dl>
      <p>Para conservarlos, la otra persona debe entrar primero en este aparato. Si continúas, se borran.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button-primary acceso-enviar" type="button" disabled={ocupado} onClick={onVolver}>Conservar y volver</button>
      <button className="button-danger acceso-enviar" type="button" disabled={ocupado} onClick={onBorrar}>Borrar y entrar</button>
    </div>
  );
}
