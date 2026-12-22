/* La línea de «A pagar» en Deudas › Tarjetas: dónde va cada vencimiento.
 *
 * Trabaja en píxeles porque chocar es cosa de píxeles: el 20 y el 22 caben
 * separados en un monitor y no en un teléfono. Las marcas que se tocarían se
 * juntan en una sola («20–22»), y ninguna se sale de la línea. */
import { daysBetween } from "../data/dates";

export interface TimelineDue { cardId: string; label: string; color: string; ink?: string; date: string; overdue: boolean }
export interface TimelineCard { cardId: string; label: string; color: string; ink?: string }
export interface TimelineMark {
  /** Lo que se lee encima: «5», «20–22», «Antes», «Hasta el 3». */
  label: string;
  cards: TimelineCard[];
  /** Tarjetas que no caben en la marca y van como «+2». */
  hidden: number;
  overdue: boolean;
  /** Arranca antes del ciclo: va pegada al inicio de la línea. */
  before: boolean;
  /** Centro de la marca, en píxeles desde el inicio de la línea. */
  center: number;
  width: number;
}

const BADGE = 32;
const GAP = 2;
const AIR = 6;
const VISIBLE = 3;

interface Group { from: string; to: string; before: boolean; cards: TimelineCard[]; overdue: boolean; first: number; last: number }

const badgesOf = (group: Group) => group.cards.length > VISIBLE ? VISIBLE : group.cards.length;
const labelOf = (group: Group) => {
  const day = (date: string) => String(Number(date.slice(8)));
  if (group.before) return group.to ? `Hasta el ${day(group.to)}` : "Antes";
  return group.from === group.to ? day(group.from) : `${day(group.from)}–${day(group.to)}`;
};
const widthOf = (group: Group) => Math.max(badgesOf(group) * (BADGE + GAP) - GAP, labelOf(group).length * 8.5);

export const dueTimeline = (dues: readonly TimelineDue[], cycle: { startDate: string; endDate: string }, width: number): TimelineMark[] => {
  const span = Math.max(1, daysBetween(cycle.startDate, cycle.endDate));
  const x = (date: string) => Math.min(1, Math.max(0, daysBetween(cycle.startDate, date) / span)) * width;
  const place = (group: Group) => {
    const own = widthOf(group);
    if (group.before) return { own, center: own / 2 };
    return { own, center: Math.max(own / 2, Math.min(width - own / 2, (group.first + group.last) / 2)) };
  };
  const join = (a: Group, b: Group): Group => ({
    from: a.from, to: b.to || a.to, before: a.before || b.before, overdue: a.overdue || b.overdue, first: a.first, last: b.last,
    // Una tarjeta en soles y dólares vence el mismo día: un nombre, no dos.
    cards: [...a.cards, ...b.cards.filter((card) => !a.cards.some((other) => other.cardId === card.cardId))]
  });

  const groups = [...dues].sort((a, b) => a.date.localeCompare(b.date)).map((due): Group => {
    const before = due.date < cycle.startDate;
    const at = x(due.date);
    return { from: before ? "" : due.date, to: before ? "" : due.date, before, cards: [{ cardId: due.cardId, label: due.label, color: due.color, ink: due.ink }], overdue: due.overdue, first: at, last: at };
  });
  // Juntar ensancha la marca y puede hacerla chocar con la anterior: se mira de nuevo hacia atrás.
  const placed: Group[] = [];
  for (const next of groups) {
    let current = next;
    while (placed.length) {
      const previous = placed[placed.length - 1];
      const a = place(previous), b = place(current);
      const sameDay = previous.to === current.from && previous.before === current.before;
      if (!sameDay && b.center - a.center >= (a.own + b.own) / 2 + AIR) break;
      current = join(placed.pop()!, current);
    }
    placed.push(current);
  }
  return placed.map((group) => {
    const { own, center } = place(group);
    const shown = group.cards.length > VISIBLE ? VISIBLE - 1 : group.cards.length;
    return { label: labelOf(group), cards: group.cards.slice(0, shown), hidden: group.cards.length - shown, overdue: group.overdue, before: group.before, center, width: own };
  });
};
