/* De los ingresos al ahorro (Gonzalo, 2026-12-23): una cascada que se lee fila por
   fila, con el ícono y el color de cada categoría. */
import type { CSSProperties } from "react";
import type { RouteStep } from "../data/savingsRoute";
import { Glifo } from "./Glifo";

export function SavingsRoute({ steps, label, name, emoji, color, money, amount, onOpen }: {
  steps: RouteStep[];
  label: string;
  name: (step: RouteStep) => string;
  emoji: (step: RouteStep) => string;
  color: (step: RouteStep) => string;
  money: (minor: number) => string;
  /** El monto corto que va al final de la fila. */
  amount: (minor: number) => string;
  onOpen?: (step: RouteStep) => (() => void) | undefined;
}) {
  const edges = steps.flatMap((step) => [step.from, step.to]);
  const low = Math.min(0, ...edges);
  const span = Math.max(1, Math.max(...edges) - low);
  const at = (minor: number) => ((minor - low) / span) * 100;
  return (
    <ul className="savings-route" aria-label={label}>
      {steps.map((step, index) => {
        const total = step.kind === "income" || step.kind === "saved";
        const start = Math.min(step.from, step.to);
        const open = onOpen?.(step);
        const shown = total ? step.minor : -step.minor;
        const inside = (
          <>
            <span className="savings-route-name"><Glifo emoji={emoji(step)} /><span>{name(step)}</span></span>
            <span className="savings-route-track" aria-hidden="true">
              <i className={step.kind === "expected" ? "is-expected" : undefined} style={{ insetInlineStart: `${at(start)}%`, width: `${(Math.abs(step.to - step.from) / span) * 100}%` }} />
              {index < steps.length - 1 && <u style={{ insetInlineStart: `${at(step.to)}%` }} />}
            </span>
            <b aria-label={`${shown < 0 ? "menos " : total ? "" : "más "}${money(Math.abs(shown))}`}>{shown < 0 ? "−" : total ? "" : "+"}{amount(Math.abs(shown))}</b>
          </>
        );
        return (
          <li key={step.id} data-kind={step.kind} style={{ "--tono": color(step) } as CSSProperties}>
            {open ? <button type="button" onClick={open} aria-haspopup="dialog">{inside}</button> : <div>{inside}</div>}
          </li>
        );
      })}
    </ul>
  );
}
