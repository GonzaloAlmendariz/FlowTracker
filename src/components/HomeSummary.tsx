/* Inicio › Resumen (Gonzalo, 2026-09-22): «un botón llamado Resumen que
 * resuma realmente por tarjeta —crédito o cuenta— y que informe todo en
 * gráficos elegantes y elementos visuales».
 *
 * El visor elige qué se resume: «Todas», una tarjeta o una cuenta. Debajo va
 * lo que esa cosa ES, en el orden en que se pregunta:
 *   - tarjeta: cuánto debes y cuánto de tu línea usas; cómo viene la deuda;
 *     cuándo pagas; en qué se fue este ciclo;
 *   - cuenta: cuánto tienes; lo que entró y salió este ciclo; cómo viene el
 *     saldo; en qué se fue;
 *   - todas: lo que tienes, lo que debes y lo que te queda; cómo viene; tus
 *     tarjetas y tus cuentas lado a lado.
 * Cada gráfico lleva arriba la frase con su conclusión. La aritmética es la
 * de siempre (`cardViews`, `cardDebtTrend`, `accountBalance`, `readings`). */

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { RollingMoney } from "./RollingMoney";
import { addMonths, financialMonthKeyOf, financialMonthRange, todayISO } from "../data/dates";
import { formatMoney, NO_FIGURE } from "../data/money";
import { enFrase, monthLabelLong, monthLabelShort } from "../data/format";
import type { ProfileDocument } from "../data/model";
import { accountBalance, cardDebtTrend, suggestedPaymentAccount } from "../data/selectors";
import { store } from "../state/useStore";
import { householdOf } from "../state/display";
import { debtReading, juntarMonedasDeTarjeta, upcomingPayments } from "../data/readings";
import { accountViews, cardViews } from "../state/views";
import { pedirFicha } from "../state/fichaPedida";
import type { DisplayCategory } from "../state/display";
import type { RouteId } from "../navigation";
import { cardTone } from "./CardCarousel";
import { Select } from "./Select";
import { ProgressRing } from "./KpiTile";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { DebtBands, DetailSheet, PaymentRow, issuerMonogram, type IssuerBadgeProps } from "./TaskPrimitives";
import type { UpcomingPayment } from "../data/readings";
import { paydayOutlook } from "../data/outlook";
import { accountFlow } from "../data/accountFlow";
import { savingsRoom } from "../data/savingsRoom";
import { SavingsRoomPanel } from "./SavingsRoom";
import type { KnownCashEvent } from "../data/selectors";
import { PersonalCycleTop, type HomeHouseActions } from "./PersonalCycle";
import type { SimulateContext, SimulateGroup } from "./SimulateSpend";
import { personalCycleView } from "../data/personalCycle";
import { CardDebtSheet } from "./CardDebtSheet";
import { RetakeSheet } from "./RetakeSheet";
import { CashNowCard, RecentMovesPanel } from "./CashNow";
import { FirstActions, FirstSteps, useFirstStepsStage } from "./FirstSteps";
import { pendingSteps, startingSteps } from "../data/firstSteps";
import type { DisplayTx } from "../state/display";
import type { CapturaDelAtajo } from "../data/captures";
import { PendientesAviso } from "./PorResolver";
import { HomeDigest } from "./HomeDigest";
import { JuntasResumen } from "./Juntas";
import type { ParteDelTablero } from "./Home";
import { TopSpendingPanel } from "./SpendLimits";

const BASE = "PEN";

// ---- gráfico de tendencia -----------------------------------------------------

interface TrendPoint { label: string; minor: number }

/* Un área con su línea: la forma más simple que dice «cómo viene» (Apple HIG,
 * NN/g: líneas para el tiempo). Responsivo por viewBox; el trazo no se
 * deforma (`vector-effect`). La conclusión va ARRIBA, fuera del gráfico. */
