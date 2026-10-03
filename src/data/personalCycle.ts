/* El ciclo personal en una lectura (Gonzalo, 2026-09-26).
 *
 * Inicio responde tres cosas antes que nada: qué fechas trae el ciclo, cuánto
 * queda disponible hasta el próximo sueldo y a dónde va lo que hay hoy. La
 * cifra no se inventa aquí: sale de `paydayOutlook` —lo más bajo que llega el
 * saldo antes del sueldo contando sólo lo que tiene fecha y monto—. Lo que esta
 * lectura añade es el REPARTO de esa diferencia (casa, tarjetas, fijos) y las
 * fechas ya ocurridas del ciclo, para dibujar la línea completa.
 *
 * Nada de aquí propone montos: los atajos de «Simular un gasto» son gastos que
 * él ya registró, en su propio orden de frecuencia. */
import { addDays, compareISO, financialMonthKeyOf, financialMonthRange, isWithinRange, type FinancialMonthRange } from "./dates";
import type { Minor } from "./money";
import type { ProfileDocument } from "./model";
import type { PaydayOutlook } from "./outlook";
import { isLive, liquidBalancesByCurrency, movementCurrency, type KnownCashEvent } from "./selectors";

export type CycleMarkKind = "income" | "house" | "card" | "fixed";

export interface CycleMark {
  key: string;
  date: string;
  kind: CycleMarkKind;
  label: string;
  amountMinor: Minor;
  done: boolean;
}

export interface CycleSpendSlice { kind: "house" | "card" | "fixed" | "free"; amountMinor: Minor }

export interface PersonalCycleView {
  range: FinancialMonthRange;
  today: string;
  days: number;
  /** Lo que se puede gastar hasta el día anterior al sueldo, y por día. */
  availableMinor: Minor;
  availablePerDayMinor: Minor;
  daysLeft: number;
  /** Hasta cuándo vale la cifra: el día anterior al sueldo, o el fin del ciclo. */
  untilDate: string;
  /** Lo que hay hoy en las cuentas de uso diario. */
  openingMinor: Minor;
  /** A dónde va lo que hay hoy: lo que tiene fecha y lo que queda. */
  slices: CycleSpendSlice[];
  marks: CycleMark[];
  /** El saldo proyectado hasta `untilDate`, con lo conocido. */
  points: { date: string; balanceMinor: Minor }[];
  /** El saldo real de cada día ya pasado del ciclo (hasta ayer). Con `points`
   *  arma la línea del ciclo entero: lo ocurrido y lo que viene. */
  history: { date: string; balanceMinor: Minor }[];
  /** Tus gastos frecuentes de los últimos 60 días, por nombre. */
  frequent: { label: string; amountMinor: Minor; count: number }[];
  currency: string;
}

const kindOf = (event: KnownCashEvent): CycleMarkKind =>
  event.kind === "income" ? "income" : event.kind === "houseContribution" ? "house" : event.kind === "cardDue" ? "card" : "fixed";

