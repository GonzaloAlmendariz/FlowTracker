/* Ajustes › Cuenta › Anotar gastos desde el iPhone (ADR-0012).
 *
 * Escrito para quien no maneja herramientas técnicas (Gonzalo, 2026-12-20:
 * «la app la usa alguien que no tiene idea de cómo manejar algunas
 * herramientas»). Por eso: tres pasos, botones y palabras de todos los días.
 * Nada de «clave», «dirección», «buzón» ni comandos en el camino principal.
 * El comprobante y las automatizaciones quedan para después, plegados en «Más
 * formas de anotar»; el total del mes, crear un enlace nuevo y apagar, en
 * «Más opciones»; el comando para armar los atajos, sólo en la Mac.
 *
 * El enlace personal lleva dentro la llave del buzón. El servidor guarda sólo
 * su hash, así que se puede volver a copiar únicamente en el aparato donde se
 * activó (se recuerda junto a la sesión de la cuenta). Si se pierde, se crea
 * uno nuevo y el anterior deja de servir. */

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { account } from "./controller";
import { direccionDelBuzon, mensajeParaLaPersona, type EstadoBuzon } from "./session";
import { buzon, cambiarTotalDelMes, olvidarCategoriasSubidas, subirCategoriasDelAtajo } from "./buzon";
import { alCambiarEnlacePorRevisar, enlacePorRevisar, enlaceRevisado, queCambio } from "./enlaceVivo";
import { ENLACES_DE_ATAJOS } from "./atajosEnlaces";
import { store } from "../state/useStore";
import { IconBalance, IconDisclosure } from "../visual-kit/icons";
import { SettingRow, Toggle } from "../components/ProductPrimitives";

/** Lo de armar los atajos (un comando de la Mac) sólo tiene sentido para quien
 *  configura FlowTracker, en su Mac: se muestra en la app de escritorio de
 *  macOS o al desarrollar, nunca en el iPhone de alguien que sólo lo usa. */
const esLaMacDeQuienConfigura = (): boolean => {
  if (typeof window !== "undefined" && window.flowTrackerDesktop?.platform === "darwin") return true;
  const env = (import.meta as unknown as { env?: { DEV?: boolean; MODE?: string } }).env;
  return Boolean(env?.DEV && env.MODE !== "test");
};

const CLAVE_LOCAL = "flowtracker.buzon.clave";

/** La llave vive en este aparato junto a la sesión de la cuenta, que ya da
 *  más acceso que ella: dejarla aquí no abre nada nuevo. Si se crea otra en
 *  otro aparato, la de aquí deja de coincidir y no se ofrece. */
function claveGuardada(): { clave: string; createdAt: number } | null {
  try {
    const valor = JSON.parse(localStorage.getItem(CLAVE_LOCAL) ?? "null") as { clave?: unknown; createdAt?: unknown } | null;
    return valor && typeof valor.clave === "string" && /^fta_[A-Za-z0-9_-]{43}$/.test(valor.clave) && typeof valor.createdAt === "number"
      ? { clave: valor.clave, createdAt: valor.createdAt } : null;
  } catch { return null; }
}
function guardarClave(valor: { clave: string; createdAt: number } | null): void {
  try { if (valor) localStorage.setItem(CLAVE_LOCAL, JSON.stringify(valor)); else localStorage.removeItem(CLAVE_LOCAL); } catch { /* sin almacenamiento */ }
}

