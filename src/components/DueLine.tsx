/* La línea de «A pagar»: los días del ciclo, hoy, y una marca por vencimiento.
   Mide su propio ancho para que las marcas nunca se pisen (state/dueTimeline). */
import { useLayoutEffect, useRef, useState } from "react";
import { daysBetween } from "../data/dates";
import { dayMonthLabel } from "../data/format";
import { dueTimeline, type TimelineDue } from "../state/dueTimeline";

/** Espacio que pide cada rótulo de los extremos para no tocar «Hoy». */
const EDGE_ROOM = 64;

export function DueLine({ dues, cycle, today, label }: { dues: readonly TimelineDue[]; cycle: { startDate: string; endDate: string }; today: string; label: string }) {
  const line = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useLayoutEffect(() => {
    const node = line.current;
    if (!node) return;
    const measure = () => { if (node.clientWidth > 0) setWidth(node.clientWidth); };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const span = Math.max(1, daysBetween(cycle.startDate, cycle.endDate));
  const todayX = Math.min(1, Math.max(0, daysBetween(cycle.startDate, today) / span)) * width;
  return (
    <div className="vence-linea" role="img" aria-label={label} ref={line}>
      <span className="vence-riel"><i style={{ inlineSize: `${todayX}px` }} /></span>
      <span className="vence-hoy" style={{ insetInlineStart: `${todayX}px` }} />
      {dueTimeline(dues, cycle, width).map((mark) => (
        <span key={mark.label} className={`vence-marca ${mark.overdue ? "is-overdue" : ""} ${mark.before ? "is-antes" : ""}`.replace(/\s+/g, " ").trim()} style={{ insetInlineStart: mark.before ? 0 : `${mark.center}px` }}>
          <b>{mark.label}</b>
          <span>
            {mark.cards.map((card) => <i key={card.cardId} style={{ background: card.color, color: card.ink }}>{card.label}</i>)}
            {mark.hidden > 0 && <i className="is-count">+{mark.hidden}</i>}
          </span>
        </span>
      ))}
      <span className="vence-pie">
        {todayX > EDGE_ROOM && <small className="is-start">{dayMonthLabel(cycle.startDate)}</small>}
        <b style={{ insetInlineStart: `clamp(var(--space-3), ${todayX}px, 100% - var(--space-3))` }}>Hoy</b>
        {width - todayX > EDGE_ROOM && <small className="is-end">{dayMonthLabel(cycle.endDate)}</small>}
      </span>
    </div>
  );
}
