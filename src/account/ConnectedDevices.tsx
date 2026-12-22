/* Ajustes › Cuenta › Aparatos conectados: dónde está abierta la sesión, para
 * reconocer el teléfono perdido y cerrarlo sin tocar los demás.
 *
 * Cada aparato es una fila con su dibujo; la fila entera abre su ficha, y ahí
 * está el botón que cierra la sesión, con lo que pasa al apretarlo. Este
 * aparato va primero y no se abre: aquí la sesión se cierra más arriba. */
import { useCallback, useEffect, useState } from "react";
import { SectionHeading } from "../components/ProductPrimitives";
import { DetailSheet } from "../components/TaskPrimitives";
import { diasDesde, fechaLarga, haceCuanto } from "../lib/cuando";
import { IconComputer, IconDevice, IconLaptop, IconOffline, IconOpen, IconPhone, IconTablet } from "../visual-kit/icons";
import { account } from "./controller";
import { mensajeParaLaPersona, type AparatoConectado } from "./session";

/** Desde cuándo un aparato callado merece una segunda mirada. */
const DIAS_SIN_USO = 45;

/** «iPhone, Safari» y «App de Mac» (worker/relay/accounts.js, `deviceLabel`),
 *  partidos en lo que se lee grande y lo que se lee chico. */
export function describirAparato(device: string | null) {
  if (!device) return { nombre: "Aparato sin identificar", desde: "", Icono: IconDevice };
  const app = /^App de (.+)$/.exec(device);
  const [nombre, navegador = ""] = app ? [app[1], "App de FlowTracker"] : device.split(", ");
  const Icono = nombre === "iPhone" || nombre === "Android" ? IconPhone : nombre === "iPad" ? IconTablet : nombre === "Mac" ? IconLaptop : IconComputer;
  return { nombre, desde: navegador, Icono };
}

const ultimoUso = (aparato: AparatoConectado) => {
  const dias = diasDesde(aparato.lastSeenAt);
  return dias >= DIAS_SIN_USO ? `Sin usar desde el ${fechaLarga(aparato.lastSeenAt)}` : haceCuanto(aparato.lastSeenAt);
};

function Fila({ aparato, onOpen }: { aparato: AparatoConectado; onOpen?: () => void }) {
  const { nombre, desde, Icono } = describirAparato(aparato.device);
  const dentro = (
    <>
      <span className="aparato-icono"><Icono aria-hidden="true" /></span>
      <span className="aparato-texto">
        <strong>{nombre}</strong>
        <span>{aparato.current ? desde || "Sesión abierta" : <>{desde && <span>{desde}</span>}<span>{ultimoUso(aparato)}</span></>}</span>
      </span>
      {aparato.current ? <span className="aparato-aqui">Este aparato</span> : <IconOpen className="aparato-abrir" aria-hidden="true" />}
    </>
  );
  return onOpen
    ? <button type="button" className="aparato-fila" aria-haspopup="dialog" onClick={onOpen}>{dentro}</button>
    : <div className="aparato-fila is-current">{dentro}</div>;
}

