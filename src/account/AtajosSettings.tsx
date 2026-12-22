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

import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { account } from "./controller";
import { direccionDelBuzon, mensajeParaLaPersona, type EstadoBuzon } from "./session";
import { buzon, cambiarTotalDelMes, olvidarCategoriasSubidas, subirCategoriasDelAtajo } from "./buzon";
import { alCambiarEnlacePorRevisar, enlacePorRevisar, enlaceRevisado, queCambio } from "./enlaceVivo";
import { ENLACES_DE_ATAJOS } from "./atajosEnlaces";
import { store } from "../state/useStore";
import { IconAdd, IconBalance, IconCard, IconContinue, IconCopy, IconDisclosure, IconOffline, IconOverview, IconReports, IconSettings, IconTransactions, IconWallet } from "../visual-kit/icons";
import { SettingRow, Toggle } from "../components/ProductPrimitives";
import { FtMark } from "../components/Brand";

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

/** Cuándo llegó el último gasto, como se diría: "Hoy, 10:41 a. m.". */
export function cuandoLlego(ms: number, ahora = Date.now()): string {
  const cuando = new Date(ms);
  const hora = cuando.toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit" });
  const ayer = new Date(ahora); ayer.setDate(ayer.getDate() - 1);
  const dia = cuando.toDateString() === new Date(ahora).toDateString() ? "Hoy"
    : cuando.toDateString() === ayer.toDateString() ? "Ayer"
    : cuando.toLocaleDateString("es-PE", { day: "numeric", month: "long" });
  return `${dia}, ${hora}`;
}

/** El camino que se toca dentro del iPhone, paso a paso y a la vista: antes
 *  iba en una frase con seis nombres entre comas. */
function Ruta({ pasos }: { pasos: string[] }) {
  return (
    <div className="atajos-ruta" role="list" aria-label="Qué tocar en el iPhone">
      {pasos.map((paso, i) => <span role="listitem" key={paso}>{paso}{i < pasos.length - 1 && <IconContinue aria-hidden="true" />}</span>)}
    </div>
  );
}

/** Cómo se ve el aviso del iPhone al anotar. Las palabras son las que manda el
 *  servidor (`capture.js`); con el total encendido, cambia aquí mismo. */
function EjemploDeAviso({ conTotal }: { conTotal: boolean }) {
  return (
    <figure className="atajos-ejemplo">
      <figcaption>Ejemplo del aviso</figcaption>
      <div>
        <span className="atajos-ejemplo-marca" aria-hidden="true"><FtMark /></span>
        <p><strong>FlowTracker</strong><span>{"Listo: S/\u00a018.50 en Tambo. "}{conTotal ? "Este mes llevas S/\u00a0640.00." : "Revísalo en FlowTracker."}</span></p>
      </div>
    </figure>
  );
}

