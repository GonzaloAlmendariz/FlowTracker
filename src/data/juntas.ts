/* Juntas (panderos): un grupo aporta la misma cuota en cada fecha y en cada una
 * alguien recibe el pozo completo (ADR-0017).
 *
 * Una junta es UN registro que cambia de lado: hasta el turno guarda dinero a
 * favor y después de recibir el pozo se debe lo que falta. Ni la cuota es gasto
 * ni el pozo es ingreso, así que el patrimonio no cambia con ninguno de los dos.
 * El saldo se deriva de las transferencias, como en un préstamo. */
import { addMonths, compareISO, dayInMonthOf, todayISO } from "./dates";
import type { Junta, LedgerRef, ProfileDocument, TransferMovement } from "./model";
import type { Minor } from "./money";

export const JUNTA_MAX_CUOTAS = 120;

const live = <T extends { deletedAt?: number }>(item: T): boolean => item.deletedAt == null;
export const isJuntaLeg = (doc: ProfileDocument, ref: LedgerRef, juntaId?: string): boolean =>
  ref.kind === "junta" && (juntaId == null || ref.id === juntaId) && (ref.profileId == null || ref.profileId === doc.profileId);

export const juntasOf = (doc: ProfileDocument): Junta[] => (doc.juntas ?? []).filter(live);
export const juntaById = (doc: ProfileDocument, id: string): Junta | undefined => juntasOf(doc).find((junta) => junta.id === id);

/** Lo que la junta reúne en cada fecha: todas las cuotas de una persona. */
export const juntaPot = (junta: Pick<Junta, "quotaMinor" | "dates">): Minor => junta.quotaMinor * junta.dates.length;

/** Las fechas de una junta: los días de cada mes entre la primera y la última.
 *  En un mes corto, el día 30 es el último. */
export const juntaDates = (days: readonly number[], first: string, last: string): string[] => {
  const out = new Set<string>();
  for (let month = `${first.slice(0, 7)}-01`; compareISO(month, last) <= 0 && out.size <= JUNTA_MAX_CUOTAS; month = addMonths(month, 1)) {
    for (const day of days) {
      const date = dayInMonthOf(month, day);
      if (compareISO(date, first) >= 0 && compareISO(date, last) <= 0) out.add(date);
    }
  }
  return [...out].sort(compareISO);
};

/** Los días del mes en que se paga, según sus fechas. El 28 de febrero de una junta
 *  de los 30 no es otro día: es el último de un mes corto. */
export const juntaDays = (dates: readonly string[]): number[] => {
  const days = [...new Set(dates.map((date) => Number(date.slice(8))))].sort((a, b) => a - b);
  return days.filter((day) => dates.some((date) => Number(date.slice(8)) === day && !days.some((other) => other > day && dayInMonthOf(date, other) === date)));
};

const transfersOf = (doc: ProfileDocument, id: string, asOf?: string): TransferMovement[] => doc.movements.filter((m): m is TransferMovement =>
  m.deletedAt == null && m.kind === "transfer" && (isJuntaLeg(doc, m.to, id) || isJuntaLeg(doc, m.from, id)) && (asOf == null || compareISO(m.date, asOf) <= 0));

export const juntaPayments = (doc: ProfileDocument, id: string, asOf?: string): TransferMovement[] => transfersOf(doc, id, asOf).filter((m) => isJuntaLeg(doc, m.to, id));
export const juntaReceipts = (doc: ProfileDocument, id: string, asOf?: string): TransferMovement[] => transfersOf(doc, id, asOf).filter((m) => isJuntaLeg(doc, m.from, id));
/** El movimiento con que se cierra una junta que no entregó el pozo. */
export const juntaCloseId = (id: string): string => `mov-cierre-${id}`;
export const juntaHasMovements = (doc: ProfileDocument, id: string): boolean => transfersOf(doc, id).length > 0;

/** Lo aportado menos lo recibido. Positivo: a favor. Negativo: por pagar. Una
 *  cuota descontada del pozo no pasó por ninguna cuenta y no lo mueve. */
