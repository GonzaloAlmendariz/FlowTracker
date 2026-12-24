/* Una casilla por cuota: pagada, por pagar, facturada (su estado se pagó en
 * parte y no se sabe si alcanzó para ella), futura, y las que ya no se cobran
 * porque se adelantaron o se devolvieron (DEU-06). */
import type { BilledQuota } from "../data/selectors";

type Estado = "pagada" | "por-pagar" | "facturada" | "futura" | "quitada";
const NOMBRE: Record<Estado, string> = { pagada: "Pagada", "por-pagar": "Por pagar", facturada: "Facturada", futura: "Futura", quitada: "Sin cobro" };

export interface PlanDeCuotas { count: number; closedCount: number; billedQuotas: BilledQuota[]; removedCount: number }

export const estadosDeCuotas = ({ count, closedCount, billedQuotas, removedCount }: PlanDeCuotas): Estado[] => {
  const billed = new Map(billedQuotas.map((quota) => [quota.index, quota]));
  return Array.from({ length: count }, (_, i): Estado => {
    const quota = billed.get(i + 1);
    if (quota) return quota.partial ? "facturada" : "por-pagar";
    if (i < closedCount) return "pagada";
    return i >= count - removedCount ? "quitada" : "futura";
  });
};

export function CuotasTira({ plan, leyenda = false }: { plan: PlanDeCuotas; leyenda?: boolean }) {
  const estados = estadosDeCuotas(plan);
  const presentes = (Object.keys(NOMBRE) as Estado[]).filter((estado) => estados.includes(estado));
  return (
    <div className="cuotas-tira-caja">
      <div className="cuotas-tira" role="img" aria-label={presentes.map((estado) => `${NOMBRE[estado]}: ${estados.filter((one) => one === estado).length}`).join(", ")}>
        {estados.map((estado, i) => <i key={i} data-estado={estado} />)}
      </div>
      {leyenda && <ul className="cuotas-leyenda" aria-hidden="true">{presentes.map((estado) => <li key={estado}><i data-estado={estado} />{NOMBRE[estado]}</li>)}</ul>}
    </div>
  );
}