export const personalCycleView = (doc: ProfileDocument, outlook: PaydayOutlook): PersonalCycleView => {
  const { today, currency } = outlook;
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const range = financialMonthRange(financialMonthKeyOf(today, startDay), startDay);
  const stage = outlook.beforePayday ?? outlook.salaryCycle;
  const untilDate = stage?.endDate ?? range.endDate;
  const availableMinor = stage ? stage.freeMinor : outlook.openingMinor;
  const daysLeft = stage?.days ?? 1;

  // Lo que sale con fecha antes del sueldo, agrupado.
  const pending = (stage?.events ?? []).filter((event) => event.kind !== "income");
  const sumOf = (kind: CycleMarkKind) => pending.filter((event) => kindOf(event) === kind).reduce((total, event) => total + event.amountMinor, 0);
  const slices: CycleSpendSlice[] = [
    { kind: "house" as const, amountMinor: sumOf("house") },
    { kind: "card" as const, amountMinor: sumOf("card") },
    { kind: "fixed" as const, amountMinor: sumOf("fixed") },
    { kind: "free" as const, amountMinor: availableMinor }
  ].filter((slice) => slice.amountMinor > 0);

  // Las marcas de la línea: lo que viene (con fecha conocida) y lo que ya pasó.
  const marks: CycleMark[] = [];
  for (const event of [...(outlook.beforePayday?.events ?? []), ...(outlook.salaryCycle?.events ?? [])]) {
    if (!isWithinRange(event.date, range)) continue;
    marks.push({ key: event.id, date: event.date, kind: kindOf(event), label: event.label, amountMinor: event.amountMinor, done: false });
  }
  for (const m of doc.movements) {
    if (!isLive(m) || !isWithinRange(m.date, range) || compareISO(m.date, today) > 0) continue;
    if (movementCurrency(doc, m) !== currency) continue;
    /* Todo ingreso que ya llegó se marca, no sólo el fijo: las clases de
       inglés fueron el 22 % del ciclo y la línea no las mostraba (estudio,
       2026-10-03). Lo que no llegó no se dibuja: nada se proyecta. */
    if (m.kind === "income") {
      marks.push({ key: m.id, date: m.date, kind: "income", label: m.note ?? doc.incomeSources.find((source) => source.id === m.sourceId)?.name ?? "Ingreso", amountMinor: m.amountMinor, done: true });
    } else if (m.kind === "expense" && m.behavior === "fixed" && m.paymentMethod === "debit" && !m.advanceFor) {
      marks.push({ key: m.id, date: m.date, kind: "fixed", label: m.note ?? "Gasto fijo", amountMinor: m.amountMinor, done: true });
    } else if (m.kind === "transfer" && m.to.kind === "card" && (m.to.profileId == null || m.to.profileId === doc.profileId)) {
      marks.push({ key: m.id, date: m.date, kind: "card", label: m.note ?? "Pago de tarjeta", amountMinor: m.amountMinor, done: true });
    }
  }
  marks.sort((a, b) => compareISO(a.date, b.date));

  // Gastos frecuentes: por nombre, los que más se repiten en 60 días.
  const since = addDays(today, -60);
  const byName = new Map<string, { label: string; amounts: Minor[] }>();
  for (const m of doc.movements) {
    if (!isLive(m) || m.kind !== "expense" || m.refundOf || m.advanceFor || m.behavior === "fixed") continue;
    if (compareISO(m.date, since) < 0 || compareISO(m.date, today) > 0 || !m.note?.trim()) continue;
    const key = m.note.trim().toLocaleLowerCase("es-PE");
    const entry = byName.get(key) ?? { label: m.note.trim(), amounts: [] };
    entry.amounts.push(m.amountMinor);
    byName.set(key, entry);
  }
  const median = (values: Minor[]) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)];
  const frequent = [...byName.values()]
    .map((entry) => ({ label: entry.label, amountMinor: median(entry.amounts), count: entry.amounts.length }))
    .sort((a, b) => b.count - a.count || b.amountMinor - a.amountMinor)
    .slice(0, 4);

  const points = outlook.points.filter((point) => compareISO(point.date, untilDate) <= 0);
  /* El primer punto es el cierre del día ANTERIOR al ciclo, puesto en su
     primer día: así el sueldo del 25 se ve como el escalón que sube. */
  const history: { date: string; balanceMinor: Minor }[] = [
    { date: range.startDate, balanceMinor: liquidBalancesByCurrency(doc, addDays(range.startDate, -1))[currency] ?? 0 }
  ];
  for (let date = range.startDate; compareISO(date, today) < 0; date = addDays(date, 1)) {
    history.push({ date, balanceMinor: liquidBalancesByCurrency(doc, date)[currency] ?? 0 });
  }
  const days = Math.round((Date.parse(`${range.endDate}T12:00:00`) - Date.parse(`${range.startDate}T12:00:00`)) / 86_400_000) + 1;
  return {
    range, today, days, availableMinor, availablePerDayMinor: stage?.freePerDayMinor ?? availableMinor, daysLeft, untilDate,
    openingMinor: outlook.openingMinor, slices, marks, points, history, frequent, currency
  };
};