export const juntaBalance = (doc: ProfileDocument, id: string, asOf: string = todayISO()): Minor => {
  const junta = juntaById(doc, id);
  if (!junta) return 0;
  const opened = compareISO(asOf, junta.openingAsOf) >= 0;
  const before = opened ? (junta.openingPaid ?? []).reduce((sum, one) => sum + one.amountMinor, 0) - (junta.openingPot?.amountMinor ?? 0) : 0;
  return transfersOf(doc, id, asOf).reduce((sum, m) => sum + (isJuntaLeg(doc, m.to, id) ? m.amountToMinor ?? m.amountMinor : -m.amountMinor), before);
};

export type JuntaCuotaState = "pagada" | "descontada" | "pendiente" | "por-venir";

export interface JuntaCuota {
  /** Desde 1. */
  number: number;
  date: string;
  state: JuntaCuotaState;
  paidMinor: Minor;
  /** Lo que falta de esta cuota. 0 si ya se pagó o se descontó. */
  pendingMinor: Minor;
  /** Lo que se descontó del pozo. */
  deductedMinor: Minor;
  /** La de tu turno. */
  turn: boolean;
  /** La de tu turno, que no se paga porque se descontará del pozo. */
  fromPot: boolean;
}

export interface JuntaReading {
  junta: Junta;
  cuotas: JuntaCuota[];
  coveredCount: number;
  potMinor: Minor;
  /** Positivo: a favor. Negativo: por pagar. */
  balanceMinor: Minor;
  /** Lo que entró a las cuentas, con el otro descuento dentro. */
  receivedMinor: Minor;
  /** La última entrega, si hubo alguna. */
  receivedOn?: string;
  /** Llegó completo, o la junta se cerró sin él. */
  potDone: boolean;
  /** Lo que falta recibir del pozo, sin las cuotas ya descontadas. */
  potLeftMinor: Minor;
  /** Lo que entraría a la cuenta: el resto del pozo menos la cuota de tu turno.
   *  Una cuota pendiente no se descuenta aquí: «Disponible» ya la resta. */
  expectedMinor: Minor;
  /** Pasó la fecha del turno y falta dinero. */
  potLate: boolean;
  /** La más antigua sin cubrir que no se descontará del pozo. */
  nextDue?: JuntaCuota;
  status: "turno" | "por-recibir" | "recibida" | "completa" | "cerrada";
}

/** Una junta en una fecha. `scheduled` cuenta también los pagos anotados para
 *  después: es lo que necesita la proyección para no pedirlos otra vez. */
