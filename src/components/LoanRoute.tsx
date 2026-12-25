/* Cómo baja un préstamo, pago por pago (Gonzalo, 2026-12-25): cada cuota le quita
 * una parte al saldo y las columnas siguientes bajan con ella. Con un pago
 * adicional, el contorno muestra el saldo que habría con la cuota de siempre.
 *
 * Los saldos llegan hechos de `loanPlan`. En reposo se ve el final. */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { monthLabelShort } from "../data/format";
import type { LoanPlan } from "../data/loanPlan";
import { IconSync } from "../visual-kit/icons";
import { useMotionReduced } from "./Motion";
import { useWidth } from "./motor/useWidth";
import { usePlayInView } from "./usePlayInView";
import { useScrub } from "./useScrub";

/** Un préstamo largo se agrupa: una columna cada tantos meses. */
const TRAMOS = [1, 2, 3, 6, 12, 24, 60, 120];
const TOTAL_MS = 3600;
const PASO_MS = 300;

export function LoanRoute({ base, plan, extra, monthOf, m, name }: {
  base: LoanPlan; plan: LoanPlan; extra: boolean;
  /** El mes (AAAA-MM) del pago n, desde 1. */
  monthOf: (payment: number) => string; m: (minor: number) => string; name: string;
}) {
  const reduced = useMotionReduced();
  const [box, width] = useWidth<HTMLDivElement>();
  const room = Math.max(6, Math.floor((width || 480) / 30));
  const every = TRAMOS.find((months) => Math.ceil(base.months / months) <= room) ?? TRAMOS.at(-1)!;
  const columns = Array.from({ length: Math.ceil(base.months / every) }, (_, index) => {
    const from = index * every;
    const until = Math.min(base.months, from + every);
    return { from, until, start: plan.balances[from] ?? 0, end: plan.balances[until] ?? 0, usual: base.balances[until] ?? 0, key: monthOf(until) };
  });
  /** Las columnas con algún pago: con uno adicional, las últimas quedan vacías. */
  const paying = columns.filter((column) => column.from < plan.months).length;
  const [landed, setLanded] = useState(Number.POSITIVE_INFINITY);
  const [picked, setPicked] = useState<number | null>(null);
  const placed = Math.min(landed, paying);
  const running = landed < paying;
  const timers = useRef<number[]>([]);
  const stop = () => { timers.current.forEach(window.clearTimeout); timers.current = []; };
  const settle = () => { stop(); setLanded(Number.POSITIVE_INFINITY); };
  const play = () => {
    stop();
    if (reduced) return;
    setPicked(null);
    setLanded(0);
    const pace = Math.min(PASO_MS, TOTAL_MS / paying);
    for (let index = 0; index < paying; index += 1) timers.current.push(window.setTimeout(() => setLanded(index + 1), 450 + index * pace));
    timers.current.push(window.setTimeout(settle, 450 + paying * pace + 300));
  };
  usePlayInView(box, play);
  useEffect(() => stop, []);
  // Con otro monto adicional las columnas acompañan al deslizador, sin recorrido.
  useEffect(() => { settle(); }, [plan.months, plan.balances[1]]);

  const last = columns.length - 1;
  const active = running ? placed - 1 : picked == null ? -1 : Math.min(last, picked);
  const scrub = useScrub<HTMLDivElement>({
    count: columns.length, index: Math.max(0, active),
    at: (clientX, rect) => Math.floor(((clientX - rect.left) / rect.width) * columns.length),
    onPick: (index) => { settle(); setPicked(index); }, onClear: () => { settle(); setPicked(null); }
  });
  const top = base.balances[0]! * 1.02;
  const level = (minor: number) => `translateY(${100 - (minor / top) * 100}%)`;
  const now = placed > 0 ? columns[placed - 1]!.end : plan.balances[0]!;
  const label = (key: string) => `${monthLabelShort(key)} ${key.slice(0, 4)}`;
  const shown = active >= 0 ? columns[active]! : undefined;
  const reading = shown ? { label: `Saldo después de ${label(shown.key).toLowerCase()}`, value: m(shown.end), usual: extra ? m(shown.usual) : "" } : { label: "Saldo de hoy", value: m(plan.balances[0]!), usual: "" };

  return (
    <div className="deuda-ruta">
      <p className="chart-readout"><span>{reading.label}{reading.usual && `, con la cuota actual ${reading.usual}`}</span><b>{reading.value}</b></p>
      <div className="deuda-columnas" ref={box} role="slider" tabIndex={0} aria-label={`Saldo de ${name} por mes`} aria-valuemin={1} aria-valuemax={columns.length} aria-valuenow={Math.max(1, active + 1)} aria-valuetext={`${reading.label}: ${reading.value}`} {...scrub.props}>
        {columns.map((column, index) => {
          const done = index < placed;
          const year = index === 0 || column.key.slice(0, 4) !== columns[index - 1]!.key.slice(0, 4) ? column.key.slice(0, 4) : "";
          return (
            <div key={column.key} className={`deuda-columna ${index === active ? "is-read" : ""}`.trim()}>
              <span className="deuda-tubo" style={{ "--orden": index } as CSSProperties}>
                <i className="is-pago" style={{ transform: level(done ? column.start : running ? now : 0) }} />
                <i className="is-saldo" style={{ transform: level(done ? column.end : running ? now : 0) }} />
                {extra && column.usual > 0 && <i className="is-usual" style={{ transform: level(column.usual) }} />}
              </span>
              <span>{every >= 12 ? column.key.slice(0, 4) : monthLabelShort(column.key).toLowerCase()}<small>{every >= 12 ? "" : year}</small></span>
            </div>
          );
        })}
      </div>
      <p className="ruta-leyenda" aria-hidden="true">
        <span><i className="is-debe" />Saldo</span><span><i className="is-abono" />{every === 1 ? "Reducción del mes" : `Reducción de ${every} meses`}</span>{extra && <span><i className="is-contorno" />Con la cuota actual</span>}
      </p>
      {!reduced && <button type="button" className="button-secondary ciclo-repetir" onClick={play}><IconSync size={16} aria-hidden="true" />Repetir recorrido</button>}
    </div>
  );
}
