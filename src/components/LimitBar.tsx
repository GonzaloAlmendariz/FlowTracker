/* Un límite en una sola barra: lo gastado, lo que se proyecta al cierre, el
 * límite y la fecha de hoy. Lo que pasa del límite va rayado, así el exceso se
 * reconoce también sin color (propuesta aprobada por Gonzalo, 2026-12-23). */
import type { CSSProperties } from "react";

const clamp = (value: number) => Math.max(0, Math.min(100, value));

export function LimitBar({ usedMinor, limitMinor, projectedMinor = 0, elapsedShare, scale = Math.max(usedMinor, projectedMinor) > limitMinor ? 1.2 : 1 }: { usedMinor: number; limitMinor: number; projectedMinor?: number; elapsedShare: number;
  /** Hasta dónde llega la barra, en veces el límite. */
  scale?: number }) {
  /* Dentro del límite la barra ocupa todo el ancho. Con exceso deja un quinto
     de aire tras el límite para que se vea; si lo gastado va más lejos, la barra
     entera se ajusta a lo gastado. */
  const whole = Math.max(limitMinor * scale, usedMinor, 1);
  const at = (minor: number) => clamp((minor / whole) * 100);
  const limit = at(limitMinor);
  const style = (left: number, right: number): CSSProperties => ({ left: `${left}%`, width: `${Math.max(0, right - left)}%` });
  return (
    <span className="limit-meter" aria-hidden="true">
      <i className="is-limit" style={style(0, limit)} />
      {projectedMinor > usedMinor && <i className="is-projected" style={style(0, at(projectedMinor))} />}
      <i className="is-used" style={style(0, at(Math.min(usedMinor, limitMinor)))} />
      {usedMinor > limitMinor && <i className="is-excess" style={style(limit, at(usedMinor))} />}
      {elapsedShare < 1 && <b style={{ left: `${at(limitMinor * elapsedShare)}%` }} />}
    </span>
  );
}

/** Con el ciclo terminado (`open` falso) no hay proyección ni fecha de hoy que explicar. */
export const LimitLegend = ({ open = true, name = "Límite" }: { open?: boolean; name?: string }) => (
  <p className="summary-legend limit-key">
    <span><i className="is-used" aria-hidden="true" />Gastado</span>
    {open && <span><i className="is-projected" aria-hidden="true" />Proyección al cierre</span>}
    <span><i className="is-limit" aria-hidden="true" />{name}</span>
    {open && <span><i className="is-today" aria-hidden="true" />Fecha de hoy</span>}
  </p>
);
