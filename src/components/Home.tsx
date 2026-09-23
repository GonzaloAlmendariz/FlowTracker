/* Inicio (identidad 4.1.0, contrato §V3.17.6).
 *
 * Responde, en el orden que Gonzalo pidió el 2026-09-22:
 *   1. cuánto se está gastando —o ganando, según la lente— por categoría;
 *   2. qué le toca pagar pronto;
 *   3. cuánto debe;
 * y deja al final los últimos movimientos. Sin cifra de «te quedan»: él la
 * descartó porque no responde a su realidad.
 *
 * Todo lo que hay aquí se toca: el bloque del ciclo y cada categoría abren su
 * detalle; un pago lleva a su sección; la deuda, a Deudas. */

import { useMemo, useState } from "react";
import { categoryReading, debtReading, upcomingPayments, type CategoryReading, type ReadingScope, type UpcomingPayment } from "../data/readings";
import { liquidBalancesByCurrency } from "../data/selectors";
import { CardCarousel } from "./CardCarousel";
import { factOr, formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { financialMonthRange, todayISO } from "../data/dates";
import type { ProfileDocument } from "../data/model";
import type { DisplayCategory, DisplayTx } from "../state/display";
import type { RouteId } from "../navigation";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { TransactionList } from "./TransactionList";
import { Block, CategoryRow, DebtBand, DetailSheet, PaymentRow, type FigureReference } from "./TaskPrimitives";
import { IconOpen } from "../visual-kit/icons";

export type HomeLens = "gasto" | "ingreso";

interface HomeProps {
  lens: HomeLens;
  doc: ProfileDocument;
  monthKey: string;
  /** Los movimientos del ciclo elegido, ya en forma de fila. */
  transactions: DisplayTx[];
  categories: DisplayCategory[];
  onNavigate: (route: RouteId, tab?: string) => void;
  onEdit: (tx: DisplayTx) => void;
  onDelete: (id: string) => boolean;
  onAdd: (type: "income" | "expense") => void;
}

const BASE = "PEN";

/* La referencia del ciclo: contra lo que llevabas el ciclo pasado A ESTA
 * ALTURA. En el gasto, subir es malo; en el ingreso, bueno. */
export const cycleReference = (reading: CategoryReading): FigureReference => {
  if (!reading.comparable) return { missing: "sin ciclo anterior con qué comparar" };
  const when = `al ${dayMonthLabel(reading.previousWindow.endDate)}`;
  const now = reading.totalMinor;
  const before = reading.previousToDateMinor;
  const gasto = reading.kind === "expense";
  if (before === 0) {
    return now === 0
      ? { direction: "flat", tone: "neutral", text: `igual que ${when}` }
      : { direction: "up", tone: gasto ? "bad" : "good", text: `${gasto ? "no habías gastado nada" : "no había entrado nada"} ${when}` };
  }
  const delta = now - before;
  const pct = Math.round((Math.abs(delta) / before) * 100);
  if (pct === 0) return { direction: "flat", tone: "neutral", text: `igual que ${when}` };
  const up = delta > 0;
  return {
    direction: up ? "up" : "down",
    tone: up === gasto ? "bad" : "good",
    text: `${pct}% ${up ? "más" : "menos"} que ${when} (${formatMoney(before, reading.currency)})`
  };
};

export function Home({ lens, doc, monthKey, transactions, categories, onNavigate, onEdit, onDelete, onAdd }: HomeProps) {
  const today = todayISO();
  const kind = lens === "ingreso" ? "income" : "expense";
  /* El visor de tarjetas filtra todo lo de abajo (Gonzalo, 2026-09-22): al
     frente «Todas», o una tarjeta, o una cuenta. */
  const [rawScopeKey, setScopeKey] = useState("all");
  // Una tarjeta nunca filtra la lente Ingreso, ni por el instante que tarda el
  // visor en volver a «Todas» tras cambiar de lente.
  const scopeKey = kind === "income" && rawScopeKey.startsWith("card:") ? "all" : rawScopeKey;
  const scope: ReadingScope | undefined = scopeKey.startsWith("card:") ? { cardId: scopeKey.slice(5) }
    : scopeKey.startsWith("account:") ? { accountId: scopeKey.slice(8) } : undefined;
  const scopeName = scope ? ("cardId" in scope ? doc.creditCards.find((c) => c.id === scope.cardId)?.name : doc.accounts.find((a) => a.id === scope.accountId)?.name) : undefined;
  const reading = useMemo(() => categoryReading(doc, monthKey, kind, BASE, today, scope), [doc, monthKey, kind, today, scopeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const allPayments = useMemo(() => upcomingPayments(doc, today, 30), [doc, today]);
  const payments = !scope ? allPayments : allPayments.filter((p) => "cardId" in scope
    ? p.kind === "tarjeta" && p.sourceId === scope.cardId
    : p.kind === "recurrente" && doc.recurringRules.find((r) => r.id === p.sourceId)?.accountId === scope.accountId);
  const debtAll = useMemo(() => debtReading(doc, today), [doc, today]);
  const debt = scope && "cardId" in scope ? debtReading(doc, today, scope.cardId) : scope ? { byCurrency: [], cards: 0, loans: 0 } : debtAll;
  const liquid = liquidBalancesByCurrency(doc)[BASE] ?? 0;
  const owed = debtAll.byCurrency.find((d) => d.currency === BASE)?.totalMinor ?? 0;
  const inScope = (tx: DisplayTx) => !scope ? true : "cardId" in scope
    ? tx.paymentMethod === "credit" && tx.cardId === scope.cardId
    : tx.accountId === scope.accountId && tx.paymentMethod !== "credit";
  const scoped = transactions.filter(inScope);
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const [cycleOpen, setCycleOpen] = useState(false);
  const [paymentsOpen, setPaymentsOpen] = useState(false);

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const nameOf = (id: string) => byId.get(id)?.name ?? (kind === "income" ? "Sin fuente" : "Sin categoría");
  const glyphOf = (id: string) => {
    const category = byId.get(id);
    if (category?.emoji) return category.emoji;
    const Icon = category?.icon;
    return Icon ? <Icon size={16} style={{ color: category?.color }} /> : "•";
  };
  const previousLabel = `al ${dayMonthLabel(reading.previousWindow.endDate)}`;
  const scale = Math.max(1, ...reading.rows.filter((r) => r.amountMinor !== 0 || r.pendingMinor !== 0).map((r) => Math.max(r.amountMinor, r.budgetMinor ?? 0, r.amountMinor + r.pendingMinor)));
  const cycle = financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1);
  const recent = scoped.slice(0, 5);
  const categoryTx = openCategory ? scoped.filter((tx) => tx.categoryId === openCategory && (kind === "income" ? tx.type === "income" : tx.type !== "income")) : [];
  const openRow = openCategory ? reading.rows.find((r) => r.id === openCategory) : undefined;
  const title = `${kind === "income" ? "Ingreso del ciclo" : "Gasto del ciclo"}${scopeName ? ` · ${scopeName}` : ""}`;

  const onPayment = (payment: UpcomingPayment) => {
    if (payment.kind === "tarjeta") onNavigate("tarjetas", "tarjetas");
    else if (payment.kind === "prestamo") onNavigate("tarjetas", "prestamos");
    else onNavigate("plan", "recurrentes");
  };

  /* En Inicio sólo lo que se movió o está por moverse: una categoría con
     presupuesto y sin gasto es una fila de ceros que no afirma nada (§V3.16);
     su sitio es Plan › Presupuesto, donde el presupuesto es la pregunta. */
  const activeRows = reading.rows.filter((r) => r.amountMinor !== 0 || r.pendingMinor !== 0);
  const categoryList = (rows = activeRows) => (
    <ul className="task-row-list">
      {rows.map((row) => (
        <CategoryRow key={row.id} row={row} name={nameOf(row.id)} glyph={glyphOf(row.id)} currency={BASE} scaleMinor={scale}
          comparable={reading.comparable} previousLabel={previousLabel} onOpen={() => setOpenCategory(row.id)} />
      ))}
    </ul>
  );

  return (
    <div className="domain-view home-task" id="home-panel" role="tabpanel" aria-label={`Inicio · ${lens === "ingreso" ? "Ingreso" : "Gasto"}`}>
      <div className="home-task-grid">
        <div className="home-task-viewer">
          {/* Con la lente Ingreso el visor muestra sólo cuentas: una tarjeta de
              crédito no recibe ingresos, y filtrar por ella contestaba una
              pregunta que no existe (Gonzalo, 2026-09-22). La `key` por lente
              vuelve a «Todas» al cambiarla, para que nunca quede al frente
              algo que la otra lente no tiene. */}
          <CardCarousel key={kind} doc={doc} onAdd={onAdd} bare onActiveChange={setScopeKey} only={kind === "income" ? "accounts" : undefined}
            allItem={{ title: "Cuentas y tarjetas", sub: "Todas", metrics: [{ label: "Tienes", value: formatMoney(liquid, BASE) }, { label: "Debes", value: formatMoney(owed, BASE) }] }} />
        </div>
        <div className="home-task-main">
          <Block label={title} value={String(factOr(reading.totalMinor !== 0, formatMoney(reading.totalMinor, BASE)))} reference={reading.totalMinor !== 0 || reading.comparable ? cycleReference(reading) : { missing: kind === "income" ? "aún no entra nada en este ciclo" : "aún no hay gasto en este ciclo" }} onOpen={() => setCycleOpen(true)}>
            {reading.pendingMinor > 0 && <span className="ref-line tone-neutral">{formatMoney(reading.pendingMinor, BASE)} {kind === "income" ? "por entrar" : "por pagar"} de lo que se repite</span>}
          </Block>
          <DomainPanel className="home-task-categories">
            <PanelHeading title={kind === "income" ? "Por fuente" : "Por categoría"}>
              <button type="button" className="panel-link" onClick={() => onNavigate("plan", "presupuesto")}>{kind === "income" ? "Fuentes" : "Presupuesto"} <IconOpen size={14} aria-hidden="true" /></button>
            </PanelHeading>
            <div className="panel-body">
              {activeRows.length ? categoryList() : (
                <div className="home-task-empty">
                  <p>{kind === "income" ? "Aún no entra nada en este ciclo." : "Aún no hay gasto en este ciclo."}</p>
                  <button type="button" className="button-secondary" onClick={() => onAdd(kind)}>{kind === "income" ? "Registrar un ingreso" : "Registrar un gasto"}</button>
                </div>
              )}
            </div>
          </DomainPanel>
        </div>

        <div className="home-task-side">
          <DomainPanel className="home-task-payments">
            <PanelHeading title="Próximos pagos">
              {payments.length > 4 && <button type="button" className="panel-link" onClick={() => setPaymentsOpen(true)}>Ver los {payments.length} <IconOpen size={14} aria-hidden="true" /></button>}
            </PanelHeading>
            <div className="panel-body">
              {payments.length
                ? <ul className="task-row-list">{payments.slice(0, 4).map((p) => <PaymentRow key={p.id} payment={p} onOpen={() => onPayment(p)} />)}</ul>
                : <p className="home-task-note">Nada con fecha en los próximos 30 días.</p>}
            </div>
          </DomainPanel>
          {debt.byCurrency.length > 0
            ? debt.byCurrency.map((d) => <DebtBand key={d.currency} debt={d} onOpen={() => onNavigate("tarjetas", "tarjetas")} />)
            : !scope || "cardId" in scope ? <DomainPanel className="home-task-nodebt"><div className="panel-body"><p className="home-task-note">{scope ? "Esta tarjeta no tiene deuda." : "No tienes deudas registradas."}</p></div></DomainPanel> : null}
        </div>

        <DomainPanel className="home-task-recent">
          <PanelHeading title="Últimos movimientos">
            <button type="button" className="panel-link" onClick={() => onNavigate("movimientos", "todos")}>Ver todos <IconOpen size={14} aria-hidden="true" /></button>
          </PanelHeading>
          <div className="panel-body">
            <TransactionList transactions={recent} categories={categories} emptyAction={() => onAdd("expense")} emptyActionLabel="Registrar un gasto"
              emptyLabel="Aún no hay movimientos en este ciclo" emptyDetail="Lo que registres aparece aquí, y se puede corregir tocándolo." onEdit={onEdit} onDelete={onDelete} showDate />
          </div>
        </DomainPanel>

        <button type="button" className="home-task-analysis" onClick={() => onNavigate("analisis")}>
          <span><strong>Lecturas detalladas</strong><small>Tendencias, flujo de caja y reportes, mientras pasan a cada sección</small></span>
          <IconOpen size={16} aria-hidden="true" />
        </button>
      </div>

      <DetailSheet open={cycleOpen} title={title} onClose={() => setCycleOpen(false)}>
        <p className="detail-conclusion">{cycleConclusion(reading)}</p>
        {activeRows.length ? categoryList() : <p className="home-task-note">Todavía no hay nada que desglosar.</p>}
      </DetailSheet>

      <DetailSheet open={Boolean(openCategory)} title={openCategory ? nameOf(openCategory) : ""} onClose={() => setOpenCategory(null)}
        action={kind === "expense" ? <button type="button" className="panel-link" onClick={() => { setOpenCategory(null); onNavigate("plan", "presupuesto"); }}>Presupuesto</button> : undefined}>
        {openRow && <p className="detail-conclusion">{rowConclusion(openRow, reading, nameOf(openRow.id))}</p>}
        {openRow && categoryList([openRow])}
        <TransactionList transactions={categoryTx} categories={categories} emptyLabel="Sin movimientos en este ciclo"
          emptyDetail={`Lo registrado en ${nameOf(openCategory ?? "")} entre el ${dayMonthLabel(cycle.startDate)} y el ${dayMonthLabel(cycle.endDate)} aparece aquí.`} onEdit={onEdit} onDelete={onDelete} showDate />
      </DetailSheet>

      <DetailSheet open={paymentsOpen} title="Próximos pagos" onClose={() => setPaymentsOpen(false)}>
        <p className="detail-conclusion">{paymentsConclusion(payments)}</p>
        <ul className="task-row-list">{payments.map((p) => <PaymentRow key={p.id} payment={p} onOpen={() => { setPaymentsOpen(false); onPayment(p); }} />)}</ul>
      </DetailSheet>
    </div>
  );
}

/* Las frases de conclusión van ARRIBA de lo que las sostiene (brief, Apple HIG
 * Charts): quien abre el detalle lee primero la respuesta. */
const cycleConclusion = (reading: CategoryReading): string => {
  const top = reading.rows.find((r) => r.amountMinor > 0);
  const total = formatMoney(reading.totalMinor, reading.currency);
  if (reading.totalMinor === 0) return reading.kind === "income" ? "Aún no entra nada en este ciclo." : "Aún no hay gasto en este ciclo.";
  const share = top && reading.totalMinor > 0 ? Math.round((top.amountMinor / reading.totalMinor) * 100) : 0;
  return reading.kind === "income"
    ? `Entraron ${total} en este ciclo${top ? `; el ${share}% vino de una sola fuente` : ""}.`
    : `Gastaste ${total} en este ciclo${top ? `; la categoría mayor se lleva el ${share}%` : ""}.`;
};

const rowConclusion = (row: CategoryReading["rows"][number], reading: CategoryReading, name: string): string => {
  const amount = formatMoney(row.amountMinor, reading.currency);
  if (row.budgetMinor) {
    const left = row.budgetMinor - row.amountMinor;
    return left >= 0
      ? `${name}: ${amount} de ${formatMoney(row.budgetMinor, reading.currency)}; quedan ${formatMoney(left, reading.currency)}.`
      : `${name}: ${amount}, ${formatMoney(-left, reading.currency)} por encima del presupuesto.`;
  }
  return reading.kind === "income" ? `${name}: entraron ${amount} en este ciclo.` : `${name}: ${amount} en este ciclo, sin presupuesto.`;
};

const paymentsConclusion = (payments: UpcomingPayment[]): string => {
  if (!payments.length) return "Nada con fecha en los próximos 30 días.";
  const late = payments.filter((p) => p.overdue || p.daysAway < 0).length;
  const byCurrency = new Map<string, number>();
  for (const p of payments) byCurrency.set(p.currency, (byCurrency.get(p.currency) ?? 0) + p.amountMinor);
  const totals = [...byCurrency.entries()].map(([c, m]) => formatMoney(m, c)).join(" y ");
  return `${payments.length} ${payments.length === 1 ? "pago" : "pagos"} en 30 días por ${totals}${late ? `; ${late} ya ${late === 1 ? "venció" : "vencieron"}` : ""}.`;
};

