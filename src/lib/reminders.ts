/* Avisos en este dispositivo: lo que vence, dicho antes de que venza.
 *
 * Hasta hoy la app sólo avisaba cuando la abrías («la app no te avisa por su
 * cuenta si está cerrada»). Con cuenta, los pagos los avisa el servidor
 * (ADR-0015, `src/account/avisos.ts`). Lo demás, y todo sin cuenta, va así: la app, al abrirse,
 * calcula la agenda de avisos de las próximas dos semanas y la deja en
 * IndexedDB; el service worker la entrega aunque la app esté cerrada donde el
 * navegador lo permite (Periodic Background Sync, en Chrome/Edge con la app
 * instalada) y, en todo caso, la app entrega lo que toca cada vez que se abre.
 *
 * `buildReminders` es pura: decide QUÉ avisar y CUÁNDO con los mismos
 * selectores de la proyección, y se prueba sin navegador. */

import { addDays, compareISO, daysBetween } from "../data/dates";
import { formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import type { ProfileDocument } from "../data/model";
import { cardCurrencies, knownCashForecast, loanDueLabel, loanSchedule, upcomingDues, type KnownCashEvent } from "../data/selectors";
import { juntasOf } from "../data/juntas";
import { incomesToConfirm, paydayOutlook } from "../data/outlook";
import { currentCycleKey, limitLevel, limitMessage, limitUses } from "../data/limits";

export interface Reminder {
  /** Estable entre cálculos: es lo que evita avisar dos veces lo mismo. */
  id: string;
  /** El día en que se avisa. */
  date: string;
  title: string;
  body: string;
  /** Un pago con fecha. Es lo que también avisa el servidor (`agendaDeAvisos`). */
  pago?: { label: string; dueOn: string };
}

const HORIZON_DAYS = 14;

export const buildReminders = (
  doc: ProfileDocument,
  today: string,
  currency = "PEN",
  extraEvents: KnownCashEvent[] = [],
  /** La anticipación que la persona eligió en Ajustes › Avisos
   *  para lo fijo y el abono a la casa (`dueReminderDays`): 0 el mismo día,
   *  1/3/7 antes, −1 no avisar. La misma que usa el aviso al abrir la app. */
  leadDays = 3,
  horizonDays = HORIZON_DAYS
): Reminder[] => {
  const ahead = (date: string) => { const when = addDays(date, -Math.max(0, leadDays)); return compareISO(when, today) < 0 ? today : when; };
  const m = (minor: number) => formatMoney(minor, currency);
  const out: Reminder[] = [];
  const forecast = knownCashForecast(doc, today, horizonDays, currency, extraEvents);
  /* Las deudas en otra moneda se avisan igual (DEU-21): la proyección es de una
     sola, y una tarjeta en dólares no aparecía ni vencida. */
  const isLoanDue = (event: KnownCashEvent) => event.id.startsWith("loan:") || event.id.startsWith("junta:");
  const otherCurrencies = [...new Set([...doc.creditCards.filter((card) => card.deletedAt == null).flatMap(cardCurrencies), ...(doc.loans ?? []).filter((loan) => loan.deletedAt == null).map((loan) => loan.currency), ...juntasOf(doc).map((junta) => junta.currency)])].filter((one) => one !== currency);
  const debtEvents = [
    ...forecast.events.map((event) => ({ event, lane: currency })),
    ...otherCurrencies.flatMap((lane) => knownCashForecast(doc, today, horizonDays, lane, []).events
      .filter((event) => event.kind === "cardDue" || isLoanDue(event)).map((event) => ({ event, lane })))
  ];

  /* Con una persona nada vence. El servidor avisa a las 9:00 a. m. y un pago de hoy
     podría llegarle mañana como «venció»: solo se le mandan los que aún no llegan. */
  const conPersona = (label: string, dueOn: string) => compareISO(dueOn, today) > 0 ? { pago: { label, dueOn } } : {};
  /* Un día de pago con el monto por definir no suma en la proyección, pero su día
     llega igual: se avisa la víspera, sin cifra. */
  for (const loan of (doc.loans ?? []).filter((one) => one.deletedAt == null && one.schedule)) {
    for (const due of loanSchedule(doc, loan, today)) {
      if (!due.open || compareISO(due.date, today) < 0 || compareISO(due.date, addDays(today, horizonDays)) > 0) continue;
      const eve = addDays(due.date, -1);
      const label = loanDueLabel(loan);
      out.push({ id: `loan:${loan.id}:${due.date}:vispera`, date: compareISO(eve, today) < 0 ? today : eve, ...(loan.lenderKind === "person" ? conPersona(label, due.date) : { pago: { label, dueOn: due.date } }),
        title: `${label}: programado para ${due.date === today ? "hoy" : "mañana"}`, body: `Monto por definir, ${dayMonthLabel(due.date)}` });
    }
  }

  // Tarjetas y cuotas de préstamo: la víspera. El abono a la casa: con la anticipación elegida.
  for (const { event, lane } of debtEvents) {
    const m = (minor: number) => formatMoney(minor, lane);
    /* Una tarjeta o una cuota de préstamo vencida se avisa HOY, una vez por vencimiento (el id
       lleva la fecha del último vencimiento, no la de hoy). Antes lo vencido se saltaba
       entero y el 1 oct. pasó sin que nada lo dijera. */
    if (event.overdue && event.debt && event.dueOn) {
      const pago = event.label.replace(/ \(vencid[oa]\)$/, "");
      const count = event.overdueCount ?? 1;
      const loan = event.debt === "loan";
      out.push({
        // La fecha del último: con cada estado o cuota nueva se avisa otra vez.
        id: `vencido:${pago}:${event.lastDueOn ?? event.dueOn}${lane === currency ? "" : `:${lane}`}`,
        date: today,
        pago: { label: pago, dueOn: event.dueOn },
        title: `${pago} ${event.label.endsWith("(vencida)") ? "vencida" : "vencido"}`,
        body: count > 1
          ? `${count} ${loan ? "cuotas vencidas" : "estados vencidos"} desde el ${dayMonthLabel(event.dueOn)}: ${m(event.amountMinor)}.`
          : `Venció el ${dayMonthLabel(event.dueOn)} y ${event.partlyPaid ? `el pendiente es ${m(event.amountMinor)}` : `no hay un pago registrado: ${m(event.amountMinor)}`}.`
      });
      continue;
    }
    // Una cuota de junta pendiente ya se avisó en su fecha.
    if (event.overdue || (event.id.startsWith("junta:") && event.dueOn)) continue;
    if (event.kind !== "cardDue" && event.kind !== "houseContribution" && !isLoanDue(event)) continue;
    if (event.kind === "houseContribution" && leadDays < 0) continue;
    // La proyección pone hoy el pago a una persona cuyo día ya pasó; el id guarda el suyo.
    if (event.flexible && compareISO(event.id.slice(-10), today) < 0) continue;
    const when = event.kind !== "houseContribution" ? addDays(event.date, -1) : ahead(event.date);
    // Relativo al día en que llega el aviso, no a hoy.
    const daysAway = daysBetween(compareISO(when, today) < 0 ? today : when, event.date);
    out.push({
      id: `${event.id}:vispera`,
      date: compareISO(when, today) < 0 ? today : when,
      ...(event.flexible ? conPersona(event.label, event.date) : { pago: { label: event.label, dueOn: event.date } }),
      title: event.flexible ? `${event.label}: programado para ${event.date === today ? "hoy" : "mañana"}`
        : event.kind !== "houseContribution"
        ? `${event.label}: vence ${event.date === today ? "hoy" : "mañana"}`
        : `${event.label}: ${daysAway <= 0 ? "hoy" : daysAway === 1 ? "mañana" : `el ${dayMonthLabel(event.date)}`}`,
      // La fecha corta ya termina en punto.
      body: `${m(event.amountMinor)} el ${dayMonthLabel(event.date)}`
    });
  }

  // Gastos fijos: con la anticipación elegida, y hoy si ya se atrasaron.
  for (const due of leadDays < 0 ? [] : upcomingDues(doc, today, horizonDays)) {
    // Una suscripción en dólares se avisaba en soles.
    const amount = formatMoney(due.amountMinor, due.currency ?? currency);
    out.push({
      id: `due:${due.ruleId}:${due.dueOn}`,
      date: due.overdue ? today : ahead(due.dueOn),
      pago: { label: due.label, dueOn: due.dueOn },
      title: due.overdue ? `${due.label}: sin registrar` : `${due.label}: vence ${leadDays === 0 ? "hoy" : `el ${dayMonthLabel(due.dueOn)}`}`,
      body: due.overdue
        ? `Venció el ${dayMonthLabel(due.dueOn)} (${amount}). Se registra u omite en Plan › Fijos.`
        : `${amount}. Se registra en Plan › Fijos.`
    });
  }

  // El sueldo: el día que llega, para confirmarlo y que la proyección no lo cuente dos veces.
  for (const due of upcomingDues(doc, today, horizonDays, 3, "income")) {
    out.push({
      id: `income:${due.ruleId}:${due.dueOn}`,
      date: due.overdue ? today : due.dueOn,
      title: `${due.label}: ingreso por confirmar`,
      body: `Se confirma en Plan › Fijos.`
    });
  }

  // Si lo comprometido ya no alcanza antes del sueldo, se dice hoy.
  const outlook = paydayOutlook(doc, today, currency, extraEvents);
  const before = outlook.beforePayday;
  // La misma cifra que Inicio: un ingreso por confirmar no paga todavía.
  const shortMinor = before ? incomesToConfirm(before, today).reduce((sum, row) => sum + row.amountMinor, 0) - before.lowestMinor : 0;
  if (before && shortMinor > 0) {
    out.push({
      id: `shortfall:${before.lowestDate}:${shortMinor}`,
      date: today,
      title: "Pagos mayores que tu saldo antes del sueldo",
      body: `Faltante al ${dayMonthLabel(before.lowestDate)}: ${m(shortMinor)}.`
    });
  }

  // Un límite con aviso: al 80 % y al pasarlo, una vez cada uno por ciclo.
  for (const use of limitUses(doc, currency, today)) {
    const level = limitLevel(use);
    if (!use.alert || level === "ok") continue;
    out.push({
      id: `limite:${use.id}:${currentCycleKey(doc, today)}:${level}`,
      date: today,
      title: level === "over" ? `Límite de ${use.name} superado` : `Límite de ${use.name} al 80%`,
      body: limitMessage(use, m)
    });
  }

  return out
    .filter((reminder) => daysBetween(today, reminder.date) <= horizonDays)
    .sort((a, b) => compareISO(a.date, b.date) || a.id.localeCompare(b.id));
};

/** Cuántos días cubre la lista que guarda el servidor: lo que puede pasar sin
 *  abrir la app y seguir recibiendo avisos. */
const AGENDA_DAYS = 35;

export interface AvisoDePago { id: string; date: string; label: string; dueOn: string }

/** Los pagos que avisa el servidor con la app cerrada: nombre y fechas, nunca el
 *  monto, porque el aviso se lee con el teléfono bloqueado. Con «No avisar»,
 *  ninguno. */
export const agendaDeAvisos = (doc: ProfileDocument, today: string, houseEvents: KnownCashEvent[] = [], leadDays = 3): AvisoDePago[] =>
  leadDays < 0 ? [] : buildReminders(doc, today, "PEN", houseEvents, leadDays, AGENDA_DAYS)
    .flatMap(({ id, date, pago }) => pago ? [{ id, date, label: pago.label.replace(/ \(estimado\)$/, ""), dueOn: pago.dueOn }] : []);

// ---- entrega (navegador) --------------------------------------------------------

const PREF_KEY = "flowtracker.device.reminders";
const DB_NAME = "flowtracker-reminders";
const STORE = "kv";
export const REMINDER_SYNC_TAG = "flowtracker-reminders";

export const remindersSupported = (): boolean =>
  typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator;

export const remindersEnabled = (): boolean => {
  try { return localStorage.getItem(PREF_KEY) === "on"; } catch { return false; }
};

/* Una sola conexión para toda la vida de la página: antes cada lectura y cada
   escritura abría otra y ninguna se cerraba (E11). Si falla, se olvida para
   poder reintentar. */
let conexion: Promise<IDBDatabase> | null = null;
const openDB = (): Promise<IDBDatabase> => {
  conexion ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => { conexion = null; throw error; });
  return conexion;
};

