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

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { account } from "./controller";
import { direccionDelBuzon, mensajeParaLaPersona, type EstadoBuzon } from "./session";
import { buzon, cambiarTotalDelMes, olvidarCategoriasSubidas, subirCategoriasDelAtajo } from "./buzon";
import { alCambiarEnlacePorRevisar, enlacePorRevisar, enlaceRevisado } from "./enlaceVivo";
import { AccionesDelEnlace, EnlacePorRevisarAviso } from "./EnlaceDelIphone";
import { ENLACES_DE_ATAJOS, hayEnlacesDeAtajos } from "./atajosEnlaces";
import { store, useStore } from "../state/useStore";
import { IconAdd, IconBalance, IconCard, IconContinue, IconCopy, IconDisclosure, IconOffline, IconReports, IconSettings, IconTransactions, IconWallet } from "../visual-kit/icons";
import { Select } from "../components/Select";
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
function Ruta({ titulo, pasos }: { titulo?: string; pasos: string[] }) {
  return (
    <div className="atajos-ruta" role="list" aria-label={titulo ?? "Qué tocar en el iPhone"}>
      {titulo && <small aria-hidden="true">{titulo}</small>}
      {pasos.map((paso, i) => <span role="listitem" key={paso}>{paso}{i < pasos.length - 1 && <IconContinue aria-hidden="true" />}</span>)}
    </div>
  );
}

/** Los nombres que la persona va a leer en su iPhone, que puede estar en
 *  inglés aunque FlowTracker esté en español. */
function nombresEnAtajos() {
  const enIngles = typeof navigator !== "undefined" && /^en\b/i.test(navigator.language ?? "");
  return enIngles
    ? { app: "Shortcuts", alPagar: "When Any Card is tapped", automatizacion: "Automation", editar: "Edit", agregarWidget: "Add Widget", cierra: "Is Closed" }
    : { app: "Atajos", alPagar: "Flecha de Wallet", automatizacion: "Automatización", editar: "Editar", agregarWidget: "Agregar widget", cierra: "Se cierra" };
}

/** Cómo se ve el aviso del iPhone al anotar. Las palabras son las que manda el
 *  servidor (`capture.js`); con el total encendido, cambia aquí mismo. */
function EjemploDeAviso({ conTotal }: { conTotal: boolean }) {
  return (
    <figure className="atajos-ejemplo">
      <figcaption>Ejemplo del aviso</figcaption>
      <div>
        <span className="atajos-ejemplo-marca" aria-hidden="true"><FtMark /></span>
        <p><strong>FlowTracker</strong><span>{"Listo: S/\u00a018.50 en Tambo. "}Confírmalo en FlowTracker.{conTotal ? " Este mes llevas S/\u00a0640.00 confirmados." : ""}</span></p>
      </div>
    </figure>
  );
}

/** De qué cuenta sale cada billetera. Es la misma relación de Cuentas y medios,
 *  puesta donde se necesita: con ella, lo que manda el atajo cae siempre en la
 *  cuenta correcta (Gonzalo, 22 dic.: «el usuario lo hace y así ya sabe el
 *  atajo»). Con dos Plin, cada uno tiene su fila. */
