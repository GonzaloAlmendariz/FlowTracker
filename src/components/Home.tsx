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

import { useMemo, useState, type CSSProperties } from "react";
import { categoryReading, debtReading, juntarMonedasDeTarjeta, notInPending, PAYMENT_DAYS, paymentsAhead, type CategoryReading, type ReadingScope, type UpcomingPayment } from "../data/readings";
import { pedirFicha } from "../state/fichaPedida";
import { ScopeChips, paymentBadge, scopeOptions } from "./HomeSummary";
import { factOr, formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { addDays, financialMonthRange, todayISO } from "../data/dates";
import { salaryRulesOf } from "../data/outlook";
import { upcomingDues, type KnownCashEvent } from "../data/selectors";
import type { ProfileDocument } from "../data/model";
import { countsInCategory, HOUSE_SPEND_COLOR, type DisplayCategory, type DisplayTx } from "../state/display";
import type { RouteId } from "../navigation";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { TransactionList } from "./TransactionList";
import { recentMovements } from "./CashNow";
import type { MovementsFilter } from "./Movements";
import { HOUSE_SPEND_CATEGORY_ID, householdAsSpending } from "../data/houseSpending";
import { Block, CategoryRow, DebtBands, DetailSheet, PaymentRow, type FigureReference } from "./TaskPrimitives";
import { IconOpen } from "../visual-kit/icons";
import { categoryColor } from "../visual-kit/categoryVisual";
import { HOUSE_GROUP_ID, UNGROUPED_ID, groupAmount, groupPlan } from "../data/groupPlan";
import { Glifo } from "./Glifo";
import { MarcaCategoria } from "./MarcaCategoria";
import { Medidor } from "./Medidor";
import { Vacio } from "./Vacio";

export type HomeLens = "gasto" | "ingreso";

interface HomeProps {
  lens: HomeLens;
  doc: ProfileDocument;
  /** El libro con que se lee el GASTO: en soles con los dólares sumados
   *  cuando la lectura combinada está activa. Deudas y pagos siguen en `doc`. */
  spendDoc?: ProfileDocument;
  monthKey: string;
  /** Los movimientos del ciclo elegido, ya en forma de fila. */
  transactions: DisplayTx[];
  categories: DisplayCategory[];
  onNavigate: (route: RouteId, tab?: string) => void;
  onEdit: (tx: DisplayTx) => void;
  onDelete: (id: string) => boolean;
  onAdd: (type: "income" | "expense") => void;
  /** Abre Movimientos ya filtrado por lo que se está mirando. Sin ella, el enlace lleva a la lista entera. */
  onSeeMovements?: (filter: MovementsFilter) => void;
  /** Inicio de una sola página (2026-12-12): el filtro lo pone la cabecera de
   *  Inicio y aquí no se dibujan las fichas. */
  scopeKey?: string;
  /** El libro de la casa: allí lo de la casa ya es el gasto, no hay nada que traducir. */
  shared?: boolean;
  /** Los aportes a la casa del perfil personal, que viven en otro libro. */
  houseEvents?: readonly KnownCashEvent[];
  /** Con «Todas», Inicio ya muestra los últimos movimientos arriba (2026-12-13). */
  hideRecent?: boolean;
  /** Sólo esa parte, dentro de la hoja que abre su fila del «Resumen» de Inicio. */
  parte?: ParteDelTablero;
}

export type ParteDelTablero = "gasto" | "pagos" | "deuda";

const BASE = "PEN";

/* La referencia del ciclo: contra lo que llevabas el ciclo pasado A ESTA
 * ALTURA. En el ingreso, subir es bueno. En el gasto es un hecho y no una falla:
 * gastar más un día no es malo en sí (Gonzalo, 2026-12-24). */
export const cycleReference = (reading: CategoryReading): FigureReference => {
  if (!reading.comparable) return { missing: "sin ciclo anterior con qué comparar" };
  const when = `al ${dayMonthLabel(reading.previousWindow.endDate)}`;
  const now = reading.totalMinor - reading.aheadMinor;
  const before = reading.previousToDateMinor;
  const gasto = reading.kind === "expense";
  if (before === 0) {
    return now === 0
      ? { direction: "flat", tone: "neutral", text: `igual que ${when}` }
      : { direction: "up", tone: gasto ? "neutral" : "good", text: `${gasto ? "sin gastos" : "sin ingresos"} ${when}` };
  }
  const delta = now - before;
  const pct = Math.round((Math.abs(delta) / before) * 100);
  if (pct === 0) return { direction: "flat", tone: "neutral", text: `igual que ${when}` };
  const up = delta > 0;
  return {
    direction: up ? "up" : "down",
    tone: up ? (gasto ? "neutral" : "good") : gasto ? "good" : "bad",
    text: `${pct}% ${up ? "más" : "menos"} que ${when} (${formatMoney(before, reading.currency)})`
  };
};

export function Home({ lens, doc, spendDoc = doc, monthKey, transactions, categories, onNavigate, onEdit, onDelete, onAdd, onSeeMovements, scopeKey: controlledScope, hideRecent = false, shared = false, parte, houseEvents }: HomeProps) {
  const today = todayISO();
  const kind = lens === "ingreso" ? "income" : "expense";
  /* El visor de tarjetas filtra todo lo de abajo (Gonzalo, 2026-09-22): al
     frente «Todas», o una tarjeta, o una cuenta. */
  const [ownScopeKey, setScopeKey] = useState("all");
  const rawScopeKey = controlledScope ?? ownScopeKey;
  // Una tarjeta nunca filtra la lente Ingreso, ni por el instante que tarda el
  // visor en volver a «Todas» tras cambiar de lente.
  const scopeKey = kind === "income" && rawScopeKey.startsWith("card:") ? "all" : rawScopeKey;
  const scope: ReadingScope | undefined = scopeKey.startsWith("card:") ? { cardId: scopeKey.slice(5) }
    : scopeKey.startsWith("account:") ? { accountId: scopeKey.slice(8) } : undefined;
  const scopeName = scope ? ("cardId" in scope ? doc.creditCards.find((c) => c.id === scope.cardId)?.name : doc.accounts.find((a) => a.id === scope.accountId)?.name) : undefined;
  /* Lo que pones para la casa es gasto tuyo, lo pagues como lo pagues (Gonzalo,
     2026-09-26; data/houseSpending). Movimientos, el calendario y Análisis ya
     lo contaban; Inicio no, y su «Gasto del ciclo mensual» era el único que
     daba otra cifra. */
  const readDoc = useMemo(() => (shared ? spendDoc : householdAsSpending(spendDoc)), [spendDoc, shared]);
  const reading = useMemo(() => categoryReading(readDoc, monthKey, kind, BASE, today, scope), [readDoc, monthKey, kind, today, scopeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const houseMinor = kind === "expense" ? reading.rows.find((row) => row.id === HOUSE_SPEND_CATEGORY_ID)?.amountMinor ?? 0 : 0;
  const ownMinor = reading.totalMinor - houseMinor;
  const paymentsUntil = dayMonthLabel(addDays(today, PAYMENT_DAYS));
  const allPayments = useMemo(() => paymentsAhead(doc, today, houseEvents), [doc, today, houseEvents]);
  const payments = !scope ? allPayments : allPayments.filter((p) => "cardId" in scope
    ? p.kind === "tarjeta" && p.sourceId === scope.cardId
    : p.kind === "recurrente" && doc.recurringRules.find((r) => r.id === p.sourceId)?.accountId === scope.accountId);
  /* Sin filtro, lo vencido ya está arriba en «Por resolver» (tarjetas sin
     pagar, fijos por confirmar): aquí sólo lo que viene. Repetirlo hacía leer
     la misma deuda dos veces en la misma pantalla. */
  /* Con «Todas», lo vencido vive en Por resolver: ni las filas ni la frase
     de la hoja lo cuentan. La frase suma antes de juntar monedas, para que
     cada moneda dé su total. */
  const pagosVisibles = useMemo(() => (scope ? payments : payments.filter(notInPending)), [payments, scope]);
  const filasDePago = useMemo(() => juntarMonedasDeTarjeta(pagosVisibles), [pagosVisibles]);
  /* Con el sueldo dentro del plazo, la hoja separa lo que se paga antes de recibirlo. */
  const payday = useMemo(() => {
    const rule = salaryRulesOf(doc, BASE, today)[0];
    const due = rule && upcomingDues(doc, today, PAYMENT_DAYS, 3, "income").find((entry) => entry.ruleId === rule.id);
    return due && due.dueOn > today ? due.dueOn : undefined;
  }, [doc, today]);
  const gruposDePago = payday
    ? [{ title: "Antes del sueldo", rows: filasDePago.filter((p) => p.date < payday) }, { title: "Después del sueldo", rows: filasDePago.filter((p) => p.date >= payday) }].filter((group) => group.rows.length > 0)
    : [{ title: "", rows: filasDePago }];
  const listaDePagos = (rows: UpcomingPayment[], open: (payment: UpcomingPayment) => void) =>
    <ul className="task-row-list">{rows.map((p) => <PaymentRow key={p.id} payment={p} badge={paymentBadge(doc, p)} onOpen={() => open(p)} />)}</ul>;
  const pagosAgrupados = (open: (payment: UpcomingPayment) => void) => gruposDePago.map((group) => (
    <section key={group.title} className="payment-group">
      {group.title && <header><h3>{group.title}</h3>{group.rows.length > 1 && sumaPorMoneda(group.rows).length > 0 && <b>{sumaPorMoneda(group.rows).join(" y ")}{group.rows.some((row) => row.open) ? " y otro por definir" : ""}</b>}</header>}
      {listaDePagos(group.rows, open)}
    </section>
  ));
  const debtAll = useMemo(() => debtReading(doc, today), [doc, today]);
  const debt = scope && "cardId" in scope ? debtReading(doc, today, scope.cardId) : scope ? { byCurrency: [], cards: 0, loans: 0, juntas: 0 } : debtAll;
  const inScope = (tx: DisplayTx) => !scope ? true : "cardId" in scope
    ? tx.paymentMethod === "credit" && tx.cardId === scope.cardId
    : tx.accountId === scope.accountId && tx.paymentMethod !== "credit";
  const scoped = transactions.filter(inScope);
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const [cycleOpen, setCycleOpen] = useState(false);
  const [paymentsOpen, setPaymentsOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  // También las retiradas y «Para la casa», que la lista de vigentes no trae.
  const storedById = useMemo(() => new Map<string, { name: string; emoji?: string }>([...readDoc.incomeSources, ...readDoc.categories].map((c) => [c.id, c])), [readDoc]);
  const nameOf = (id: string) => byId.get(id)?.name ?? storedById.get(id)?.name ?? (kind === "income" ? "Sin fuente" : "Sin categoría");
  const glyphOf = (id: string) => {
    const category = byId.get(id);
    if (category?.emoji) return <Glifo emoji={category.emoji} />;
    if (!category && storedById.get(id)?.emoji) return <Glifo emoji={storedById.get(id)!.emoji} />;
    const Icon = category?.icon;
    return Icon ? <Icon size={16} style={{ color: category?.color }} /> : "•";
  };
  const previousLabel = `al ${dayMonthLabel(reading.previousWindow.endDate)}`;
  const scale = Math.max(1, ...reading.rows.filter((r) => r.amountMinor !== 0 || r.pendingMinor !== 0).map((r) => Math.max(r.amountMinor, r.budgetMinor ?? 0, r.amountMinor + r.pendingMinor)));
  const cycle = financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1);
  // «Últimos» son los que ya pasaron: lo fechado para el 28 no es un último movimiento.
  const recent = recentMovements(scoped, "todos", today);
  const categoryTx = openCategory ? scoped.filter((tx) => countsInCategory(tx, openCategory, kind, shared)) : [];
  const openRow = openCategory ? reading.rows.find((r) => r.id === openCategory) : undefined;
  const title = `${kind === "income" ? "Ingreso del ciclo mensual" : "Gasto del ciclo mensual"}${scopeName ? ` · ${scopeName}` : ""}`;

  const onPayment = (payment: UpcomingPayment) => {
    if (payment.kind === "tarjeta") onNavigate("tarjetas", "tarjetas");
    else if (payment.kind === "prestamo") onNavigate("tarjetas", "prestamos");
    else if (payment.kind === "casa") onNavigate("plan", "proximos");
    else if (payment.kind === "junta") { onNavigate("plan", "metas"); pedirFicha(payment.sourceId); }
    else onNavigate("plan", "fijos");
  };

  /* En Inicio sólo lo que se movió o está por moverse: una categoría con
     presupuesto y sin gasto es una fila de ceros que no afirma nada (§V3.16);
     su sitio es Plan › Presupuesto, donde el presupuesto es la pregunta. */
  const activeRows = reading.rows.filter((r) => r.amountMinor !== 0 || r.pendingMinor !== 0);
  /* Gasto por GRUPO (maqueta v2, 2026-09-26): el mismo mapa que Plan. Cada
     grupo dice lo gastado contra lo asignado en Plan; tocarlo abre sus
     categorías. Casa va al final y no tiene asignado: es tu parte. */
  const assignedById = useMemo(() => new Map(groupPlan(spendDoc, monthKey, BASE, today).map((group) => [group.id, groupAmount(group)])), [spendDoc, monthKey, today]);
  // Un grupo retirado no tiene fila propia: su gasto va a «Sin grupo», o la lista no sumaba la cifra de arriba.
  const groupOf = (categoryId: string) => {
    const groupId = readDoc.categories.find((category) => category.id === categoryId)?.groupId;
    return groupId && readDoc.categoryGroups.some((group) => group.id === groupId && group.deletedAt == null && !group.archived) ? groupId : UNGROUPED_ID;
  };
  const groupRows = kind === "income" ? [] : [
    ...readDoc.categoryGroups.filter((group) => group.deletedAt == null && !group.archived)
      .sort((a, b) => Number(a.id === HOUSE_GROUP_ID) - Number(b.id === HOUSE_GROUP_ID) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map((group) => ({ id: group.id, name: group.name, emoji: group.emoji, colorRole: group.colorRole })),
    { id: UNGROUPED_ID, name: "Sin categoría", emoji: "•", colorRole: "other" }
  ].map((group) => {
    const rows = activeRows.filter((row) => groupOf(row.id) === group.id);
    return { ...group, rows, spentMinor: rows.reduce((total, row) => total + row.amountMinor, 0), assignedMinor: scope ? 0 : assignedById.get(group.id) ?? 0 };
  }).filter((group) => group.rows.length > 0 || group.assignedMinor > 0);
  const assignedTotal = [...assignedById.values()].reduce((total, value) => total + value, 0);
  const openGroupRow = groupRows.find((group) => group.id === openGroup);
  const groupScale = Math.max(1, ...groupRows.map((group) => group.spentMinor));
  const groupList = (
    <ul className="house-list plan-groups home-groups">
      {groupRows.map((group) => {
        const color = group.id === HOUSE_GROUP_ID && !shared ? HOUSE_SPEND_COLOR : categoryColor(group);
        const over = group.assignedMinor > 0 && group.spentMinor > group.assignedMinor;
        const names = group.rows.slice(0, 3).map((row) => nameOf(row.id)).join(" · ");
        return (
          <li key={group.id}>
            <button type="button" className="plan-group-row" onClick={() => setOpenGroup(group.id)} aria-haspopup="dialog">
              <span className="house-glyph" style={{ "--tono": color } as CSSProperties} aria-hidden="true"><MarcaCategoria color={color} /></span>
              <span className="plan-group-name"><b>{group.name}</b><small>{names || "Sin gastos aún"}</small></span>
              <span className="plan-group-figure">
                <strong className={over ? "is-over" : undefined}>{group.spentMinor < 0 ? "−" : ""}{formatMoney(Math.abs(group.spentMinor), BASE)}</strong>
                <small>{group.assignedMinor > 0 ? `de ${Math.round(group.assignedMinor / 100).toLocaleString("es-PE")}` : group.id === HOUSE_GROUP_ID ? "tu parte" : "sin asignar"}</small>
              </span>
              <Medidor className="plan-group-bar" spent={group.spentMinor} total={group.assignedMinor > 0 ? group.assignedMinor : groupScale} color={color} />
              <span className="plan-group-chev" aria-hidden="true"><IconOpen size={14} /></span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  const categoryList = (rows = activeRows) => (
    <ul className="task-row-list">
      {rows.map((row) => (
        <CategoryRow key={row.id} row={row} name={nameOf(row.id)} glyph={glyphOf(row.id)} color={byId.get(row.id)?.color} currency={BASE} scaleMinor={scale}
          comparable={reading.comparable} previousLabel={previousLabel} kind={kind} onOpen={() => { setOpenGroup(null); setOpenCategory(row.id); }} />
      ))}
    </ul>
  );

  return (
    <div className={`domain-view home-task ${controlledScope != null ? "is-embedded" : ""}`.trim()} id={controlledScope != null ? undefined : "home-panel"} role={controlledScope != null ? undefined : "tabpanel"} aria-label={controlledScope != null ? undefined : `Inicio, ${lens === "ingreso" ? "Ingreso" : "Gasto"}`}>
      <div className="home-task-grid">
        {controlledScope == null && <div className="home-task-viewer">
          {/* En Gasto e Ingreso el filtro es una fila de fichas; el visor vive en
              Resumen. Con Ingreso sólo cuentas: una tarjeta de crédito no
              recibe ingresos. */}
          <ScopeChips options={scopeOptions(doc, kind === "income")} value={scopeKey} onChange={setScopeKey} />
        </div>}
        {(!parte || parte === "gasto") && <div className="home-task-main">
          <Block label={title} value={String(factOr(reading.totalMinor !== 0, formatMoney(reading.totalMinor, BASE)))} reference={reading.totalMinor !== 0 || reading.comparable ? cycleReference(reading) : { missing: kind === "income" ? "sin ingresos en este ciclo" : "sin gastos en este ciclo" }} onOpen={() => setCycleOpen(true)}>
            {/* Cuánto fue tuyo y cuánto de la casa: dos tramos de la misma cifra. */}
            {houseMinor > 0 && ownMinor >= 0 && (
              <span className="cycle-share" aria-hidden="true">
                {ownMinor > 0 && <i style={{ flexGrow: ownMinor, background: "var(--color-data-food)" }} />}
                <i style={{ flexGrow: houseMinor, background: HOUSE_SPEND_COLOR }} />
              </span>
            )}
            <span className="cycle-facts">
              {houseMinor > 0 && <span className="cycle-fact"><i style={{ background: "var(--color-data-food)" }} aria-hidden="true" /><span>Gasto personal</span> <b>{formatMoney(ownMinor, BASE)}</b></span>}
              {houseMinor > 0 && <span className="cycle-fact"><i style={{ background: HOUSE_SPEND_COLOR }} aria-hidden="true" /><span>Para la casa</span> <b>{formatMoney(houseMinor, BASE)}</b></span>}
              {reading.pendingMinor > 0 && <span className="cycle-fact is-plain"><span>{kind === "income" ? "Ingresos" : "Pagos"} fijos pendientes</span> <b>{formatMoney(reading.pendingMinor, BASE)}</b></span>}
              {kind === "expense" && !scope && assignedTotal > 0 && <span className="cycle-fact is-plain"><span>Presupuesto</span> <b>{formatMoney(assignedTotal, BASE)}</b></span>}
            </span>
          </Block>
          <DomainPanel className="home-task-categories">
            <PanelHeading title={kind === "income" ? "Por fuente" : "Por categoría"}>
              <button type="button" className="pill-button" onClick={() => onNavigate("plan", "presupuesto")}>{kind === "income" ? "Fuentes" : "Plan"} <IconOpen size={14} aria-hidden="true" /></button>
            </PanelHeading>
            <div className="panel-body">
              {activeRows.length || groupRows.length ? (kind === "income" ? categoryList() : groupList) : (
                <Vacio dibujo="barras" title={kind === "income" ? "Sin ingresos en este ciclo" : "Sin gastos en este ciclo"} secondary actionLabel={kind === "income" ? "Registrar un ingreso" : "Registrar un gasto"} onAction={() => onAdd(kind)} />
              )}
            </div>
          </DomainPanel>
        </div>}

        {parte !== "gasto" && <div className="home-task-side">
          {parte !== "deuda" && <DomainPanel className="home-task-payments">
            <PanelHeading title="Próximos pagos">
              {!parte && filasDePago.length > 4 && <button type="button" className="pill-button" onClick={() => setPaymentsOpen(true)}>Ver los {filasDePago.length} <IconOpen size={14} aria-hidden="true" /></button>}
            </PanelHeading>
            <div className="panel-body">
              {filasDePago.length
                ? parte ? pagosAgrupados(onPayment) : listaDePagos(filasDePago.slice(0, 4), onPayment)
                : <p className="home-task-note">{filasDePago.length === 0 && payments.length > 0
                    ? `Sin más pagos hasta el ${paymentsUntil.replace(/\.$/, "")}. Los vencidos están en Por resolver.`
                    : `Sin pagos hasta el ${paymentsUntil.replace(/\.$/, "")}.`}</p>}
            </div>
          </DomainPanel>}
          {parte === "pagos" ? null : debt.byCurrency.length > 0
            ? <DebtBands debts={debt.byCurrency} onOpen={() => onNavigate("tarjetas", "tarjetas")} />
            : !scope || "cardId" in scope ? <DomainPanel className="home-task-nodebt"><div className="panel-body"><p className="home-task-note">{scope ? "Esta tarjeta no tiene deuda." : "No tienes deudas registradas."}</p></div></DomainPanel> : null}
        </div>}

        {!hideRecent && <DomainPanel className="home-task-recent">
          <PanelHeading title="Últimos movimientos">
            <button type="button" className="pill-button" onClick={() => (onSeeMovements ? onSeeMovements({ source: scopeName, history: scoped.length === 0 }) : onNavigate("movimientos", "todos"))}>Ver todos <IconOpen size={14} aria-hidden="true" /></button>
          </PanelHeading>
          <div className="panel-body">
            <TransactionList transactions={recent} categories={categories} emptyAction={() => onAdd("expense")} emptyActionLabel="Registrar un gasto" dayTotalsFrom={scoped}
              emptyLabel="Aún no hay movimientos en este ciclo" emptyDetail="Los movimientos se corrigen al tocarlos." onEdit={onEdit} onDelete={onDelete} showDate />
          </div>
        </DomainPanel>}

      </div>

      <DetailSheet open={cycleOpen} title={title} onClose={() => setCycleOpen(false)}>
        <p className="detail-conclusion">{cycleConclusion(reading)}</p>
        {activeRows.length ? categoryList() : <p className="home-task-note">Sin movimientos en este ciclo.</p>}
      </DetailSheet>

      <DetailSheet open={Boolean(openCategory)} title={openCategory ? nameOf(openCategory) : ""} onClose={() => setOpenCategory(null)}
        action={kind === "expense" ? <button type="button" className="pill-button" onClick={() => { setOpenCategory(null); onNavigate("plan", "presupuesto"); }}>Presupuesto</button> : undefined}>
        {openRow && <p className="detail-conclusion">{rowConclusion(openRow, reading, nameOf(openRow.id))}</p>}
        {openRow && categoryList([openRow])}
        <TransactionList transactions={categoryTx} categories={categories} emptyLabel="Sin movimientos en este ciclo"
          emptyDetail={`Lo registrado en ${nameOf(openCategory ?? "")} entre el ${dayMonthLabel(cycle.startDate)} y el ${dayMonthLabel(cycle.endDate)} aparece aquí.`} onEdit={onEdit} onDelete={onDelete} showDate />
        {/* «¿Y antes?»: la misma categoría en todos los ciclos, sin volver a buscarla. */}
        {onSeeMovements && openCategory && (byId.has(openCategory) || openCategory === HOUSE_SPEND_CATEGORY_ID) && (
          <div className="movement-elsewhere"><button type="button" className="button-secondary" onClick={() => { setOpenCategory(null); onSeeMovements({ categoryId: openCategory, source: scopeName, history: true }); }}>Ver todo el historial de {nameOf(openCategory)}</button></div>
        )}
      </DetailSheet>

      <DetailSheet open={Boolean(openGroupRow)} title={openGroupRow?.name ?? ""} onClose={() => setOpenGroup(null)}
        action={<button type="button" className="pill-button" onClick={() => { setOpenGroup(null); onNavigate("plan", "presupuesto"); }}>Plan</button>}>
        {openGroupRow && <p className="detail-conclusion">{openGroupRow.assignedMinor > 0
          ? openGroupRow.spentMinor <= openGroupRow.assignedMinor
            ? `${formatMoney(openGroupRow.spentMinor, BASE)} de ${formatMoney(openGroupRow.assignedMinor, BASE)}. Saldo: ${formatMoney(openGroupRow.assignedMinor - openGroupRow.spentMinor, BASE)}.`
            : `${formatMoney(openGroupRow.spentMinor, BASE)}, ${formatMoney(openGroupRow.spentMinor - openGroupRow.assignedMinor, BASE)} por encima de lo asignado.`
          : `${formatMoney(openGroupRow.spentMinor, BASE)} en este ciclo${openGroupRow.id === HOUSE_GROUP_ID ? "" : ", sin monto asignado en Plan"}.`}</p>}
        {openGroupRow && (openGroupRow.rows.length ? categoryList(openGroupRow.rows) : <p className="home-task-note">Aún no hay gasto en esta categoría.</p>)}
      </DetailSheet>

      <DetailSheet open={paymentsOpen} title="Próximos pagos" onClose={() => setPaymentsOpen(false)}>
        <p className="detail-conclusion">{paymentsConclusion(pagosVisibles, paymentsUntil)}</p>
        {pagosAgrupados((p) => { setPaymentsOpen(false); onPayment(p); })}
      </DetailSheet>
    </div>
  );
}

/* Las frases de conclusión van ARRIBA de lo que las sostiene (brief, Apple HIG
 * Charts): quien abre el detalle lee primero la respuesta. */
const cycleConclusion = (reading: CategoryReading): string => {
  const top = reading.rows.find((r) => r.amountMinor > 0);
  const total = formatMoney(reading.totalMinor, reading.currency);
  if (reading.totalMinor === 0) return reading.kind === "income" ? "Sin ingresos en este ciclo." : "Sin gastos en este ciclo.";
  const share = top && reading.totalMinor > 0 ? Math.round((top.amountMinor / reading.totalMinor) * 100) : 0;
  return reading.kind === "income"
    ? `Ingresos de ${total} en este ciclo${top ? `, el ${share}% de una sola fuente` : ""}.`
    : `Gastos de ${total} en este ciclo${top ? `, el ${share}% en una sola subcategoría` : ""}.`;
};

const rowConclusion = (row: CategoryReading["rows"][number], reading: CategoryReading, name: string): string => {
  const amount = formatMoney(row.amountMinor, reading.currency);
  if (row.budgetMinor) {
    const left = row.budgetMinor - row.amountMinor;
    return left >= 0
      ? `${name}: ${amount} de ${formatMoney(row.budgetMinor, reading.currency)}. Saldo: ${formatMoney(left, reading.currency)}.`
      : `${name}: ${amount}, ${formatMoney(-left, reading.currency)} por encima del presupuesto.`;
  }
  return reading.kind === "income" ? `${name}: ingresos de ${amount} en este ciclo.` : `${name}: ${amount} en este ciclo.`;
};

const sumaPorMoneda = (payments: readonly UpcomingPayment[]): string[] => {
  const byCurrency = new Map<string, number>();
  for (const p of payments.flatMap((payment) => [payment, ...(payment.otrasMonedas ?? [])]).filter((one) => one.amountMinor > 0)) byCurrency.set(p.currency, (byCurrency.get(p.currency) ?? 0) + p.amountMinor);
  return [...byCurrency.entries()].map(([c, m]) => formatMoney(m, c));
};

const paymentsConclusion = (payments: UpcomingPayment[], until: string): string => {
  if (!payments.length) return `Sin pagos hasta el ${until.replace(/\.$/, "")}.`;
  // Se cuentan PAGOS: una tarjeta en soles y dólares es uno; los montos se suman por moneda.
  const pagos = juntarMonedasDeTarjeta(payments);
  const late = pagos.filter((p) => p.overdue || (p.kind !== "junta" && p.daysAway < 0)).length;
  const totals = sumaPorMoneda(pagos).join(" y ");
  const open = pagos.filter((p) => p.open).length;
  return `${pagos.length} ${pagos.length === 1 ? "pago" : "pagos"} hasta el ${until.replace(/\.$/, totals ? "." : "")}${totals ? ` por ${totals}` : ""}${open ? `${totals ? "," : ""} ${open === pagos.length ? "con monto por definir" : `${open} con monto por definir`}` : ""}${late ? `, ${late} ${late === 1 ? "vencido" : "vencidos"}` : ""}.`;
};

