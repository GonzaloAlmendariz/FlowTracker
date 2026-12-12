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
import { dayMonthLabel, monthLabelShort } from "../data/format";
import type { ProfileDocument } from "../data/model";
import { accountBalance, cardDebtTrend, liquidBalancesByCurrency } from "../data/selectors";
import { FIGURES, moneyLens } from "../data/figures";
import { categoryReading, debtReading, upcomingPayments, type ReadingScope } from "../data/readings";
import { accountViews, cardViews } from "../state/views";
import type { DisplayCategory } from "../state/display";
import type { RouteId } from "../navigation";
import { CardCarousel, cardTone } from "./CardCarousel";
import { ProgressRing } from "./KpiTile";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { CategoryRow, DebtBand, IssuerBadge, PaymentRow, issuerMonogram, type IssuerBadgeProps } from "./TaskPrimitives";
import type { UpcomingPayment } from "../data/readings";
import { IconOpen } from "../visual-kit/icons";
import { IncomeVsExpenseReading, NetWorthReading, useReadingContext } from "./Readings";
import { paydayOutlook } from "../data/outlook";
import type { KnownCashEvent } from "../data/selectors";
import { PersonalCycleTop, type SimulateGroup } from "./PersonalCycle";
import { personalCycleView } from "../data/personalCycle";
import { CardDebtSheet } from "./CardDebtSheet";
import { useCoincide } from "../lib/viewport";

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
  if (points.length < 2) return { text: `${subject} es de ${formatMoney(points[0].minor, currency)}; desde el próximo ciclo se verá cómo cambia.`, tone: "neutral" };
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