function CuentasDeLosMedios() {
  const { document: doc, registry } = useStore();
  if (registry.profiles.find((p) => p.id === registry.activeProfileId)?.kind === "shared") return null;
  const vivo = (r: { deletedAt?: number; archived?: boolean }) => r.deletedAt == null && !r.archived;
  const medios = (doc.paymentInstruments ?? []).filter((m) => vivo(m) && (m.kind === "wallet" || /plin/i.test(m.name)));
  const cuentas = doc.accounts.filter((a) => vivo(a) && a.kind !== "cash" && a.liquidity !== "caja");
  if (!medios.length || !cuentas.length) return null;
  const variasMonedas = new Set(cuentas.map((a) => a.currency)).size > 1;
  const opciones = cuentas.map((a) => ({ value: a.id, label: variasMonedas ? `${a.name} (${a.currency === "PEN" ? "soles" : a.currency === "USD" ? "dólares" : a.currency})` : a.name, emoji: a.emoji }));
  return (
    <div className="atajos-grupo">
      {medios.map((m) => (
        <SettingRow key={m.id} icon={IconWallet} title={m.name} detail="Usa siempre esta cuenta.">
          <Select quiet value={cuentas.some((a) => a.id === m.accountId) ? m.accountId! : ""} placeholder="Elegir cuenta" ariaLabel={`Cuenta de ${m.name}`} options={opciones}
            onChange={(accountId) => { store.upsertInstrument({ id: m.id, name: m.name, accountId }); }} />
        </SettingRow>
      ))}
    </div>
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
    finally { setOcupado(false); }
  };

  const activar = () => hacer(async () => {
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

  /* Cambió la contraseña y el enlace es de antes: se pregunta arriba, con las
     mismas acciones de «Más opciones». */
  const revision = useSyncExternalStore(alCambiarEnlacePorRevisar, enlacePorRevisar, enlacePorRevisar);
  const porRevisar = estado?.active ? revision : null;
  const apagar = () => hacer(async () => {
    await account.deleteCaptureKey();
    olvidarCategoriasSubidas();
    setClaveNueva(null);
    guardarClave(null);
    enlaceRevisado();
    setAviso("Listo, quedó apagado.");
    recargar();
  });

  const funcionando = Boolean(estado?.lastUsedAt);
  /* Lo ya anotado sigue un rato en el buzón, por si se deshace: no se cuenta,
     igual que en Inicio. */
  const esperando = useMemo(() => {
    if (!buzonActual.items.length) return 0;
    const libros = store.getSnapshot().registry.profiles.map((perfil) => store.documentOf(perfil.id)).filter((libro) => libro != null);
    const { ocultos } = buzon.revisar(libros, buzonActual.items);
    return buzonActual.items.filter((item) => !ocultos.has(item.id)).length;
  }, [buzonActual.items]);
  const situacion = !activo && sinRespuesta ? null
    : !estado && !claveNueva ? { texto: "Revisando", tono: "" }
    : !activo ? { texto: "Apagado", tono: "" }
    : funcionando ? { texto: "Funcionando", tono: "es-bien" }
    : { texto: "Sin gastos aún", tono: "es-pendiente" };

  /* "Agregar" hace las dos cosas: copia el enlace y abre Atajos, que lo pide.
     Sin la llave en este aparato no hay qué pegar, y sin el atajo publicado no
     hay qué abrir: se dice, en vez de mandar a la persona a pedirlo. */
  const agregar = (url: string | undefined, principal = false) => (
    !url ? <span className="atajos-falta">Aún no disponible</span>
      : !clave ? null
      : <a className={principal ? "button-primary" : "button-secondary"} href={url} target="_blank" rel="noreferrer" onClick={() => copiar(enlace, "enlace")}>Agregar</a>
  );
  const enlaceAMano = clave && sinCopia && <input className="atajos-enlace" readOnly value={enlace} aria-label="Tu enlace" onFocus={(e) => e.currentTarget.select()} />;
  const enAtajos = nombresEnAtajos();

  /* Lo automático va primero (Gonzalo, 22 dic.: quiere que el supermercado se
     registre solo). "Gasto rápido" cubre lo que no pasa por Apple Pay. */
  const configurar = (
    <>
      {!clave && (
        <SettingRow icon={IconCopy} title="Tu enlace" detail={`Solo está en el aparato donde lo activaste. Para usar este, crea uno nuevo${porRevisar ? "." : ' en "Más opciones".'}`}>
          {null}
        </SettingRow>
      )}
      <SettingRow icon={IconCard} title="Apple Pay" detail="Cada pago se registra solo.">
        {agregar(ENLACES_DE_ATAJOS.pagoApplePay, !funcionando)}
        {ENLACES_DE_ATAJOS.pagoApplePay && <Ruta titulo="Encender la automatización" pasos={[enAtajos.app, "Pago con Apple Pay", enAtajos.alPagar, enAtajos.automatizacion]} />}
      </SettingRow>
      <SettingRow icon={IconAdd} title="Gasto rápido" detail="Para efectivo, Yape o compras en línea: monto y categoría.">
        {agregar(ENLACES_DE_ATAJOS.gastoRapido)}
        {ENLACES_DE_ATAJOS.gastoRapido && <Ruta titulo="En tu pantalla de inicio" pasos={["Mantén presionado", enAtajos.editar, enAtajos.agregarWidget, enAtajos.app]} />}
      </SettingRow>
      {clave && hayEnlacesDeAtajos() && <p className="atajos-pie">Al tocar "Agregar" se copia tu enlace. Pégalo cuando Atajos lo pida.</p>}
    </>
  );

  /* Una cabecera con el estado al lado, y grupos de filas de ajuste
     (`SettingRow`) como el resto de Ajustes. Mientras falta el primer gasto, lo
     principal es configurarlo; cuando ya funciona, eso se pliega y arriba queda
     lo que sí cambia: el último gasto y lo que espera en Por anotar.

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
        <EnlacePorRevisarAviso revision={porRevisar} ocupado={ocupado} onNuevo={activar} onApagar={apagar} />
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
            <p><strong>Pagos con Apple Pay, sin anotarlos</strong><span>Cada pago llega a FlowTracker con su monto y comercio. Lo demás, en dos toques.</span></p>
            <button className="button-primary" type="button" disabled={ocupado || !estado} onClick={() => void activar()}>Activar</button>
          </div>
        </div>
      ) : funcionando ? (
        <div className="atajos-grupo">
          <dl className="atajos-datos">
            <div><dt>Último gasto</dt><dd>{cuandoLlego(estado!.lastUsedAt!)}</dd></div>
          </dl>
          {esperando > 0 && (
            <a className="atajos-pendientes" href="#movimientos/por-anotar">
              <span>Por anotar</span><strong>{esperando === 1 ? "1 movimiento" : `${esperando} movimientos`}</strong><IconContinue aria-hidden="true" />
            </a>
          )}
        </div>
      ) : (
        <div className="atajos-grupo">{configurar}</div>
      )}

      {activo && <CuentasDeLosMedios />}

      {activo && (
        <div className="atajos-grupo">
          {funcionando && <Pliegue titulo="Configurar otro iPhone">{configurar}</Pliegue>}

          <Pliegue titulo="Más formas de anotar">
            <SettingRow icon={IconTransactions} title="Comprobante de Yape o Plin" detail='Comparte la captura y elige "Comprobante".'>
              {agregar(ENLACES_DE_ATAJOS.comprobante)}
            </SettingRow>
            {ENLACES_DE_ATAJOS.gastoRapido && <SettingRow icon={IconWallet} title="Al cerrar Yape o Plin" detail='Abre "Gasto rápido" con la entrada "Yape". Para Plin, la app de tu banco y la entrada "Plin".'>
              <Ruta pasos={[enAtajos.app, enAtajos.automatizacion, "App", "Yape", enAtajos.cierra, "Gasto rápido"]} />
            </SettingRow>}
          </Pliegue>

          <Pliegue titulo="Más opciones">
            {estado?.active && (
              <>
                <SettingRow icon={IconBalance} title="Total del mes"
                  detail="Quien tenga tu enlace también verá ese total.">
                  <Toggle checked={totalActivo} disabled={ocupado} onChange={cambiarTotal} label="Mostrar el total del mes en el aviso del iPhone" />
                </SettingRow>
                <EjemploDeAviso conTotal={totalActivo} />
                {totalActivo && ENLACES_DE_ATAJOS.cuantoLlevo && (
                  <SettingRow icon={IconReports} title='Atajo "¿Cuánto llevo?"' detail="Te dice el total cuando lo tocas.">
                    {agregar(ENLACES_DE_ATAJOS.cuantoLlevo)}
                  </SettingRow>
                )}
              </>
            )}

            {clave && (
              <SettingRow icon={IconCopy} title="Tu enlace" detail="Solo tuyo. Es lo que piden los atajos al agregarlos.">
                <button className="button-secondary atajos-copiar" type="button" onClick={() => copiar(enlace, "enlace")}>
                  {copiado === "enlace" ? "Copiado" : "Copiar"}
                </button>
              </SettingRow>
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

            {!porRevisar && <AccionesDelEnlace ocupado={ocupado} onNuevo={activar} onApagar={apagar} />}
          </Pliegue>
        </div>
      )}

      {aviso && <p className="account-note" role="status">{aviso}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {/* Junto al aviso y fuera de los pliegues: se copia desde varias filas y
          el enlace tiene que verse también si la suya está cerrada. */}
      {enlaceAMano}
    </div>
  );
}
