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
import { memoLibro } from "./memo";
import { addDays, compareISO, datesInRange, financialMonthKeyOf, financialMonthRange, isWithinRange, type FinancialMonthRange } from "./dates";
import type { Minor } from "./money";
import type { CreditCard, ProfileDocument } from "./model";
import { incomesToConfirm, RULE_EVENT, type IncomeToConfirm, type PaydayOutlook } from "./outlook";
import { paymentCapacity, type PaymentCapacity } from "./paymentCapacity";
import { accountBalance, accountDelta, billableCharges, cardDueForClose, cardPaymentsAhead, isDebtMove, isLiquid, isLive, knownCashForecast, liquidBalancesByCurrency, movementCurrency, repeatedExpenses, type KnownCashEvent } from "./selectors";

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

/** Un tramo de días para dibujar la línea del saldo. */
export interface CycleWindow {
  range: { startDate: string; endDate: string };
  marks: CycleMark[];
  history: { date: string; balanceMinor: Minor }[];
  forecast: { date: string; balanceMinor: Minor }[];
}

/** «Próximos 30 días»: unos días atrás, para ver de dónde viene el saldo, y un
 *  mes adelante, donde cada pago mensual cae una vez. */
export const UPCOMING_DAYS = 30;
const UPCOMING_LOOKBACK_DAYS = 3;

export interface PersonalCycleView {
  range: FinancialMonthRange;
  today: string;
  days: number;
  /** Lo que se puede gastar hasta el día anterior al sueldo, y por día. */
  availableMinor: Minor;
  availablePerDayMinor: Minor;
  /** Días que quedan del ciclo, con hoy: los montos por categoría son del ciclo,
   *  no del tramo hasta el sueldo. */
  daysLeft: number;
  /** Hasta cuándo vale la cifra: el día anterior al sueldo, o el fin del ciclo. */
  untilDate: string;
  /** Lo que hay hoy en las cuentas de uso diario. */
  openingMinor: Minor;
  /** Lo que falta antes de `untilDate` si lo que vence no alcanza (0 si alcanza). */
  shortfallMinor: Minor;
  /** Hasta qué día falta. Hoy, si lo que no cubre el saldo ya vence y el sueldo está por confirmar. */
  shortfallUntil: string;
  /** A dónde va lo que hay hoy: lo que tiene fecha y lo que queda. */
  slices: CycleSpendSlice[];
  marks: CycleMark[];
  /** El saldo proyectado hasta `untilDate`, con lo conocido. */
  points: { date: string; balanceMinor: Minor }[];
  /** El saldo real de cada día ya pasado del ciclo (hasta ayer). Con `points`
   *  arma la línea del ciclo entero: lo ocurrido y lo que viene. */
  history: { date: string; balanceMinor: Minor }[];
  /** La proyección entera del ciclo, sueldo incluido: el saldo de un día
   *  tocado después del sueldo sale de aquí, no de `points`, que se corta. */
  forecast: { date: string; balanceMinor: Minor }[];
  /** Los próximos días, crucen o no el cierre del ciclo: el 23, con el cierre
   *  el 24, la línea ya no mostraba nada por venir (Gonzalo, 2026-12-23). */
  upcoming: CycleWindow;
  /** Tus gastos frecuentes de los últimos 60 días, por nombre. */
  frequent: { label: string; amountMinor: Minor; count: number }[];
  /** El recorrido de tu plata hasta `untilDate`: lo que entra y lo que sale,
   *  en orden, empezando por lo que tienes hoy. Suma exactamente la cifra de
   *  arriba (lo disponible o lo que falta). */
  path: PathRow[];
  /** Lo que se puede comprar con tarjeta según el sueldo que lo paga. Null sin
   *  sueldo declarado o sin tarjetas. */
  capacity: PaymentCapacity | null;
  /** Lo que se aparta del dinero de hoy para pagos que vienen después de
   *  `untilDate`: con sueldo, sólo lo que ese sueldo no cubre (Gonzalo,
   *  2026-12-22: lo que se compra con tarjeta sale del mes en que se paga). */
  reservedMinor: Minor;
  /** Sin sueldo declarado no se sabe qué ingreso pagará la tarjeta: lo comprado
   *  que vence DESPUÉS de `untilDate` se resta el día de la compra. De una compra
   *  en cuotas, sólo la próxima. Con sueldo, vacío. */
  laterCards: LaterCard[];
  laterCardsMinor: Minor;
  /** De eso, lo que no cubre el dinero de hoy: lo paga el próximo sueldo. */
  uncoveredCardsMinor: Minor;
  /** El sueldo cuya fecha ya llegó y no se registra. Lo disponible no lo cuenta
   *  y lo que falta pagar del ciclo lo cubre ese sueldo (INI-01, 2026-12-23). */
  salaryToConfirm?: IncomeToConfirm & {
    /** Lo vencido y lo de hoy, que sí se resta del saldo. */
    dueNowMinor: Minor;
    /** Los demás pagos hasta `untilDate`. */
    laterMinor: Minor;
    /** Con cuánto se dispone al registrarlo, sin los demás ingresos por confirmar ni recortar en cero. */
    withMinor: Minor;
  };
  /** Otros ingresos fijos cuya fecha llegó sin registrarse, como una quincena. */
  incomeToConfirm: IncomeToConfirm[];
  /** Lo disponible sin recortar en cero: negativo es lo que ya se pasó. */
  marginMinor: Minor;
  /** Los fijos que ya están restados de `availableMinor` y todavía no se pagan.
   *  Plan los necesita aparte: si su grupo ya los tiene asignados, se restarían
   *  dos veces. */
  pendingFixed: { ruleId: string; amountMinor: Minor; date: string }[];
  currency: string;
}

