/* Una pantalla sin datos (Gonzalo, 2026-12-23): la misma en toda la app. Un
 * dibujo punteado de lo que va a aparecer ahí, un título, una línea y un botón.
 * Sin `actionLabel` no hay botón: donde no se puede llenar, explica y ya. */
import type { ReactNode } from "react";
import { IconAdd } from "../visual-kit/icons";

export type DibujoVacio = "lista" | "tarjeta" | "meta" | "barras" | "calendario" | "buscar";

/* Todos en 120 × 72: el mismo sitio, así el texto no salta de una a otra. */
const DIBUJOS: Record<DibujoVacio, ReactNode> = {
  lista: <><rect x="8" y="8" width="16" height="16" rx="5" /><path d="M34 12h42M34 20h26M96 16h16" /><rect x="8" y="34" width="16" height="16" rx="5" /><path d="M34 38h34M34 46h20M92 42h20M8 62h104" /></>,
  tarjeta: <><rect x="22" y="8" width="76" height="50" rx="8" /><path d="M22 22h76M32 46h20M78 46h10" /></>,
  meta: <><circle cx="60" cy="26" r="18" /><circle cx="60" cy="26" r="7" /><rect x="16" y="56" width="88" height="8" rx="4" /></>,
  barras: <><path d="M12 62h96" /><rect x="20" y="38" width="14" height="24" rx="4" /><rect x="44" y="22" width="14" height="40" rx="4" /><rect x="68" y="30" width="14" height="32" rx="4" /><rect x="92" y="12" width="14" height="50" rx="4" /></>,
  calendario: <><rect x="24" y="12" width="72" height="52" rx="8" /><path d="M24 28h72M42 6v12M78 6v12" /><rect x="66" y="40" width="14" height="12" rx="4" /></>,
  buscar: <><circle cx="54" cy="32" r="20" /><path d="m69 47 16 16" /></>
};

export function Vacio({ dibujo = "lista", title, detail, actionLabel, onAction, secondary = false, actionId, popup = false, className = "" }: {
  dibujo?: DibujoVacio;
  title: ReactNode;
  detail?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  /** Donde ya hay otro botón principal a la vista. */
  secondary?: boolean;
  actionId?: string;
  /** El botón abre una hoja. */
  popup?: boolean;
  className?: string;
}) {
  return (
    <div className={`vacio ${className}`.trim()}>
      <svg className="vacio-dibujo" viewBox="0 0 120 72" aria-hidden="true" focusable="false">{DIBUJOS[dibujo]}</svg>
      <strong>{title}</strong>
      {detail && <span>{detail}</span>}
      {actionLabel && onAction && (
        <button id={actionId} type="button" className={secondary ? "button-secondary" : "button-primary"} onClick={onAction} aria-haspopup={popup ? "dialog" : undefined}><IconAdd size={16} aria-hidden="true" /> {actionLabel}</button>
      )}
    </div>
  );
}
