import { animate } from "motion/react";
import { useEffect, useState } from "react";
import { KIT_EASE, KIT_MOTION_DURATION } from "../../visual-kit/foundations";
import { mix, periodShift, type Domain } from "./escala";

/** Todo lo que se mueve en un gráfico. Un cambio de datos, de periodo o de
 *  series visibles interpola la geometría entera, así que línea, puntos y
 *  ejes llegan juntos. */
export interface Geometry {
  labels: string[];
  series: Array<Array<number | null>>;
  /** 1 visible, 0 oculta; en barras también es el ancho que ocupa. */
  presence: number[];
  domain: Domain;
  /** Periodos a la vista, en índices de `labels`. */
  window: Domain;
  /** 0 → 1 al aparecer. */
  reveal: number;
}

export function mixGeometry(from: Geometry, to: Geometry, t: number): Geometry {
  if (t >= 1) return to;
  const shift = periodShift(from.labels, to.labels);
  if (shift == null || from.series.length !== to.series.length) return { ...to, reveal: t };
  return {
    labels: to.labels,
    series: to.series.map((values, serie) => values.map((value, index) => {
      const before = from.series[serie][index - shift];
      return value == null || before == null ? value : mix(before, value, t);
    })),
    presence: to.presence.map((value, serie) => mix(from.presence[serie], value, t)),
    domain: [mix(from.domain[0], to.domain[0], t), mix(from.domain[1], to.domain[1], t)],
    window: [mix(from.window[0] + shift, to.window[0], t), mix(from.window[1] + shift, to.window[1], t)],
    reveal: mix(from.reveal, to.reveal, t)
  };
}

export function useGeometry(target: Geometry, reduced: boolean): Geometry {
  const key = JSON.stringify(target);
  const [state, setState] = useState(() => ({ key, from: { ...target, reveal: 0 }, to: target, t: reduced ? 1 : 0 }));
  if (state.key !== key) {
    setState({ key, from: mixGeometry(state.from, state.to, state.t), to: target, t: reduced ? 1 : 0 });
  }
  useEffect(() => {
    if (reduced) { setState((current) => current.t === 1 ? current : { ...current, t: 1 }); return; }
    const run = animate(0, 1, {
      duration: KIT_MOTION_DURATION.slow,
      ease: KIT_EASE.out,
      onUpdate: (t) => setState((current) => current.key === key ? { ...current, t } : current)
    });
    return () => run.stop();
  }, [key, reduced]);
  return mixGeometry(state.from, state.to, state.t);
}