/** El pago de una tarjeta que vence después del tramo. */
export interface LaterCard { id: string; cardId: string; label: string; date: string; amountMinor: Minor }

/** «back»: lo que la casa te devuelve (la mitad de la cama que puso el otro). */
export type PathKind = CycleMarkKind | "back";

/** Una cuota que viene dentro del pago de una tarjeta. */
export interface CuotaPart {
  cardId: string;
  planId: string;
  label: string;
  amountMinor: Minor;
  /** Ya está dicha como gasto de la casa. */
  house: boolean;
}

export interface PathRow {
  id: string;
  date: string;
  kind: PathKind;
  label: string;
  amountMinor: Minor;
  /** +1 entra, −1 sale. */
  sign: 1 | -1;
  overdue?: boolean;
  /** Un atrasado entra hoy (`date`), pero vencía antes: esta es su fecha. */
  dueOn?: string;
  /** Lo que la casa te devuelve cuando el otro ponga su parte: aún no se puede sacar. */
  awaitsDeposit?: boolean;
  /** Un ingreso que no es el sueldo, con la fecha cumplida y sin registrar: no paga nada todavía. */
  unconfirmed?: boolean;
  cardId?: string;
  /** Las cuotas que trae ese pago de tarjeta (sólo las de apertura: son las
   *  que pueden ser de la casa sin haber pasado por el registro de un gasto). */
  parts?: CuotaPart[];
}

/** Qué cuotas de apertura trae el pago de una tarjeta que vence en `due`. */
export const cuotasInCardDue = (doc: ProfileDocument, cardId: string, due: string, currency: string): CuotaPart[] => {
  const card = doc.creditCards.find((candidate) => candidate.id === cardId && isLive(candidate));
  if (!card) return [];
  const plans = new Map((card.openingInstallments ?? []).map((plan) => [plan.id, plan]));
  const parts = new Map<string, CuotaPart>();
  for (const charge of billableCharges(doc, cardId, currency)) {
    if (!charge.movementId.startsWith("apertura:") || cardDueForClose(card, charge.billedOn) !== due) continue;
    const planId = charge.movementId.slice("apertura:".length);
    const plan = plans.get(planId);
    if (!plan) continue;
    const prior = parts.get(planId);
    parts.set(planId, { cardId, planId, label: plan.label, amountMinor: (prior?.amountMinor ?? 0) + charge.amountMinor, house: Boolean(plan.forHousehold) });
  }
  return [...parts.values()];
};

