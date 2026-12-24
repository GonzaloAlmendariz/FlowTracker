/* El ciclo de la casa en dos escalones: lo aportado y lo gastado, día por día.
 *
 * `aportado = gastado + saldo de la cuenta común`, por definición: así el espacio
 * entre las dos líneas es siempre el saldo, también cuando alguien pagó un gasto
 * de su bolsillo (aporta y gasta a la vez) o la casa le devolvió una cuota. */
import { addDays, compareISO, daysBetween } from "./dates";
import type { HouseCycle, HouseUpcomingRow } from "./houseCycle";
import type { ProfileDocument } from "./model";
import type { Minor } from "./money";
import { accountBalance, movementCurrency } from "./selectors";

export interface HouseFlowEvent { kind: "deposito" | "devolucion" | "gasto"; label: string; amountMinor: Minor; profileId?: string; glyph?: string; categoryId?: string }

export interface HouseFlowDay {
  date: string;
  /** Todavía no ocurre: pagos con fecha, depósitos y presupuesto previstos. */
  ahead: boolean;
  spentMinor: Minor;
  /** Ausente sin cuenta común. */
  fundedMinor?: Minor;
  events: HouseFlowEvent[];
}

export interface HouseFlow {
  days: HouseFlowDay[];
  /** El día de hoy, o el último de un ciclo cerrado. */
  todayIndex: number;
  /** El ciclo sigue en curso, también en su último día. */
  open: boolean;
  spentMinor: Minor;
  projectedMinor: Minor;
  /** El saldo con el que abrió el ciclo. */
  openingMinor: Minor;
}