export function HomeSummary({ doc, monthKey, categories, onNavigate, onAdd, outlookEvents, planGroups }: {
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
}) {
  const today = todayISO();
  const [key, setKey] = useState("all");
  const [explainingDebt, setExplainingDebt] = useState(false);
  const cards = useMemo(() => cardViews(doc), [doc]);
  const readingCtx = useReadingContext(doc, monthKey, BASE, categories);
  const accounts = useMemo(() => accountViews(doc), [doc]);
  const card = key.startsWith("card:") ? cards.find((c) => c.id === key.slice(5)) : undefined;
  const acct = key.startsWith("account:") ? accounts.find((a) => a.id === key.slice(8)) : undefined;
  const scope: ReadingScope | undefined = card ? { cardId: card.id } : acct ? { accountId: acct.id } : undefined;

  /* Las cifras de cabecera leen con el mismo lente que las lecturas de abajo
     y que el Calendario: con «Todo en PEN», los dólares entran convertidos y
     la fila lo dice (data/figures). Antes Inicio decía S/ 24,264.90 y el
     Calendario S/ 28,630.90 para el mismo saldo. */
  const lens = useMemo(() => moneyLens(doc, BASE), [doc]);
  const FIG = lens.currency;
  const liquid = liquidBalancesByCurrency(lens.doc)[FIG] ?? 0;
  /* Sin saldo, sin sueldo declarado y sin nada con fecha no hay qué proyectar:
     «Puedes gastar S/ 0.00» en un perfil recién creado sería un cero afirmado
     sobre la nada (§V3.16). */
  const outlook = useMemo(() => {
    if (!outlookEvents) return null;
    const projected = paydayOutlook(doc, today, BASE, outlookEvents);
    const hasSomething = projected.openingMinor !== 0 || projected.salary != null
      || (projected.beforePayday?.events.length ?? 0) > 0 || (projected.salaryCycle?.events.length ?? 0) > 0;
    return hasSomething ? projected : null;
  }, [doc, today, outlookEvents]);
  const cycleView = useMemo(() => (outlook ? personalCycleView(doc, outlook) : null), [doc, outlook]);
  const owed = debtReading(lens.doc, today).byCurrency.find((d) => d.currency === FIG)?.totalMinor ?? 0;
  const spend = categoryReading(doc, monthKey, "expense", BASE, today, scope);
  const earn = categoryReading(doc, monthKey, "income", BASE, today, scope);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const glyph = (id: string) => byId.get(id)?.emoji ?? "•";
  const topSpend = spend.rows.filter((r) => r.amountMinor > 0).slice(0, 5);
  const spendScale = Math.max(1, ...topSpend.map((r) => r.amountMinor));

  const spendPanel = (
    <DomainPanel className="summary-spend">
      <PanelHeading title="Gasto por categoría del ciclo mensual">
        <button type="button" className="panel-link" onClick={() => onNavigate("overview", "gasto")}>Por categoría <IconOpen size={14} aria-hidden="true" /></button>
      </PanelHeading>
      <div className="panel-body">
        {topSpend.length ? (
          <ul className="task-row-list">
            {topSpend.map((row) => (
              <CategoryRow key={row.id} row={{ ...row, budgetMinor: null, pace: "sin-presupuesto", pendingMinor: 0 }} name={byId.get(row.id)?.name ?? "Sin categoría"} glyph={glyph(row.id)}
                currency={BASE} scaleMinor={spendScale} comparable={spend.comparable} previousLabel={`al ${dayMonthLabel(spend.previousWindow.endDate)}`} onOpen={() => onNavigate("overview", "gasto")} />
            ))}
          </ul>
        ) : <p className="home-task-note">Nada gastado {card ? "con esta tarjeta" : acct ? "desde esta cuenta" : ""} en este ciclo.</p>}
      </div>
    </DomainPanel>
  );

  let body: ReactNode;
  /* Escritorio ancho (fase 3): tus tarjetas y cuentas bajan por la columna del
     mazo, que antes quedaba vacía bajo él; el ciclo y las lecturas, a la derecha. */
  let side: ReactNode = null;
  const desk = useCoincide("(min-width: 1180px)");
  if (card) {
    // Sólo desde que la tarjeta existe: antes no había deuda de cero, no había tarjeta.
    const trend = cardDebtTrend(doc, card.id, 6, today, card.currency).filter((t) => t.month >= financialMonthKeyOf(card.openingAsOf, doc.preferences.startDayOfMonth ?? 1)).map((t) => ({ label: monthLabelShort(t.month), minor: t.minor }));
    const change = changeSentence(trend, card.currency, "Tu deuda", false);
    const scoped = debtReading(doc, today, card.id);
    const next = upcomingPayments(doc, today, 45).filter((p) => p.kind === "tarjeta" && p.sourceId === card.id);
    const used = card.utilizationPercent;
    body = (
      <>
        <section className="summary-hero">
          <div className="summary-hero-figure">
            <span className="task-block-label">Deuda total</span>
            <strong className="summary-hero-value"><RollingMoney text={formatMoney(card.debtMinor, card.currency)} /></strong>
            <span className="ref-line">{used == null ? "Línea en otra moneda: falta el tipo de cambio" : `${used}% de tu línea de ${formatMoney(card.limitMinor, card.lineCurrency)}`}</span>
          </div>
          {used != null && <ProgressRing percent={used} size={88} color={used >= 70 ? "var(--tone-bad-fill)" : "var(--color-accent-olive)"} label={`${used}% de la línea usada`} />}
        </section>
        {/* Con una tarjeta elegida la banda explica ESA deuda —de qué estado es
            cada parte— en vez de mandar a Deudas: una deuda sin un consumo a la
            vista en el ciclo es justo la que pide explicación. */}
        {scoped.byCurrency.map((d) => <DebtBand key={d.currency} debt={d} openLabel="Estado de cuenta" onOpen={() => setExplainingDebt(true)} />)}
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
        {spendPanel}
      </>
    );
  } else if (acct) {
    const trend = monthEnds(today, 6, doc.preferences.startDayOfMonth ?? 1).filter((m) => m.asOf >= acct.openingAsOf).map((m) => ({ label: m.label, minor: accountBalance(doc, acct.id, m.asOf) }));
    const change = changeSentence(trend, acct.currency, "Tu saldo", true);
    const inMinor = earn.totalMinor;
    const outMinor = spend.totalMinor;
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
          <PanelHeading title="Este ciclo" />
          <div className="panel-body">
            <p className="detail-conclusion">{inMinor === 0 && outMinor === 0 ? "Sin movimientos en esta cuenta durante el ciclo." : `Ingresos: ${formatMoney(inMinor, BASE)}; salidas: ${formatMoney(outMinor, BASE)}.`}</p>
            <div className="flow-bars">
              <div><span>Ingresos</span><span className="flow-bar"><span className="is-in" style={{ width: `${(inMinor / flowMax) * 100}%` }} /></span><strong>{inMinor ? formatMoney(inMinor, BASE) : NO_FIGURE}</strong></div>
              <div><span>Salidas</span><span className="flow-bar"><span className="is-out" style={{ width: `${(outMinor / flowMax) * 100}%` }} /></span><strong>{outMinor ? formatMoney(outMinor, BASE) : NO_FIGURE}</strong></div>
            </div>
          </div>
        </DomainPanel>
        <DomainPanel className="summary-trend">
          <PanelHeading title="Evolución del saldo" />
          <div className="panel-body">
            <p className="detail-conclusion">{change.text}</p>
            <TrendArea points={trend} tone={change.tone} currency={acct.currency} label={`Saldo de ${acct.name} en los últimos 6 meses. ${change.text}`} />
          </div>
        </DomainPanel>
        {spendPanel}
      </>
    );
  } else {
    const net = liquid - owed;
    const cardMax = Math.max(1, ...cards.map((c) => c.debtMinor));
    const accMax = Math.max(1, ...accounts.map((a) => a.balanceMinor));
    side = (
      <>
        {cards.length > 0 && (
          <DomainPanel className="summary-wallet">
            <PanelHeading title="Tus tarjetas"><button type="button" className="panel-link" onClick={() => onNavigate("tarjetas", "tarjetas")}>Deudas <IconOpen size={14} aria-hidden="true" /></button></PanelHeading>
            <div className="panel-body"><ul className="wallet-list">
              {cards.map((c) => (
                <li key={c.id}><button type="button" className="wallet-row" onClick={() => onNavigate("tarjetas", "tarjetas")}>
                  <IssuerBadge text={c.shortLabel ?? issuerMonogram(c.issuerName, c.name)} color={c.color} on={cardTone(c.colorRole).on} />
                  <span className="wallet-name"><strong>{c.name}</strong><small>{c.utilizationPercent == null ? c.issuerName ?? "Crédito" : `${c.utilizationPercent}% de la línea`}</small></span>
                  <strong className="wallet-amount">{formatMoney(c.debtMinor, c.currency)}</strong>
                  <span className="wallet-bar" aria-hidden="true"><span className="is-out" style={{ width: `${(Math.max(0, c.debtMinor) / cardMax) * 100}%` }} /></span>
                </button></li>
              ))}
            </ul></div>
          </DomainPanel>
        )}
        {accounts.length > 0 && (
          <DomainPanel className="summary-wallet">
            <PanelHeading title="Tus cuentas"><button type="button" className="panel-link" onClick={() => onNavigate("cuentas", "resumen")}>Cuentas <IconOpen size={14} aria-hidden="true" /></button></PanelHeading>
            <div className="panel-body"><ul className="wallet-list">
              {accounts.map((a) => (
                <li key={a.id}><button type="button" className="wallet-row" onClick={() => onNavigate("cuentas", "resumen")}>
                  <IssuerBadge text={a.kind === "cash" ? "S/" : issuerMonogram(a.bankName, a.name)} color={a.color} on={cardTone(a.colorRole).on} />
                  <span className="wallet-name"><strong>{a.name}</strong><small>{[a.bankName, a.kindLabel].filter(Boolean).join(" · ")}</small></span>
                  <strong className="wallet-amount">{a.balanceLabel}</strong>
                  <span className="wallet-bar" aria-hidden="true"><span className="is-in" style={{ width: `${(Math.max(0, a.balanceMinor) / accMax) * 100}%` }} /></span>
                </button></li>
              ))}
            </ul></div>
          </DomainPanel>
        )}
      </>
    );
    body = (
      <>
        {/* Justo bajo el carrusel (y a su lado en escritorio): lo disponible
            hasta el sueldo y el ciclo entero en una línea. Reemplaza a «Hasta
            tu próximo sueldo» (2026-09-26). */}
        {cycleView && <PersonalCycleTop view={cycleView} groups={planGroups} onRepartir={() => onNavigate("plan", "presupuesto")} />}
        <section className="summary-stats">
          {/* Tres nombres que dicen qué suman. Decía «Tienes · Debes · Neto», y dos
              pantallas más allá «Tienes» y «Patrimonio neto» eran otras cifras
              (con metas, CTS e inversiones). Aquí sólo cuentas de uso diario;
              el patrimonio completo vive en Cuentas y en su gráfico. */}
          <div title={FIGURES.enCuentas.definition}><span className="task-block-label">{FIGURES.enCuentas.label}</span><strong><RollingMoney text={formatMoney(liquid, FIG)} /></strong></div>
          <div title={FIGURES.deudaTotal.definition}><span className="task-block-label">{FIGURES.deudaTotal.label}</span><strong className="tone-bad-text"><RollingMoney text={formatMoney(owed, FIG)} /></strong></div>
          <div title={FIGURES.cuentasMenosDeudas.definition}><span className="task-block-label">{FIGURES.cuentasMenosDeudas.label}</span><strong className={net < 0 ? "tone-bad-text" : "tone-good-text"}><RollingMoney text={formatMoney(net, FIG)} /></strong></div>
          {lens.estimateShort && <p className="summary-stats-estimate">{lens.estimateShort}</p>}
        </section>
        <IncomeVsExpenseReading ctx={readingCtx} />
        <NetWorthReading ctx={readingCtx} />
        {!desk && side}
      </>
    );
  }

  return (
    <div className="domain-view home-summary" id="home-panel" role="tabpanel" aria-label="Inicio · Resumen">
      <div className={`home-summary-grid ${desk && side ? "has-side" : ""}`.trim()}>
        <div className="home-summary-left">
          <div className="home-summary-viewer">
            <CardCarousel doc={doc} onAdd={onAdd} bare onActiveChange={setKey}
              allItem={{ title: "Cuentas y tarjetas", sub: "Todas", metrics: [{ label: FIGURES.enCuentas.label, value: formatMoney(liquid, FIG) }, { label: FIGURES.deudaTotal.label, value: formatMoney(owed, FIG) }] }} />
          </div>
          {desk && side}
        </div>
        <div className="home-summary-body">{body}</div>
      </div>
    </div>
  );
}