const pathKindOf = (event: KnownCashEvent): PathKind =>
  event.id.startsWith("house-back:") ? "back" : kindOf(event);

const kindOf = (event: KnownCashEvent): CycleMarkKind =>
  event.kind === "income" ? "income" : event.kind === "houseContribution" ? "house" : event.kind === "cardDue" ? "card" : "fixed";

/** Las cuotas del pago `due` cuya compra ya reservó una cuota anterior, también
 *  posterior a `untilDate`. */
const laterInstallments = (doc: ProfileDocument, card: CreditCard, due: string, untilDate: string, currency: string): Minor => {
  const charges = billableCharges(doc, card.id, currency).map((charge) => ({ ...charge, due: cardDueForClose(card, charge.billedOn) }));
  const reserved = new Set(charges.filter((charge) => compareISO(charge.due, untilDate) > 0 && compareISO(charge.due, due) < 0).map((charge) => charge.movementId));
  return charges.filter((charge) => charge.due === due && reserved.has(charge.movementId)).reduce((total, charge) => total + charge.amountMinor, 0);
};

/** Las compras con tarjeta que se pagan después de `untilDate`, en `currency`.
 *  Los dólares entran al tipo de cambio declarado, como en la proyección.
 *
 *  De una compra en cuotas entra sólo la PRIMERA que se paga después de esa
 *  fecha. Al cerrar el estado, la cuota siguiente entra al estado abierto, y con
 *  las dos lo disponible bajaba sin haber comprado nada. Se mira por fecha de
 *  pago y no por saldo, para que adelantar un pago tampoco lo baje. */
export const cardPaymentsAfter = (doc: ProfileDocument, today: string, untilDate: string, currency: string): LaterCard[] => {
  const usdRate = currency === "PEN" ? doc.preferences.manualFxRate?.rates.USD : undefined;
  const lanes: { currency: string; rate: number }[] = [{ currency, rate: 1 }, ...(usdRate ? [{ currency: "USD", rate: usdRate }] : [])];
  return doc.creditCards.filter(isLive).flatMap((card) => lanes.flatMap((lane) =>
    cardPaymentsAhead(doc, card, today, lane.currency)
      .filter((payment) => compareISO(payment.date, untilDate) > 0)
      .map((payment) => ({ ...payment, amountMinor: payment.amountMinor - laterInstallments(doc, card, payment.date, untilDate, lane.currency) }))
      .filter((payment) => payment.amountMinor > 0)
      .map((payment) => ({
        id: `later:${card.id}:${payment.date}:${lane.currency}`, cardId: card.id, date: payment.date,
        label: lane.currency === currency ? `Pago ${card.name}` : `Pago ${card.name} (US$)`,
        amountMinor: Math.round(payment.amountMinor * lane.rate)
      }))))
    .sort((a, b) => compareISO(a.date, b.date) || a.label.localeCompare(b.label, "es"));
};

/** Las marcas de la línea en un tramo: lo que viene, con fecha, y lo ocurrido. */
const marksIn = (doc: ProfileDocument, events: readonly KnownCashEvent[], range: CycleWindow["range"], today: string, currency: string): CycleMark[] => {
  const marks: CycleMark[] = [];
  for (const event of events) {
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
    } else if (m.kind === "expense" && m.behavior === "fixed" && m.paymentMethod === "debit" && !m.advanceFor && !m.refundOf) {
      marks.push({ key: m.id, date: m.date, kind: "fixed", label: m.note?.trim() || doc.categories.find((c) => c.id === m.categoryId)?.name || "Gasto fijo", amountMinor: m.amountMinor, done: true });
    } else if (m.kind === "transfer" && !isDebtMove(m) && m.to.kind === "card" && (m.to.profileId == null || m.to.profileId === doc.profileId)) {
      marks.push({ key: m.id, date: m.date, kind: "card", label: m.note ?? "Pago de tarjeta", amountMinor: m.amountMinor, done: true });
    }
  }
  marks.sort((a, b) => compareISO(a.date, b.date));
  return marks;
};

