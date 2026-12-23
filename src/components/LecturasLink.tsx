/* Al pie de cada pantalla, en vez de sus gráficos: un enlace a su pestaña de
 * Análisis (Gonzalo, 2026-12-12: «Lecturas pasan a Análisis»). La pantalla
 * contesta su pregunta; quien quiere entender el porqué sigue el enlace. */

import type { RouteId } from "../navigation";
import { IconOpen } from "../visual-kit/icons";

const FRASE: Record<string, string> = {
  gastos: "Gastos por subcategoría, semana y medio de pago",
  ingresos: "Ingresos fijos, variables y por fuente",
  flujo: "Ingresos y gastos por mes",
  presupuesto: "Presupuesto y gasto por categoría",
  patrimonio: "Patrimonio y saldos por ciclo",
  deudas: "Deuda total por ciclo",
  metas: "Dinero apartado y aportes por mes",
  fechas: "Pagos y cobros por fecha"
};

export function LecturasLink({ to, onNavigate }: { to: string; onNavigate: (route: RouteId, tab?: string) => void }) {
  return (
    <button type="button" className="lecturas-link" onClick={() => onNavigate("analisis", to)}>
      <span><strong>Ver en Análisis</strong><small>{FRASE[to] ?? "Gráficos"}</small></span>
      <IconOpen size={15} aria-hidden="true" />
    </button>
  );
}
