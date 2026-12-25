/* El recorrido de una compra con tarjeta (Gonzalo, 2026-12-25): la tarjeta viaja
 * de la compra a su cierre y a su pago, y cada cuota baja al sueldo que la paga.
 *
 * Aquí no se calcula nada: las fechas y los montos llegan hechos de
 * `simulateSpend`. Sin animación (o con «Reducir movimiento») se ve el mismo
 * dibujo en su estado final. */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { addDays, addMonths, compareISO, daysBetween } from "../data/dates";
import { dayMonthLabel, dayMonthMaybeYear } from "../data/format";
import type { CardRouteDates } from "../data/simulateSpend";
import { IconSync } from "../visual-kit/icons";
import { Cifra } from "./Cifra";
import { useMotionReduced } from "./Motion";
import { useWidth } from "./motor/useWidth";

export interface RouteMonth {
  cycle: string;
  /** «febrero» y «Feb». */
  name: string;
  short: string;
  beforeMinor: number;
  /** Lo que sale de tu sueldo ese mes. */
  mineMinor: number;
  /** La fecha del pago, si ese mes trae uno. */
  dueOn?: string;
}

export interface RouteShare { otherName: string; mineMinor: number; otherMinor: number }

interface Heading { label: string; value: string; note: string }

const VIAJE_MS = 3300;
const CAIDA_MS = 640;
const VA = "cubic-bezier(.65,0,.2,1)";
/** La compra y su cierre no se enciman aunque caigan el mismo día. */
const SEPARACION = 24;
const dias = (count: number) => `${count} ${count === 1 ? "día" : "días"} desde la compra`;

