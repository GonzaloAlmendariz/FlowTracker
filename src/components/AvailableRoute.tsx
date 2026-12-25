/* El recorrido de «Disponible» (Gonzalo, 2026-12-25): una barra con el dinero de
 * hoy a la que cada pago le ocupa una parte. Lo verde que no ocupa ninguno es lo
 * disponible.
 *
 * Los montos llegan hechos de `availableRoute`. En reposo, y con «Reducir
 * movimiento», se ve el final: la animación solo cuenta cómo se llega. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { availableRoute, type RouteStep } from "../data/availableRoute";
import { FIGURES } from "../data/figures";
import { dayMonthLabel } from "../data/format";
import { formatMoney } from "../data/money";
import type { PersonalCycleView } from "../data/personalCycle";
import { IconCard, IconHousingCategory, IconRecurring, IconPeriod, IconSync } from "../visual-kit/icons";
import { Cifra } from "./Cifra";
import { useMotionReduced } from "./Motion";
import { useWidth } from "./motor/useWidth";
import { useScrub } from "./useScrub";

const ICON = { house: IconHousingCategory, card: IconCard, fixed: IconRecurring, reserved: IconPeriod };
/** Cada pago se lee; con muchos, el recorrido entero no pasa de cinco segundos. */
const PASO_MS = 750;
const TOTAL_MS = 4500;
const ESPERA_MS = 800;

