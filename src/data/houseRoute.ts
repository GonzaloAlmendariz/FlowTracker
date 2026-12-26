/* Cómo se reparte el presupuesto de la casa hasta el depósito de cada persona,
 * gasto por gasto (Gonzalo, 2026-12-25). Es lo que dibuja `HouseRoute`.
 *
 * La parte de cada quien no se calcula aquí: sale de `houseCycle`, con su
 * porcentaje y su tope. Esta lectura la abre por gasto, así que las partes suman
 * siempre esa cifra, céntimo a céntimo. */
import type { HouseCycle, Partida } from "./houseCycle";
import type { Minor } from "./money";
import { shareOut, splitWeights } from "./selectors";

export interface HouseRouteStep { id: string; label: string; amountMinor: Minor; /** En el orden de `members`. */ parts: Minor[] }

export interface HouseRouteMember {
  profileId: string;
  shareMinor: Minor;
  /** Lo que baja el depósito: gastos que ya pagó, excedentes y lo depositado. */
  creditMinor: Minor;
  depositMinor: Minor;
  dueOn?: string;
}

export interface HouseRouteData { cycle: string; totalMinor: Minor; steps: HouseRouteStep[]; members: HouseRouteMember[] }

/** Los gastos con nombre propio; los demás van juntos. */
const NOMBRADOS = 6;

export const houseRoute = (view: Pick<HouseCycle, "cycle" | "partidas" | "plannedMinor" | "members" | "cuotaShares">): HouseRouteData | null => {
  if (view.plannedMinor <= 0) return null;
  const ids = view.members.map((member) => member.profileId);
  const included = view.partidas.filter((partida) => partida.included && partida.plannedMinor > 0);
  const ownParts = new Map(included.filter((partida) => partida.line.split).map((partida) => [partida.key, shareOut(partida.plannedMinor, splitWeights(partida.line.split!, ids))]));
  /* Quien se unió después no participa en las cuotas anteriores: su parte ya viene hecha. */
  if (view.cuotaShares) view.partidas.filter((partida) => partida.kind === "cuota" && partida.included)
    .forEach((partida, index) => { if (partida.plannedMinor > 0) ownParts.set(partida.key, view.cuotaShares![index]!); });
  const general = included.filter((partida) => !ownParts.has(partida.key));
  const generalMinor = general.reduce((sum, partida) => sum + partida.plannedMinor, 0);
  const generalOf = view.members.map((member, index) => member.shareMinor - [...ownParts.values()].reduce((sum, parts) => sum + parts[index]!, 0));
  // Si los gastos no explican la parte de alguien, no se dibuja un reparto que no es.
  if (generalOf.some((minor) => minor < 0 || (generalMinor === 0 && minor !== 0))) return null;
  /* Lo general se reparte por acumulado: el redondeo de un gasto lo corrige el
     siguiente y el último cierra con la parte exacta. */
  let run = 0;
  const partsOf = (partida: Partida): Minor[] => {
    const own = ownParts.get(partida.key);
    if (own) return own;
    const before = run;
    run += partida.plannedMinor;
    return generalOf.map((share) => Math.round((share * run) / generalMinor) - Math.round((share * before) / generalMinor));
  };
  const all: HouseRouteStep[] = [...included].sort((a, b) => b.plannedMinor - a.plannedMinor)
    .map((partida) => ({ id: partida.key, label: partida.label, amountMinor: partida.plannedMinor, parts: partsOf(partida) }));
  const rest = all.length > NOMBRADOS + 1 ? all.slice(NOMBRADOS) : [];
  const steps = rest.length === 0 ? all : [...all.slice(0, NOMBRADOS), {
    id: "otros", label: `Otros ${rest.length} gastos`, amountMinor: rest.reduce((sum, step) => sum + step.amountMinor, 0),
    parts: ids.map((_, index) => rest.reduce((sum, step) => sum + step.parts[index]!, 0))
  }];
  if (steps.length === 0) return null;
  return {
    cycle: view.cycle, totalMinor: steps.reduce((sum, step) => sum + step.amountMinor, 0), steps,
    members: view.members.map((member) => ({
      profileId: member.profileId, shareMinor: member.shareMinor, depositMinor: member.pendingMinor,
      creditMinor: Math.max(0, member.shareMinor - member.pendingMinor), ...(member.dueOn ? { dueOn: member.dueOn } : {})
    }))
  };
};