/** El saldo real de cada día ya pasado del tramo, hasta ayer. */
const historyIn = memoLibro((doc: ProfileDocument, range: CycleWindow["range"], today: string, currency: string): CycleWindow["history"] => {
  /* El primer punto es el cierre del día ANTERIOR al tramo, puesto en su
     primer día: así el sueldo del 25 se ve como el escalón que sube. */
  const history: { date: string; balanceMinor: Minor }[] = [
    { date: range.startDate, balanceMinor: liquidBalancesByCurrency(doc, addDays(range.startDate, -1))[currency] ?? 0 }
  ];
  /* Antes de que la primera cuenta declare su saldo no se sabe cuánto había: la
     línea empieza ese día, en vez de dibujar un cero y un salto el día uno. */
  const known = doc.accounts.filter((account) => account.deletedAt == null && account.currency === currency)
    .map((account) => account.openingAsOf).sort(compareISO)[0] ?? range.startDate;
  for (let date = compareISO(known, range.startDate) > 0 ? known : range.startDate; compareISO(date, today) < 0; date = addDays(date, 1)) {
    history.push({ date, balanceMinor: liquidBalancesByCurrency(doc, date)[currency] ?? 0 });
  }
  return history;
});

/** La misma proyección de `paydayOutlook`, con sus mismas salidas, sin parar en
 *  el cierre del ciclo ni en la víspera del segundo sueldo. */
const upcomingWindow = (doc: ProfileDocument, outlook: PaydayOutlook): CycleWindow => {
  const { today, currency } = outlook;
  const range = { startDate: addDays(today, -UPCOMING_LOOKBACK_DAYS), endDate: addDays(today, UPCOMING_DAYS) };
  const forecast = knownCashForecast(doc, today, UPCOMING_DAYS, currency, outlook.extraEvents);
  return {
    range,
    marks: marksIn(doc, forecast.events, range, today, currency),
    history: historyIn(doc, range, today, currency),
    forecast: forecast.points.map((point) => ({ date: point.date, balanceMinor: point.balanceMinor }))
  };
};