export const juntaReading = (doc: ProfileDocument, id: string, today: string = todayISO(), scheduled = false): JuntaReading | undefined => {
  const junta = juntaById(doc, id);
  if (!junta) return undefined;
  const asOf = scheduled ? undefined : today;
  const paidOn = new Map<string, Minor>();
  const addPaid = (date: string, minor: Minor) => paidOn.set(date, (paidOn.get(date) ?? 0) + minor);
  for (const one of junta.openingPaid ?? []) addPaid(one.date, one.amountMinor);
  for (const payment of juntaPayments(doc, id, asOf)) if (payment.juntaDue) addPaid(payment.juntaDue, payment.amountToMinor ?? payment.amountMinor);
  const receipts = juntaReceipts(doc, id, asOf);
  const deducted = new Map<string, Minor>();
  for (const one of [...(junta.openingPot?.deducts ?? []), ...receipts.flatMap((m) => m.juntaDeducts ?? [])]) deducted.set(one.date, (deducted.get(one.date) ?? 0) + one.amountMinor);

  const potMinor = juntaPot(junta);
  const receivedMinor = (junta.openingPot?.amountMinor ?? 0) + receipts.reduce((sum, m) => sum + m.amountMinor, 0);
  /* Lo descontado es lo que se anotó en la entrega: si se elimina un pago de la misma
   * cuota, ese monto vuelve a estar pendiente. El tope es por dos aparatos que la
   * pagan y la descuentan sin verse. */
  const deductedOf = (date: string) => Math.min(deducted.get(date) ?? 0, Math.max(0, junta.quotaMinor - (paidOn.get(date) ?? 0)));
  const potLeftMinor = Math.max(0, potMinor - receivedMinor - junta.dates.reduce((sum, date) => sum + deductedOf(date), 0));
  const potDone = junta.closedOn != null || potLeftMinor === 0;

  const cuotas = junta.dates.map((date, index): JuntaCuota => {
    const paidMinor = paidOn.get(date) ?? 0;
    const deductedMinor = deductedOf(date);
    const pendingMinor = Math.max(0, junta.quotaMinor - paidMinor - deductedMinor);
    const turn = junta.turnOn === date;
    const fromPot = turn && junta.turnPaid !== "aparte" && !potDone && pendingMinor > 0;
    return {
      number: index + 1, date, paidMinor, pendingMinor, deductedMinor, turn, fromPot,
      state: pendingMinor === 0 ? (deductedMinor > 0 ? "descontada" : "pagada") : !fromPot && compareISO(date, today) < 0 && !junta.closedOn ? "pendiente" : "por-venir"
    };
  });
  const coveredCount = cuotas.filter((cuota) => cuota.pendingMinor === 0).length;
  const turnCuota = junta.turnOn ? cuotas.find((cuota) => cuota.turn) : cuotas.find((cuota) => cuota.pendingMinor > 0);
  const turnMinor = junta.turnPaid === "aparte" ? 0 : turnCuota?.pendingMinor ?? 0;
  const potLate = !potDone && junta.turnOn != null && compareISO(junta.turnOn, today) <= 0;
  return {
    junta, cuotas, coveredCount, potMinor, receivedMinor, potDone, potLeftMinor, potLate,
    balanceMinor: juntaBalance(doc, id, today),
    receivedOn: [...(junta.openingPot ? [junta.openingPot.on] : []), ...receipts.map((m) => m.date)].sort(compareISO).at(-1),
    expectedMinor: potDone ? 0 : Math.max(0, potLeftMinor - turnMinor),
    nextDue: junta.closedOn ? undefined : cuotas.find((cuota) => cuota.pendingMinor > 0 && !cuota.fromPot),
    status: junta.closedOn ? "cerrada" : potDone ? (coveredCount === cuotas.length ? "completa" : "recibida") : potLate ? "por-recibir" : "turno"
  };
};

export const juntaCuotaLabel = (junta: Junta, cuota: Pick<JuntaCuota, "number">): string => `Cuota ${cuota.number} de ${junta.name}`;

/** Las cuotas que saldrán de una cuenta hasta `until`: las pendientes primero, con
 *  su fecha. Sin la que se descontará del pozo. */
export const juntaDues = (doc: ProfileDocument, today: string, until: string): { junta: Junta; cuota: JuntaCuota }[] =>
  juntasOf(doc).flatMap((junta) => {
    if (junta.closedOn) return [];
    return juntaReading(doc, junta.id, today, true)!.cuotas
      .filter((cuota) => cuota.pendingMinor > 0 && !cuota.fromPot && compareISO(cuota.date, until) <= 0)
      .map((cuota) => ({ junta, cuota }));
  });

/** Los pozos que faltan recibir. No suman en ninguna proyección hasta registrarlos. */
export const juntaPotsAhead = (doc: ProfileDocument, today: string = todayISO()): JuntaReading[] =>
  juntasOf(doc).map((junta) => juntaReading(doc, junta.id, today)!).filter((reading) => !reading.potDone && reading.expectedMinor > 0)
    .sort((a, b) => compareISO(a.junta.turnOn ?? "9999-12-31", b.junta.turnOn ?? "9999-12-31"));

/** Por moneda: a favor y por pagar, que nunca se compensan entre juntas. */
export const juntaTotals = (doc: ProfileDocument, currency: string, asOf: string = todayISO()): { favorMinor: Minor; owedMinor: Minor } =>
  juntasOf(doc).filter((junta) => junta.currency === currency).reduce((total, junta) => {
    const balance = juntaBalance(doc, junta.id, asOf);
    return { favorMinor: total.favorMinor + Math.max(0, balance), owedMinor: total.owedMinor + Math.max(0, -balance) };
  }, { favorMinor: 0, owedMinor: 0 });
