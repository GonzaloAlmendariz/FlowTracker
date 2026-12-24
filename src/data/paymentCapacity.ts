/* Capacidad de pago (Gonzalo, 2026-12-22): cuánto se puede comprar con tarjeta
 * según el sueldo que lo va a pagar.
 *
 * «Disponible» es el dinero de hoy. Una compra con tarjeta no sale de ahí: sale
 * de las cuentas el día en que se paga el estado, y ese día manda otro sueldo.
 * Por eso cada sueldo abre un tramo, y todas las tarjetas que se pagan dentro
 * del mismo tramo comparten su monto, cada una con sus propias fechas de cierre
 * y de pago.
 *
 * El monto de un tramo es el saldo MÁS BAJO que se proyecta desde que ese sueldo
 * llega en adelante, no lo que sobra en el mes: si marzo queda corto, lo que
 * sobra en febrero ya tiene destino. Lo que no se usa pasa al tramo siguiente.
 * Sólo cuenta lo que tiene fecha y monto; el gasto de cada día no se supone. */
import { addDays, addMonths, compareISO, daysBetween, isWithinRange } from "./dates";
import type { Minor } from "./money";
import { monthlyEquivalent, OUTLOOK_EVENT_DAYS, salaryRulesOf, type PaydayOutlook } from "./outlook";
import type { ProfileDocument } from "./model";
import { cardAllocation, cardCharges, cardCloseOf, cardDueForClose, cardOpeningParts, isLive, knownCashForecast, nextDueDate, recurrenceMatches, type CardCharge, type KnownCashEvent } from "./selectors";
import { recurringOccurrenceDates } from "./recurrenceSchedule";

/** Un ingreso fijo abre su propio tramo desde esta parte del sueldo: el alquiler
 *  de una cochera no parte el mes en dos; una segunda quincena, sí. */
const PAYDAY_SHARE = 0.25;
/** Cuántos estados de cada tarjeta se miran: el de hoy y el que sigue. */
const STATEMENTS_AHEAD = 2;
/** Del consumo más antiguo de un estado a su pago hay a lo más dos meses. */
const STATEMENT_REACH_DAYS = 70;

/** Las compras de una tarjeta que se pagan juntas. */
export interface CapacityCard {
  cardId: string;
  name: string;
  /** Desde qué fecha de compra. Sin valor, es el estado de hoy. */
  from?: string;
  /** Hasta qué fecha de compra: el cierre. */
  closeOn: string;
  dueOn: string;
}

export interface CapacityStage {
  /** El día del sueldo; en el tramo de hoy, hoy. */
  startDate: string;
  endDate: string;
  /** Antes del próximo sueldo: se paga con el dinero de hoy. */
  current: boolean;
  /** El mes que cubre ese sueldo («2027-03»). */
  monthKey: string;
  /** Hay otro tramo del mismo mes: se nombra por su fecha. */
  sharesMonth: boolean;
  /** El saldo más bajo desde aquí. Negativo es lo que falta. */
  marginMinor: Minor;
  /** `marginMinor` sin bajar de cero. */
  amountMinor: Minor;
  /** Con cuánto empieza, antes del ingreso. */
  openingMinor: Minor;
  /** Con cuánto termina. */
  closingMinor: Minor;
  events: KnownCashEvent[];
  cards: CapacityCard[];
}

export interface PaymentCapacity {
  currency: string;
  today: string;
  /** El saldo más bajo de todo lo proyectado: tope de lo disponible hoy. */
  lowestMinor: Minor;
  /** Los tramos con alguna tarjeta que se paga en ellos, en orden. */
  stages: CapacityStage[];
}

/** El estado que cobra una compra y el día en que se paga. */
const statementsOf = (doc: ProfileDocument, today: string): CapacityCard[] =>
  doc.creditCards.filter((card) => isLive(card) && !card.archived && nextDueDate(doc, card.id, today)).flatMap((card) => {
    const out: CapacityCard[] = [];
    let date = today;
    for (let index = 0; index < STATEMENTS_AHEAD; index += 1) {
      const closeOn = cardCloseOf(card, date);
      out.push({ cardId: card.id, name: card.name, ...(index > 0 ? { from: date } : {}), closeOn, dueOn: cardDueForClose(card, closeOn) });
      date = addDays(closeOn, 1);
    }
    return out;
  });