export const personalCycleView = memoLibro((doc: ProfileDocument, outlook: PaydayOutlook): PersonalCycleView => {
  const { today, currency } = outlook;
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const range = financialMonthRange(financialMonthKeyOf(today, startDay), startDay);
  const stage = outlook.beforePayday ?? outlook.salaryCycle;
  const untilDate = stage?.endDate ?? range.endDate;
  /* El día del sueldo (o si se atrasa) el tramo empieza en el sueldo y arranca
     en cero. Leído así, lo que ya había en la cuenta desaparecía de lo
     disponible y volvía al registrar el cobro: con S/ 2,000 ahorrados, un salto
     de S/ 2,000 por anotar el sueldo. Aquí se suma lo que hay. */
  const carriedMinor = outlook.beforePayday ? 0 : outlook.openingMinor;
  const lowestMinor = stage ? stage.lowestMinor + carriedMinor : outlook.openingMinor;
  const capacity = paymentCapacity(doc, outlook);
  const laterCards = outlook.salary ? [] : cardPaymentsAfter(doc, today, untilDate, currency);
  const laterCardsMinor = laterCards.reduce((total, row) => total + row.amountMinor, 0);
  /* Lo proyectado cuenta todos los ingresos previstos; lo disponible, solo los registrados. */
  const projectedMinor = Math.min(lowestMinor - laterCardsMinor, capacity?.lowestMinor ?? Number.POSITIVE_INFINITY);
  const reservedMinor = Math.max(0, lowestMinor) - Math.max(0, projectedMinor);
  const lateIncomes = incomesToConfirm(stage, today);
  const salary = outlook.beforePayday ? undefined : lateIncomes.find((row) => row.ruleId === outlook.salary?.ruleId && row.dueOn === outlook.salary.dueOn);
  const incomeToConfirm = lateIncomes.filter((row) => row !== salary);
  const dueNowMinor = salary ? stage!.events.filter((event) => event.kind !== "income" && compareISO(event.date, today) <= 0).reduce((sum, event) => sum + event.amountMinor, 0) : 0;
  /* Hasta que el sueldo se registre, lo mismo que la víspera: el saldo menos lo
     vencido y lo de hoy. Lo demás del ciclo lo paga ese sueldo. */
  const withoutOthersMinor = projectedMinor - incomeToConfirm.reduce((sum, row) => sum + row.amountMinor, 0);
  const marginMinor = salary ? Math.min(withoutOthersMinor, outlook.openingMinor - dueNowMinor) : withoutOthersMinor;
  const availableMinor = Math.max(0, marginMinor);
  /* Lo que falta usa la misma regla que lo disponible: un ingreso por confirmar no paga
     nada todavía. Contarlo decía S/ 300 cuando hoy faltaban S/ 2,800. */
  const shortAheadMinor = stage ? Math.max(0, incomeToConfirm.reduce((sum, row) => sum + row.amountMinor, 0) - lowestMinor) : 0;
  const shortNowMinor = salary ? Math.max(0, dueNowMinor - outlook.openingMinor) : 0;
  const uncoveredCardsMinor = laterCardsMinor - Math.max(0, Math.min(laterCardsMinor, lowestMinor));
  const daysLeft = datesInRange(today, range.endDate).length;

  // Lo que sale con fecha antes del sueldo, agrupado.
  const pending = (stage?.events ?? []).filter((event) => event.kind !== "income");
  const sumOf = (kind: CycleMarkKind) => pending.filter((event) => kindOf(event) === kind).reduce((total, event) => total + event.amountMinor, 0);
  const slices: CycleSpendSlice[] = [
    { kind: "house" as const, amountMinor: sumOf("house") },
    { kind: "card" as const, amountMinor: sumOf("card") + reservedMinor },
    { kind: "fixed" as const, amountMinor: sumOf("fixed") },
    { kind: "free" as const, amountMinor: availableMinor }
  ].filter((slice) => slice.amountMinor > 0);

  // Las marcas de la línea: lo que viene (con fecha conocida) y lo que ya pasó.
  const marks = marksIn(doc, [...(outlook.beforePayday?.events ?? []), ...(outlook.salaryCycle?.events ?? [])], range, today, currency);

  // Gastos frecuentes: por nombre, los que más se repiten en 60 días (`repeatedExpenses`).
  const frequent = repeatedExpenses(doc, addDays(today, -60), today)
    .slice(0, 4)
    .map((entry) => ({ label: entry.label, amountMinor: entry.medianMinor, count: entry.count }));

  const points = outlook.points.filter((point) => compareISO(point.date, untilDate) <= 0);
  const history = historyIn(doc, range, today, currency);
  /* El recorrido: hoy, y cada fecha hasta el día antes del sueldo. Un pago de
     tarjeta trae sus cuotas a la vista, porque una de ellas (la cama) no es
     tuya del todo: la mitad la pone Rocco y te la devuelve la casa. */
  const path: PathRow[] = (stage?.events ?? [])
    .map((event) => {
      const kind = pathKindOf(event);
      const cardId = /^(?:usd:)?card:([^:]+):/.exec(event.id)?.[1];
      const parts = cardId ? cuotasInCardDue(doc, cardId, event.lastDueOn ?? event.dueOn ?? event.date, currency) : [];
      return {
        id: event.id, date: event.date, kind, label: event.label, amountMinor: event.amountMinor,
        sign: event.kind === "income" ? 1 as const : -1 as const,
        ...(event.overdue ? { overdue: true, ...(event.dueOn ? { dueOn: event.dueOn } : {}) } : {}),
        /* Una cuota de junta sin pagar sale hoy, pero no está vencida: conserva su fecha. */
        ...(event.id.startsWith("junta:") && event.dueOn ? { dueOn: event.dueOn } : {}),
        ...(event.awaitsDeposit ? { awaitsDeposit: true } : {}),
        ...(incomeToConfirm.some((row) => row.ruleId === RULE_EVENT.exec(event.id)?.[1] && row.dueOn === (event.dueOn ?? event.date)) ? { unconfirmed: true } : {}),
        ...(cardId ? { cardId } : {}),
        ...(parts.length > 0 ? { parts } : {})
      };
    })
    /* Los atrasados entran todos hoy: entre ellos, del más antiguo al más nuevo. */
    .sort((a, b) => compareISO(a.date, b.date) || compareISO(a.dueOn ?? a.date, b.dueOn ?? b.date) || b.sign - a.sign);

  // `usd:` es la misma regla, convertida: sale de una cuenta en dólares.
  const pendingFixed = pending.filter((event) => !salary || compareISO(event.date, today) <= 0).flatMap((event) => {
    const ruleId = RULE_EVENT.exec(event.id)?.[1];
    return ruleId ? [{ ruleId, amountMinor: event.amountMinor, date: event.dueOn ?? event.date }] : [];
  });

  const days = Math.round((Date.parse(`${range.endDate}T12:00:00`) - Date.parse(`${range.startDate}T12:00:00`)) / 86_400_000) + 1;
  return {
    range, today, days, availableMinor, availablePerDayMinor: stage && stage.days > 0 ? Math.floor(availableMinor / stage.days) : availableMinor, daysLeft, untilDate,
    openingMinor: outlook.openingMinor, shortfallMinor: Math.max(shortAheadMinor, shortNowMinor), shortfallUntil: shortNowMinor > shortAheadMinor ? today : untilDate, capacity, reservedMinor, laterCards, laterCardsMinor, uncoveredCardsMinor, marginMinor, slices, marks, points, history, frequent, path, pendingFixed, currency,
    ...(salary ? { salaryToConfirm: { ...salary, dueNowMinor, laterMinor: stage!.outflowMinor - dueNowMinor, withMinor: withoutOthersMinor } } : {}),
    incomeToConfirm,
    upcoming: upcomingWindow(doc, outlook),
    forecast: outlook.points.filter((point) => compareISO(point.date, range.endDate) <= 0)
  };
});