export function ConnectedDevices({ inicial, version, onOtrasCerradas }: { inicial?: AparatoConectado[]; /** Cambia cuando la lista pudo cambiar. */ version?: unknown; onOtrasCerradas?: () => void }) {
  const [aparatos, setAparatos] = useState<AparatoConectado[]>(inicial ?? []);
  const [sinRespuesta, setSinRespuesta] = useState(false);
  /* La ficha conserva su aparato mientras sale: vaciarla al cerrar la dejaba
     en blanco durante la animación. */
  const [ficha, setFicha] = useState<AparatoConectado | null>(null);
  const [abierta, setAbierta] = useState<"ficha" | "otras" | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const recargar = useCallback(() => account.connectedDevices()
    .then((lista) => { setAparatos(lista); setSinRespuesta(false); })
    .catch(() => setSinRespuesta(true)), []);
  useEffect(() => { void recargar(); }, [recargar, version]);

  const hacer = async (accion: () => Promise<void>, listo: string, fallo: string) => {
    setOcupado(true); setAviso(""); setError("");
    try {
      await accion();
      setAviso(listo);
      setAbierta(null);
    } catch (causa) {
      setError(mensajeParaLaPersona(causa, fallo));
    } finally {
      setOcupado(false);
      await recargar();
    }
  };
  const abrir = (cual: "ficha" | "otras", aparato?: AparatoConectado) => { setAviso(""); setError(""); if (aparato) setFicha(aparato); setAbierta(cual); };

  if (!aparatos.length && !sinRespuesta) return null;
  const este = aparatos.find((a) => a.current);
  const otros = aparatos.filter((a) => !a.current);
  const deLaFicha = ficha && describirAparato(ficha.device);
  const nombreEnFrase = ficha?.device ? `${deLaFicha!.nombre}${deLaFicha!.desde ? ` (${deLaFicha!.desde})` : ""}` : "ese aparato";

  return (
    <section className="paper-section route-surface settings-section aparatos" aria-label="Aparatos conectados">
      <SectionHeading eyebrow="SESIONES ABIERTAS" title="Aparatos conectados" />
      {!aparatos.length ? (
        <div className="aparato-fila is-offline" role="status">
          <span className="aparato-icono"><IconOffline aria-hidden="true" /></span>
          <span className="aparato-texto"><strong>Sin conexión</strong><span>No se pudo ver dónde está abierta tu cuenta.</span></span>
          <button className="button-secondary" type="button" onClick={() => void recargar()}>Reintentar</button>
        </div>
      ) : (
        <ul className="aparatos-lista">
          {este && <li><Fila aparato={este} /></li>}
          {otros.map((aparato) => <li key={aparato.id}><Fila aparato={aparato} onOpen={() => abrir("ficha", aparato)} /></li>)}
        </ul>
      )}
      {otros.length > 1 && (
        <div className="aparatos-pie">
          <button className="button-secondary" type="button" aria-haspopup="dialog" onClick={() => abrir("otras")}>Cerrar las otras sesiones</button>
        </div>
      )}
      {aviso && <p className="account-note aparatos-aviso" role="status">{aviso}</p>}

      <DetailSheet open={abierta === "ficha"} title="Aparato conectado" onClose={() => setAbierta(null)}>
        {ficha && deLaFicha && (
          <div className="aparato-ficha">
            <div className="aparato-ficha-cabeza">
              <span className="aparato-icono is-grande"><deLaFicha.Icono aria-hidden="true" /></span>
              <strong>{deLaFicha.nombre}</strong>
              {deLaFicha.desde && <span>{deLaFicha.desde}</span>}
            </div>
            <dl className="aparato-datos">
              <div><dt>Último uso</dt><dd>{haceCuanto(ficha.lastSeenAt)}</dd></div>
              <div><dt>Entró a tu cuenta</dt><dd>{haceCuanto(ficha.createdAt)}</dd></div>
            </dl>
            <p className="account-note">Si no lo reconoces, cierra su sesión y cambia tu contraseña. Lo que ya tenía guardado deja de verse cuando se conecte a internet.</p>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button-danger" type="button" disabled={ocupado} onClick={() => void hacer(() => account.closeDevice(ficha.id), `Se cerró la sesión en ${nombreEnFrase}.`, "No se pudo cerrar esa sesión.")}>
              {ocupado ? "Cerrando…" : "Cerrar su sesión"}
            </button>
          </div>
        )}
      </DetailSheet>

      <DetailSheet open={abierta === "otras"} title="Cerrar las otras sesiones" onClose={() => setAbierta(null)}>
        <div className="aparato-ficha">
          <p className="account-note">Tu cuenta queda abierta solo aquí. Para volver a usarla en estos aparatos hará falta tu contraseña.</p>
          <ul className="aparatos-lista">
            {otros.map((aparato) => { const { nombre, desde, Icono } = describirAparato(aparato.device); return (
              <li key={aparato.id}><div className="aparato-fila">
                <span className="aparato-icono"><Icono aria-hidden="true" /></span>
                <span className="aparato-texto"><strong>{nombre}</strong><span>{desde && <span>{desde}</span>}<span>{ultimoUso(aparato)}</span></span></span>
              </div></li>
            ); })}
          </ul>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button-danger" type="button" disabled={ocupado} onClick={() => void hacer(async () => { await account.revokeOtherSessions(); onOtrasCerradas?.(); }, "Listo: tu cuenta quedó abierta solo en este aparato.", "No se pudieron cerrar las otras sesiones.")}>
            {ocupado ? "Cerrando…" : `Cerrar ${otros.length === 1 ? "1 sesión" : `${otros.length} sesiones`}`}
          </button>
        </div>
      </DetailSheet>
    </section>
  );
}
