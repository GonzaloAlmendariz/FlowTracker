/* El aviso de pagos fijos al abrir la app (Ajustes › Avisos, 2026-09-25).
 *
 * Pura a propósito: recibe lo que vence y cuántos días de anticipación pidió
 * la persona, y devuelve la frase —o nada—. Quién la muestra y cuándo lo
 * decide App. */
import type { UpcomingDue } from "../data/selectors";

export interface ReminderItem { label: string; dueOn: string; amountMinor: number; overdue?: boolean }

const when = (daysAway: number, dueLabel: string) => daysAway === 0 ? "hoy" : daysAway === 1 ? "mañana" : daysAway < 7 ? `en ${daysAway} días` : `el ${dueLabel}`;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Lo que conviene avisar: atrasados y lo que vence dentro de `days` días. */
export function reminderItems(dues: readonly UpcomingDue[], houseEvents: readonly { date: string; label: string; amountMinor: number }[], today: string, days: number): ReminderItem[] {
  if (days < 0) return [];
  const fixed = dues.filter((due) => due.overdue || (due.daysAway >= 0 && due.daysAway <= days))
    .map((due) => ({ label: due.label, dueOn: due.dueOn, amountMinor: due.amountMinor, overdue: due.overdue }));
  const house = houseEvents.filter((event) => { const d = daysBetween(today, event.date); return d >= 0 && d <= days; })
    .map((event) => ({ label: event.label, dueOn: event.date, amountMinor: Math.abs(event.amountMinor) }));
  return ([...fixed, ...house] as ReminderItem[]).sort((a, b) => Number(Boolean(b.overdue)) - Number(Boolean(a.overdue)) || a.dueOn.localeCompare(b.dueOn));
}

/** «Mañana vence Luz: S/ 120.00.» · «Tienes 3 pagos fijos cerca: …». */
export function reminderMessage(items: readonly ReminderItem[], today: string, money: (minor: number) => string, dateLabel: (iso: string) => string): string | null {
  if (!items.length) return null;
  const phrase = (item: ReminderItem) => item.overdue
    ? `${item.label} quedó sin registrar (vencía el ${dateLabel(item.dueOn)})`
    : `${item.label} ${when(daysBetween(today, item.dueOn), dateLabel(item.dueOn))} (${money(item.amountMinor)})`;
  if (items.length === 1) {
    const [item] = items;
    if (item.overdue) return `${phrase(item)}.`;
    const w = when(daysBetween(today, item.dueOn), dateLabel(item.dueOn));
    return `${w.charAt(0).toUpperCase()}${w.slice(1)} vence ${item.label}: ${money(item.amountMinor)}.`;
  }
  const parts = items.slice(0, 3).map(phrase);
  const rest = items.length - parts.length;
  const list = parts.length === 2 ? parts.join(" y ") : `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}`;
  return `Tienes ${items.length} pagos fijos cerca: ${list}${rest > 0 ? ` y ${rest} más` : ""}.`;
}
