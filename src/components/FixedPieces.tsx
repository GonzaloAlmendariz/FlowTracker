/* Las piezas que dicen en qué va un gasto fijo. Se leen igual en Plan › Este
 * ciclo, en Plan › Fijos y en «Por confirmar»: la hoja con su día y, si se
 * pagó una parte, cuánto de la barra ya está cubierto. */
import type { RuleState } from "../data/selectors";
import { monthLabelShort } from "../data/format";
import { IconRecurring } from "../visual-kit/icons";

export type DayTone = "late" | "due" | "done" | "none";

export const toneOfState = ({ kind }: RuleState): DayTone =>
  kind === "atrasado" ? "late" : kind === "pendiente" ? "due" : kind === "pagado" || kind === "omitido" ? "done" : "none";

/** Una hoja de calendario: el día grande y su mes. El color repite lo que ya
 *  dice la frase de al lado, por eso no se lee en voz alta. */
export function DayTile({ date, tone }: { date?: string; tone: DayTone }) {
  return (
    <span className={`day-tile is-${tone}`} aria-hidden="true">
      {tone === "done" ? <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg> : date ? <b>{Number(date.slice(8))}</b> : <IconRecurring size={16} />}
      {date && <small>{tone === "done" ? `${Number(date.slice(8))} ` : ""}{monthLabelShort(date.slice(0, 7)).replace(".", "")}</small>}
    </span>
  );
}

/** Cuánto de un fijo ya se pagó. */
export function PartialBar({ paidMinor, totalMinor }: { paidMinor: number; totalMinor: number }) {
  const share = totalMinor > 0 ? Math.max(0, Math.min(100, (paidMinor / totalMinor) * 100)) : 0;
  return <span className="partial-bar" aria-hidden="true"><i style={{ width: `${share}%` }} /></span>;
}
