/* Ajustes › Respaldo › Todos los perfiles: la revisión antes de reemplazarlo todo y
 * la vuelta a los datos anteriores, disponible unos días en este aparato. */
import { useEffect, useMemo, useState } from "react";
import { dayMonthLabel } from "../data/format";
import { respaldoAjeno, restoreReview } from "../state/restoreReview";
import { onPreviousStateChange, previousStates, previousStateUntil, savePreviousState, PREVIOUS_STATE_DAYS, type PreviousState } from "../state/previousState";
import { account } from "../account/controller";
import type { RestorePlan } from "../state/store";
import { store } from "../state/useStore";
import { IconRestore } from "../visual-kit/icons";
import { SettingRow } from "./ProductPrimitives";
import { DetailSheet } from "./TaskPrimitives";
import { horaLegible } from "./TimeField";
import { HojaPie } from "./HojaPie";

const LIMA = "America/Lima";
const dia = (ms: number) => dayMonthLabel(new Date(ms).toLocaleDateString("en-CA", { timeZone: LIMA }));
const momento = (ms: number) => `${dia(ms)}, ${horaLegible(new Date(ms).toLocaleTimeString("en-GB", { timeZone: LIMA, hour: "2-digit", minute: "2-digit" }))}`;

export interface RestoreRequest { plan: RestorePlan; title: string }

/** Lee el archivo y lo revisa entero. Un archivo que no sirve se dice aquí, antes de abrir nada. */
export async function readRestoreRequest(file: File): Promise<RestoreRequest> {
  /* Más que esto no cabe en el almacenamiento del navegador, y leerlo sólo para
     rechazarlo después congela la pantalla. */
  if (file.size > 20_000_000) throw new Error("El respaldo supera el límite de 20 MB.");
  let parsed: Parameters<typeof store.planRestore>[0];
  try { parsed = JSON.parse(await file.text()); } catch { throw new Error("No se pudo leer el archivo: no es un respaldo de FlowTracker."); }
  const plan = store.planRestore(parsed);
  if ("error" in plan) throw new Error(plan.error);
  const ms = Date.parse(plan.backup.exportedAt);
  return { plan, title: Number.isFinite(ms) ? `Respaldo del ${momento(ms)}` : "Respaldo" };
}

export function RestoreReviewSheet({ request, onRestore, onClose }: {
  request: RestoreRequest | null;
  onRestore: (plan: RestorePlan) => boolean;
  onClose: () => void;
}) {
  /* La última pedida se queda mientras la hoja sale. */
  const [shown, setShown] = useState(request);
  const [error, setError] = useState("");
  const [sinCopia, setSinCopia] = useState(false);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { if (request) { setShown(request); setError(""); setSinCopia(false); setGuardando(false); } }, [request]);
  const filas = useMemo(() => {
    if (!shown) return [];
    return restoreReview(shown.plan, store.getSnapshot().registry, (id) => store.documentOf(id) ?? undefined);
  }, [shown]);
  const ajeno = useMemo(() => shown && respaldoAjeno(shown.plan, store.getSnapshot().registry, (id) => store.documentOf(id) ?? undefined), [shown]);
  if (!shown) return null;

  const { plan, title } = shown;
  const n = plan.documents.length;
  const restaurar = async () => {
    if (guardando) return;
    if (!sinCopia) {
      setGuardando(true);
      try {
        /* Una copia que no se podría restaurar no es una copia. */
        const ahora = store.exportEverything();
        if ("error" in store.planRestore(ahora)) throw new Error("copia");
        await savePreviousState(ahora);
      } catch {
        setSinCopia(true);
        setError("La copia de los datos actuales falló. Para volver a ellos hace falta exportar un respaldo antes de continuar.");
        setGuardando(false);
        return;
      }
      setGuardando(false);
    }
    if (onRestore(plan)) onClose();
    else setError(store.getSnapshot().notice?.message ?? "No se pudo restaurar. Los datos actuales no cambiaron.");
  };

  return (
    <DetailSheet open={request !== null} title={title} onClose={onClose}>
      <div className="restore-review">
        {ajeno && <p className="form-error" role="alert">Este respaldo es de otro perfil personal: {ajeno.de}. Reemplaza los datos de {ajeno.aqui}{account.hasSession() ? ", también en la cuenta abierta" : ""}.</p>}
        <ul className="restore-review-rows" aria-label="Contenido del respaldo">
          {filas.map((fila) => (
            <li key={fila.id}>
              <strong>{fila.name}</strong>
              <span><b>{fila.value}</b><small>{fila.detail}</small></span>
            </li>
          ))}
        </ul>
        {plan.missing && <p className="day-return-note">Del archivo {plan.missing}.</p>}
        {!sinCopia && <p className="day-return-note">Los datos actuales quedan guardados {PREVIOUS_STATE_DAYS} días en este aparato.{filas.some((fila) => fila.changesHouse) ? " El cambio llega a quienes comparten la casa." : ""}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <HojaPie>
          <button className="button-primary" type="button" disabled={guardando} onClick={() => void restaurar()}>{sinCopia ? "Restaurar sin copia" : ajeno ? `Restaurar el respaldo de ${ajeno.de}` : n === 1 ? "Restaurar 1 perfil" : `Restaurar ${n} perfiles`}</button>
          <button className="button-secondary" type="button" onClick={onClose}>Cancelar</button>
        </HojaPie>
      </div>
    </DetailSheet>
  );
}

/** Una fila por cada copia vigente. Sin copias no se dibuja. */
export function PreviousStateRows({ onPick }: { onPick: (request: RestoreRequest) => void }) {
  const [copias, setCopias] = useState<PreviousState[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let vivo = true;
    const leer = () => void previousStates().then((lista) => { if (vivo) setCopias(lista); });
    leer();
    const soltar = onPreviousStateChange(leer);
    return () => { vivo = false; soltar(); };
  }, []);
  const elegir = (copia: PreviousState) => {
    const plan = store.planRestore(copia.backup);
    setError("error" in plan ? plan.error : "");
    if (!("error" in plan)) onPick({ plan, title: `Datos del ${momento(copia.savedAt)}` });
  };
  return <>{copias.map((copia) => (
    <div className="archivo-fila" key={copia.id}>
      <SettingRow icon={IconRestore} title="Antes de restaurar" detail={`${momento(copia.savedAt)} Disponible hasta el ${dia(previousStateUntil(copia.savedAt))}`}>{null}</SettingRow>
      <div className="archivo-acciones">
        <button className="button-secondary" type="button" aria-haspopup="dialog" onClick={() => elegir(copia)}>Volver a como estaba</button>
      </div>
    </div>
  ))}{error && <p className="form-error" role="alert">{error}</p>}</>;
}