const fecha = (ms: number) => new Date(ms).toLocaleString("es-PE", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** `inicial`: el estado con que se dibuja antes de preguntar al servidor; lo
 *  usan la prueba de la pantalla y la vista previa. */
export function AtajosSettings({ inicial }: { inicial?: { estado?: EstadoBuzon; clave?: string; sinRespuesta?: boolean; paraQuienConfigura?: boolean } } = {}) {
  const paraQuienConfigura = inicial?.paraQuienConfigura ?? esLaMacDeQuienConfigura();
  const buzonActual = useSyncExternalStore(buzon.subscribe, buzon.getSnapshot, buzon.getSnapshot);
  const [estado, setEstado] = useState<EstadoBuzon | null>(inicial?.estado ?? null);
  const [claveNueva, setClaveNueva] = useState<string | null>(inicial?.clave ?? null);
  const [confirmando, setConfirmando] = useState<"nuevo" | "apagar" | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");

  /* La llave que conoce este aparato: la recién creada, o la guardada si sigue
     siendo la vigente. */
  const guardada = claveGuardada();
  const clave = claveNueva ?? (guardada && estado?.active && estado.createdAt === guardada.createdAt ? guardada.clave : null);
  const enlace = clave ? `${direccionDelBuzon()}/${clave}` : "";
  const comandoPersonal = enlace ? `npm run atajos:armar -- "${enlace}"` : "";

  /* Sin red el estado no llega: se dice y se ofrece reintentar, en vez de
     dejar «Activar» apagado sin explicación. */
  const [sinRespuesta, setSinRespuesta] = useState(inicial?.sinRespuesta ?? false);
  const recargar = useCallback(() => {
    setSinRespuesta(false);
    account.captureKeyStatus().then(setEstado).catch(() => { setEstado(null); setSinRespuesta(true); });
  }, []);
  useEffect(() => { if (!inicial?.estado && !inicial?.sinRespuesta) recargar(); }, [recargar, inicial?.estado, inicial?.sinRespuesta]);

  const hacer = async (accion: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true); setError(""); setAviso("");
    try { await accion(); }
    catch (causa) { setError(mensajeParaLaPersona(causa, "No se pudo completar. Revisa tu conexión e inténtalo otra vez.")); }
    finally { setOcupado(false); setConfirmando(null); }
  };

  const activar = () => void hacer(async () => {
    const nueva = await account.createCaptureKey();
    olvidarCategoriasSubidas();
    setClaveNueva(nueva.key);
    guardarClave({ clave: nueva.key, createdAt: nueva.createdAt });
    enlaceRevisado();
    /* La lista de categorías del atajo vive junto a la llave: se sube ya.
       Sólo desde un perfil personal, porque los gastos se anotan ahí; desde
       la casa se sube al abrir Inicio en el perfil personal. */
    const { registry, document } = store.getSnapshot();
    if (registry.profiles.find((p) => p.id === registry.activeProfileId)?.kind !== "shared") {
      await subirCategoriasDelAtajo(document, { forzar: true }).catch(() => {});
    }
    recargar();
  });

  /* «Copiado» en el mismo botón, un momento: el aviso de abajo queda fuera de
     la vista en un teléfono y la persona no sabe si funcionó. */
  const [copiado, setCopiado] = useState<"enlace" | "comando" | null>(null);
  useEffect(() => {
    if (!copiado) return;
    const t = setTimeout(() => setCopiado(null), 2_500);
    return () => clearTimeout(t);
  }, [copiado]);

  const copiar = (texto: string, cual: "enlace" | "comando") => {
    setError(""); setAviso("");
    const sinPortapapeles = () => setError('No se pudo copiar solo. Mantén presionado el texto de abajo y toca "Copiar".');
    /* Sin portapapeles (un navegador viejo o una página sin permiso) la
       promesa ni existe: se muestra el enlace para copiarlo a mano. */
    if (!navigator.clipboard?.writeText) { sinPortapapeles(); return; }
    navigator.clipboard.writeText(texto)
      .then(() => setCopiado(cual))
      .catch(sinPortapapeles);
  };

  const activo = Boolean(estado?.active || claveNueva);
  const totalActivo = Boolean(estado?.total);

  const cambiarTotal = (encender: boolean) => void hacer(async () => {
    const { registry, document } = store.getSnapshot();
    const personal = registry.profiles.find((p) => p.id === registry.activeProfileId)?.kind !== "shared";
    await cambiarTotalDelMes(document, encender, personal);
    setEstado((actual) => (actual ? { ...actual, total: encender } : actual));
    setAviso(encender ? "Listo: el aviso dirá cuánto llevas este mes." : "Listo: el aviso ya no dice el total.");
  });

  /* Cambió la contraseña y el enlace es de antes: se pregunta arriba, con los
     mismos botones de «Más opciones». */
  const revision = useSyncExternalStore(alCambiarEnlacePorRevisar, enlacePorRevisar, enlacePorRevisar);
  const porRevisar = estado?.active ? revision : null;
  const botonesDelEnlace = confirmando === "nuevo" ? (
    <div className="panel-actions">
      <p className="account-note">Los atajos que ya agregaste dejan de funcionar hasta que los vuelvas a agregar con el enlace nuevo. El total del mes se apaga.</p>
      <button className="button-secondary" type="button" disabled={ocupado} onClick={activar}>Sí, crear uno nuevo</button>
      <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Cancelar</button>
    </div>
  ) : confirmando === "apagar" ? (
    <div className="panel-actions">
      <p className="account-note">Los atajos dejan de mandar gastos. Lo que ya llegó sigue en Inicio.</p>
      <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void hacer(async () => {
        await account.deleteCaptureKey();
        olvidarCategoriasSubidas();
        setClaveNueva(null);
        guardarClave(null);
        enlaceRevisado();
        setAviso("Listo, quedó apagado.");
        recargar();
      })}>Sí, apagar</button>
      <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Cancelar</button>
    </div>
  ) : (
    <div className="panel-actions">
      <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando("nuevo")}>Crear un enlace nuevo</button>
      <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando("apagar")}>Apagar</button>
    </div>
  );

  const funcionando = Boolean(estado?.lastUsedAt);
  const esperando = buzonActual.items.length;
  /* Hecho con lo que ya usa Ajustes › Cuenta: el estado en `account-state`,
     cada parte separada como `account-house`, notas `account-note`, la fila
     de ajuste `SettingRow` con su interruptor, y los botones del kit en
     `panel-actions`. Sin pasos numerados con marcas ni botones con forma de
     enlace (docs/guia-diseno.md).

     El camino principal es corto a propósito (Doc «Primeros pasos», tropiezo
     9): copiar el enlace, agregar «Gasto rápido» y ponerlo en la pantalla de
     inicio. El comprobante, las automatizaciones y el total del mes quedan
     plegados para después, y lo de la Mac sólo se ve en la Mac. */
  return (
    <div className="account-houses atajos-settings">
      <h3>Anotar gastos desde el iPhone</h3>
      <p className="account-note">
        Anota un gasto en dos toques desde la pantalla de inicio del iPhone.
        Todo llega a Inicio para que lo revises: nada se anota solo.
      </p>

      {estado?.active && (
        <dl className="account-state">
          <div><dt>Estado</dt><dd>{funcionando ? "Funcionando" : "Activo, sin gastos todavía"}</dd></div>
          {funcionando && <div><dt>Último gasto</dt><dd>{fecha(estado.lastUsedAt!)}</dd></div>}
          {esperando > 0 && <div><dt>En Inicio</dt><dd>{esperando === 1 ? "1 gasto por revisar" : `${esperando} gastos por revisar`}</dd></div>}
        </dl>
      )}

      {porRevisar && (
        <div className="account-house" role="status">
          <strong>Tu enlace sigue activo</strong>
          <p className="account-note">{queCambio(porRevisar.motivo)}, pero el enlace de los atajos funciona aparte. Si alguien más pudo verlo, crea uno nuevo o apágalo. Si no, déjalo como está.</p>
          {!confirmando && (
            <div className="panel-actions">
              <button className="button-primary" type="button" disabled={ocupado} onClick={enlaceRevisado}>Dejarlo como está</button>
            </div>
          )}
          {botonesDelEnlace}
        </div>
      )}

      {!activo && sinRespuesta ? (
        <div className="panel-actions">
          <p className="account-note">No se pudo revisar si está activo. Revisa tu conexión.</p>
          <button className="button-secondary" type="button" onClick={recargar}>Intentar de nuevo</button>
        </div>
      ) : !activo ? (
        <div className="panel-actions">
          <button className="button-primary" type="button" disabled={ocupado || !estado} onClick={activar}>Activar</button>
        </div>
      ) : (
        <>
          <div className="account-house">
            <strong>Copia tu enlace</strong>
            {clave ? (
              <>
                <p className="account-note">Es solo tuyo: no lo compartas.</p>
                <div className="panel-actions">
                  <button className="button-primary" type="button" onClick={() => copiar(enlace, "enlace")}>
                    {copiado === "enlace" ? "Copiado" : "Copiar mi enlace"}
                  </button>
                </div>
                <input className="atajos-enlace" readOnly value={enlace} aria-label="Tu enlace" onFocus={(e) => e.currentTarget.select()} />
              </>
            ) : (
              <p className="account-note">
                Tu enlace solo se puede copiar en el aparato donde lo activaste. Para copiarlo aquí, {porRevisar ? 'toca' : 'abre "Más opciones" y toca'} "Crear un enlace nuevo"; después vuelve a agregar "Gasto rápido".
              </p>
            )}
          </div>
          <div className="account-house">
            <strong>Agrega "Gasto rápido"</strong>
            {ENLACES_DE_ATAJOS.gastoRapido ? (
              <>
                <p className="account-note">
                  Se abre la app Atajos. Toca "Agregar atajo". Cuando te pida tu enlace, mantén presionado el espacio en blanco, toca "Pegar" y luego "Listo".
                </p>
                <div className="panel-actions">
                  <a className="button-secondary" href={ENLACES_DE_ATAJOS.gastoRapido} target="_blank" rel="noreferrer">Agregar "Gasto rápido"</a>
                </div>
              </>
            ) : (
              <p className="account-note">
                El botón para agregarlo todavía no está listo. Mientras tanto, anota tus gastos en FlowTracker con el botón +.
              </p>
            )}
          </div>
          <div className="account-house">
            <strong>Ponlo en tu pantalla de inicio</strong>
            <p className="account-note">
              Mantén presionado un espacio vacío de la pantalla de inicio, toca "Editar" y luego "Agregar widget". Busca "Atajos" y elige "Gasto rápido".
            </p>
          </div>

          <details className="personal-sync-advanced atajos-guia">
            <summary><IconDisclosure aria-hidden="true" /> Más formas de anotar</summary>
            <div>
              <p className="account-note"><strong>Con la captura de un comprobante de Yape o Plin.</strong> Abre la captura, toca el botón de compartir y elige "Comprobante".</p>
              {ENLACES_DE_ATAJOS.comprobante && (
                <div className="panel-actions">
                  <a className="button-secondary" href={ENLACES_DE_ATAJOS.comprobante} target="_blank" rel="noreferrer">Agregar "Comprobante"</a>
                </div>
              )}
              <p className="account-note"><strong>Sin abrir nada, al pagar con Apple Pay, Yape o Plin.</strong> Se arma una vez en la app Atajos, en la pestaña "Automatización".</p>
              <p className="account-note">Con Yape: toca "Nueva automatización" y elige "App". Elige Yape y marca "Se cierra". Elige "Ejecutar inmediatamente". Como acción, elige "Ejecutar atajo", luego "Gasto rápido", y escribe <code>Yape</code> donde dice entrada.</p>
              <p className="account-note">Con Plin: está dentro de la app de tu banco. Haz lo mismo con esa app y escribe <code>Plin</code>.</p>
              <p className="account-note">Con Apple Pay: elige "Wallet" y tus tarjetas. Los pasos están en la guía de FlowTracker; conviene que los haga quien configura la app.</p>
            </div>
          </details>
        </>
      )}

      {activo && (
        <details className="personal-sync-advanced atajos-guia">
          <summary><IconDisclosure aria-hidden="true" /> Más opciones</summary>
          <div>
          {estado?.active && (
            <>
              <SettingRow icon={IconBalance} title="Total del mes en el aviso"
                detail="El aviso del iPhone dice también cuánto llevas gastado este mes. Cualquiera que tenga tu enlace también podrá ver ese total.">
                <Toggle checked={totalActivo} disabled={ocupado} onChange={cambiarTotal} label="Mostrar el total del mes en el aviso del iPhone" />
              </SettingRow>
              {totalActivo && ENLACES_DE_ATAJOS.cuantoLlevo && (
                <div className="panel-actions">
                  <a className="button-secondary" href={ENLACES_DE_ATAJOS.cuantoLlevo} target="_blank" rel="noreferrer">Agregar "¿Cuánto llevo?"</a>
                </div>
              )}
            </>
          )}

          {/* Para quien arma los atajos: sólo en la app de la Mac (o al
              desarrollar). En el iPhone de cualquiera no aparece un comando. */}
          {paraQuienConfigura && (
            <>
              <p className="account-note"><strong>Para quien configura FlowTracker.</strong> En esta Mac, dentro de la carpeta de FlowTracker, <code>npm run atajos:armar</code> arma los atajos para compartir y los deja en iCloud Drive. Agrégalos en tu iPhone, copia el enlace de iCloud de cada uno y ponlos en <code>src/account/atajosEnlaces.ts</code>: entonces aparecen los botones para agregarlos. La guía completa está en <code>docs/atajos-ios.md</code>.</p>
              {comandoPersonal && (
                <div className="panel-actions">
                  <button className="button-secondary" type="button" onClick={() => copiar(comandoPersonal, "comando")}>
                    {copiado === "comando" ? "Copiado" : "Copiar comando para la Mac"}
                  </button>
                </div>
              )}
            </>
          )}

          {!porRevisar && botonesDelEnlace}
          </div>
        </details>
      )}

      {aviso && <p className="account-note" role="status">{aviso}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