/** Un sueldo de fin de mes paga el mes que sigue. */
const monthCoveredBy = (payday: string): string =>
  (Number(payday.slice(8, 10)) > 15 ? addMonths(`${payday.slice(0, 7)}-01`, 1) : payday).slice(0, 7);

export const paymentCapacity = (doc: ProfileDocument, outlook: PaydayOutlook): PaymentCapacity | null => {
  const { today, currency, extraEvents, salary } = outlook;
  if (!salary) return null;
  const cards = statementsOf(doc, today);
  if (cards.length === 0) return null;
  const forecast = knownCashForecast(doc, today, OUTLOOK_EVENT_DAYS, currency, extraEvents);

  const rules = salaryRulesOf(doc, currency, today);
  const main = rules.find((rule) => rule.id === salary.ruleId);
  const floor = main ? monthlyEquivalent(main) * PAYDAY_SHARE : 0;
  const opens = new Map(rules.filter((rule) => monthlyEquivalent(rule) >= floor).map((rule) => [rule.id, rule]));
  const paydays = [...new Set(forecast.events
    .filter((event) => event.kind === "income" && opens.has(event.ruleId ?? /^rule:(.+):\d{4}-\d{2}-\d{2}$/.exec(event.id)?.[1] ?? ""))
    .map((event) => event.date))].sort(compareISO);
  if (paydays.length === 0) return null;

  /* Un tramo termina la víspera del siguiente ingreso. El último no tiene
     siguiente: dura lo que duraría, y sólo cuenta si cabe entero. */
  const starts = paydays[0] === today ? paydays : [today, ...paydays];
  const lastStart = starts.at(-1)!;
  const lastEnd = addDays(main?.cadence === "weekly" ? addDays(lastStart, 7) : addMonths(lastStart, 1), -1);
  const ranges = starts.map((startDate, index) => ({ startDate, endDate: index + 1 < starts.length ? addDays(starts[index + 1], -1) : lastEnd }))
    .filter((range) => compareISO(range.endDate, forecast.toDate) <= 0);
  const cardsIn = (range: { startDate: string; endDate: string }) => cards.filter((card) => isWithinRange(card.dueOn, range))
    .sort((a, b) => compareISO(a.dueOn, b.dueOn) || a.name.localeCompare(b.name, "es"));
  /* No se mira más allá del último tramo que se muestra: un contrato que termina
     dejaría en cero lo disponible de hoy por meses que nadie pidió. */
  const shown = ranges.slice(0, ranges.reduce((count, range, index) => (cardsIn(range).length > 0 ? index + 1 : count), 0));
  if (shown.length === 0) return null;

  const balances = forecast.points.map((point) => point.balanceMinor);
  const at = (date: string) => daysBetween(today, date);
  const lowestFrom = [...balances];
  const last = at(shown.at(-1)!.endDate);
  for (let index = last - 1; index >= 0; index -= 1) lowestFrom[index] = Math.min(balances[index], lowestFrom[index + 1]);

  const stages = shown.map((range, index): CapacityStage => {
    const current = index === 0 && paydays[0] !== today;
    const marginMinor = lowestFrom[at(range.startDate)];
    return {
      ...range, current, monthKey: monthCoveredBy(range.startDate), marginMinor, amountMinor: Math.max(0, marginMinor),
      sharesMonth: false,
      openingMinor: index === 0 ? forecast.openingBalanceMinor : balances[at(range.startDate) - 1],
      closingMinor: balances[at(range.endDate)],
      events: forecast.events.filter((event) => isWithinRange(event.date, range)),
      cards: cardsIn(range)
    };
  });
  const visible = stages.filter((stage) => stage.cards.length > 0);
  for (const stage of visible) stage.sharesMonth = visible.some((other) => other !== stage && !other.current && other.monthKey === stage.monthKey);
  return { currency, today, lowestMinor: lowestFrom[0], stages: visible };
};

