/* Lo que un libro compartido necesita leer y uno personal no: cuánto de la cuenta
 * común está libre antes del próximo depósito y en qué gasta la casa. */
import { isComplete, recordDates, spendEntries } from "./analytics";
import { addDays, compareISO, financialMonthKeyOf, financialMonthRange } from "./dates";
import type { HouseCycle, HouseUpcoming } from "./houseCycle";
import type { ProfileDocument } from "./model";
import type { Minor } from "./money";

export interface HouseAvailable {
  balanceMinor: Minor;
  /** Pagos con fecha y devoluciones que salen antes del próximo depósito. */
  paymentsMinor: Minor;
  returnsMinor: Minor;
  /** `balance − payments − returns`. */
  availableMinor: Minor;
  nextDepositOn?: string;
}

/** El saldo menos lo que sale antes de que vuelva a entrar dinero. */
export const houseAvailable = (upcoming: HouseUpcoming): HouseAvailable => {
  const nextDepositOn = upcoming.rows.find((row) => row.kind === "deposito" && compareISO(row.date, upcoming.fromDate) > 0)?.date;
  const before = upcoming.rows.filter((row) => row.kind !== "deposito" && (!nextDepositOn || compareISO(row.date, nextDepositOn) < 0));
  const total = (kind: "pago" | "devolucion") => before.filter((row) => row.kind === kind).reduce((sum, row) => sum - row.amountMinor, 0);
  const [paymentsMinor, returnsMinor] = [total("pago"), total("devolucion")];
  return { balanceMinor: upcoming.openingMinor, paymentsMinor, returnsMinor, availableMinor: upcoming.openingMinor - paymentsMinor - returnsMinor, nextDepositOn };
};

export interface HouseSpendTotal {
  /** El mismo «Gasto total» de Ciclo: lo registrado más las cuotas del ciclo. */
  totalMinor: Minor;
  cuotasMinor: Minor;
  currency: string;
  /** Las compras en cuotas: en la lista pesan enteras y en el total, su cuota. */
  spreadIds: ReadonlySet<string>;
}

/** Cuánto gastó la casa en el ciclo. Movimientos sumaba su lista y daba otra
 *  cifra que Ciclo: sin las cuotas, y con la compra entera el mes de la compra. */
export const houseSpendTotal = (doc: ProfileDocument, view: Pick<HouseCycle, "partidas" | "spentMinor" | "currency">): HouseSpendTotal => ({
  totalMinor: view.spentMinor,
  cuotasMinor: view.partidas.filter((partida) => partida.kind === "cuota").reduce((sum, partida) => sum + partida.spentMinor, 0),
  currency: view.currency,
  spreadIds: new Set(doc.movements.filter((m) => m.kind === "expense" && (m.householdSpread?.count ?? 0) >= 2).map((m) => m.id))
});

export interface HouseCategoryRow { categoryId: string; nowMinor: Minor; beforeMinor?: Minor }

export interface HouseCategories {
  totalMinor: Minor;
  /** El ciclo anterior hasta el mismo día. Ausente si no se registró entero o
   *  si la casa empezó de cero después: compararía contra medio ciclo. */
  previousKey?: string;
  rows: HouseCategoryRow[];
}

/** El gasto de la casa por categoría, de mayor a menor; las cuotas pesan la de
 *  este ciclo, igual que en «Gasto del ciclo». */
export const houseCategories = (doc: ProfileDocument, view: Pick<HouseCycle, "range" | "today" | "day" | "currency">): HouseCategories => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const entries = spendEntries(doc, view.currency);
  const totals = (from: string, to: string) => {
    const map = new Map<string, Minor>();
    for (const entry of entries) {
      if (compareISO(entry.date, from) < 0 || compareISO(entry.date, to) > 0) continue;
      map.set(entry.categoryId, (map.get(entry.categoryId) ?? 0) + entry.amountMinor);
    }
    return map;
  };
  const now = totals(view.range.startDate, view.range.endDate);

  const previousKey = financialMonthKeyOf(addDays(view.range.startDate, -1), startDay);
  const previous = financialMonthRange(previousKey, startDay);
  const freshStart = doc.preferences.householdFreshStartOn;
  const comparable = (!freshStart || compareISO(freshStart, previous.startDate) <= 0) && isComplete(recordDates(doc, view.today), previous);
  const sameDay = addDays(previous.startDate, view.day - 1);
  const closed = compareISO(view.today, view.range.endDate) >= 0;
  const before = comparable ? totals(previous.startDate, closed || compareISO(sameDay, previous.endDate) > 0 ? previous.endDate : sameDay) : undefined;

  const rows = [...now].filter(([, nowMinor]) => nowMinor > 0)
    .map(([categoryId, nowMinor]): HouseCategoryRow => ({ categoryId, nowMinor, ...(before ? { beforeMinor: before.get(categoryId) ?? 0 } : {}) }))
    .sort((a, b) => b.nowMinor - a.nowMinor);
  return { totalMinor: [...now.values()].reduce((sum, value) => sum + value, 0), ...(before ? { previousKey } : {}), rows };
};
