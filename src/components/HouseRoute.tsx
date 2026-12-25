/* El recorrido del reparto de la casa (Gonzalo, 2026-12-25): cada gasto se parte
 * entre las personas y se apila en la parte de cada una; al final se descuenta lo
 * que ya pusieron y lo que resta es su depósito.
 *
 * Los montos llegan hechos de `houseRoute`. En reposo se ve el final. */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { dayMonthLabel } from "../data/format";
import type { HouseRouteData } from "../data/houseRoute";
import { IconSync } from "../visual-kit/icons";
import { Cifra } from "./Cifra";
import { useMotionReduced } from "./Motion";
import { usePlayInView } from "./usePlayInView";

const PASO_MS = 850;
const TOTAL_MS = 5600;

export function HouseRoute({ route, people, m }: {
  route: HouseRouteData;
  /** Nombre y color, en el orden de `route.members`. */
  people: { name: string; style?: CSSProperties }[];
  m: (minor: number) => string;
}) {
  const reduced = useMotionReduced();
  const scene = useRef<HTMLElement>(null);
  const { steps, members, totalMinor } = route;
  const last = steps.length;
  const [landed, setLanded] = useState(Number.POSITIVE_INFINITY);
  const [reading, setReading] = useState<number | null>(null);
  const timers = useRef<number[]>([]);
  const stop = () => { timers.current.forEach(window.clearTimeout); timers.current = []; };
  /** Con los gastos ya repartidos falta el descuento: es el paso `last + 1`. */
  const settled = landed > last;
  const settle = () => { stop(); setLanded(Number.POSITIVE_INFINITY); };
  const play = () => {
    stop();
    if (reduced) return;
    const pace = Math.min(PASO_MS, TOTAL_MS / last);
    setLanded(0);
    setReading(0);
    steps.forEach((_, index) => {
      timers.current.push(window.setTimeout(() => setReading(index), 300 + index * pace));
      timers.current.push(window.setTimeout(() => setLanded(index + 1), 300 + index * pace + pace * 0.4));
    });
    timers.current.push(window.setTimeout(() => setReading(null), 300 + last * pace + 200));
    timers.current.push(window.setTimeout(settle, 300 + last * pace + 700));
  };
  const pick = (index: number) => { settle(); setReading((now) => (now === index && settled ? null : index)); };
  usePlayInView(scene, play);
  useEffect(() => stop, []);

  const step = reading == null ? undefined : steps[reading];
  const parts = step?.parts ?? members.map((member) => member.shareMinor);
  const whole = parts.reduce((sum, part) => sum + part, 0);
  const share = (minor: number) => (whole > 0 ? (minor / whole) * 100 : 0);
  const tallest = Math.max(1, ...members.map((member) => member.shareMinor));
  /** En reposo la pila dice en qué termina; al leer un gasto vuelve a mostrarlos todos. */
  const summed = settled && reading == null;
  /** Lo que ya le toca con los gastos repartidos hasta ahora. */
  const gathered = (column: number) => settled || landed >= last ? members[column]!.shareMinor : steps.slice(0, landed).reduce((sum, entry) => sum + entry.parts[column]!, 0);
  const height = (minor: number) => (minor / tallest) * 100;
  const columns = `minmax(0, 1.2fr) repeat(${members.length}, minmax(0, 1fr))`;
  const credits = members.some((member) => member.creditMinor > 0);

  return (
    <section className="ruta casa-ruta" ref={scene} aria-label="Recorrido del reparto">
      <div className="ruta-cabeza">
        <div key={step?.id ?? "total"}><span>{step?.label ?? "Gastos previstos de la casa"}</span><strong><Cifra texto={m(step?.amountMinor ?? totalMinor)} /></strong></div>
      </div>
      {/* El gasto que se lee, partido entre las personas. */}
      <div className="casa-boleta" style={{ gridTemplateColumns: `repeat(${members.length}, minmax(0, 1fr))` }}>
        {members.map((member, index) => {
          const before = parts.slice(0, index).reduce((sum, part) => sum + part, 0);
          return <i key={member.profileId} style={{ ...people[index]?.style, transform: `translateX(${share(before)}%)`, zIndex: index }} />;
        })}
        {members.map((member, index) => <span key={member.profileId}>{people[index]?.name}, {Math.round(share(parts[index]!))} %<b>{m(parts[index]!)}</b></span>)}
      </div>
      <div className="casa-pilas" style={{ gridTemplateColumns: `repeat(${members.length}, minmax(0, 1fr))` }}>
        {members.map((member, column) => {
          let base = 0;
          return (
            <div key={member.profileId} style={people[column]?.style} role="group" aria-label={`Parte de ${people[column]?.name}`}>
              <h4><i aria-hidden="true" />{people[column]?.name}</h4>
              <div className={`casa-pila ${summed ? "is-summed" : ""}`.trim()}>
                {steps.map((entry, index) => {
                  const minor = Math.max(0, entry.parts[column]!);
                  const bottom = base;
                  base += minor;
                  if (minor === 0) return null;
                  return (
                    <button key={entry.id} type="button" className={`casa-bloque ${reading === index ? "is-read" : ""}`.trim()} aria-pressed={reading === index} aria-label={`${entry.label}, ${m(minor)}`}
                      style={{ bottom: `${height(bottom)}%`, height: `${height(minor)}%`, transform: index < landed ? undefined : `translateY(-${(100 / height(minor)) * 100}%)` }}
                      onClick={() => pick(index)}>
                      <span>{entry.label}</span><b>{m(minor)}</b>
                    </button>
                  );
                })}
                <div className="casa-cierre" aria-hidden="true">
                  {member.creditMinor > 0 && <span className="is-descuento" style={{ bottom: `${height(member.shareMinor - member.creditMinor)}%`, height: `${height(member.creditMinor)}%` }}><small>Descuentos</small></span>}
                  <span style={{ bottom: 0, height: `${height(member.shareMinor - member.creditMinor)}%` }}><small>Depósito previsto</small><b>{m(member.depositMinor)}</b></span>
                </div>
              </div>
              <dl className={settled ? undefined : "is-running"}>
                <div><dt>Su parte</dt><dd>{m(gathered(column))}</dd></div>
                {credits && <div><dt>Descuentos</dt><dd>{member.creditMinor > 0 ? "−" : ""}{m(member.creditMinor)}</dd></div>}
                <div className="is-total"><dt>Depósito previsto{member.dueOn && member.depositMinor > 0 && <small>{dayMonthLabel(member.dueOn)}</small>}</dt><dd>{m(member.depositMinor)}</dd></div>
              </dl>
            </div>
          );
        })}
      </div>
      {credits && <p className="ruta-leyenda"><span><i className="is-descontado" />Descuentos: gastos que ya pagó, excedentes y depósitos</span></p>}
      {!reduced && <button type="button" className="button-secondary ciclo-repetir" onClick={play}><IconSync size={16} aria-hidden="true" />Repetir recorrido</button>}
      {/* Un gasto chico es una franja delgada en la pila: aquí se lee y se toca. */}
      <ul className="casa-lista" aria-label="Gastos del reparto">
        <li className="casa-lista-cabeza" aria-hidden="true" style={{ gridTemplateColumns: columns }}><span>Gasto</span>{people.map((person, index) => <span key={index}>{person.name}</span>)}</li>
        {steps.map((entry, index) => (
          <li key={entry.id}>
            <button type="button" className={reading === index ? "is-read" : undefined} aria-pressed={reading === index} style={{ gridTemplateColumns: columns }} onClick={() => pick(index)}>
              <span>{entry.label}</span>
              {entry.parts.map((part, column) => <b key={members[column]!.profileId} style={people[column]?.style}><i aria-hidden="true" /><span className="sr-only">{people[column]?.name} </span>{m(part)}</b>)}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