/** El tramo que paga lo que vence en `dueOn`. */
export const capacityStageAt = (capacity: PaymentCapacity | null | undefined, dueOn: string): CapacityStage | undefined =>
  capacity?.stages.find((stage) => isWithinRange(dueOn, stage));

/** Lo que pasa con una compra según su fecha: por tramo, las tarjetas que la
 *  cobrarían, cada una con su cierre y su pago. Primero la que da más. */
export const capacityOnDate = (doc: ProfileDocument, capacity: PaymentCapacity, date: string): { stage: CapacityStage; cards: CapacityCard[] }[] => {
  const out = new Map<string, { stage: CapacityStage; cards: CapacityCard[] }>();
  for (const card of doc.creditCards.filter((candidate) => isLive(candidate) && !candidate.archived)) {
    const closeOn = cardCloseOf(card, date);
    const dueOn = cardDueForClose(card, closeOn);
    const stage = capacityStageAt(capacity, dueOn);
    if (!stage) continue;
    const entry = out.get(stage.startDate) ?? { stage, cards: [] };
    entry.cards.push({ cardId: card.id, name: card.name, closeOn, dueOn });
    out.set(stage.startDate, entry);
  }
  return [...out.values()].sort((a, b) => b.stage.marginMinor - a.stage.marginMinor || compareISO(a.stage.startDate, b.stage.startDate));
};

// ---- el desglose ----------------------------------------------------------------

export type CapacityConcept = "opening" | "income" | "house" | "fixed" | "installments" | "purchases" | "reserved";

export interface CapacityRow {
  id: string;
  concept: CapacityConcept;
  label: string;
  /** Con signo: lo que entra suma, lo que sale resta. */
  amountMinor: Minor;
  date: string;
  cardName?: string;
  installment?: { index: number; count: number };
  /** El consumo de un gasto fijo registrado como tal. */
  fromRule?: true;
  original?: KnownCashEvent["original"];
}

/** Los consumos que confirman un fijo cobrado a esta tarjeta, con su nombre. */
export const fixedCharges = (doc: ProfileDocument, cardId: string, dueOn: string): Map<string, string> => {
  const out = new Map<string, string>();
  for (const rule of doc.recurringRules) {
    if (!isLive(rule) || rule.type !== "expense" || rule.paymentMethod !== "credit" || rule.cardId !== cardId) continue;
    const dates = recurringOccurrenceDates(rule, dueOn).filter((date) => compareISO(date, addDays(dueOn, -STATEMENT_REACH_DAYS)) >= 0);
    for (const match of recurrenceMatches(doc, rule, dates).values()) if ("movementId" in match) out.set(match.movementId, rule.label);
  }
  return out;
};

/** Lo que trae el pago de una tarjeta: lo de la casa, cada cuota y cada fijo con
 *  su nombre, y el resto como compras. Suma exactamente el pago: lo ya
 *  adelantado se quita de las compras y, si no basta, de lo demás. */