/** `serviceWorker.ready` no se resuelve nunca si no hay service worker
 *  registrado: se espera un rato y se sigue sin él. */
export const swListo = (ms = 5_000): Promise<ServiceWorkerRegistration | null> =>
  Promise.race([navigator.serviceWorker.ready, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

const idb = async <T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T | undefined> => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const request = run(db.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result as T);
    request.onerror = () => reject(request.error);
  });
};

/** Pide el permiso y recuerda la elección. Va antes de cualquier otra espera: el
 *  iPhone sólo lo pregunta como respuesta directa a un toque. */
export async function pedirPermiso(): Promise<boolean> {
  return (Notification.permission === "granted" ? "granted" : await Notification.requestPermission()) === "granted";
}
export const recordarEncendido = (on: boolean): void => { try { localStorage.setItem(PREF_KEY, on ? "on" : "off"); } catch { /* sin almacenamiento */ } };

/** Enciende o apaga los avisos EN ESTE DISPOSITIVO, sin servidor. Encender pide permiso al
 *  navegador; si lo niega, queda apagado y se dice por qué. */
export async function setRemindersEnabled(on: boolean): Promise<{ ok: boolean; message?: string }> {
  if (!on) {
    recordarEncendido(false);
    try {
      const registration = await swListo();
      await (registration as (ServiceWorkerRegistration & { periodicSync?: { unregister: (tag: string) => Promise<void> } }) | null)?.periodicSync?.unregister(REMINDER_SYNC_TAG);
    } catch { /* no estaba registrado */ }
    return { ok: true };
  }
  if (!remindersSupported()) return { ok: false, message: "Este navegador no permite avisos." };
  if (!await pedirPermiso()) return { ok: false, message: "Avisos sin permiso. Se activan en los ajustes del sitio, en el navegador." };
  recordarEncendido(true);
  return { ok: true };
}