export function AvailableRoute({ view, spendMinor = 0, autoPlay = false, onRead }: {
  view: PersonalCycleView;
  /** Un gasto que se está simulando: ocupa su parte junto a lo disponible. */
  spendMinor?: number;
  autoPlay?: boolean;
  /** El pago que se está leyendo, para señalarlo en la lista. */
  onRead?: (id: string | null) => void;
}) {
  const reduced = useMotionReduced();
  const route = useMemo(() => availableRoute(view), [view]);
  const [box, width] = useWidth<HTMLDivElement>();
  const m = (minor: number) => formatMoney(minor, view.currency);
  const signed = (minor: number) => `${minor < 0 ? "−" : ""}${m(Math.abs(minor))}`;

  const pieces: (RouteStep | { id: "spend"; kind: "spend"; label: string; amountMinor: number; date: string })[] = [
    ...route.steps, ...(spendMinor > 0 ? [{ id: "spend" as const, kind: "spend" as const, label: "Gasto simulado", amountMinor: spendMinor, date: view.today }] : [])
  ];
  const last = pieces.length;
  /** Cuántos pagos ya ocuparon su parte; en reposo, todos. */
  const [landed, setLanded] = useState(Number.POSITIVE_INFINITY);
  /** 0 es el punto de partida y `n`, el pago n; null, el resultado. */
  const [reading, setReading] = useState<number | null>(null);
  const placed = Math.min(landed, last);
  const read = reading != null && reading <= last ? reading : null;

  const total = Math.max(0, route.openingMinor + route.incomeMinor);
  const used = pieces.reduce((sum, piece) => sum + piece.amountMinor, 0);
  const scale = width / Math.max(1, total, used);
  const limit = total * scale;
  const after = (count: number) => route.openingMinor + route.incomeMinor - pieces.slice(0, count).reduce((sum, piece) => sum + piece.amountMinor, 0);
  const starts = pieces.map((_, index) => pieces.slice(0, index).reduce((sum, piece) => sum + piece.amountMinor, 0) * scale);

  const timers = useRef<number[]>([]);
  const stop = () => { timers.current.forEach(window.clearTimeout); timers.current = []; };
  const play = () => {
    stop();
    if (reduced || last === 0) return;
    const pace = Math.min(PASO_MS, TOTAL_MS / last);
    setLanded(0);
    setReading(0);
    pieces.forEach((_, index) => timers.current.push(window.setTimeout(() => { setLanded(index + 1); setReading(index + 1); }, ESPERA_MS + index * pace)));
    timers.current.push(window.setTimeout(() => { setLanded(Number.POSITIVE_INFINITY); setReading(null); }, ESPERA_MS + last * pace + 300));
  };
  const settle = () => { stop(); setLanded(Number.POSITIVE_INFINITY); };
  const playRef = useRef(play);
  useLayoutEffect(() => { playRef.current = play; });
  useEffect(() => {
    // Espera a que la hoja termine de subir.
    const start = autoPlay ? window.setTimeout(() => playRef.current(), 450) : 0;
    return () => { window.clearTimeout(start); stop(); };
  }, [autoPlay]);
  // Otro monto simulado: el dibujo acompaña lo que se escribe, sin recorrido.
  useEffect(() => { settle(); setReading(null); }, [spendMinor]);
  const readId = read ? pieces[read - 1]!.id : null;
  const onReadRef = useRef(onRead);
  useLayoutEffect(() => { onReadRef.current = onRead; });
  useEffect(() => { onReadRef.current?.(readId); }, [readId]);

  const pick = (index: number) => { settle(); setReading(index >= last || index + 1 === read ? null : index + 1); };
  const scrub = useScrub<HTMLDivElement>({
    count: last + 1, index: read == null ? last : Math.max(0, read - 1),
    at: (clientX, rect) => { const x = clientX - rect.left; const hit = starts.findIndex((start, index) => x < start + pieces[index]!.amountMinor * scale); return hit < 0 ? last : hit; },
    onPick: (index) => { if (scrub.dragging) { settle(); setReading(index >= last ? null : index + 1); } else pick(index); },
    onClear: () => { settle(); setReading(null); }
  });

  if (last === 0 || total + used <= 0) return null;
  const end = after(last);
  const until = view.salaryToConfirm && view.shortfallMinor === 0 ? "Sin el sueldo previsto" : `Hasta el ${dayMonthLabel(view.untilDate)}`;
  const piece = read ? pieces[read - 1]! : undefined;
  const balance = read != null ? after(read) : after(placed);
  const resting = read == null;
  /* Un faltante no lleva el nombre de lo disponible, y un gasto que lo supera
     tampoco. */
  const nameOf = (minor: number) => (minor >= 0 ? FIGURES.disponible.label : route.endMinor < 0 ? "Faltante" : "Exceso");
  const heading = resting
    ? { label: spendMinor > 0 ? `${nameOf(end)} después del gasto` : end < 0 ? "Faltante" : `${FIGURES.disponible.label} hoy`, value: Math.abs(end), note: until }
    : read === 0
      ? { label: FIGURES.enCuentas.label, value: route.openingMinor, note: `Hoy, ${dayMonthLabel(view.today)}` }
      : { label: [piece!.label, piece!.date && `${"overdue" in piece! && piece!.overdue ? "vencido el " : ""}${dayMonthLabel(piece!.date)}`].filter(Boolean).join(", "), value: after(read), note: `Saldo después ${piece!.kind === "spend" ? "del gasto" : piece!.kind === "reserved" ? "de la reserva" : "del pago"}` };
  const aside = resting
    ? { label: FIGURES.enCuentas.label, value: signed(route.openingMinor), note: `Hoy, ${dayMonthLabel(view.today)}` }
    : read === 0
      ? route.incomeMinor > 0 ? { label: "Ingresos por llegar", value: m(route.incomeMinor), note: until } : undefined
      : { label: piece!.kind === "spend" ? "Gasto" : piece!.kind === "reserved" ? "Reserva" : "Pago", value: `−${m(piece!.amountMinor)}`, note: "" };

  // La pastilla va centrada sobre lo que resta; en el borde, se apoya.
  const settled = resting && placed === last;
  const pill = `${settled ? `${nameOf(balance)} ` : ""}${m(Math.abs(balance))}`;
  const pillWidth = Math.min(width, pill.length * 7.6 + 24);
  const takenX = pieces.slice(0, read ?? placed).reduce((sum, step) => sum + step.amountMinor, 0) * scale;
  const pillX = Math.max(0, Math.min(width - pillWidth, (balance < 0 ? (limit + takenX) / 2 : (takenX + limit) / 2) - pillWidth / 2));
  const limitText = `${route.incomeMinor > 0 ? "Cuentas e ingresos" : FIGURES.enCuentas.label}: ${signed(route.openingMinor + route.incomeMinor)}`;
  const limitWidth = Math.min(width, limitText.length * 6.6 + 8);
  const kinds = new Set(pieces.map((step) => step.kind));
  const reads = piece ? `${piece.label}, ${m(piece.amountMinor)}. ${heading.note}: ${signed(heading.value)}` : `${heading.label}: ${m(heading.value)}`;

  return (
    <section className="ruta ruta-ciclo" aria-label="Recorrido de lo disponible">
      <div className="ruta-cabeza">
        <div key={heading.label + heading.note}><span>{heading.label}</span><strong className={balance < 0 ? "is-neg" : undefined}><Cifra texto={signed(heading.value)} /></strong><small>{heading.note}</small></div>
        {aside && <div><span>{aside.label}</span><strong><Cifra texto={aside.value} /></strong><small>{aside.note || "\u00a0"}</small></div>}
      </div>
      <div className="ciclo-barra">
        <b className={`ciclo-pastilla ${balance < 0 ? "is-over" : ""}`.trim()} style={{ width: pillWidth, transform: `translateX(${pillX}px)` }} aria-hidden="true">{pill}</b>
        <div className="ciclo-caja" ref={box} role="slider" tabIndex={0} aria-label="Pagos que reducen lo disponible" aria-valuemin={0} aria-valuemax={last} aria-valuenow={read ?? last} aria-valuetext={reads} {...scrub.props}>
          <i className="ciclo-saldo" style={{ width: limit }} />
          {route.incomeMinor > 0 && <i className="ciclo-llega" style={{ width: route.incomeMinor * scale }} />}
          {pieces.map((step, index) => {
            const wide = step.amountMinor * scale;
            const Icon = step.kind === "spend" ? undefined : ICON[step.kind];
            /* Sobre las rayas del exceso no se leería, ni con la línea del límite
               encima: el rótulo va centrado en la parte que cubre el dinero. */
            const clear = Math.min(wide, Math.max(0, limit - starts[index]!));
            return (
              <span key={step.id} className={`ciclo-pago is-${step.kind} ${read === index + 1 ? "is-read" : ""}`.replace(/\s+/g, " ").trim()}
                style={{ left: starts[index], width: wide, paddingRight: wide - clear, transform: index < placed ? undefined : "translateY(-101%)" }}>
                {Icon && clear >= 26 && <Icon size={clear >= 40 ? 20 : 16} aria-hidden="true" />}
                {clear >= 52 && <em>{Math.round(step.amountMinor / 100).toLocaleString("en-US")}</em>}
              </span>
            );
          })}
          {placed === last && used > total && <><i className="ciclo-exceso" style={{ left: limit }} /><i className="ciclo-tope" style={{ left: limit }} /></>}
        </div>
        {/* Hasta dónde llega el dinero cuando la barra mide más que él. */}
        {used > total && <span className="ciclo-limite" style={{ width: limitWidth, transform: `translateX(${Math.max(0, Math.min(width - limitWidth, limit - limitWidth / 2))}px)` }}>{limitText}</span>}
      </div>
      <p className="ruta-leyenda" aria-hidden="true">
        <span><i className="is-pago" />{view.salaryToConfirm && view.shortfallMinor === 0 ? "Pagos vencidos o de hoy" : "Pagos por venir"}{spendMinor === 0 && <b>{m(used)}</b>}</span>
        {kinds.has("spend") && <span><i className="is-gasto" />Gasto simulado</span>}
        {route.incomeMinor > 0 && <span><i className="is-llega" />Ingresos por llegar</span>}
        <span>{end < 0 ? <><i className="is-exceso" />{nameOf(end)}</> : <><i />{FIGURES.disponible.label}</>}</span>
      </p>
      {!reduced && <button type="button" className="button-secondary ciclo-repetir" onClick={play}><IconSync size={16} aria-hidden="true" />Repetir recorrido</button>}
    </section>
  );
}
