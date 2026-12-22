/* Al pie de cada pantalla, en vez de sus gráficos: un enlace a su pestaña de
 * Análisis (Gonzalo, 2026-12-12: «Lecturas pasan a Análisis»). La pantalla
 * contesta su pregunta; quien quiere entender el porqué sigue el enlace. */

import type { RouteId } from "../navigation";
import { IconOpen } from "../visual-kit/icons";

const FRASE: Record<string, string> = {
  gastos: "Composición, ritmo y patrones de tu gasto",
  ingresos: "De dónde viene y cuánto queda de lo que entra",
  flujo: "Ingresos frente a gastos, mes a mes",
  presupuesto: "Cómo va el plan frente a lo gastado",
  patrimonio: "Patrimonio y saldos en el tiempo",
  deudas: "Cómo evolucionó lo que debes",
  metas: "El avance de tus metas",
  fechas: "Cuándo entra y sale el dinero en el mes"
};

export function LecturasLink({ to, onNavigate }: { to: string; onNavigate: (route: RouteId, tab?: string) => void }) {
  return (
    <button type="button" className="lecturas-link" onClick={() => onNavigate("analisis", to)}>
      <span><strong>Ver en Análisis</strong><small>{FRASE[to] ?? "Gráficos y lecturas"}</small></span>
      <IconOpen size={15} aria-hidden="true" />
    </button>
  );
}
