import { DetailSheet } from "./TaskPrimitives";
// Recurrencias: the EXPECTATION layer, separate from the fact. A rule states what
// repeats — sueldo, alquiler, recibos — so the cash forecast stops being blind to
// everything except card statements. Rules post no movements on their own; they are
// what you expect, and the ledger stays what happened.

import { useId, useState } from "react";
import { useFichaPedida } from "../state/fichaPedida";
import { motivoDelRechazo, store } from "../state/useStore";
import { factOr, formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { todayISO } from "../data/dates";
import { schedulePreview } from "../data/recurrenceSchedule";
import { recurringTargetFor } from "../data/subcategoria";
import { cardCurrencies, isUndatedRule, ruleHasEnded, missedDuesBefore, monedaParaRegla, recurringMonthlySummary, recurringRuleCurrency, rulesByState, upcomingDues, type RuleState } from "../data/selectors";
import { accountViews } from "../state/views";
import type { Cadence, ProfileDocument, RecurringRule, RecurringType } from "../data/model";
import { IconAdd, IconDelete, IconOpen } from "../visual-kit/icons";
import { KpiTile } from "./KpiTile";
import { Select } from "./Select";
import { DateField } from "./DateField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { DomainPanel, PanelEmpty, PanelHeading } from "./ProductPrimitives";
import { UpcomingDues } from "./OverviewPrimitives";
import { DayTile, PartialBar, toneOfState } from "./FixedPieces";
import { dayMonthLabel, dayMonthMaybeYear } from "../data/format";
import { horaDe } from "../lib/cuando";
import { savedAccountFor } from "../state/savedBalance";
import { remindersEnabled } from "../lib/reminders";
import { conMoneda } from "../state/paymentChoices";
import { HojaPie } from "./HojaPie";

/* Vivo = ni retirado ni archivado. Ofrecer una categoría o cuenta archivada
   en el formulario de un fijo dejaba guardar una regla que el documento no
   acepta (y con ella la sincronización bloqueada). */
const live = <T extends { deletedAt?: number; archived?: boolean }>(record: T) => record.deletedAt == null && !record.archived;

const CADENCE_LABEL: Record<Cadence, string> = { weekly: "Cada semana", monthly: "Cada mes", yearly: "Cada año" };
const CADENCE_OPTIONS = (Object.keys(CADENCE_LABEL) as Cadence[]).map((value) => ({ value, label: CADENCE_LABEL[value] }));

const nextDateLabel = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short" });
const dayMonth = (iso: string) => nextDateLabel.format(new Date(`${iso}T12:00:00`));

// La moneda de una regla y la del resumen viven en `selectors`: son preguntas de
// dominio, puras, y allí se pueden sujetar con pruebas sin arrastrar React.
const ruleCurrency = recurringRuleCurrency;

/* Lo que vence y pide confirmación: «Registrar este gasto» u «Omitir esta
 * fecha»; «Llegó» para un ingreso. Vive en Plan › Fijos y, sólo lo atrasado o
 * de hoy, en Inicio › Por resolver. Al registrar avisa con «Deshacer» en vez
 * de cambiar en silencio (investigación de microinteracciones). */
export function DuesBlock({ doc, type, daysAhead = 7, onlyDue = false, onNotify, title, limit, active, onOpen }: {
  doc: ProfileDocument;
  type: RecurringType;
  daysAhead?: number;
  /** Sólo lo atrasado o de hoy. */
  onlyDue?: boolean;
  onNotify?: (message: string) => void;
  title?: string;
  /** Cuántas filas mostrar; quien pone el tope ofrece ver el resto. */
  limit?: number;
  /** Con dos listas en una tarjeta, cuál tiene la fila abierta (`UpcomingDues`). */
  active?: boolean;
  onOpen?: () => void;
}) {
  const today = todayISO();
  const rules = doc.recurringRules.filter(live).filter((rule) => rule.type === type);
  const dues = upcomingDues(doc, today, daysAhead, 3, type)
    .filter((due) => rules.some((rule) => rule.id === due.ruleId))
    .filter((due) => !onlyDue || due.overdue || due.daysAway <= 0);
  return (
    <UpcomingDues
      ariaLabel={type === "income" ? "Cobros" : "Pagos"}
      title={title}
      active={active}
      onOpen={onOpen}
      postLabel="Registrar"
      footnote={onlyDue || type === "income" ? "" : remindersEnabled()
        ? "Los avisos con la app cerrada están activos en este aparato."
        : "Los avisos con la app cerrada se activan en Ajustes › Avisos."}
      onPost={(ruleId, amount, partial, inBalance) => {
        const due = dues.find((candidate) => candidate.ruleId === ruleId);
        if (!due) return "Ese vencimiento ya no está en la lista.";
        const rule = rules.find((candidate) => candidate.id === ruleId);
        const minor = parseMoneyToMinor(amount, (rule && ruleCurrency(doc, rule)) ?? "PEN");
        if (!minor || minor <= 0) return "Escribe un monto mayor que cero.";
        if (store.postRecurrence({ ruleId, date: due.dueOn, amountMinor: minor, partial, inBalance })) {
          onNotify?.(type === "income" ? `${due.label}: cobro registrado.` : `${due.label}: ${partial ? "parte registrada" : "gasto registrado"}.`);
          return undefined;
        }
        return store.getSnapshot().notice?.message ?? (type === "income" ? "No se pudo registrar el cobro." : "No se pudo registrar el gasto.");
      }}
      onSkip={(ruleId) => {
        const due = dues.find((candidate) => candidate.ruleId === ruleId);
        if (!due) return "Ese vencimiento ya no está en la lista.";
        if (store.skipRecurrence({ ruleId, date: due.dueOn })) {
          onNotify?.(`${due.label}: fecha omitida.`);
          return undefined;
        }
        return store.getSnapshot().notice?.message ?? "No se pudo omitir esa fecha.";
      }}
      /* Sólo en Plan: en Inicio la fila es angosta y pide una decisión a la vez. */
      onSkipAll={onlyDue ? undefined : (ruleId) => {
        const missed = missedDuesBefore(doc, today).find((candidate) => candidate.ruleId === ruleId);
        if (!missed) return "Esas fechas ya no están en la lista.";
        if (store.skipRecurrences({ ruleId, dates: missed.dates })) {
          onNotify?.(`${missed.label}: ${missed.dates.length} fechas omitidas.`);
          return undefined;
        }
        return store.getSnapshot().notice?.message ?? "No se pudieron omitir esas fechas.";
      }}
      rows={dues.slice(0, limit ?? dues.length).map((due) => {
        const rule = rules.find((candidate) => candidate.id === due.ruleId);
        const currency = (rule && ruleCurrency(doc, rule)) ?? "PEN";
        const saved = rule?.accountId && rule.paymentMethod !== "credit" ? savedAccountFor(doc, rule.accountId, due.dueOn) : undefined;
        return {
          savedBalance: saved?.sameDay ? { account: saved.name, detail: `Saldo guardado el ${dayMonthLabel(saved.date)}, ${horaDe(saved.at)}` } : undefined,
          id: due.ruleId,
          label: due.label,
          amountLabel: formatMoney(due.amountMinor, currency),
          amountDraft: (due.amountMinor / 100).toFixed(2),
          currencySymbol: simboloDeMoneda(currency),
          skipAll: due.missedCount,
          estimate: rule?.amountVaries,
          day: due.dueOn,
          leftAfter: type === "income" || rule?.amountVaries ? undefined : (amount) => {
            const minor = parseMoneyToMinor(amount, currency);
            return minor != null && minor > 0 && minor < due.amountMinor ? formatMoney(due.amountMinor - minor, currency) : undefined;
          },
          postable: type === "income" ? Boolean(rule?.accountId && rule?.sourceId) : Boolean(rule?.categoryId && rule?.paymentMethod),
          /* El motivo va corto: el título ya dice que está por confirmar. */
          whenLabel: `${due.paidMinor ? `Ya pagaste ${formatMoney(due.paidMinor, currency)}, el resto ` : ""}` + (due.overdue
            ? due.missedCount > 1 && !due.paidMinor
              ? `${due.missedCount} fechas atrasadas, desde el ${dayMonth(due.dueOn)}`
              : `${type === "income" ? "previsto" : "venció"} el ${dayMonth(due.dueOn)}${due.missedCount > 1 ? `, ${due.missedCount} fechas` : ""}`
            : type === "income"
            ? due.daysAway === 0 ? "llega hoy" : due.daysAway === 1 ? "llega mañana" : `llega en ${due.daysAway} días, el ${dayMonth(due.dueOn)}`
            : due.daysAway === 0 ? "vence hoy" : due.daysAway === 1 ? "vence mañana" : `vence en ${due.daysAway} días, el ${dayMonth(due.dueOn)}`),
          overdue: due.overdue
        };
      })}
    />
  );
}

export function RecurrencesView({ doc, type, onNotify }: { doc: ProfileDocument; type: RecurringType; onNotify?: (message: string) => void }) {
  const today = todayISO();
  const rules = doc.recurringRules.filter(live).filter((rule) => rule.type === type);
  const [adding, setAdding] = useState(false);
  const panelId = type === "income" ? "income-panel" : "expenses-panel";

  /* Una sola moneda en la cifra —dos no se suman— y la cuenta de sobre
     cuántas reglas se calculó, que es lo que faltaba: la casilla decía «de
     TODAS tus reglas» mientras dejaba fuera las de otra moneda. */
  const resumen = recurringMonthlySummary(doc, rules);
  const summaryCurrency = resumen.currency;
  const monthlyTotal = resumen.monthlyMinor;
  const ordered = rulesByState(doc, rules, today);
  const active = ordered.filter(({ state }) => state.kind !== "terminado");
  const ended = ordered.filter(({ state }) => state.kind === "terminado");
  // Only a dated rule WITH an account reaches knownCashForecast.
  const outside = active.filter(({ rule }) => isUndatedRule(rule) || !ruleCurrency(doc, rule)).length;
  /* What is DUE now, which is a different question from what repeats. The same
   * proposal the house already had: a rule states the expectation, and closing it
   * is an act somebody takes. Ingresos asks too: «¿llegó el sueldo?» is what lets
   * the projection stop counting a salary that already came in. */
  return (
    <div className="domain-view" id={panelId} role="tabpanel" aria-label={type === "income" ? "Ingresos fijos" : "Gastos fijos"}>
      {/* Una fila por fecha, como en Inicio: cinco fichas con su formulario
          completo una tras otra eran la pantalla más larga del Plan (fase 5). */}
      {upcomingDues(doc, today, 7, 3, type).length > 0 && <DuesBlock doc={doc} type={type} onNotify={onNotify} title={type === "income" ? "Cobros por confirmar" : "Pagos por confirmar"} />}

      <DomainPanel>
        <PanelHeading title={type === "income" ? "Ingresos fijos" : "Gastos fijos"}>
          <div className="panel-actions">
            {rules.length > 0 && <button id={`new-rule-${type}`} className={`pill-button ${adding ? "" : "primary"}`} onClick={() => setAdding(true)}>
              <><IconAdd size={15} /> {type === "income" ? "Nuevo ingreso fijo" : "Nuevo gasto fijo"}</>
            </button>}
          </div>
        </PanelHeading>
        <DetailSheet open={adding} title={type === "income" ? "Nuevo ingreso fijo" : "Nuevo gasto fijo"} onClose={() => setAdding(false)}><RuleForm doc={doc} type={type} onDone={() => { setAdding(false); onNotify?.(type === "income" ? "Ingreso fijo agregado." : "Gasto fijo agregado."); }} /></DetailSheet>
        {active.length > 0 && <div className="rule-total">
          <KpiTile
            label={type === "income" ? "Ingresos fijos al mes" : "Gastos fijos al mes"}
            value={factOr(active.length > 0, formatMoney(monthlyTotal, summaryCurrency))}
            detail={!active.length ? "Sin montos por sumar"
              /* Las casillas «registrados» y «en la proyección» decían un número
                 suelto (Gonzalo, 2026-12-12: separaciones poco naturales). Lo que
                 importa de ellas —si alguno queda fuera del pronóstico— va aquí. */
              : resumen.countedRules === resumen.totalRules
                ? outside > 0
                  ? `Equivalente al mes. ${outside} sin fecha o cuenta, fuera del pronóstico`
                  : "Equivalente al mes"
              : `Equivalente al mes de ${resumen.countedRules} de ${resumen.totalRules}, solo en ${summaryCurrency}`}
          />
        </div>}
        <div className="panel-body">
          {rules.length ? (
            <div className="rule-list">
              {active.map(({ rule, state }) => <RuleRow key={rule.id} rule={rule} state={state} doc={doc} today={today} onNotify={onNotify} />)}
              {ended.length > 0 && <h3 className="rule-group-title">Terminados</h3>}
              {ended.map(({ rule, state }) => <RuleRow key={rule.id} rule={rule} state={state} doc={doc} today={today} onNotify={onNotify} />)}
            </div>
          ) : (
            <PanelEmpty
              dibujo="calendario"
              title={type === "income" ? "Sin ingresos fijos" : "Sin gastos fijos"}
              detail={type === "income" ? "Tu sueldo y lo que recibes cada mes, con su fecha." : "Alquiler, recibos y suscripciones, con su fecha."}
              actionLabel={type === "income" ? "Nuevo ingreso fijo" : "Nuevo gasto fijo"}
              actionId={`new-rule-${type}`}
              onAction={() => setAdding(true)}
            />
          )}
        </div>
      </DomainPanel>
    </div>
  );
}


/** «5 nov.» sin que el renglón la parta. */
const dayInWords = (iso: string, today: string) => dayMonthMaybeYear(iso, today).replace(/ /g, "\u00a0");

/** En qué va un fijo, en una frase. Si ya llegó (o se pagó) antes de su fecha,
 *  esa fecha está confirmada: se dice, y lo que sigue es la siguiente. */
const ruleStateText = (rule: RecurringRule, state: RuleState, today: string, money: (minor: number) => string): string => {
  const day = (iso: string) => dayInWords(iso, today);
  if (state.kind === "sin-dia") return rule.fixedPayment ? "Sin día de pago" : "Sin día fijo";
  if (!state.date) return "";
  if (state.leftMinor) return `Pendiente de ${money(state.leftMinor)} del ${day(state.date)}`;
  if (state.kind === "atrasado") return `Sin registrar desde el ${day(state.date)}`;
  if (state.kind === "terminado") return `Terminó el ${day(state.date)}`;
  if (state.kind === "pendiente") return state.date === today ? (rule.type === "income" ? "Llega hoy" : "Vence hoy") : `Próxima fecha: ${day(state.date)}`;
  /* El mes ya está en la fecha del costado. */
  const done = state.kind === "omitido" ? "Omitido" : rule.type === "income" ? "Registrado" : "Pagado";
  return state.next ? `${done}, sigue el ${day(state.next)}` : done;
};

function RuleRow({ rule, state, doc, today, onNotify }: { rule: RecurringRule; state: RuleState; doc: ProfileDocument; today: string; onNotify?: (message: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  useFichaPedida((id) => id === rule.id, () => setEditing(true));
  const accountName = doc.accounts.find((account) => account.id === rule.accountId)?.name;
  const cardName = doc.creditCards.find((card) => card.id === rule.cardId)?.name;
  const categoryName = rule.type === "expense"
    ? doc.categories.find((category) => category.id === rule.categoryId)?.name
    : doc.incomeSources.find((source) => source.id === rule.sourceId)?.name;
  const details = [
    // Casi todos son de cada mes: sólo se dice cuando no lo es.
    rule.cadence === "monthly" ? "" : CADENCE_LABEL[rule.cadence],
    rule.endDate && state.kind !== "terminado" ? `${ruleHasEnded(rule, today) ? "terminó" : "termina"} el ${dayInWords(rule.endDate, today)}` : "",
    categoryName ? `${rule.type === "expense" ? "en" : "por"} ${categoryName}` : "",
    accountName ? `${rule.type === "income" ? "entra a" : "sale de"} ${accountName}` : cardName ? `con ${cardName}` : ""
  ].filter(Boolean).join(", ").replace(/^./, (first) => first.toLocaleUpperCase("es-PE"));
  const money = (minor: number) => formatMoney(minor, ruleCurrency(doc, rule) ?? "PEN");
  const close = () => { setEditing(false); setConfirming(false); };

  return (
    <article className={`rule-row ${state.kind === "terminado" ? "is-ended" : ""}`.trim()}>
      {/* Toda la fila abre el fijo; retirarlo vive ahí dentro. Un «Editar» y un
          tacho en cada fila repetían lo que la fila ya hace. */}
      <button type="button" className="rule-row-open" onClick={() => setEditing(true)} aria-haspopup="dialog" aria-label={`Editar ${rule.label}, ${rule.amountVaries ? "cerca de " : ""}${money(rule.amountMinor)}. ${ruleStateText(rule, state, today, money)}`}>
        <DayTile date={state.date} tone={toneOfState(state)} />
        <span className="rule-name"><strong>{rule.label}</strong><span className="rule-state">{ruleStateText(rule, state, today, money)}</span></span>
        <span className="rule-meta-text">
          {details}
          {/* Una regla pagada con TARJETA no tiene cuenta y está completa: el
              sol sale cuando se paga el estado de cuenta, no cuando se
              consume, y por eso el pronóstico de caja la salta (contarla
              aquí y en el pago de la tarjeta gastaría el mismo sol dos
              veces). Decirle «Sin cuenta» la trataba de mal configurada. */}
          {!accountName && !cardName && <span className="rule-undated">{details ? ". " : ""}Sin cuenta, fuera del pronóstico</span>}
        </span>
        <span className={`rule-amount ${rule.amountVaries ? "is-estimate" : ""}`.trim()}>{rule.amountVaries ? "~" : ""}{money(rule.amountMinor)}</span>
        {state.leftMinor && <PartialBar paidMinor={rule.amountMinor - state.leftMinor} totalMinor={rule.amountMinor} />}
        <span className="rule-chev" aria-hidden="true"><IconOpen size={14} /></span>
      </button>
      <DetailSheet open={editing} title={`Editar ${rule.label}`} onClose={close}>
        {editing && <>
          <RuleForm doc={doc} type={rule.type} rule={rule} onDone={() => { close(); onNotify?.(`${rule.label}: cambios guardados.`); }} />
          <div className="rule-remove">
            {confirming ? (
              <InlineDeleteConfirmation
                ariaLabel={`Confirmar retiro de ${rule.label}`}
                title={rule.type === "income" ? "¿Retirar este ingreso fijo?" : "¿Retirar este gasto fijo?"}
                detail="Se conservan los movimientos registrados."
                confirmLabel="Retirar"
                onCancel={() => { setConfirming(false); window.requestAnimationFrame(() => document.getElementById(`remove-rule-${rule.id}`)?.focus()); }}
                onConfirm={() => {
                  if (!store.removeRecurringRule(rule.id)) return motivoDelRechazo("No se pudo retirar.");
                  close();
                  onNotify?.(`${rule.label}: retirado.`);
                  window.requestAnimationFrame(() => document.getElementById(`new-rule-${rule.type}`)?.focus());
                }}
              />
            ) : (
              <button type="button" id={`remove-rule-${rule.id}`} className="button-danger" onClick={() => setConfirming(true)} aria-label={`Retirar ${rule.label}`}>
                <IconDelete size={15} /> {rule.type === "income" ? "Retirar ingreso fijo" : "Retirar gasto fijo"}
              </button>
            )}
          </div>
        </>}
      </DetailSheet>
    </article>
  );
}

/* Con `rule` edita esa regla en su lugar (revamp F4: antes sólo se podía
   retirar, y para corregir un monto había que borrarla y crearla de nuevo). */
export function RuleForm({ doc, type, onDone, rule, initialLabel = "", initial, withoutAmount = false, house }: { doc: ProfileDocument; type: RecurringType; onDone: () => void; rule?: RecurringRule; initialLabel?: string; /** Lo que ya se escribió en otra parte, como en «Simular un gasto». */ initial?: { amount: string; pay?: string; startDate: string }; /** El monto se edita en otra parte: en la casa, con su vigencia. */ withoutAmount?: boolean;
  /** Una partida nueva de la casa: de qué tipo es según el botón que se tocó, o
   *  sin elegir, y cuánto suma ya cada subcategoría que tiene partida. */
  house?: { kind?: "bolsa" | "fecha"; taken: ReadonlyMap<string, string> } }) {
  const formId = useId();
  const categories = doc.categories.filter(live);
  const sources = doc.incomeSources.filter(live);
  const [label, setLabel] = useState(rule?.label ?? initialLabel);
  const [amount, setAmount] = useState(rule ? (rule.amountMinor / 100).toFixed(2) : initial?.amount ?? "");
  const [cadence, setCadence] = useState<Cadence>(rule?.cadence ?? "monthly");
  const [dueDay, setDueDay] = useState(rule?.dueDay != null ? String(rule.dueDay) : "");
  /* Con fecha o sin ella, como decisión explícita (Gonzalo: «Alimentación no
     tiene una fecha y sin embargo me pide una fecha de pago»). Antes era un
     campo que había que dejar vacío a propósito, y nadie lo lee así. Sin
     fecha, la partida es el presupuesto del mes para su categoría. */
  const [conFecha, setConFecha] = useState(rule ? rule.dueDay != null || Boolean(rule.fixedPayment) : house?.kind !== "bolsa");
  const [kindChosen, setKindChosen] = useState(!house || house.kind != null);
  const chooseKind = (dated: boolean) => { setKindChosen(true); setConFecha(dated); if (!dated) setCadence("monthly"); setErrors({}); };
  const bolsa = Boolean(house) && !conFecha;
  /* La luz y el agua «tienen una fecha pero no vienen igual»: el monto es una
     estimación y la cifra real la pone el recibo. */
  const [varia, setVaria] = useState(Boolean(rule?.amountVaries));
  /* Mientras no la elija, la categoría sigue al nombre que va escribiendo. */
  const [chosenTarget, setTargetId] = useState<string | undefined>(rule ? (type === "income" ? rule.sourceId ?? "" : rule.categoryId ?? "") : undefined);
  const targets = type === "income" ? sources : categories;
  const targetId = chosenTarget ?? recurringTargetFor(doc, label, type, todayISO());
  /* La caja de la casa es interna y siempre queda en cero: de ahí no sale ningún pago. */
  const boxes = new Set(doc.accounts.filter((account) => account.liquidity === "caja" && account.id !== rule?.accountId).map((account) => account.id));
  const accounts = accountViews(doc).filter((account) => !boxes.has(account.id));
  /* Cómo se paga: una cuenta o, en un gasto, una tarjeta EN UNA MONEDA. Antes
     sólo se podían elegir cuentas, así que un fijo pagado con la Visa Oro no
     se podía pasar a dólares ni cambiar de tarjeta (Gonzalo, 2026-12-12: «no
     tengo forma de editar la moneda ni los dólares de los fijos»). */
  const cards = type === "expense" ? doc.creditCards.filter((card) => card.deletedAt == null && !card.archived) : [];
  const payOptions = [
    ...accounts.map((account) => ({ value: `account:${account.id}`, label: conMoneda(account.name, account.currency), emoji: account.emoji })),
    ...cards.flatMap((card) => cardCurrencies(card).map((currency) => ({ value: `card:${card.id}:${currency}`, label: `${card.name} (${currency === "USD" ? "dólares" : currency === "PEN" ? "soles" : currency})` })))
  ];
  const initialPay = rule
    ? rule.accountId ? `account:${rule.accountId}`
      : rule.cardId ? `card:${rule.cardId}:${rule.cardCurrency ?? doc.creditCards.find((card) => card.id === rule.cardId)?.currency ?? "PEN"}` : ""
    : initial?.pay ?? (accounts[0] ? `account:${accounts[0].id}` : "");
  const [pay, setPay] = useState(initialPay);
  const [payKind, payId, payCurrency] = pay.split(":");
  const accountId = payKind === "account" ? payId : "";
  const [startDate, setStartDate] = useState(rule?.startDate ?? initial?.startDate ?? todayISO());
  /* «¿Cómo hago para que este fijo termine?»: el libro siempre supo guardar una
     fecha de fin, pero ninguna pantalla la pedía. Un curso de cuatro meses o un
     contrato seguían contando hasta retirarlos a mano. */
  const [termina, setTermina] = useState(rule?.endDate != null);
  const [endDate, setEndDate] = useState(rule?.endDate ?? "");
  // U8.5: el monto se escribe en la moneda de la cuenta o tarjeta elegida, no siempre en soles.
  const moneda = payKind === "card" ? payCurrency : monedaParaRegla(doc, accountId, rule);
  const [errors, setErrors] = useState<{ kind?: string; label?: string; amount?: string; target?: string; dueDay?: string; startDate?: string; endDate?: string }>({});
  const typedDay = Number(dueDay);
  const draft = {
    cadence,
    startDate,
    endDate: termina && endDate ? endDate : undefined,
    dueDay: cadence === "monthly" && conFecha && dueDay.trim() && Number.isInteger(typedDay) && typedDay >= 1 && typedDay <= 31 ? typedDay : undefined
  };
  const preview = schedulePreview(draft, todayISO());
  const typedMinor = parseMoneyToMinor(amount, moneda);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amountMinor = parseMoneyToMinor(amount, moneda);
    // A due day is what puts the rule on the calendar; monthly rules without one are
    // still a commitment, just without a slot.
    const day = conFecha && dueDay.trim() ? Number(dueDay) : undefined;
    const next = {
      kind: kindChosen ? undefined : "Elige el tipo.",
      label: label.trim() ? undefined : "Escribe un nombre.",
      amount: amountMinor != null && amountMinor > 0 ? undefined : "Ingresa un monto mayor que cero.",
      /* Un gasto fijo puede esperar su día («luego les pongo la fecha de
         pago»): vacío se guarda como fijo sin fecha; sólo un día inválido es
         error. Un ingreso sí necesita su día. */
      dueDay: cadence !== "monthly" || !conFecha ? undefined
        : day == null ? (type === "expense" ? undefined : "Escribe el día del mes en que llega.")
        : Number.isInteger(day) && day >= 1 && day <= 31 ? undefined : "Usa un día del 1 al 31.",
      target: targetId || (targets.length === 0 && !bolsa) ? undefined : type === "income" ? "Elige una fuente." : "Elige una subcategoría.",
      startDate: startDate ? undefined : "Elige la fecha de inicio.",
      endDate: !termina ? undefined
        : !endDate ? "Elige la fecha de fin."
        : startDate && endDate < startDate ? "La fecha de fin debe ser posterior a la de inicio."
        : undefined
    };
    if (Object.values(next).some(Boolean)) {
      setErrors(next);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    const saved = store.upsertRecurringRule({
      id: rule?.id,
      label: label.trim(),
      type,
      amountMinor: amountMinor ?? 0,
      cadence,
      dueDay: cadence === "monthly" ? day : undefined,
      categoryId: type === "expense" ? targetId || undefined : undefined,
      sourceId: type === "income" ? targetId || undefined : undefined,
      // The account is what makes the rule projectable: the forecast follows real cash.
      accountId: accountId || undefined,
      paymentMethod: type === "expense" ? (payKind === "card" ? "credit" : "debit") : undefined,
      cardId: payKind === "card" ? payId : undefined,
      cardCurrency: payKind === "card" ? payCurrency : undefined,
      behavior: type === "expense" ? "fixed" : undefined,
      amountVaries: type === "expense" && conFecha ? varia : undefined,
      fixedPayment: type === "expense" && conFecha ? true : undefined,
      startDate,
      endDate: termina ? endDate : undefined
    });
    if (!saved) {
      setErrors({ label: store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez." });
      return;
    }
    if (!rule) { setLabel(""); setAmount(""); setDueDay(""); }
    setErrors({}); onDone();
  };

  return (
    <form className="inline-category-form panel-form rule-form" onSubmit={submit}>
      {house && (
        <div className={`field ${errors.kind ? "is-error" : ""}`.trim()}>
          <span id={`${formId}-kind`}>Tipo</span>
          <div className="scope-chips rule-when" role="radiogroup" tabIndex={-1} aria-labelledby={`${formId}-kind`} aria-invalid={Boolean(errors.kind)} aria-describedby={errors.kind ? `${formId}-kind-error` : undefined}>
            <button type="button" role="radio" aria-checked={kindChosen && bolsa} className={`scope-chip ${kindChosen && bolsa ? "is-on" : ""}`.trim()} onClick={() => chooseKind(false)}>Varias compras en el ciclo</button>
            <button type="button" role="radio" aria-checked={kindChosen && !bolsa} className={`scope-chip ${kindChosen && !bolsa ? "is-on" : ""}`.trim()} onClick={() => chooseKind(true)}>Un solo pago</button>
          </div>
          {kindChosen && bolsa && <small className="field-hint">Cada compra de la subcategoría se descuenta de este monto.</small>}
          <FieldError id={`${formId}-kind-error`}>{errors.kind}</FieldError>
        </div>
      )}
      <label className={`field ${errors.label ? "is-error" : ""}`}>
        <span>Nombre</span>
        <input
          autoFocus={!house}
          value={label}
          onChange={(event) => { setLabel(event.target.value); setErrors((current) => ({ ...current, label: undefined })); }}
          placeholder={type === "income" ? "Ej. Sueldo" : bolsa ? "Ej. Mercado" : "Ej. Alquiler"}
          aria-invalid={Boolean(errors.label)}
          aria-describedby={errors.label ? `${formId}-label-error` : undefined}
        />
        <FieldError id={`${formId}-label-error`}>{errors.label}</FieldError>
      </label>
      {!withoutAmount && <label className={`field ${errors.amount ? "is-error" : ""}`}>
        <span>Monto</span>
        <span className="input-affix">
          <b>{simboloDeMoneda(moneda)}</b>
          <input
            inputMode="decimal"
            value={amount}
            onChange={(event) => { setAmount(event.target.value); setErrors((current) => ({ ...current, amount: undefined })); }}
            placeholder="0.00"
            aria-label="Monto"
            aria-invalid={Boolean(errors.amount)}
            aria-describedby={errors.amount ? `${formId}-amount-error` : undefined}
          />
        </span>
        <FieldError id={`${formId}-amount-error`}>{errors.amount}</FieldError>
      </label>}
      {kindChosen && !bolsa && <label className="field">
        <span>Frecuencia</span>
        <Select value={cadence} onChange={(value) => setCadence(value as Cadence)} ariaLabel="Frecuencia" options={CADENCE_OPTIONS} />
      </label>}
      {cadence === "monthly" && !house && (
        <div className="field">
          <span id={`${formId}-when`}>Fecha</span>
          <div className="scope-chips rule-when" role="radiogroup" aria-labelledby={`${formId}-when`}>
            <button type="button" role="radio" aria-checked={conFecha} className={`scope-chip ${conFecha ? "is-on" : ""}`.trim()} onClick={() => setConFecha(true)}>Día fijo</button>
            <button type="button" role="radio" aria-checked={!conFecha} className={`scope-chip ${!conFecha ? "is-on" : ""}`.trim()} onClick={() => { setConFecha(false); setErrors((current) => ({ ...current, dueDay: undefined })); }}>
              {type === "income" ? "Durante el mes" : "Sin día fijo"}
            </button>
          </div>
          {!conFecha && type === "expense" && (
            <small className="field-hint">Se aparta al inicio del ciclo y se descuenta con los gastos de su categoría.</small>
          )}
        </div>
      )}
      {kindChosen && cadence === "monthly" && conFecha && type === "expense" && (
        <div className="field">
          <span id={`${formId}-varia`}>Tipo de monto</span>
          <div className="scope-chips rule-when" role="radiogroup" aria-labelledby={`${formId}-varia`}>
            <button type="button" role="radio" aria-checked={!varia} className={`scope-chip ${!varia ? "is-on" : ""}`.trim()} onClick={() => setVaria(false)}>Exacto</button>
            <button type="button" role="radio" aria-checked={varia} className={`scope-chip ${varia ? "is-on" : ""}`.trim()} onClick={() => setVaria(true)}>Estimado</button>
          </div>
        </div>
      )}
      {kindChosen && cadence === "monthly" && conFecha && (
        <label className={`field ${errors.dueDay ? "is-error" : ""}`}>
          <span>Día de pago</span>
          <input
            inputMode="numeric"
            value={dueDay}
            onChange={(event) => { setDueDay(event.target.value); setErrors((current) => ({ ...current, dueDay: undefined })); }}
            placeholder={type === "expense" ? "Sin definir" : "15"}
            aria-label="Día del mes en que se repite"
            aria-invalid={Boolean(errors.dueDay)}
            aria-describedby={errors.dueDay ? `${formId}-dueday-error` : undefined}
          />
          <FieldError id={`${formId}-dueday-error`}>{errors.dueDay}</FieldError>
        </label>
      )}
      <label className={`field ${errors.target ? "is-error" : ""}`.trim()}>
        <span>{type === "income" ? "Fuente" : "Subcategoría"}</span>
        <Select
          value={targetId}
          onChange={(value) => { setTargetId(value); setErrors((current) => ({ ...current, target: undefined })); }}
          placeholder={type === "income" ? "Elige una fuente" : "Elige una subcategoría"}
          invalid={Boolean(errors.target)}
          describedBy={errors.target ? `${formId}-target-error` : undefined}
          ariaLabel={type === "income" ? "Fuente del ingreso fijo" : "Subcategoría del gasto fijo"}
          options={targets.map((item) => ({ value: item.id, label: item.name, emoji: item.emoji }))}
        />
        {bolsa && house?.taken.has(targetId) && <small className="field-hint">{targets.find((item) => item.id === targetId)?.name} ya tiene una partida de {house.taken.get(targetId)}.</small>}
        <FieldError id={`${formId}-target-error`}>{errors.target}</FieldError>
      </label>
      {payOptions.length > 0 ? (
        <label className="field">
          <span>{type === "income" ? "Cuenta de destino" : "Pagado con"}</span>
          <Select
            value={pay}
            onChange={setPay}
            ariaLabel={type === "income" ? "Cuenta donde entra el ingreso fijo" : "Cuenta o tarjeta con que se paga el gasto fijo"}
            options={payOptions}
          />
          {payKind === "card" && <small className="field-hint">Con tarjeta, el monto se registra en la moneda del cobro ({moneda === "USD" ? "dólares" : moneda === "PEN" ? "soles" : moneda}) y se descuenta de tu cuenta al pagar el estado.</small>}
        </label>
      ) : (
        /* Sin cuentas, el selector abría una lista vacía y no decía por qué
           (Gonzalo: «no me dejaba escoger en Sale de»). */
        <div className="field">
          <span>{type === "income" ? "Cuenta de destino" : "Sale de"}</span>
          <p className="field-hint rule-no-account">Este perfil no tiene cuentas. La cuenta se puede elegir después.</p>
          <button type="button" className="button-secondary" onClick={() => { window.location.hash = "cuentas/resumen"; }}>Crear una cuenta</button>
        </div>
      )}
      <div className={`field ${errors.startDate ? "is-error" : ""}`.trim()}>
        <span>{cadence === "monthly" ? "Desde" : "Primera fecha"}</span>
        <DateField value={startDate} onChange={(value) => { setStartDate(value); setErrors((current) => ({ ...current, startDate: undefined, endDate: undefined })); }} ariaLabel="Fecha de inicio" />
        <FieldError id={`${formId}-start-error`}>{errors.startDate}</FieldError>
      </div>
      <div className="field">
        <span id={`${formId}-termina`}>Duración</span>
        <div className="scope-chips rule-when" role="radiogroup" aria-labelledby={`${formId}-termina`}>
          <button type="button" role="radio" aria-checked={!termina} className={`scope-chip ${!termina ? "is-on" : ""}`.trim()} onClick={() => { setTermina(false); setErrors((current) => ({ ...current, endDate: undefined })); }}>Indefinida</button>
          <button type="button" role="radio" aria-checked={termina} className={`scope-chip ${termina ? "is-on" : ""}`.trim()} onClick={() => setTermina(true)}>Con fecha de fin</button>
        </div>
      </div>
      {termina && (
        <div className={`field ${errors.endDate ? "is-error" : ""}`.trim()}>
          <span>Hasta</span>
          <DateField value={endDate} onChange={(value) => { setEndDate(value); setErrors((current) => ({ ...current, endDate: undefined })); }} ariaLabel="Fecha de fin" invalid={Boolean(errors.endDate)} describedBy={errors.endDate ? `${formId}-end-error` : undefined} />
          <FieldError id={`${formId}-end-error`}>{errors.endDate}</FieldError>
        </div>
      )}
      {kindChosen && !bolsa && preview.next.length > 0 && (
        <p className="field-hint rule-preview">
          {preview.next.length === 1 ? "Próxima fecha: " : "Próximas fechas: "}{preview.next.map((date) => dayMonthMaybeYear(date, todayISO())).join(", ").replace(/([^.])$/, "$1.")}
          {preview.left != null && ` ${preview.left === 1 ? "1 fecha pendiente" : `${preview.left} fechas pendientes`}${typedMinor && typedMinor > 0 ? `, ${formatMoney(typedMinor * preview.left, moneda)} en total` : ""}.`}
        </p>
      )}
      {termina && endDate && preview.left === 0 && <p className="field-hint rule-preview">No hay fechas pendientes antes de ese día.</p>}
      <HojaPie><button className="button-primary" type="submit">{rule ? "Guardar" : type === "income" ? "Crear ingreso fijo" : bolsa || !kindChosen ? "Crear partida" : "Crear gasto fijo"}</button></HojaPie>
    </form>
  );
}
