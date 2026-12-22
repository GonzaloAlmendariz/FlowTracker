/* Ajustes › Respaldo › Días anteriores: cómo estaba este perfil antes, guardado
 * por la cuenta. Es la vuelta de un borrado por error que ya llegó a todos los
 * aparatos, donde deshacer no alcanza. Sin cuenta no se dibuja. */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ProfileDocument } from "../data/model";
import { store } from "../state/useStore";
import { IconRestore } from "../visual-kit/icons";
import { account } from "./controller";
import { mensajeParaLaPersona, type CopiaAnterior } from "./session";

const fecha = (ms: number) => new Date(ms).toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Lima" });
const cuantos = (doc: ProfileDocument) => {
  const n = doc.movements.filter((m) => m.deletedAt == null).length;
  return n === 1 ? "1 movimiento" : `${n} movimientos`;
};
const enBoton = (ms: number) => fecha(ms).replace(/^./, (letra) => letra.toUpperCase());
/** Las que se enseñan sin pedir más. */
const PRIMERAS = 3;

export function PreviousDays({ profileId, shared = false, inicial }: { profileId: string; shared?: boolean; inicial?: { copias: CopiaAnterior[]; elegida?: { copia: CopiaAnterior; documento: ProfileDocument } } }) {
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const conSesion = Boolean(estado.email);
  const [copias, setCopias] = useState<CopiaAnterior[]>(inicial?.copias ?? []);
  const [elegida, setElegida] = useState(inicial?.elegida ?? null);
  const [todas, setTodas] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (inicial) return;
    let vivo = true;
    setCopias([]); setElegida(null); setAviso(""); setError("");
    if (conSesion) void account.previousCopies(profileId).then((lista) => { if (vivo) setCopias(lista); }).catch(() => { /* sin red no hay lista que enseñar */ });
    return () => { vivo = false; };
  }, [profileId, conSesion, estado.lastSyncedAt, inicial]);

  const elegir = async (copia: CopiaAnterior) => {
    setOcupado(true); setAviso(""); setError("");
    try { setElegida({ copia, documento: await account.previousCopy(profileId, copia.dia) }); }
    catch (causa) { setError(mensajeParaLaPersona(causa, "No se pudo traer esa copia. Inténtalo otra vez.")); }
    finally { setOcupado(false); }
  };
  const volver = () => {
    if (!elegida) return;
    if (store.restoreActive(elegida.documento)) {
      setAviso(`Listo: quedó como estaba el ${fecha(elegida.copia.storedAt)}.`);
      setError("");
    } else setError(store.getSnapshot().notice?.message ?? "No se pudo volver a ese día. Los datos no cambiaron.");
    setElegida(null);
  };

  if (!copias.length && !aviso && !error) return null;
  return (
    <div className="backup-full">
      <h3>Volver a un día anterior</h3>
      <p>Si se borró algo por error, elige un día y este perfil vuelve a como estaba.</p>
      {elegida ? (
        <div className="backup-confirm" role="group" aria-label="Confirmar la vuelta a un día anterior">
          <p><strong>Como estaba el {fecha(elegida.copia.storedAt)}</strong><span>{cuantos(elegida.documento)}. Ahora hay {cuantos(store.getSnapshot().document)}, y lo anotado después de ese día se quita{shared ? ", también para quienes comparten la casa" : ""}.</span></p>
          <button className="button-secondary" type="button" autoFocus onClick={() => setElegida(null)}>Dejar como está</button>
          <button className="button-primary" type="button" onClick={volver}>Volver a ese día</button>
        </div>
      ) : (
        <div className="backup-actions">
          {(todas ? copias : copias.slice(0, PRIMERAS)).map((copia) => (
            <button key={copia.dia} className="button-secondary" type="button" disabled={ocupado} onClick={() => void elegir(copia)}>
              <IconRestore aria-hidden="true" /> {enBoton(copia.storedAt)}
            </button>
          ))}
          {!todas && copias.length > PRIMERAS && <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setTodas(true)}>Más días</button>}
        </div>
      )}
      {aviso && <p role="status">{aviso}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