export const cardRows = (doc: ProfileDocument, event: KnownCashEvent, cardId: string, currency: string): CapacityRow[] => {
  const card = doc.creditCards.find((candidate) => candidate.id === cardId);
  const base = { date: event.date, cardName: card?.name ?? event.label };
  const rate = event.original?.rate ?? 1;
  const lane = event.original?.currency ?? currency;
  let left = event.amountMinor;
  const rows: CapacityRow[] = [];
  if (card && !event.overdue) {
    const movements = new Map(doc.movements.map((movement) => [movement.id, movement]));
    const housePlans = new Set((card.openingInstallments ?? []).filter((plan) => plan.forHousehold).map((plan) => `apertura:${plan.id}`));
    const fixed = fixedCharges(doc, cardId, event.date);
    const paidHere = (part: { billedOn: string }) => cardDueForClose(card, part.billedOn) === event.date;
    const add = (charge: CardCharge, limitMinor: Minor): Minor => {
      const movement = movements.get(charge.movementId);
      const expense = movement?.kind === "expense" ? movement : undefined;
      const house = housePlans.has(charge.movementId) || Boolean(expense?.advanceFor);
      const isFixed = fixed.has(charge.movementId) || expense?.recurringRuleId != null || expense?.behavior === "fixed";
      if (charge.amountMinor <= 0 || !paidHere(charge) || (!charge.installment && !isFixed && !house)) return 0;
      const amountMinor = Math.min(left, limitMinor, Math.round(charge.amountMinor * rate));
      if (amountMinor <= 0) return 0;
      left -= amountMinor;
      rows.push({
        ...base, id: `${event.id}:${charge.movementId}:${charge.installment?.index ?? 0}`,
        concept: house ? "house" : charge.installment ? "installments" : "fixed",
        label: fixed.get(charge.movementId) ?? charge.label, amountMinor: -amountMinor, ...(fixed.has(charge.movementId) || expense?.recurringRuleId != null ? { fromRule: true as const } : {}), ...(charge.installment ? { installment: charge.installment } : {}),
        ...(event.original ? { original: { ...event.original, amountMinor: Math.round(amountMinor / rate) } } : {})
      });
      return amountMinor;
    };
    for (const charge of cardAllocation(doc, cardId, lane, event.date).charges) add(charge, left);
    /* Al declarar cuánto decía el banco, los consumos de antes quedan dentro de
       esa deuda y sin nombre. Se nombran hasta donde llegue lo que se declaró
       para este mismo pago (Gonzalo, 2026-12-22: Claude salía como compras). */
    let declared = cardOpeningParts(doc, card, lane).filter(paidHere).reduce((sum, part) => sum + Math.round(part.amountMinor * rate), 0);
    for (const charge of cardCharges(doc, cardId, lane)) if (charge.absorbed && !charge.carried) declared -= add(charge, declared);
  }
  if (left > 0) rows.push({
    ...base, id: event.id, concept: "purchases", label: event.overdue ? event.label : base.cardName, amountMinor: -left,
    ...(event.original ? { original: { ...event.original, amountMinor: Math.round(left / rate) } } : {})
  });
  return rows;
};

/** De dónde sale el monto de un tramo. La suma de las filas es `marginMinor`. */
export const capacityBreakdown = (doc: ProfileDocument, stage: CapacityStage, currency = "PEN"): CapacityRow[] => {
  const rows: CapacityRow[] = [];
  if (stage.openingMinor !== 0) rows.push({ id: "opening", concept: "opening", label: stage.current ? "Saldo en cuentas" : "Saldo anterior", amountMinor: stage.openingMinor, date: stage.startDate });
  for (const event of stage.events) {
    const cardId = /^(?:usd:)?card:([^:]+):/.exec(event.id)?.[1];
    if (cardId) { rows.push(...cardRows(doc, event, cardId, currency)); continue; }
    const rule = /^(?:usd:)?cardrule:(.+):([^:]+):\d{4}-\d{2}-\d{2}$/.exec(event.id);
    const concept: CapacityConcept = event.kind === "houseContribution" || event.id.startsWith("house") ? "house" : event.kind === "income" ? "income" : "fixed";
    rows.push({
      id: event.id, concept, date: event.date, amountMinor: event.kind === "income" ? event.amountMinor : -event.amountMinor,
      label: rule ? doc.recurringRules.find((candidate) => candidate.id === rule[1])?.label ?? event.label : event.label.replace(/ \(US\$\)$/, ""),
      ...(rule ? { cardName: doc.creditCards.find((card) => card.id === rule[2])?.name } : {}),
      ...(event.original ? { original: event.original } : {})
    });
  }
  /* Lo que termina el tramo pero ya tiene destino después. */
  const reserved = stage.closingMinor - stage.marginMinor;
  if (reserved > 0) rows.push({ id: "reserved", concept: "reserved", label: "Reservado para pagos posteriores", amountMinor: -reserved, date: stage.endDate });
  return rows;
};