/** Lo que se abre sólo cuando hace falta: una fila entera que se aprieta. */
function Pliegue({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="atajos-pliegue">
      <summary>{titulo}<IconDisclosure aria-hidden="true" /></summary>
      <div>{children}</div>
    </details>
  );
}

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

  const [sinCopia, setSinCopia] = useState(false);
  const copiar = (texto: string, cual: "enlace" | "comando") => {
    setError(""); setAviso("");
    const sinPortapapeles = () => { setSinCopia(true); setError('No se pudo copiar solo. Mantén presionado el enlace y toca "Copiar".'); };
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
    <>
      <p className="account-note">Los atajos que agregaste dejan de funcionar hasta que los vuelvas a agregar. El total del mes se apaga.</p>
      <div className="panel-actions">
        <button className="button-secondary" type="button" disabled={ocupado} onClick={activar}>Sí, crear uno nuevo</button>
        <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Cancelar</button>
      </div>
    </>
  ) : confirmando === "apagar" ? (
    <>
      <p className="account-note">Los atajos dejan de mandar gastos. Lo que ya llegó sigue en Inicio.</p>
      <div className="panel-actions">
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
    </>
  ) : (
    <div className="panel-actions">
      <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando("nuevo")}>Crear un enlace nuevo</button>
      <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando("apagar")}>Apagar</button>
    </div>
  );

  const funcionando = Boolean(estado?.lastUsedAt);
  const esperando = buzonActual.items.length;
  const situacion = !activo && sinRespuesta ? null
    : !estado && !claveNueva ? { texto: "Revisando", tono: "" }
    : !activo ? { texto: "Apagado", tono: "" }
    : funcionando ? { texto: "Funcionando", tono: "es-bien" }
    : { texto: "Sin gastos aún", tono: "es-pendiente" };

  /* El camino para dejarlo andando: copiar el enlace, agregar "Gasto rápido"
     y ponerlo en la pantalla de inicio (Doc "Primeros pasos", tropiezo 9). */
  const configurar = (
    <>
      <SettingRow icon={IconCopy} title="Tu enlace"
        detail={clave ? "Solo tuyo. Lo pegas al agregar el atajo." : porRevisar ? 'Se copia solo en el aparato donde lo activaste. Para copiarlo aquí, toca "Crear un enlace nuevo".' : 'Se copia solo en el aparato donde lo activaste. Crea otro en "Más opciones".'}>
        {clave && (
          <button className={funcionando ? "button-secondary atajos-copiar" : "button-primary atajos-copiar"} type="button" onClick={() => copiar(enlace, "enlace")}>
            {copiado === "enlace" ? "Copiado" : "Copiar"}
          </button>
        )}
      </SettingRow>
      {/* Si el teléfono no deja copiar solo, el enlace se muestra para copiarlo a mano. */}
      {clave && sinCopia && <input className="atajos-enlace" readOnly value={enlace} aria-label="Tu enlace" onFocus={(e) => e.currentTarget.select()} />}
      <SettingRow icon={IconAdd} title='Agregar "Gasto rápido"'
        detail={ENLACES_DE_ATAJOS.gastoRapido ? 'Se abre Atajos. Toca "Agregar atajo" y pega tu enlace.' : 'Pide el atajo a quien configura tu FlowTracker. Al agregarlo, pega tu enlace.'}>
        {ENLACES_DE_ATAJOS.gastoRapido && <a className="button-secondary" href={ENLACES_DE_ATAJOS.gastoRapido} target="_blank" rel="noreferrer">Agregar</a>}
      </SettingRow>
      <SettingRow icon={IconOverview} title="En tu pantalla de inicio" detail="Para anotar en dos toques, sin abrir la app.">
        <Ruta pasos={["Mantén presionado", "Editar", "Agregar widget", "Atajos"]} />
      </SettingRow>
    </>
  );

  /* Una cabecera con el estado al lado, y grupos de filas de ajuste
     (`SettingRow`) como el resto de Ajustes. Mientras falta el primer gasto, lo
     principal es configurarlo; cuando ya funciona, eso se pliega y arriba queda
     lo que sí cambia: el último gasto y lo que espera en Inicio.

     Nada de párrafos seguidos ni pasos numerados (Gonzalo, 21 dic.: «todo
     parece escrito en Word»). El comprobante, las automatizaciones y el total
     del mes quedan plegados; lo de la Mac sólo se ve en la Mac. */
  return (
    <div className="account-houses atajos-settings">
      <header className="atajos-cabecera">
        <h3>Anotar desde el iPhone</h3>
        {situacion && <span className={`atajos-estado ${situacion.tono}`.trim()} role="status">{situacion.texto}</span>}
      </header>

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
        <div className="atajos-grupo">
          <SettingRow icon={IconOffline} title="Sin conexión" detail="No se pudo revisar si está activo.">
            <button className="button-secondary" type="button" onClick={recargar}>Reintentar</button>
          </SettingRow>
        </div>
      ) : !activo ? (
        <div className="atajos-grupo atajos-invitacion">
          <EjemploDeAviso conTotal={false} />
          <div>
            <p><strong>Anota en dos toques</strong><span>Eliges el monto y la categoría sin abrir la app. Lo revisas en Inicio antes de que cuente.</span></p>
            <button className="button-primary" type="button" disabled={ocupado || !estado} onClick={activar}>Activar</button>
          </div>
        </div>
      ) : funcionando ? (
        <div className="atajos-grupo">
          <dl className="atajos-datos">
            <div><dt>Último gasto</dt><dd>{cuandoLlego(estado!.lastUsedAt!)}</dd></div>
          </dl>
          {esperando > 0 && (
            <a className="atajos-pendientes" href="#inicio/resumen">
              <span>En Inicio</span><strong>{esperando === 1 ? "1 por revisar" : `${esperando} por revisar`}</strong><IconContinue aria-hidden="true" />
            </a>
          )}
        </div>
      ) : (
        <div className="atajos-grupo">{configurar}</div>
      )}

      {activo && (
        <div className="atajos-grupo">
          {funcionando && <Pliegue titulo="Configurar otro iPhone">{configurar}</Pliegue>}

          <Pliegue titulo="Más formas de anotar">
            <SettingRow icon={IconTransactions} title="Comprobante de Yape o Plin" detail='Comparte la captura y elige "Comprobante".'>
              {ENLACES_DE_ATAJOS.comprobante ? <a className="button-secondary" href={ENLACES_DE_ATAJOS.comprobante} target="_blank" rel="noreferrer">Agregar</a> : null}
            </SettingRow>
            <SettingRow icon={IconWallet} title="Al cerrar Yape o Plin" detail='En la app Atajos, con la entrada "Yape". Para Plin, elige la app de tu banco y la entrada "Plin".'>
              <Ruta pasos={["Automatización", "App", "Yape", "Se cierra", "Ejecutar inmediatamente", "Gasto rápido"]} />
            </SettingRow>
            <SettingRow icon={IconCard} title="Al pagar con Apple Pay" detail='Con la automatización "Wallet". Conviene que la arme quien configura la app.'>
              {null}
            </SettingRow>
          </Pliegue>

          <Pliegue titulo="Más opciones">
            {estado?.active && (
              <>
                <SettingRow icon={IconBalance} title="Total del mes"
                  detail="Sale en el aviso. Cualquiera que tenga tu enlace también podrá ver ese total.">
                  <Toggle checked={totalActivo} disabled={ocupado} onChange={cambiarTotal} label="Mostrar el total del mes en el aviso del iPhone" />
                </SettingRow>
                <EjemploDeAviso conTotal={totalActivo} />
                {totalActivo && ENLACES_DE_ATAJOS.cuantoLlevo && (
                  <SettingRow icon={IconReports} title='Atajo "¿Cuánto llevo?"' detail="Te dice el total cuando lo tocas.">
                    <a className="button-secondary" href={ENLACES_DE_ATAJOS.cuantoLlevo} target="_blank" rel="noreferrer">Agregar</a>
                  </SettingRow>
                )}
              </>
            )}

            {/* Para quien arma los atajos: sólo en la app de la Mac (o al
                desarrollar). En el iPhone de cualquiera no aparece un comando. */}
            {paraQuienConfigura && (
              <SettingRow icon={IconSettings} title="Armar los atajos en esta Mac"
                detail={"En la carpeta de FlowTracker: npm run atajos:armar. Los enlaces de iCloud van en src/account/atajosEnlaces.ts."}>
                {comandoPersonal ? (
                  <button className="button-secondary atajos-comando" type="button" onClick={() => copiar(comandoPersonal, "comando")}>
                    {copiado === "comando" ? "Copiado" : "Copiar comando"}
                  </button>
                ) : null}
              </SettingRow>
            )}

            {!porRevisar && botonesDelEnlace}
          </Pliegue>
        </div>
      )}

      {aviso && <p className="account-note" role="status">{aviso}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