export const houseFlow = (doc: ProfileDocument, view: HouseCycle, accountId?: string, upcoming: readonly HouseUpcomingRow[] = []): HouseFlow => {
  const { startDate, endDate } = view.range;
  const last = Math.max(0, view.days - 1);
  const todayIndex = Math.min(last, Math.max(0, daysBetween(startDate, view.today)));
  const partidas = view.partidas.filter((partida) => partida.included);
  const open = compareISO(view.today, endDate) <= 0;
  const until = open ? view.today : endDate;
  const events: HouseFlowEvent[][] = Array.from({ length: last + 1 }, () => []);
  const at = (date: string) => daysBetween(startDate, date);
  const spend = Array.from({ length: last + 1 }, () => 0);

  /* La cuota cuenta desde que abre el ciclo: la compra es de otra fecha. */
  for (const partida of partidas) {
    if (partida.kind !== "cuota" || partida.spentMinor === 0) continue;
    spend[0] += partida.spentMinor;
    events[0].push({ kind: "gasto", label: `Cuota de ${partida.label}`, amountMinor: partida.spentMinor, glyph: partida.glyph, categoryId: partida.categoryId });
  }
  const categories = new Map(doc.categories.map((category) => [category.id, category]));
  /* Lo registrado con fecha por venir ya cuenta en «Gasto total» y ya bajó su
     presupuesto. Lo que adelanta alguien, además, se aporta ese mismo día. */
  const registered: { date: string; amountMinor: Minor; fundsMinor: Minor; event: HouseFlowEvent }[] = [];
  for (const movement of doc.movements) {
    if (movement.deletedAt != null || compareISO(movement.date, startDate) < 0 || compareISO(movement.date, endDate) > 0) continue;
    const ahead = compareISO(movement.date, until) > 0;
    if (ahead && movement.kind !== "expense") continue; // un depósito registrado llega por `upcoming`
    const index = at(movement.date);
    if (movement.kind === "expense") {
      if (movement.householdSpread && movement.householdSpread.count > 1) continue; // en cuotas: cuenta en sus ciclos
      if (movementCurrency(doc, movement) !== view.currency) continue;
      const amountMinor = movement.refundOf ? -movement.amountMinor : movement.amountMinor;
      const category = categories.get(movement.categoryId);
      const event: HouseFlowEvent = { kind: "gasto", label: movement.note?.trim() || category?.name || "Gasto", amountMinor, glyph: category?.emoji, categoryId: movement.categoryId };
      if (ahead) { registered.push({ date: movement.date, amountMinor, fundsMinor: movement.accountId === accountId ? 0 : amountMinor, event }); continue; }
      spend[index] += amountMinor;
      events[index].push(event);
    } else if (movement.kind === "transfer" && accountId) {
      const minor = movement.amountToMinor ?? movement.amountMinor;
      if (movement.to.kind === "account" && movement.to.id === accountId) events[index].push({ kind: "deposito", label: "Depósito", amountMinor: minor, profileId: movement.from.profileId });
      else if (movement.from.kind === "account" && movement.from.id === accountId) events[index].push({ kind: "devolucion", label: movement.to.profileId ? "Devolución" : movement.note?.trim() || "Transferencia", amountMinor: movement.amountMinor, profileId: movement.to.profileId });
    }
  }

  const days: HouseFlowDay[] = [];
  let spentMinor = 0;
  for (let index = 0; index <= todayIndex; index += 1) {
    const date = addDays(startDate, index);
    spentMinor += spend[index];
    days.push({ date, ahead: false, spentMinor, ...(accountId ? { fundedMinor: spentMinor + accountBalance(doc, accountId, date) } : {}), events: events[index] });
  }

  /* Lo que falta: cada pago en su fecha, y el presupuesto de a pocos hasta el cierre. */
  const due = open ? partidas.filter((partida) => partida.kind !== "bolsa" && !partida.paid && partida.dueOn && compareISO(partida.dueOn, endDate) <= 0) : [];
  const bagsMinor = open ? partidas.filter((partida) => partida.kind === "bolsa").reduce((sum, partida) => sum + Math.max(0, partida.remainingMinor), 0) : 0;
  const pendingOf = (partida: (typeof due)[number]) => partida.remainingMinor > 0 ? partida.remainingMinor : partida.plannedMinor;
  /* Lo que un ciclo anterior dejó sin pagar, o el pago de éste que saldó aquel: sale igual de la cuenta. */
  const own = new Set(due.map((partida) => `pago:${view.cycle}:${partida.key}`));
  const carried = open ? upcoming.filter((row) => row.kind === "pago" && !own.has(row.id) && !row.id.startsWith("registrado:") && compareISO(row.date, endDate) <= 0) : [];
  const nextDay = (date: string) => Math.min(last, Math.max(todayIndex + 1, at(date)));
  let fixedMinor = 0;
  let fundedMinor = days.at(-1)!.fundedMinor;
  for (let index = todayIndex + 1; index <= last; index += 1) {
    const list: HouseFlowEvent[] = [];
    for (const partida of due) {
      if (nextDay(partida.dueOn!) !== index) continue;
      const amountMinor = pendingOf(partida);
      fixedMinor += amountMinor;
      list.push({ kind: "gasto", label: partida.label, amountMinor, glyph: partida.glyph, categoryId: partida.categoryId });
    }
    for (const row of carried) {
      if (nextDay(row.date) !== index) continue;
      fixedMinor -= row.amountMinor;
      list.push({ kind: "gasto", label: row.label, amountMinor: -row.amountMinor, glyph: row.glyph, categoryId: row.categoryId });
    }
    for (const entry of registered) {
      if (nextDay(entry.date) !== index) continue;
      fixedMinor += entry.amountMinor;
      if (fundedMinor !== undefined) fundedMinor += entry.fundsMinor;
      list.push(entry.event);
    }
    for (const row of upcoming) {
      if (row.kind === "pago" || compareISO(row.date, endDate) > 0 || nextDay(row.date) !== index) continue;
      if (fundedMinor !== undefined) fundedMinor += row.amountMinor;
      list.push({ kind: row.kind, label: row.label, amountMinor: Math.abs(row.amountMinor), profileId: row.profileId });
    }
    days.push({
      date: addDays(startDate, index), ahead: true,
      spentMinor: spentMinor + fixedMinor + Math.round(bagsMinor * ((index - todayIndex) / (last - todayIndex))),
      ...(fundedMinor !== undefined ? { fundedMinor } : {}), events: list
    });
  }
  // De los pendientes y no del último punto: el último día ya no hay días por delante.
  const projectedMinor = spentMinor + bagsMinor + due.reduce((sum, partida) => sum + pendingOf(partida), 0) - carried.reduce((sum, row) => sum + row.amountMinor, 0)
    + registered.reduce((sum, entry) => sum + entry.amountMinor, 0);
  return { days, todayIndex, open, spentMinor, projectedMinor, openingMinor: accountId ? accountBalance(doc, accountId, addDays(startDate, -1)) : 0 };
};