export function CardRoute({ today, dates, reachDays, axisDays, onDate, cardId, cardName, cardColor, cardOn, amountMinor, count, scope, withInterest, chargeMinor, months, share, m }: {
  today: string; dates: CardRouteDates; reachDays: number; axisDays: number; onDate: (date: string) => void;
  cardId: string; cardName: string; cardColor: string; cardOn: string;
  amountMinor: number; count: number; scope: string; withInterest: boolean;
  /** El primer pago, entero. */
  chargeMinor: number; months: RouteMonth[]; share?: RouteShare; m: (minor: number) => string;
}) {
  const reduced = useMotionReduced();
  const [axisRef, width] = useWidth<HTMLDivElement>();
  const scene = useRef<HTMLElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const columns = useRef<HTMLDivElement>(null);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const flights = useRef<Animation[]>([]);
  const timers = useRef<number[]>([]);
  /** Cuántas cuotas ya bajaron; en reposo, todas. */
  const [landed, setLanded] = useState(Number.POSITIVE_INFINITY);
  const [step, setStep] = useState<Heading | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  const final: Heading = { label: count > 1 ? "Primera cuota" : "Fecha de pago", value: dayMonthLabel(dates.dueOn), note: dias(daysBetween(dates.purchaseOn, dates.dueOn)) };
  const heading = step ?? final;
  const x = (date: string) => (daysBetween(today, date) / axisDays) * width;
  const buyX = x(dates.purchaseOn);
  const closeX = Math.max(x(dates.closeOn), buyX + SEPARACION);
  const payX = Math.max(x(dates.dueOn), closeX + SEPARACION);
  const paying = months.filter((month) => month.dueOn);
  const top = Math.max(1, ...months.map((month) => month.beforeMinor)) * 1.03;
  const level = (minor: number) => 100 - (Math.max(0, minor) / top) * 100;
  const shown = months.find((month) => month.cycle === picked) ?? paying[0] ?? months[0];

  const stop = () => {
    flights.current.forEach((flight) => flight.cancel());
    flights.current = [];
    timers.current.forEach(window.clearTimeout);
    timers.current = [];
    layer.current?.replaceChildren();
    setLanded(Number.POSITIVE_INFINITY);
    setStep(null);
  };
  const later = (ms: number, run: () => void) => { timers.current.push(window.setTimeout(run, ms)); };
  const fly = (node: Element | null | undefined, frames: Keyframe[], options: KeyframeAnimationOptions) => { if (node?.animate) flights.current.push(node.animate(frames, options)); };
  const beat = (key: string) => fly(refs.current[key], [{ opacity: 0.45, transform: "scale(.4)" }, { opacity: 0, transform: "scale(2)" }], { duration: 620, easing: "ease-out" });
  const placeOf = (node: Element) => {
    const box = scene.current!.getBoundingClientRect();
    const own = node.getBoundingClientRect();
    return { left: own.left - box.left, top: own.top - box.top, width: own.width, height: own.height };
  };

  /** Del pago, cada cuota baja al mes cuyo sueldo la cubre. Devuelve cuánto tarda. */
  const drop = (): number => {
    const pace = Math.min(150, 900 / Math.max(1, paying.length));
    const axis = placeOf(axisRef.current!);
    const from = { x: axis.left + payX, y: axis.top + axis.height * 0.42 };
    const limit = scene.current!.clientWidth - 20;
    paying.forEach((month, index) => {
      const tube = columns.current?.querySelector(`[data-cycle="${month.cycle}"] .ruta-tubo`);
      if (!tube || !layer.current) return;
      const box = placeOf(tube);
      const to = { x: Math.min(limit, box.left + box.width / 2), y: box.top + (box.height * level(month.beforeMinor)) / 100 - 4 };
      const piece = document.createElement("i");
      piece.className = "ruta-gota";
      layer.current.append(piece);
      const at = (px: number, py: number, scale: number) => `translate(${px - 11}px, ${py}px) scale(${scale})`;
      const wait = index * pace;
      fly(piece, [
        { opacity: 1, transform: at(from.x, from.y, 0.7), easing: "cubic-bezier(.4,0,.6,1)" },
        { opacity: 1, transform: at((from.x + to.x) / 2, from.y + (to.y - from.y) * 0.3, 1), offset: 0.45, easing: "cubic-bezier(.4,0,.4,1)" },
        { opacity: 1, transform: at(to.x, to.y, 1), offset: 0.92 },
        { opacity: 0, transform: at(to.x, to.y + 8, 1.2) }
      ], { duration: CAIDA_MS, delay: wait });
      later(wait + CAIDA_MS - 70, () => {
        setLanded(index + 1);
        if (count > 1) setStep({ label: `Cuota ${index + 1} de ${count}`, value: dayMonthLabel(month.dueOn!), note: `Con el sueldo de ${month.name}` });
      });
    });
    return paying.length * pace + CAIDA_MS;
  };
  const settle = () => { setLanded(Number.POSITIVE_INFINITY); setStep(null); };

  const play = (whole: boolean) => {
    stop();
    if (reduced || amountMinor <= 0 || width === 0 || paying.length === 0) return;
    setLanded(0);
    if (!whole) {
      beat("pay-pulse");
      later(120, () => later(drop() + (count > 1 ? 650 : 0), settle));
      return;
    }
    const card = refs.current.card;
    if (!card || !axisRef.current) return;
    const axis = placeOf(axisRef.current);
    const half = card.offsetWidth / 2;
    const room = scene.current!.clientWidth;
    const at = (px: number) => `translate(${Math.max(8, Math.min(room - 2 * half - 8, axis.left + px - half))}px, ${axis.top + axis.height * 0.47 - card.offsetHeight / 2}px)`;
    const [buy, close, pay] = [at(buyX), at(closeX), at(payX)];
    const line = (closeX - buyX) / width;
    const options: KeyframeAnimationOptions = { duration: VIAJE_MS, fill: "backwards" };
    setStep({ label: "Compra", value: dayMonthLabel(dates.purchaseOn), note: `Con ${cardName}` });
    fly(card, [
      { opacity: 0, transform: `${buy} translateY(-30px) scale(.86) rotate(-5deg)`, easing: "cubic-bezier(.23,1,.32,1)" },
      { opacity: 1, transform: `${buy} translateY(0) scale(1) rotate(0deg)`, offset: 0.13 },
      { opacity: 1, transform: buy, offset: 0.24, easing: VA },
      { opacity: 1, transform: close, offset: 0.46 },
      { opacity: 1, transform: close, offset: 0.64, easing: VA },
      { opacity: 1, transform: pay, offset: 0.9 },
      { opacity: 0, transform: `${pay} scale(.4)`, offset: 1 }
    ], options);
    fly(refs.current.bought, [
      { transform: `translateX(${buyX}px) scaleX(0)`, offset: 0 }, { transform: `translateX(${buyX}px) scaleX(0)`, offset: 0.24, easing: VA },
      { transform: `translateX(${buyX}px) scaleX(${line})`, offset: 0.46 }, { transform: `translateX(${buyX}px) scaleX(${line})`, offset: 1 }
    ], options);
    fly(refs.current.waiting, [
      { clipPath: "inset(0 100% 0 0)", offset: 0 }, { clipPath: "inset(0 100% 0 0)", offset: 0.64, easing: VA },
      { clipPath: "inset(0 0 0 0)", offset: 0.9 }, { clipPath: "inset(0 0 0 0)", offset: 1 }
    ], options);
    for (const [key, when] of [["close", 0.42], ["pay", 0.86]] as const) {
      fly(refs.current[`${key}-dot`], [
        { transform: "scale(0)", offset: 0 }, { transform: "scale(0)", offset: when, easing: "cubic-bezier(.34,1.56,.64,1)" },
        { transform: "scale(1)", offset: when + 0.1 }, { transform: "scale(1)", offset: 1 }
      ], options);
      fly(refs.current[`${key}-text`], [{ opacity: 0.35, offset: 0 }, { opacity: 0.35, offset: when }, { opacity: 1, offset: when + 0.08 }, { opacity: 1, offset: 1 }], options);
    }
    later(VIAJE_MS * 0.44, () => { beat("close-pulse"); setStep({ label: "Cierre de facturación", value: dayMonthLabel(dates.closeOn), note: dias(daysBetween(dates.purchaseOn, dates.closeOn)) }); });
    later(VIAJE_MS * 0.88, () => { beat("pay-pulse"); setStep(null); });
    later(VIAJE_MS * 0.95, () => later(drop() + (count > 1 ? 700 : 200), settle));
  };

  /* El viaje entero al elegir la tarjeta y con el primer monto, ya escrito;
     otras cuotas u otro reparto repiten solo la caída. Correr la fecha o seguir
     escribiendo no lanza nada: el dibujo acompaña. */
  const seen = useRef<{ cardId: string; key: string; played: boolean }>({ cardId: "", key: "", played: false });
  const key = `${count}|${scope}|${withInterest}`;
  const playRef = useRef(play);
  useLayoutEffect(() => { playRef.current = play; });
  useEffect(() => {
    const before = seen.current;
    const ready = amountMinor > 0 && width > 0;
    const whole = ready && (!before.played || before.cardId !== cardId);
    const onlyDrop = ready && !whole && before.key !== key;
    seen.current = { cardId, key, played: before.played && before.cardId === cardId };
    stop();
    setPicked(null);
    if (!whole && !onlyDrop) return;
    const start = () => { seen.current.played = true; playRef.current(whole); };
    if (!whole) { const now = window.setTimeout(start, 0); return () => window.clearTimeout(now); }
    /* En el teléfono el teclado tapa el recorrido: espera a que se cierre, y
       entonces lo trae a la vista. Sale del campo quien toca otro control: el
       desplazamiento espera a que ese toque termine, o el control se iba de
       debajo del dedo y no se elegía. Sin animación no hay nada que mostrar. */
    let timer = 0;
    const show = () => {
      if (phone && !reduced) scene.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
      timer = window.setTimeout(start, 450);
    };
    const phone = window.matchMedia("(max-width: 760px)").matches;
    const field = phone && document.activeElement instanceof HTMLInputElement && document.activeElement.inputMode === "decimal" ? document.activeElement : null;
    const leave = () => { timer = window.setTimeout(show, 350); };
    if (field) field.addEventListener("blur", leave, { once: true }); else show();
    return () => { window.clearTimeout(timer); field?.removeEventListener("blur", leave); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId, key, amountMinor, dates.purchaseOn, width, reduced]);
  useEffect(() => () => { flights.current.forEach((flight) => flight.cancel()); timers.current.forEach(window.clearTimeout); }, []);

  /* La fecha se corre con el dedo solo de lado: al desplazar la hoja sobre la
     línea, el navegador cancela el gesto y la fecha no cambia. El deslizador
     nativo atiende al teclado y al lector de pantalla. */
  const drag = useRef<{ id: number; x: number; moving: boolean } | null>(null);
  const moveTo = (clientX: number) => {
    const box = axisRef.current!.getBoundingClientRect();
    const day = Math.max(0, Math.min(reachDays, Math.round(((clientX - box.left) / Math.max(1, box.width)) * axisDays)));
    const next = addDays(today, day);
    if (next !== dates.purchaseOn) onDate(next);
  };
  const dragging = {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => { if (event.button === 0 && !(event.target as HTMLElement).closest("button")) drag.current = { id: event.pointerId, x: event.clientX, moving: false }; },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const now = drag.current;
      if (!now || now.id !== event.pointerId) return;
      if (!now.moving && Math.abs(event.clientX - now.x) < 6) return;
      if (!now.moving) { now.moving = true; event.currentTarget.setPointerCapture(event.pointerId); }
      moveTo(event.clientX);
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => { if (drag.current?.id === event.pointerId) { if (!drag.current.moving) moveTo(event.clientX); drag.current = null; } },
    onPointerCancel: () => { drag.current = null; }
  };

  const ticks: number[] = [];
  for (let day = `${addMonths(today, 1).slice(0, 7)}-01`; compareISO(day, addDays(today, axisDays)) < 0; day = addMonths(day, 1)) ticks.push(x(day));

  const mark = (name: "buy" | "close" | "pay", label: string, date: string, left: number) => (
    <div className={`ruta-hito is-${name}`} style={{ transform: `translateX(${left}px)` }}>
      <i className="ruta-pulso" ref={(node) => { refs.current[`${name}-pulse`] = node; }} />
      <b ref={(node) => { refs.current[`${name}-dot`] = node; }} />
      {/* El rótulo va centrado en su punto, salvo en los bordes, donde se apoya. */}
      <span ref={(node) => { refs.current[`${name}-text`] = node; }} data-edge={left < 28 ? "start" : left > width - 28 ? "end" : undefined}>{label}<strong>{dayMonthLabel(date)}</strong></span>
    </div>
  );

  const lastOn = paying.at(-1)?.dueOn;
  // El renglón cambia cuando la cuota llega a su columna, no antes.
  const arrived = shown?.dueOn != null && paying.indexOf(shown) < landed && shown.mineMinor > 0;
  const after = shown ? shown.beforeMinor - (arrived ? shown.mineMinor : 0) : 0;
  const total = share ? share.mineMinor + share.otherMinor : 0;
  const minePercent = total > 0 ? Math.round((share!.mineMinor / total) * 100) : 100;
  return (
    <section className="ruta" ref={scene} aria-label="Recorrido del pago">
      <div className="ruta-cabeza">
        <div key={heading.label + heading.value}><span>{heading.label}</span><strong>{heading.value}</strong><small>{heading.note}</small></div>
        <div><span>{count > 1 ? `${count} cuotas mensuales` : "Pago único"}</span><strong><Cifra texto={m(chargeMinor)} /></strong><small>{count > 1 && lastOn ? `Última: ${dayMonthMaybeYear(lastOn, today)}` : cardName}</small></div>
      </div>
      <div className="ruta-eje" ref={axisRef} {...dragging}>
        <span className="ruta-via" />
        {ticks.map((left) => <i key={left} className="ruta-mes" style={{ transform: `translateX(${left}px)` }} />)}
        <span className="ruta-tramo is-waiting" ref={(node) => { refs.current.waiting = node; }} style={{ left: closeX, width: Math.max(0, payX - closeX) }} />
        <span className="ruta-tramo is-bought" ref={(node) => { refs.current.bought = node; }} style={{ transform: `translateX(${buyX}px) scaleX(${width > 0 ? (closeX - buyX) / width : 0})` }} />
        <input type="range" min={0} max={axisDays} value={daysBetween(today, dates.purchaseOn)} aria-label="Fecha de compra" aria-valuetext={`${dayMonthLabel(dates.purchaseOn)} Pago: ${dayMonthLabel(dates.dueOn)}`}
          onChange={(event) => { const next = addDays(today, Math.min(reachDays, Number(event.target.value))); if (next !== dates.purchaseOn) onDate(next); }} />
        {mark("close", "Cierre", dates.closeOn, closeX)}
        {mark("pay", "Pago", dates.dueOn, payX)}
        {mark("buy", "Compra", dates.purchaseOn, buyX)}
        {amountMinor > 0 && !reduced && <button type="button" className="ruta-repetir" aria-label="Repetir recorrido" title="Repetir recorrido" onClick={() => play(true)}><IconSync size={16} aria-hidden="true" /></button>}
      </div>
      {shown && (
        <p className="ruta-lectura">
          <span>Saldo de tu sueldo, {shown.short.toLowerCase()}</span>
          <span>{arrived && <>{entero(shown.beforeMinor)} → </>}<strong className={after < 0 ? "is-neg" : undefined}>{m(after)}</strong></span>
        </p>
      )}
      <div className="ruta-meses" ref={columns} role="group" aria-label="Saldo de tu sueldo por mes">
        {months.map((month) => {
          const order = month.dueOn ? paying.indexOf(month) : -1;
          // Tu parte de la casa puede salir de un mes sin pago de tarjeta: baja con la última cuota.
          const placed = order >= 0 ? order < landed : landed >= paying.length;
          const left = month.beforeMinor - month.mineMinor;
          const value = placed ? left : month.beforeMinor;
          const style = {
            "--antes": `${level(month.beforeMinor)}%`,
            "--saldo": placed && left <= 0 ? "100%" : placed && month.mineMinor > 0 ? `max(${level(left)}%, calc(${level(month.beforeMinor)}% + 8px))` : `${level(month.beforeMinor)}%`
          } as CSSProperties;
          return (
            <button key={month.cycle} type="button" className="ruta-columna" data-cycle={month.cycle} aria-pressed={month === shown} onClick={() => setPicked(month.cycle)}
              aria-label={`Saldo de ${month.name}: ${m(left)}`}>
              <em className={value < 0 ? "is-neg" : undefined}>{entero(value)}</em>
              <span className={`ruta-tubo ${left < 0 ? "is-over" : ""}`.trim()} style={style}><i className="is-cuota" /><i className="is-saldo" /></span>
              <span>{month.short}</span>
            </button>
          );
        })}
      </div>
      <p className="ruta-leyenda" aria-hidden="true"><span><i className="is-saldo" />Saldo</span><span><i className="is-cuota" />{share ? "Tu parte" : count > 1 ? "Cuota" : "Pago"}</span></p>
      {share && (
        <div className="ruta-reparto" role="img" aria-label={`Tu parte ${m(share.mineMinor)}, ${share.otherName} ${m(share.otherMinor)}`}>
          <i style={{ transform: `translateX(${minePercent - 100}%)` }} />
          <span>Tu parte, {minePercent} %<b>{m(share.mineMinor)}</b></span>
          <span>{share.otherName}, {100 - minePercent} %<b>{m(share.otherMinor)}</b></span>
        </div>
      )}
      <div className="ruta-vuelo" aria-hidden="true">
        <span className="ruta-ficha" ref={(node) => { refs.current.card = node; }} style={{ background: cardColor, color: cardOn }}><small>{cardName}</small>{m(amountMinor)}</span>
        <div ref={layer} />
      </div>
    </section>
  );
}

/** «1,700»: sobre la columna no entran los céntimos; el renglón los lleva. */
const entero = (minor: number) => `${minor < 0 ? "−" : ""}${Math.round(Math.abs(minor) / 100).toLocaleString("en-US")}`;
