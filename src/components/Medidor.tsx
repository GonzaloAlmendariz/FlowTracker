/* La barra de avance de la app (Gonzalo, 2026-12-23): una sola, de 8 px, donde
 * lo lleno es SIEMPRE lo gastado o lo completado. El tramo claro son los fijos
 * por pagar. Si se pasa del límite, la barra se reescala: una marca dice dónde
 * estaba el límite y lo que sigue va rayado en rojo. Es dibujo: las cifras van
 * escritas al lado, salvo que se le dé `label`. */
import type { CSSProperties } from "react";

export interface MedidorProps {
  /** Lo gastado o lo completado. */
  spent: number;
  /** El límite, el monto asignado o la meta. */
  total: number;
  /** Lo que falta pagar de los fijos: ya está comprometido. */
  pending?: number;
  color?: string;
  label?: string;
  className?: string;
}

const share = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);

export function Medidor({ spent, total, pending = 0, color, label, className = "" }: MedidorProps) {
  const used = Math.max(0, spent);
  const due = Math.max(0, pending);
  const excess = Math.max(0, used + due - total);
  const scale = excess > 0 ? used + due : total;
  /* El exceso se come primero lo pendiente: lo gastado dentro del límite sigue lleno. */
  const solid = Math.min(used, total);
  const light = Math.max(0, Math.min(due, total - solid));
  return (
    <span className={`medidor ${excess > 0 ? "is-over" : ""} ${className}`.replace(/\s+/g, " ").trim()} style={color ? ({ "--medidor": color } as CSSProperties) : undefined}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <i style={{ width: `${share(solid, scale)}%` }} />
      {light > 0 && <i className="is-pending" style={{ width: `${share(light, scale)}%` }} />}
      {excess > 0 && <i className="is-excess" style={{ width: `${share(excess, scale)}%` }} />}
      {excess > 0 && total > 0 && <b style={{ insetInlineStart: `${share(total, scale)}%` }} />}
    </span>
  );
}
