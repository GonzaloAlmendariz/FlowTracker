/* Los pagos de tarjetas y préstamos que se avisan al abrir la app (DEU-01), en
 * cualquier moneda. Un pago en dos monedas es un solo aviso con dos montos. */
import type { ProfileDocument } from "../data/model";
import { formatMoney, type Minor } from "../data/money";
import { daysBetween } from "../data/dates";
import { nextDebtPayments, type DebtPayment } from "./retakeView";

export interface DebtAlert {
  kind: "card" | "loan"; id: string; name: string; date: string; daysAway: number; partlyPaid?: boolean;
  amounts: { currency: string; amountMinor: Minor }[];
}

const grouped = (payments: DebtPayment[], today: string): DebtAlert[] => {
  const out = new Map<string, DebtAlert>();
  for (const one of payments) {
    const found = out.get(`${one.id}:${one.date}`);
    if (found) { found.amounts.push({ currency: one.currency, amountMinor: one.amountMinor }); found.partlyPaid ||= one.partlyPaid; continue; }
    out.set(`${one.id}:${one.date}`, { kind: one.kind, id: one.id, name: one.name, date: one.date, daysAway: daysBetween(today, one.date), partlyPaid: one.partlyPaid, amounts: [{ currency: one.currency, amountMinor: one.amountMinor }] });
  }
  return [...out.values()];
};

/** Lo vencido (menos lo que está en negociación, que ya se sabe) y lo que vence dentro de `days` días, por fecha. Con −1, nada. */
export function debtAlerts(doc: ProfileDocument, today: string, days: number): { late: DebtAlert[]; due: DebtAlert[] } {
  if (days < 0) return { late: [], due: [] };
  const payments = nextDebtPayments(doc, today);
  return {
    late: grouped(payments.filter((one) => one.state === "vencido" && !one.aside), today),
    due: grouped(payments.filter((one) => one.state === "pago"), today).filter((one) => one.daysAway >= 0 && one.daysAway <= days)
  };
}

export const alertAmount = (alert: DebtAlert): string => alert.amounts.map((one) => formatMoney(one.amountMinor, one.currency)).join(" y ");

/* Dos avisos por pago y no uno por día: uno diario saldría la mitad del mes y
   se dejaría de leer. Se recuerda en el aparato, no en el libro. */
const SEEN_KEY = "flowtracker.device.vencimientos";
const seenId = (alert: DebtAlert) => `${alert.id}:${alert.date}:${alert.daysAway === 0 ? "hoy" : "antes"}`;
const seen = (): string[] => {
  try { const list: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]"); return Array.isArray(list) ? list.filter((one): one is string => typeof one === "string") : []; } catch { return []; }
};
export const unseenAlerts = (alerts: readonly DebtAlert[]): DebtAlert[] => { const list = new Set(seen()); return alerts.filter((alert) => !list.has(seenId(alert))); };
export function markAlertsSeen(alerts: readonly DebtAlert[]): void {
  if (!alerts.length) return;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...seen(), ...alerts.map(seenId)])].slice(-100))); } catch { /* sin almacenamiento: se avisará otra vez */ }
}