/** Un día del ciclo, tocado en el gráfico: qué pasó (o qué viene) y con
 *  cuánto quedaste. Lo ocurrido sale del libro; lo que viene, de las fechas
 *  conocidas de la proyección, igual que la línea. */
export interface CycleDayRow {
  id: string;
  label: string;
  /** Por dónde pasó: la cuenta, la tarjeta o de dónde a dónde. */
  detail?: string;
  amountMinor: Minor;
  /** +1 entró a tus cuentas de uso diario en esta moneda, −1 salió, 0 no las movió
   *  (con tarjeta, o entre ellas mismas). */
  sign: 1 | -1 | 0;
  pending: boolean;
}

export interface CycleDayDetail {
  date: string;
  /** Con cuánto terminó (o terminaría) el día en tus cuentas. */
  balanceMinor: Minor;
  future: boolean;
  rows: CycleDayRow[];
}

export const cycleDayDetail = (doc: ProfileDocument, view: CycleWindow & Pick<PersonalCycleView, "today" | "currency" | "openingMinor">, date: string): CycleDayDetail => {
  const { today, currency } = view;
  const future = compareISO(date, today) > 0;
  const past = view.history.slice(1).find((point) => point.date === date);
  const ahead = view.forecast.filter((point) => compareISO(point.date, date) <= 0).at(-1);
  const balanceMinor = compareISO(date, today) < 0
    ? past?.balanceMinor ?? 0
    : ahead?.balanceMinor ?? view.openingMinor;

  const accountName = (id?: string) => doc.accounts.find((account) => account.id === id)?.name;
  const cardName = (id?: string) => doc.creditCards.find((card) => card.id === id)?.name;
  const isMine = (ref: { kind: string; id: string; profileId?: string }) => ref.profileId == null || ref.profileId === doc.profileId;
  const refName = (ref: { kind: string; id: string; profileId?: string }) =>
    !isMine(ref) ? "la cuenta común"
      : ref.kind === "card" ? cardName(ref.id) ?? "tarjeta"
      : ref.kind === "loan" ? (doc.loans ?? []).find((loan) => loan.id === ref.id)?.name ?? "préstamo"
      : ref.kind === "junta" ? doc.juntas?.find((junta) => junta.id === ref.id)?.name ?? "la junta"
      : accountName(ref.id) ?? "cuenta";
  const categoryName = (id?: string) => doc.categories.find((category) => category.id === id)?.name;

  const lineAccounts = doc.accounts.filter((account) => isLive(account) && isLiquid(account) && account.currency === currency);
  const rows: CycleDayRow[] = [];
  if (!future) {
    for (const m of doc.movements) {
      if (!isLive(m) || m.date !== date) continue;
      /* Una transferencia que llega de la casa nombra una cuenta de OTRO
         libro: su moneda se lee del lado que es tuyo. */
      const localSide = m.kind === "transfer" && m.from.profileId != null && m.from.profileId !== doc.profileId ? m.to : undefined;
      const moneda = localSide?.kind === "account"
        ? doc.accounts.find((account) => account.id === localSide.id)?.currency
        : movementCurrency(doc, m);
      /* Lo que mueve en la línea: cambiar dólares a soles la sube y pasar dinero a
         la CTS la baja, aunque las dos cuentas sean tuyas. Un depósito de CTS, no. */
      const deltaMinor = lineAccounts.reduce((sum, account) => sum + accountDelta(doc, m, account.id), 0);
      const sign = deltaMinor > 0 ? 1 : deltaMinor < 0 ? -1 : 0;
      if (moneda !== currency && deltaMinor === 0) continue;
      if (m.kind === "income") {
        rows.push({ id: m.id, label: m.note?.trim() || doc.incomeSources.find((source) => source.id === m.sourceId)?.name || "Ingreso", detail: accountName(m.accountId), amountMinor: m.amountMinor, sign, pending: false });
      } else if (m.kind === "expense") {
        const onCard = m.paymentMethod === "credit";
        rows.push({ id: m.id, label: m.note?.trim() || categoryName(m.categoryId) || "Gasto", detail: onCard ? `Con ${cardName(m.cardId) ?? "tarjeta"}` : accountName(m.accountId), amountMinor: m.amountMinor, sign, pending: false });
      } else {
        rows.push({ id: m.id, label: m.note?.trim() || (m.to.kind === "card" ? `Pago ${refName(m.to)}` : "Transferencia"), detail: `De ${refName(m.from)} a ${refName(m.to)}`, amountMinor: Math.abs(deltaMinor) || m.amountMinor, sign, pending: false });
      }
    }
    /* Lo que movió el saldo sin ser un movimiento: el día en que declaraste
       cuánto decía el banco (o con cuánto empezó la cuenta), la línea salta y
       la lista no lo explicaba (Gonzalo, 2026-12-22). Se deriva del salto
       —cierre − víspera − lo listado—, así las filas siempre suman. No es un
       gasto: puede juntar varios pagos sin anotar. */
    for (const account of lineAccounts) {
      const declared = (account.checkpoints ?? []).some((cp) => cp.date === date);
      // Donde empieza la primera cuenta nace la línea: ahí no hay salto.
      const opensLater = account.openingAsOf === date && doc.accounts.some((other) => isLive(other) && other.currency === currency && compareISO(other.openingAsOf, date) < 0);
      if (!declared && !opensLater) continue;
      const listed = doc.movements.reduce((sum, m) => isLive(m) && m.date === date ? sum + accountDelta(doc, m, account.id) : sum, 0);
      const jump = accountBalance(doc, account.id, date) - accountBalance(doc, account.id, addDays(date, -1)) - listed;
      if (jump === 0) continue;
      rows.push({ id: `ajuste:${account.id}`, label: declared ? "Ajuste al saldo del banco" : "Saldo inicial", detail: account.name, amountMinor: Math.abs(jump), sign: jump > 0 ? 1 : -1, pending: false });
    }
  }
  if (compareISO(date, today) >= 0) {
    for (const mark of view.marks) {
      if (mark.date !== date || mark.done) continue;
      rows.push({ id: mark.key, label: mark.label, amountMinor: mark.amountMinor, sign: mark.kind === "income" ? 1 : -1, pending: true });
    }
  }
  return { date, balanceMinor, future, rows };
};
