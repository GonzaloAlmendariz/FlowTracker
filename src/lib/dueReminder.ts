/* El aviso de pagos fijos al abrir la app (Ajustes › Avisos, 2026-09-25).
 *
 * Pura a propósito: recibe lo que vence y cuántos días de anticipación pidió
 * la persona, y devuelve la frase —o nada—. Quién la muestra y cuándo lo
 * decide App. */
import { formatMoney } from "../data/money";
import type { UpcomingDue } from "../data/selectors";

export interface ReminderItem { label: string; dueOn: string; amountMinor: number; overdue?: boolean; partlyPaid?: boolean; kind?: "tarjeta" | "prestamo";
  /** El monto ya escrito, cuando no va en la moneda del aviso: «S/ 520.50 y USD 20.00». */
  amountLabel?: string }

const when = (daysAway: number, dueLabel: string) => daysAway === 0 ? "hoy" : daysAway === 1 ? "mañana" : daysAway < 7 ? `en ${daysAway} días` : `el ${dueLabel}`;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Lo que conviene avisar: atrasados y lo que vence dentro de `days` días. */
export function reminderItems(dues: readonly UpcomingDue[], houseEvents: readonly { date: string; label: string; amountMinor: number; overdue?: boolean; dueOn?: string }[], today: string, days: number,
  /** Estados de tarjeta y cuotas de préstamo vencidos: se avisan siempre que haya avisos. */
  overdueCards: readonly ReminderItem[] = [],
  /** Pagos de tarjetas y préstamos por vencer que toca avisar hoy. */
  debts: readonly ReminderItem[] = []): ReminderItem[] {
  if (days < 0) return [];
  const fixed = dues.filter((due) => due.overdue || (due.daysAway >= 0 && due.daysAway <= days))
    .map((due) => ({ label: due.label, dueOn: due.dueOn, amountMinor: due.amountMinor, ...(due.currency ? { amountLabel: formatMoney(due.amountMinor, due.currency) } : {}), overdue: due.overdue }));
  const house = houseEvents.filter((event) => { const d = daysBetween(today, event.date); return d >= 0 && d <= days; })
    .map((event) => ({ label: event.label, dueOn: event.dueOn ?? event.date, amountMinor: Math.abs(event.amountMinor), overdue: event.overdue }));
  const cards = overdueCards.map((card) => ({ ...card, overdue: true, kind: card.kind ?? "tarjeta" as const }));
  return ([...cards, ...debts, ...fixed, ...house] as ReminderItem[]).sort((a, b) => Number(Boolean(b.overdue)) - Number(Boolean(a.overdue)) || a.dueOn.localeCompare(b.dueOn));
}

/** «Mañana vence Luz: S/ 120.00.» · «3 pagos fijos cerca: Luz, Agua y 1 más.». */
export function reminderMessage(items: readonly ReminderItem[], today: string, money: (minor: number) => string, dateLabel: (iso: string) => string): string | null {
  if (!items.length) return null;
  const amount = (item: ReminderItem) => item.amountLabel ?? money(item.amountMinor);
  const phrase = (item: ReminderItem) => item.kind && item.overdue
    ? `la ${item.kind === "prestamo" ? "cuota de " : ""}${item.label} venció el ${dateLabel(item.dueOn)} ${item.partlyPaid ? `con un pendiente de ${amount(item)}` : `sin pago registrado (${amount(item)})`}`
    : item.overdue
    ? `${item.label} quedó sin registrar (vencía el ${dateLabel(item.dueOn)})`
    : `${item.label} ${when(daysBetween(today, item.dueOn), dateLabel(item.dueOn))} (${amount(item)})`;
  if (items.length === 1) {
    const [item] = items;
    if (item.overdue) { const p = phrase(item); return `${p.charAt(0).toUpperCase()}${p.slice(1)}.`; }
    const w = when(daysBetween(today, item.dueOn), dateLabel(item.dueOn));
    return `${w.charAt(0).toUpperCase()}${w.slice(1)} vence ${item.label}: ${amount(item)}.`;
  }
  /* Con varios, sólo cuántos y cuáles: la frase con montos y fechas ocupaba
     seis renglones encima de la pantalla. El detalle está a un toque ("Ver"). */
  const fijos = items.every((item) => !item.kind);
  const names = items.slice(0, 2).map((item) => item.label);
  const rest = items.length - names.length;
  return `${items.length} ${fijos ? "pagos fijos cerca" : "pagos por atender"}: ${rest > 0 ? `${names.join(", ")} y ${rest} más` : names.join(" y ")}.`;
}