/** Deja la agenda al service worker y entrega lo que ya toca. */
export async function syncReminders(reminders: Reminder[], today: string): Promise<void> {
  if (!remindersEnabled() || !remindersSupported() || Notification.permission !== "granted") return;
  try {
    await idb("readwrite", (store) => store.put(reminders, "agenda"));
    const shown = new Set<string>((await idb<string[]>("readonly", (store) => store.get("shown"))) ?? []);
    /* Con la app abierta, lo de hoy ya lo dice el aviso dentro de la app
       (`lib/dueReminder`): aquí sólo se da por visto, para que el service
       worker no lo repita más tarde. Las notificaciones del sistema son para
       cuando la app está cerrada. */
    const due = reminders.filter((reminder) => compareISO(reminder.date, today) <= 0 && !shown.has(reminder.id));
    for (const reminder of due) shown.add(reminder.id);
    // Se guardan los últimos 200: basta para no repetir, sin crecer para siempre.
    await idb("readwrite", (store) => store.put([...shown].slice(-200), "shown"));
    const registration = await swListo();
    if (!registration) return;
    const periodic = (registration as ServiceWorkerRegistration & { periodicSync?: { register: (tag: string, options: { minInterval: number }) => Promise<void> } }).periodicSync;
    await periodic?.register(REMINDER_SYNC_TAG, { minInterval: 12 * 60 * 60 * 1000 }).catch(() => {});
  } catch { /* sin IndexedDB o sin service worker: la app sigue avisando dentro */ }
}
