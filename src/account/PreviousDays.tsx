/* Ajustes › Respaldo › Volver a un día anterior: cómo estaba este perfil
 * antes, guardado por la cuenta. Es la vuelta de un borrado por error que ya
 * llegó a todos los aparatos, donde deshacer no alcanza. Cada día es una fila
 * con su hoja de calendario; al abrirla se lee qué cambia antes de hacerlo.
 * Sin cuenta no se dibuja. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { SectionHeading } from "../components/ProductPrimitives";
import { DetailSheet } from "../components/TaskPrimitives";
import type { ProfileDocument } from "../data/model";
import { store } from "../state/useStore";
import { IconOpen } from "../visual-kit/icons";
import { account } from "./controller";
import { DayReturn } from "./DayReturn";
import { mensajeParaLaPersona, type CopiaAnterior } from "./session";

const LIMA = "America/Lima";
const DIA = 86_400_000;
const enLima = (ms: number, forma: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString("es-PE", { ...forma, timeZone: LIMA });
const fecha = (ms: number) => enLima(ms, { weekday: "long", day: "numeric", month: "long" });
const enTitulo = (ms: number) => fecha(ms).replace(/^./, (letra) => letra.toUpperCase());
const mesCorto = (ms: number) => enLima(ms, { month: "short" }).replace(".", "").toLowerCase();
/** El día de Lima como número corrido, para restar días y no horas. */
const diaCorrido = (ms: number) => Date.parse(new Date(ms).toLocaleDateString("en-CA", { timeZone: LIMA })) / DIA;

export const haceCuanto = (ms: number, ahora = Date.now()): string => {
  const dias = diaCorrido(ahora) - diaCorrido(ms);
  if (dias <= 0) return "Hoy";
  if (dias === 1) return "Ayer";
  if (dias < 14) return `Hace ${dias} días`;
  return `Hace ${Math.floor(dias / 7)} semanas`;
};

/** Las que se enseñan sin pedir más. */
const PRIMERAS = 3;

type Lista = "cargando" | "lista" | "sin-red";

export function PreviousDays({ profileId, shared = false, inicial, onReturn }: {
  profileId: string;
  shared?: boolean;
  /** Escribe la vuelta y avisa, con su «Deshacer». */
  onReturn?: (documento: ProfileDocument, mensaje: string) => boolean;
  inicial?: { copias: CopiaAnterior[] };
}) {
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const conSesion = Boolean(estado.email) || Boolean(inicial);
  const [copias, setCopias] = useState<CopiaAnterior[]>(inicial?.copias ?? []);
  const [lista, setLista] = useState<Lista>(inicial ? "lista" : "cargando");
  const [elegida, setElegida] = useState<{ copia: CopiaAnterior; documento?: ProfileDocument } | null>(null);
  const [abierta, setAbierta] = useState(false);
  const [todas, setTodas] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (inicial) return;
    setCopias([]); setLista("cargando"); setAbierta(false); setTodas(false);
  }, [profileId, conSesion, inicial]);
  useEffect(() => {
    if (inicial || !conSesion) return;
    let vivo = true;
    void account.previousCopies(profileId)
      .then((nuevas) => { if (vivo) { setCopias(nuevas); setLista("lista"); } })
      /* Si ya había lista, se queda: el fallo de un refresco no la borra. */
      .catch(() => { if (vivo) setLista((antes) => (antes === "lista" ? antes : "sin-red")); });
    return () => { vivo = false; };
  }, [profileId, conSesion, estado.lastSyncedAt, inicial]);

  const elegir = async (copia: CopiaAnterior) => {
    setError(""); setElegida({ copia }); setAbierta(true);
    try {
      const documento = await account.previousCopy(profileId, copia.dia);
      setElegida((actual) => (actual?.copia === copia ? { copia, documento } : actual));
    } catch (causa) {
      setError(mensajeParaLaPersona(causa, "No se pudo traer esa copia. Inténtalo otra vez."));
    }
  };
  const volver = () => {
    if (!elegida?.documento) return;
    if (onReturn?.(elegida.documento, `Volviste al ${fecha(elegida.copia.storedAt)}.`)) setAbierta(false);
    else setError(store.getSnapshot().notice?.message ?? "No se pudo volver a ese día. Los datos no cambiaron.");
  };

  if (!conSesion) return null;
  const visibles = todas ? copias : copias.slice(0, PRIMERAS);
  return (
    <section className="paper-section route-surface previous-days">
      <SectionHeading eyebrow="EN TU CUENTA" title="Volver a un día anterior" />
      {lista === "lista" && copias.length > 0 && (
        <>
          <p className="previous-days-lead">Si se borró algo por error, elige un día. Antes de volver ves qué cambia.</p>
          <ul className="previous-days-list">
            {visibles.map((copia) => (
              <li key={copia.dia}>
                <button className="previous-day" type="button" aria-haspopup="dialog" onClick={() => void elegir(copia)}>
                  <span className="day-leaf" aria-hidden="true"><small>{mesCorto(copia.storedAt)}</small><b>{enLima(copia.storedAt, { day: "numeric" })}</b></span>
                  <span className="previous-day-copy"><strong>{enTitulo(copia.storedAt)}</strong><small>{haceCuanto(copia.storedAt)}</small></span>
                  <IconOpen aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {copias.length > PRIMERAS && (
            <button className="button-secondary previous-days-more" type="button" aria-expanded={todas} onClick={() => setTodas((v) => !v)}>
              {todas ? "Ver menos días" : copias.length - PRIMERAS === 1 ? "Ver 1 día más" : `Ver ${copias.length - PRIMERAS} días más`}
            </button>
          )}
        </>
      )}
      {lista === "cargando" && (
        <ul className="previous-days-list is-loading" role="status" aria-label="Buscando los días guardados">
          {Array.from({ length: PRIMERAS }, (_, i) => <li key={i} aria-hidden="true"><span className="day-leaf" /><span className="previous-day-copy"><i /><i /></span></li>)}
        </ul>
      )}
      {lista === "sin-red" && <p className="previous-days-lead" role="status">No se pudieron ver los días guardados. Aparecen cuando vuelva la conexión.</p>}
      {lista === "lista" && !copias.length && <p className="previous-days-lead">Todavía no hay días guardados. El primero aparece mañana, cuando registres algo.</p>}

      {/* Se monta con el primer día elegido y ya no se quita: así también sale animada. */}
      {elegida && <DetailSheet open={abierta} title={enTitulo(elegida.copia.storedAt)} onClose={() => setAbierta(false)}>
        {error && <p className="form-error" role="alert">{error}</p>}
        {elegida.documento
          ? <DayReturn ahora={store.getSnapshot().document} antes={elegida.documento} shared={shared} accion="Volver a ese día" onAccion={volver} />
          : !error && (
            <div className="day-return is-loading" role="status" aria-label="Comparando ese día con hoy">
              <div className="day-return-figures" aria-hidden="true"><div /><div /><div /></div>
            </div>
          )}
      </DetailSheet>}
    </section>
  );
}