export function TrendArea({ points, tone = "neutral", label, currency }: { points: TrendPoint[]; tone?: "good" | "bad" | "neutral"; label: string; currency?: string }) {
  if (points.length < 2) return null;
  const values = points.map((p) => p.minor);
  const min = Math.min(...values);
  const max = Math.max(...values);
  /* Una serie que no se movió no tiene forma que mostrar, y sin rango la línea
     caía al fondo del gráfico: se leía como deuda cero (Gonzalo, 2026-09-25,
     «no entiendo este gráfico»). La frase de arriba ya dice que está igual. */
  if (min === max) return null;
  const range = max - min || 1;
  const W = 300;
  const H = 88;
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => H - 6 - ((v - min) / range) * (H - 16);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.minor).toFixed(1)}`).join(" ");
  const area = `${line} L${W} ${H} L0 ${H} Z`;
  return (
    <figure className={`trend-area tone-${tone}`} role="img" aria-label={label}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <path className="trend-area-fill" d={area} />
        <path className="trend-area-line" d={line} vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Con moneda, cada extremo dice su cifra: sin eje, la línea sola no
          decía de cuánto a cuánto. */}
      <figcaption aria-hidden="true">
        <span>{points[0].label}{currency ? <b>{formatMoney(points[0].minor, currency)}</b> : null}</span>
        <span>{points.at(-1)!.label}{currency ? <b>{formatMoney(points.at(-1)!.minor, currency)}</b> : null}</span>
      </figcaption>
    </figure>
  );
}

/** Los cierres de los últimos ciclos: el «mes» de la app es el ciclo que el
 *  usuario declara, no el mes calendario. El ciclo actual cierra hoy. */
export const monthEnds = (today: string, months = 6, startDay = 1) => {
  const current = financialMonthKeyOf(today, startDay);
  return Array.from({ length: months }, (_, index) => {
    const back = months - 1 - index;
    const key = addMonths(`${current}-01`, -back).slice(0, 7);
    const end = financialMonthRange(key, startDay).endDate;
    return { label: monthLabelShort(key), month: key, asOf: back === 0 || end > today ? today : end };
  });
};

export const changeSentence = (points: TrendPoint[], currency: string, subject: string, upIsGood: boolean): { text: string; tone: "good" | "bad" | "neutral" } => {
  if (points.length === 0) return { text: `${subject}: aún sin registros.`, tone: "neutral" };
  if (points.length < 2) return { text: `${subject} es de ${formatMoney(points[0].minor, currency)}. Es el primer ciclo registrado.`, tone: "neutral" };
  const first = points[0].minor;
  const last = points.at(-1)!.minor;
  const delta = last - first;
  const cycles = `${points.length - 1} ${points.length - 1 === 1 ? "ciclo" : "ciclos"}`;
  if (delta === 0) return { text: `${subject} sigue en ${formatMoney(last, currency)}, igual que hace ${cycles}.`, tone: "neutral" };
  const up = delta > 0;
  return {
    text: `${subject} ${up ? "subió" : "bajó"} ${formatMoney(Math.abs(delta), currency)} en ${cycles}: de ${formatMoney(first, currency)} a ${formatMoney(last, currency)}.`,
    tone: up === upIsGood ? "good" : "bad"
  };
};

/** El distintivo de un pago: las iniciales del banco sobre el color de SU
 *  tarjeta. Sólo los estados de tarjeta lo llevan. */
export const paymentBadge = (doc: ProfileDocument, payment: UpcomingPayment): IssuerBadgeProps | undefined => {
  if (payment.kind !== "tarjeta") return undefined;
  const card = cardViews(doc).find((c) => c.id === payment.sourceId);
  if (!card) return undefined;
  return { text: card.shortLabel ?? issuerMonogram(card.issuerName, card.name), color: card.color, on: cardTone(card.colorRole).on };
};

// ---- fila de filtros (Gasto / Ingreso) ------------------------------------------

export interface ScopeOption { key: string; label: string; color: string; kind: "all" | "card" | "account" }

export const scopeOptions = (doc: ProfileDocument, onlyAccounts: boolean): ScopeOption[] => [
  { key: "all", label: "Todas", color: "var(--color-data-inicio)", kind: "all" },
  ...(onlyAccounts ? [] : cardViews(doc).map((c) => ({ key: `card:${c.id}`, label: c.name, color: c.color, kind: "card" as const }))),
  ...accountViews(doc).map((a) => ({ key: `account:${a.id}`, label: a.name, color: a.color, kind: "account" as const }))
];

/* En Gasto e Ingreso el filtro es una fila de fichas, no el visor: aquí se
 * lee una lista, y el visor ocupaba media pantalla para elegir. Cada ficha
 * lleva la muestra de color de su tarjeta o cuenta, como en la billetera. */
export function ScopeChips({ options, value, onChange }: { options: ScopeOption[]; value: string; onChange: (key: string) => void }) {
  if (options.length <= 1) return null;
  return (
    <div className="scope-chips" role="radiogroup" aria-label="Filtrar por tarjeta o cuenta">
      {options.map((option) => (
        <button key={option.key} type="button" role="radio" aria-checked={value === option.key}
          className={`scope-chip ${value === option.key ? "is-on" : ""}`.trim()} onClick={() => onChange(option.key)}>
          <span className={`scope-chip-swatch is-${option.kind}`} style={{ ["--swatch" as string]: option.color } as CSSProperties} aria-hidden="true" />
          {option.label}
        </button>
      ))}
    </div>
  );
}

// ---- el resumen ------------------------------------------------------------------

export function HomeSummary({ doc, monthKey, categories, onNavigate, onAdd, outlookEvents, planGroups, simulation, renderTask, resolver, transactions, onEdit, onDelete, onNotify, spendDoc, captures, porAnotar }: {
  doc: ProfileDocument;
  monthKey: string;
  categories: DisplayCategory[];
  onNavigate: (route: RouteId, tab?: string) => void;
  onAdd: (type: "income" | "expense") => void;
  /** Salidas con fecha de otro libro (el abono a la casa). Sin esta prop —un
   *  libro compartido— no se muestra la proyección: una casa no cobra sueldo. */
  outlookEvents?: KnownCashEvent[];
  /** Los grupos del plan con su monto y lo gastado, para Simular un gasto. */
  planGroups?: SimulateGroup[];
  /** Los ciclos de Próximos y el registro, para Simular un gasto. */
  simulation?: SimulateContext;
  /** El tablero del ciclo (por grupo, próximos pagos, deuda y últimos
   *  movimientos), filtrado por lo que se eligió arriba. */
  renderTask?: (scopeKey: string, parte?: ParteDelTablero) => ReactNode;
  /** Lo que pide una acción hoy («Por resolver»), sólo con «Todas». */
  resolver?: (parte?: "lista" | "resto") => ReactNode;
  /** Todos los movimientos, del más nuevo al más viejo: «Últimos movimientos»
   *  de arriba no se corta en el ciclo. Sin esta prop no se muestra. */
  transactions?: DisplayTx[];
  onEdit?: (transaction: DisplayTx) => void;
  onDelete?: (id: string) => boolean;
  onNotify?: (message: string) => void;
  /** El libro ya en una sola moneda, para «Mayores gastos». */
  spendDoc?: ProfileDocument;
  /** Lo que espera en el buzón del iPhone. */
  captures?: readonly CapturaDelAtajo[];
  /** El aviso de lo que espera en Movimientos › Por anotar. */
  porAnotar?: ReactNode;
}) {
  const today = todayISO();
  const [key, setKey] = useState("all");
  /* Los primeros pasos: el gráfico y el tablero repetirían el saldo y dirían
     «nada» cuatro veces, así que en su lugar va «Para empezar». Con un abono
     pendiente a la casa sí hay qué proyectar, y los pasos que faltan siguen a la vista. */
  const starting = key === "all" && outlookEvents ? startingSteps(doc) : null;
  const undatedMinor = useMemo(() => store.undatedHouseDeposit(today, BASE), [doc, today, outlookEvents]);
  const pending = starting ?? (key === "all" && outlookEvents ? pendingSteps(doc) : null);
  const projectable = !starting || starting.salary || starting.fixed || (outlookEvents?.length ?? 0) > 0 || undatedMinor > 0;
  const blank = starting != null && doc.movements.every((movement) => movement.deletedAt != null) && !projectable;
  const [explainingDebt, setExplainingDebt] = useState(false);
  const [resolving, setResolving] = useState(false);
  const cards = useMemo(() => cardViews(doc), [doc]);
  const accounts = useMemo(() => accountViews(doc), [doc]);
  const firstSteps = useFirstStepsStage(doc);
  const card = key.startsWith("card:") ? cards.find((c) => c.id === key.slice(5)) : undefined;
  const acct = key.startsWith("account:") ? accounts.find((a) => a.id === key.slice(8)) : undefined;

  // Una archivada con saldo no está entre las de Inicio: se abre en Cuentas.
  const [ajustando, setAjustando] = useState<string | null>(null);
  const openAccount = (id: string) => { if (accounts.some((account) => account.id === id)) setKey(`account:${id}`); else { onNavigate("cuentas", "resumen"); pedirFicha(id); } };

  /* Las cifras de cabecera leen con el mismo lente que las lecturas de abajo
     y que el Calendario: con «Todo en PEN», los dólares entran convertidos y
     la fila lo dice (data/figures). Antes Inicio decía S/ 24,264.90 y el
     Calendario S/ 28,630.90 para el mismo saldo. */
  /* Sin saldo, sin sueldo declarado y sin nada con fecha no hay qué proyectar:
     «Puedes gastar S/ 0.00» en un perfil recién creado sería un cero afirmado
     sobre la nada (§V3.16). */
  const outlook = useMemo(() => {
    // Sin saldo declarado (primeros pasos) tampoco: partiría de un rojo que nadie dijo.
    if (!outlookEvents || firstSteps) return null;
    const projected = paydayOutlook(doc, today, BASE, outlookEvents);
    const hasSomething = projected.openingMinor !== 0 || projected.salary != null
      || (projected.beforePayday?.events.length ?? 0) > 0 || (projected.salaryCycle?.events.length ?? 0) > 0;
    return hasSomething ? projected : null;
  }, [doc, today, outlookEvents, firstSteps]);
  const cycleView = useMemo(() => (outlook ? personalCycleView(doc, outlook) : null), [doc, outlook]);
  const incomeShown = useMemo(() => cycleView ? [...(cycleView.salaryToConfirm ? [cycleView.salaryToConfirm] : []), ...cycleView.incomeToConfirm] : undefined, [cycleView]);
  /* Los dos actos que cruzan a la casa desde Inicio, en un solo paso cada uno
     (Gonzalo, 2026-12-12: «los flujos entre perfiles deben ser un solo paso»). */
  const house = useMemo((): HomeHouseActions | undefined => {
    const registry = store.getSnapshot().registry;
    const casa = householdOf(registry);
    if (!casa) return undefined;
    const me = registry.activeProfileId;
    const accounts = doc.accounts.filter((account) => account.deletedAt == null && account.currency === BASE && account.liquidity !== "caja")
      .map((account) => ({ id: account.id, name: account.name }));
    return {
      name: casa.name,
      undatedMinor,
      declaration: {
        name: casa.name,
        categories: store.householdCategories(casa.id).map((category) => ({ id: category.id, name: category.name })),
        declare: (cardId, planId, categoryId, split) => store.declareOpeningInstallmentsForHousehold({ split,
          cardId, planId, sharedProfileId: casa.id, payerProfileId: me, sharedCategoryId: categoryId, behavior: "fixed" })
      },
      accounts,
      suggestedAccountId: (cardId) => (cardId ? suggestedPaymentAccount(doc, cardId, BASE) : undefined),
      takeOut: (amountMinor, accountId, note, inBalance) => store.addHouseholdSettlement({
        sharedProfileId: casa.id, memberProfileId: me, amountMinor, date: today, note, target: { kind: "account", id: accountId }, inBalance
      }),
      deposit: (amountMinor, accountId, date, inBalance) => store.addContribution({ amountMinor, date, inBalance, fromAccountId: accountId, toProfileId: casa.id, note: `Aporte a ${enFrase(casa.name)}` })
    };
  }, [doc, today, undatedMinor]);
  const savings = useMemo(() => (outlook ? savingsRoom(doc, outlook) : null), [doc, outlook]);

  /* La casa y los primeros pasos conservan sus secciones abiertas; el Inicio personal es corto. */
  const short = outlookEvents != null && !starting && !firstSteps;
  let body: ReactNode;
  if (card) {
    // Sólo desde que la tarjeta existe: antes no había deuda de cero, no había tarjeta.
    const trend = cardDebtTrend(doc, card.id, 6, today, card.currency).filter((t) => t.month >= financialMonthKeyOf(card.openingAsOf, doc.preferences.startDayOfMonth ?? 1)).map((t) => ({ label: monthLabelShort(t.month), minor: t.minor }));
    const change = changeSentence(trend, card.currency, "Tu deuda", false);
    const scoped = debtReading(doc, today, card.id);
    const next = juntarMonedasDeTarjeta(upcomingPayments(doc, today, 45).filter((p) => p.kind === "tarjeta" && p.sourceId === card.id));
    const used = card.utilizationPercent;
    body = (
      <>
        <section className="summary-hero">
          <div className="summary-hero-figure">
            <span className="task-block-label">Deuda total</span>
            <strong className="summary-hero-value"><RollingMoney text={formatMoney(card.debtMinor, card.currency)} /></strong>
            <span className="ref-line">{card.limitMinor <= 0 ? "Sin línea de crédito registrada" : used == null ? "Línea en otra moneda, sin tipo de cambio" : `${used}% de tu línea de ${formatMoney(card.limitMinor, card.lineCurrency)}`}</span>
          </div>
          {used != null && <ProgressRing percent={used} size={88} color={used >= 70 ? "var(--tone-bad-fill)" : "var(--color-accent-olive)"} label={`${used}% de la línea usada`} />}
        </section>
        {/* Con una tarjeta elegida la banda explica ESA deuda —de qué estado es
            cada parte— en vez de mandar a Deudas: una deuda sin un consumo a la
            vista en el ciclo es justo la que pide explicación. */}
        {scoped.byCurrency.length > 0 && <DebtBands debts={scoped.byCurrency} openLabel="Estado de cuenta" onOpen={() => setExplainingDebt(true)} />}
        <CardDebtSheet doc={doc} card={card} open={explainingDebt} onClose={() => setExplainingDebt(false)} onOpenDebts={() => onNavigate("tarjetas", "tarjetas")} />
        {next.length > 0 && (
          <DomainPanel className="summary-next"><PanelHeading title="Próximo pago" /><div className="panel-body"><ul className="task-row-list">{next.map((p) => <PaymentRow key={p.id} payment={p} badge={paymentBadge(doc, p)} onOpen={() => onNavigate("tarjetas", "tarjetas")} />)}</ul></div></DomainPanel>
        )}
        <DomainPanel className="summary-trend">
          <PanelHeading title="Evolución de la deuda" />
          <div className="panel-body">
            <p className="detail-conclusion">{change.text}</p>
            <TrendArea points={trend} tone={change.tone} currency={card.currency} label={`Deuda de ${card.name} en los últimos 6 meses. ${change.text}`} />
          </div>
        </DomainPanel>
      </>
    );
  } else if (acct) {
    const trend = monthEnds(today, 6, doc.preferences.startDayOfMonth ?? 1).filter((m) => m.asOf >= acct.openingAsOf).map((m) => ({ label: m.label, minor: accountBalance(doc, acct.id, m.asOf) }));
    const change = changeSentence(trend, acct.currency, "Tu saldo", true);
    const cycle = financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1);
    const { inMinor, outMinor, transferInMinor, transferOutMinor } = accountFlow(doc, acct.id, cycle, today);
    const money = (minor: number) => formatMoney(minor, acct.currency);
    const current = monthKey === financialMonthKeyOf(today, doc.preferences.startDayOfMonth ?? 1);
    /* Lo que no es ingreso ni gasto se dice aparte: sin eso, «Salió S/ 5,000»
       parece gasto y no coincide con la cifra de abajo. */
    const moved = [
      transferInMinor > 0 && `${money(transferInMinor)} de las entradas`,
      transferOutMinor > 0 && `${money(transferOutMinor)} de las salidas`
    ].filter(Boolean).join(" y ");
    const flowMax = Math.max(1, inMinor, outMinor);
    body = (
      <>
        <section className="summary-hero">
          <div className="summary-hero-figure">
            <span className="task-block-label">Saldo</span>
            <strong className="summary-hero-value"><RollingMoney text={acct.balanceLabel} /></strong>
            <span className="ref-line">Disponible {acct.availableLabel}</span>
          </div>
        </section>
        <DomainPanel className="summary-flow">
          <PanelHeading title={current ? "Este ciclo mensual" : `Ciclo mensual de ${monthLabelLong(monthKey)}`} />
          <div className="panel-body">
            <p className="detail-conclusion">{inMinor === 0 && outMinor === 0 ? "Sin movimientos en esta cuenta durante el ciclo." : `Entradas de ${money(inMinor)} y salidas de ${money(outMinor)}.`}</p>
            <div className="flow-bars">
              <div><span>Entró</span><span className="flow-bar"><span className="is-in" style={{ width: `${(inMinor / flowMax) * 100}%` }} /></span><strong>{inMinor ? money(inMinor) : NO_FIGURE}</strong></div>
              <div><span>Salió</span><span className="flow-bar"><span className="is-out" style={{ width: `${(outMinor / flowMax) * 100}%` }} /></span><strong>{outMinor ? money(outMinor) : NO_FIGURE}</strong></div>
            </div>
            {moved && <p className="chart-note">{moved} corresponde a transferencias, ahorro y pagos de tarjeta. No cuenta como ingreso ni gasto.</p>}
          </div>
        </DomainPanel>
        <DomainPanel className="summary-trend">
          <PanelHeading title="Evolución del saldo" />
          <div className="panel-body">
            <p className="detail-conclusion">{change.text}</p>
            <TrendArea points={trend} tone={change.tone} currency={acct.currency} label={`Saldo de ${acct.name} en los últimos 6 meses. ${change.text}`} />
          </div>
        </DomainPanel>
      </>
    );
  } else {
    // Sólo en un libro personal: la casa tiene su propio presupuesto.
    const spending = outlookEvents && !blank ? <TopSpendingPanel doc={doc} readDoc={spendDoc} currency={BASE} today={today} captures={captures} transactions={transactions} onEdit={onEdit} onNotify={onNotify} /> : null;
    /* La lista de pendientes va abajo; aquí, en una línea, cuántos son. Los dos
       avisos van juntos en una caja para que nunca caigan en la misma celda. */
    const avisos = <div className="inicio-avisos">{porAnotar}{short && resolver && <PendientesAviso doc={doc} today={today} alreadyShown={projectable ? incomeShown : undefined} onOpen={() => setResolving(true)} />}</div>;
    /* Lo demás, una fila cada uno; tocarla abre la sección de siempre. */
    const resumen = (
      <HomeDigest doc={doc} spendDoc={spendDoc ?? doc} monthKey={monthKey} today={today} currency={BASE} transactions={transactions} savings={savings} houseEvents={outlookEvents}
        actions={{
          movimientos: { label: "Ver todos", run: () => onNavigate("movimientos", "todos") },
          ahorro: { label: "Ver ahorro", run: () => onNavigate("plan", "metas") },
          junta: { label: "Ver en Ahorro", run: () => onNavigate("plan", "metas") }
        }}
        detail={(id, close) => id === "cuentas" ? <CashNowCard doc={doc} baseCurrency={BASE} today={today} onOpenAccount={(account) => { close(); openAccount(account); }} onAdjust={(account) => { close(); setAjustando(account); }} />
          : id === "movimientos" ? <RecentMovesPanel transactions={transactions ?? []} categories={categories} onEdit={onEdit} onDelete={onDelete} today={today}
            onSeeAll={(filter) => onNavigate("movimientos", filter)} onAdd={() => onAdd("expense")} />
          : id === "ahorro" ? savings && <SavingsRoomPanel room={savings} onOpenGoals={() => onNavigate("plan", "metas")} />
          : id === "junta" ? <JuntasResumen doc={doc} />
          : renderTask?.("all", id)} />
    );
    body = (
      <>
        {/* Inicio sin subpestañas (Gonzalo, 2026-12-12, investigación de
            distribución): primero lo gastable hasta el sueldo, luego lo que
            pide una acción hoy, y el tablero del ciclo debajo. El patrimonio y
            «ingresos frente a gastos» viven en Análisis. */}
        {/* Primero de cuánto se dispone y qué se lleva más dinero (Gonzalo,
            2026-12-22, maqueta aprobada); después las cuentas de hoy y lo
            último que se movió. */}
        {projectable && cycleView
          ? <PersonalCycleTop view={cycleView} onNotify={onNotify} onReviewIncome={short && resolver ? () => setResolving(true) : undefined} doc={doc} house={house} groups={planGroups} simulation={simulation}>{avisos}{spending}</PersonalCycleTop>
          : <>{avisos}{spending}</>}
        {short ? <>{resolver?.("resto")}{resumen}{pending && <FirstActions doc={doc} steps={pending} hasHouse={house != null} onAdd={onAdd} onNavigate={onNavigate} onNotify={onNotify} />}</> : <>{firstSteps
          ? <FirstSteps doc={doc} stage={firstSteps} today={today} />
          : <CashNowCard doc={doc} baseCurrency={BASE} today={today} onOpenAccount={openAccount} onAdjust={setAjustando} />}
        {starting && blank && <FirstActions doc={doc} steps={starting} hasHouse={house != null} onAdd={onAdd} onNavigate={onNavigate} onNotify={onNotify} />}
        {!blank && transactions && <RecentMovesPanel transactions={transactions} categories={categories} onEdit={onEdit} onDelete={onDelete} today={today}
          onSeeAll={(filter) => onNavigate("movimientos", filter)} onAdd={() => onAdd("expense")} />}
        {starting && !blank && <FirstActions doc={doc} steps={starting} hasHouse={house != null} onAdd={onAdd} onNavigate={onNavigate} onNotify={onNotify} />}
        {resolver?.()}
        {!starting && savings && <SavingsRoomPanel room={savings} onOpenGoals={() => onNavigate("plan", "metas")} />}</>}
        {short && resolver && <DetailSheet open={resolving} title="Por resolver" onClose={() => setResolving(false)}><div className="home-summary home-digest-sheet">{resolver("lista")}</div></DetailSheet>}
      </>
    );
  }

  /* Una clase y no `:has(.personal-available) > *`: con ese destino, Chromium recalcula
     el estilo de toda la página cada vez que entra un nodo. */
  const conCiclo = !card && !acct && projectable && cycleView != null;
  const options = scopeOptions(doc, false);
  return (
    <div className="domain-view home-summary is-single" id="home-panel" role="region" aria-label="Inicio">
      {!starting && options.length > 1 && (
        <div className="home-scope">
          <Select quiet value={key} onChange={setKey} ariaLabel="Ver una cuenta o tarjeta"
            options={options.map((option) => ({ value: option.key, label: option.kind === "all" ? "Todas las cuentas y tarjetas" : option.label }))} />
        </div>
      )}
      <div className={`home-summary-body ${conCiclo ? "con-ciclo" : ""}`.trim()}>{body}</div>
      <RetakeSheet doc={doc} open={ajustando != null} only={ajustando ? { kind: "account", id: ajustando } : null} onClose={() => setAjustando(null)} onDone={onNotify} />
      {!starting && !(short && key === "all") && renderTask?.(key)}
    </div>
  );
}
