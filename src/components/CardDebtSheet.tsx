/* El estado de cuenta de una tarjeta (Gonzalo, 2026-09-25).
 *
 * Empezó como «¿de dónde viene esta deuda?»: su ciclo abrió el 25 y la
 * tarjeta seguía diciendo que debía, sin un solo consumo a la vista, porque
 * eran del estado de cuenta que ya había cerrado. Luego pidió, junto a «Pagar
 * tarjeta», un estado de cuenta con un mini dashboard de la deuda en su propia
 * ventana. Es la misma hoja desde las dos puertas —Inicio › Resumen y Deudas ›
 * Tarjetas— para que las dos digan lo mismo:
 *   - cuánto debes y en qué partes (este mes, el próximo, cuotas por facturar),
 *     cada una con su fecha de pago;
 *   - cuánto de la línea usas;
 *   - cómo viene la deuda;
 *   - en qué se usó lo que falta pagar;
 *   - qué forma cada parte, estado por estado;
 *   - cada compra en cuotas y cuántas ya se facturaron;
 *   - todos los movimientos: compras, devoluciones y pagos, y al final la
 *     deuda que ya traía la tarjeta al registrarla, que no tiene movimientos.
 * La aritmética es `cardDebtBreakdown` y `cardViews`: las mismas cifras que
 * la banda «Cuánto debes» y la fila de Deudas. */

import { useMemo, type CSSProperties } from "react";
import { financialMonthKeyOf, todayISO } from "../data/dates";
import { formatMoney } from "../data/money";
import { dateLong, dayMonthMaybeYear, monthLabelShort } from "../data/format";
import type { ProfileDocument } from "../data/model";
import { cardDebtBreakdown, cardDebtTrend, cardHistory, cardLastClose, cardStatementOf, installmentOutlook, type CardDebtBreakdown, type CardDebtPart } from "../data/selectors";
import { removedQuotasLabel, type CardView } from "../state/views";
import { colorVar } from "../visual-kit/categoryVisual";
import { changeSentence, TrendArea } from "./HomeSummary";
import { DetailSheet } from "./TaskPrimitives";

const PART_TITLE: Record<CardDebtPart["key"], string> = {
  current: "Pago de este mes",
  next: "Pago del próximo",
  later: "Cuotas por facturar"
};

const PART_COLOR: Record<CardDebtPart["key"], string> = {
  current: "var(--color-data-outflow-fill)",
  next: "var(--color-data-outflow-tint-strong)",
  later: "var(--color-data-other-tint-strong)"
};

function partSubtitle(part: CardDebtPart, today: string): string {
  const date = (iso: string) => dayMonthMaybeYear(iso, today);
  if (part.key === "current") return part.closeOn && part.dueOn ? `Estado que cerró el ${date(part.closeOn)} · se paga el ${date(part.dueOn)}` : "";
  if (part.key === "next") return part.closeOn && part.dueOn ? `Estado abierto: cierra el ${date(part.closeOn)} · se paga el ${date(part.dueOn)}` : "Estado abierto";
  return "Cuotas ya pactadas que irán entrando en estados futuros";
}

function partDue(key: CardDebtPart["key"], part: CardDebtPart | undefined, today: string): string {
  if (!part) return key === "later" ? "Sin cuotas pendientes" : "Nada por pagar";
  if (part.key === "later") return "En estados futuros";
  return part.dueOn ? `Se paga el ${dayMonthMaybeYear(part.dueOn, today)}` : "Estado abierto";
}

/* Las tres partes en fila y una barra que las apila: la deuda total se lee de
   una vez, y la barra dice cuánto de ella vence primero. Una tarjeta con
   soles y dólares es UN estado de cuenta: una sola caja, cada cifra con sus
   dos monedas, y una barra por moneda. */
function StatementFigures({ breakdowns, today, note }: { breakdowns: CardDebtBreakdown[]; today: string; note?: string }) {
  const keys: CardDebtPart["key"][] = ["current", "next", "later"];
  const partOf = (b: CardDebtBreakdown, key: CardDebtPart["key"]) => b.parts.find((p) => p.key === key);
  const firstPart = (key: CardDebtPart["key"]) => breakdowns.map((b) => partOf(b, key)).find((p) => p != null);
  const several = breakdowns.length > 1;
  return (
    <section className="statement-figures" aria-label="Resumen de la deuda">
      <div className="statement-total">
        <span className="task-block-label">Deuda total</span>
        <strong>{breakdowns.map((b) => <span key={b.currency}>{formatMoney(b.totalMinor, b.currency)}</span>)}</strong>
        {note && <small>{note}</small>}
      </div>
      <dl className="statement-kpis">
        {keys.map((key) => (
          <div key={key} className="statement-kpi" style={{ "--kpi-swatch": PART_COLOR[key] } as CSSProperties}>
            <dt>{PART_TITLE[key]}</dt>
            <dd>
              {/* Sólo las monedas con algo en esta parte; si ninguna, un cero. */}
              <strong>{(() => {
                const shown = breakdowns.filter((b) => (partOf(b, key)?.amountMinor ?? 0) !== 0);
                return shown.length
                  ? shown.map((b) => <span key={b.currency}>{formatMoney(partOf(b, key)!.amountMinor, b.currency)}</span>)
                  : <span className="is-zero">{formatMoney(0, breakdowns[0]!.currency)}</span>;
              })()}</strong>
              <small>{partDue(key, firstPart(key), today)}</small>
            </dd>
          </div>
        ))}
      </dl>
      {breakdowns.map((b) => {
        const positive = keys.map((key) => Math.max(0, partOf(b, key)?.amountMinor ?? 0));
        /* Con toda la deuda en una sola parte, la barra no reparte nada. */
        if (positive.filter((value) => value > 0).length < 2) return null;
        return (
          <div className="statement-stack-row" key={b.currency}>
            {several && <span className="statement-stack-currency">{b.currency}</span>}
            <div className="statement-stack" role="img" aria-label={keys.map((key, i) => `${PART_TITLE[key]}: ${formatMoney(positive[i], b.currency)}`).join(". ")}>
              {keys.map((key, i) => positive[i] > 0 && <span key={key} style={{ flexGrow: positive[i], background: PART_COLOR[key] }} />)}
            </div>
          </div>
        );
      })}
    </section>
  );
}

export function CardDebtSheet({ doc, card, open, onClose, onOpenDebts, onNoteStatement }: {
  doc: ProfileDocument;
  card: CardView;
  open: boolean;
  onClose: () => void;
  /** Sólo desde Inicio: en Deudas ya estás ahí. */
  onOpenDebts?: () => void;
  /** Abre el formulario del estado del banco. Sólo desde Deudas, donde vive. */
  onNoteStatement?: () => void;
}) {
  const today = todayISO();
  const currencies = card.currencyLanes.map((lane) => lane.currency).join(",");
  const breakdowns = useMemo(
    () => currencies.split(",").map((currency) => cardDebtBreakdown(doc, card.id, today, currency))
      .filter((b): b is CardDebtBreakdown => b != null && (b.totalMinor !== 0 || b.parts.length > 0)),
    [doc, card.id, currencies, today]
  );
  const primary = breakdowns.find((b) => b.currency === card.currency) ?? breakdowns[0];

  const trend = useMemo(() => {
    if (!primary) return [];
    const opened = financialMonthKeyOf(card.openingAsOf, doc.preferences.startDayOfMonth ?? 1);
    return cardDebtTrend(doc, card.id, 6, today, primary.currency).filter((t) => t.month >= opened).map((t) => ({ label: monthLabelShort(t.month), minor: t.minor }));
  }, [doc, card.id, card.openingAsOf, primary, today]);
  const change = primary ? changeSentence(trend, primary.currency, "Tu deuda", false) : null;
  /* Si no se movió, no merece una sección: una nota junto al total basta. */
  const moved = trend.length > 1 && trend[0]!.minor !== trend.at(-1)!.minor;
  const unchangedNote = trend.length > 1 && !moved
    ? `Sin cambios en ${trend.length - 1} ${trend.length - 1 === 1 ? "ciclo" : "ciclos"}` : undefined;

  /* En qué se usó lo que FALTA pagar: los consumos del estado cerrado y del
     abierto. Las cuotas de estados futuros son compras de otro momento. */
  const byCategory = useMemo(() => {
    if (!primary) return [];
    const category = new Map(doc.categories.map((c) => [c.id, c]));
    const sums = new Map<string, number>();
    for (const part of primary.parts) {
      if (part.key === "later") continue;
      for (const line of part.lines) {
        /* Las cuotas que ya traía la tarjeta no tienen categoría: «Sin
           categoría» no diría en qué se usó nada. */
        if (line.kind !== "charge" || !line.categoryId) continue;
        const key = line.categoryId;
        sums.set(key, (sums.get(key) ?? 0) + line.amountMinor);
      }
    }
    return [...sums.entries()].filter(([, minor]) => minor > 0).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, minor]) => {
      const c = category.get(id);
      return { id, name: c?.name ?? "Sin categoría", emoji: c?.emoji, color: c ? colorVar(c.colorRole) : "var(--color-data-other)", minor };
    });
  }, [doc.categories, primary]);
  const categoryScale = Math.max(1, ...byCategory.map((row) => row.minor));

  const history = useMemo(() => cardHistory(doc, card.id), [doc, card.id]);
  const plans = useMemo(
    () => installmentOutlook(doc, today.slice(0, 7), 12, today).plans.filter((plan) => plan.cardId === card.id)
      .sort((a, b) => (a.remainingMinor === 0 ? 1 : 0) - (b.remainingMinor === 0 ? 1 : 0) || b.purchaseDate.localeCompare(a.purchaseDate)),
    [doc, card.id, today]
  );
  /* Lo que la tarjeta ya debía cuando la registraste: no hay movimientos
     detrás, por eso se dice aparte y con su fecha. */
  /* El historial empieza por la deuda que ya traía la tarjeta: sin eso, una
     tarjeta con deuda y sin movimientos decía «0 registros» y la deuda no
     tenía de dónde venir. Va al final (es lo más antiguo) y dice qué es. */
  const movements = useMemo(() => {
    type Row = { id: string; date: string; label: string; amountMinor: number; currency: string; out: boolean; opening?: boolean };
    const opening: Row[] = [
      ...card.currencyLanes.filter((lane) => lane.openingMinor !== 0)
        .map((lane) => ({ id: `apertura-${lane.currency}`, date: card.openingAsOf, label: "Deuda anterior al registro", amountMinor: lane.openingMinor, currency: lane.currency, out: true, opening: true })),
      ...(card.openingInstallments ?? []).map((plan) => ({ id: `plan-${plan.id}`, date: card.openingAsOf, label: `${plan.label} · ${plan.count} cuotas, anterior al registro`, amountMinor: plan.amountMinor * plan.count, currency: plan.currency, out: true, opening: true }))
    ];
    const rows: Row[] = history.map((entry) => ({
      id: entry.id,
      date: entry.date,
      label: `${entry.type === "refund" && !/^devoluci[oó]n/i.test(entry.label) ? "Devolución · " : ""}${entry.label}${entry.installments ? ` · en ${entry.installments} cuotas` : ""}`,
      amountMinor: entry.amountMinor,
      currency: entry.currency,
      out: entry.type === "purchase"
    }));
    return [...rows, ...opening];
  }, [card, history]);
  const usedPercent = card.utilizationPercent;
  const source = doc.creditCards.find((candidate) => candidate.id === card.id);
  const lastClose = cardLastClose(card, today);
  const noted = source && cardStatementOf(source, lastClose);

  return (
    <DetailSheet open={open} title={card.name} onClose={onClose}
      action={onOpenDebts ? <button type="button" className="button-secondary" onClick={() => { onClose(); onOpenDebts(); }}>Ver en Deudas</button> : undefined}>
      <div className="statement">
        <p className="statement-meta"><strong>Estado de cuenta</strong> al {dateLong(today)}<br />{[card.issuerName, `Cierra el ${card.closingDay}`, `Paga el ${card.dueDay}`].filter(Boolean).join(" · ")}</p>

        {breakdowns.length === 0 && <p className="card-ledger-empty">Esta tarjeta no tiene deuda.</p>}
        {breakdowns.length > 0 && <StatementFigures breakdowns={breakdowns} today={today} note={unchangedNote} />}

        {(noted || onNoteStatement) && (
          <section className="statement-section" aria-label="Lo que dice el banco">
            <header className="statement-section-head"><h3>Lo que dice el banco</h3><span>Cerró el {dayMonthMaybeYear(lastClose, today)}</span></header>
            {noted
              ? <dl className="statement-line-figures">
                  <div><dt>Pago total</dt><dd>{Object.entries(noted.totalMinorByCurrency).map(([currency, minor]) => formatMoney(minor, currency)).join(" · ")}</dd></div>
                  <div><dt>Pago mínimo</dt><dd>{noted.minimumMinorByCurrency ? Object.entries(noted.minimumMinorByCurrency).map(([currency, minor]) => formatMoney(minor, currency)).join(" · ") : "Sin anotar"}</dd></div>
                </dl>
              : <p className="card-ledger-empty">Las cifras de arriba las calcula la app con lo que registraste. No incluyen intereses ni comisiones hasta que anotes tu estado de cuenta.</p>}
            {onNoteStatement && <button type="button" className="button-secondary" onClick={() => { onClose(); onNoteStatement(); }}>{noted ? "Corregir estado del banco" : "Anotar estado del banco"}</button>}
          </section>
        )}

        <section className="statement-section" aria-label="Línea de crédito">
          <header className="statement-section-head"><h3>Línea de crédito</h3><span>{formatMoney(card.limitMinor, card.lineCurrency)}</span></header>
          {usedPercent == null
            ? <p className="card-ledger-empty">Línea en otra moneda: falta el tipo de cambio para sumar tus deudas.</p>
            : <>
                <div className="statement-line-track" role="img" aria-label={`${usedPercent}% de la línea usada`}>
                  <span style={{ width: `${Math.min(100, usedPercent)}%`, background: usedPercent >= 70 ? "var(--tone-bad-fill)" : "var(--color-accent-olive)" }} />
                </div>
                <dl className="statement-line-figures">
                  <div><dt>Usada</dt><dd>{usedPercent}%{card.lineDebtMinor != null ? ` · ${formatMoney(card.lineDebtMinor, card.lineCurrency)}` : ""}</dd></div>
                  <div><dt>Disponible</dt><dd>{card.availableMinor != null ? formatMoney(card.availableMinor, card.lineCurrency) : "—"}</dd></div>
                </dl>
              </>}
        </section>

        {change && moved && (
          <section className="statement-section" aria-label="Evolución de la deuda">
            <header className="statement-section-head"><h3>Evolución de la deuda</h3>{breakdowns.length > 1 && <span>{primary!.currency}</span>}</header>
            <p className="detail-conclusion">{change.text}</p>
            <TrendArea points={trend} tone={change.tone} currency={primary!.currency} label={`Deuda de ${card.name} en los últimos ciclos. ${change.text}`} />
          </section>
        )}

        {byCategory.length > 0 && (
          <section className="statement-section" aria-label="En qué se usó">
            <header className="statement-section-head"><h3>En qué se usó</h3><span>Estado cerrado y abierto</span></header>
            <ul className="statement-categories">
              {byCategory.map((row) => (
                <li key={row.id}>
                  <span className="statement-category-name">{row.emoji ? `${row.emoji} ` : ""}{row.name}</span>
                  <span className="statement-category-bar"><span style={{ width: `${(row.minor / categoryScale) * 100}%`, background: row.color }} /></span>
                  <strong>{formatMoney(row.minor, primary!.currency)}</strong>
                </li>
              ))}
            </ul>
          </section>
        )}

        {breakdowns.length > 0 && (
          <section className="statement-section" aria-label="Detalle por estado de cuenta">
            <header className="statement-section-head"><h3>Detalle por estado de cuenta</h3></header>
            {(["current", "next", "later"] as const).map((key) => {
              const parts = breakdowns.map((b) => ({ currency: b.currency, part: b.parts.find((p) => p.key === key) })).filter((entry) => entry.part != null);
              if (parts.length === 0) return null;
              const lines = parts.flatMap(({ currency, part }) => part!.lines.map((line) => ({ ...line, currency })));
              return (
                <div className="card-debt-part" key={key}>
                  <header className="card-debt-part-head">
                    <span><strong>{PART_TITLE[key]}</strong><small>{partSubtitle(parts[0]!.part!, today)}</small></span>
                    <strong className="card-debt-part-amount">{parts.map(({ currency, part }) => <span key={currency}>{formatMoney(part!.amountMinor, currency)}</span>)}</strong>
                  </header>
                  <div className="card-ledger-group">
                    {lines.map((line) => (
                      <div className={`card-ledger-row${line.kind === "carry" ? " is-carry" : ""}`} key={`${line.currency}-${line.id}`}>
                        <time dateTime={line.date}>{line.date ? dayMonthMaybeYear(line.date, today) : ""}</time>
                        <span>
                          {line.label}
                          {line.installment ? ` · cuota ${line.installment.index} de ${line.installment.count}` : ""}
                          {key === "later" && line.billedOn ? ` · estado de ${monthLabelShort(line.billedOn.slice(0, 7))}` : ""}
                        </span>
                        <strong className={line.amountMinor < 0 ? "ledger-in" : "ledger-out"}>{line.amountMinor < 0 ? "−" : ""}{formatMoney(Math.abs(line.amountMinor), line.currency)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {plans.length > 0 && (
          <section className="statement-section" aria-label="Compras en cuotas">
            <header className="statement-section-head"><h3>Compras en cuotas</h3><span>{plans.filter((plan) => plan.remainingMinor !== 0).length} con cuotas pendientes</span></header>
            <ul className="statement-plans">
              {plans.map((plan) => (
                <li key={plan.movementId}>
                  <div className="statement-plan-head">
                    <strong>{plan.label}</strong>
                    <span>{formatMoney(plan.remainingMinor, plan.currency)} por facturar</span>
                  </div>
                  <div className="statement-plan-track" role="img" aria-label={`${plan.paidCount} de ${plan.count} cuotas facturadas`}>
                    {Array.from({ length: plan.count }, (_, index) => <span key={index} className={index < plan.paidCount ? "is-billed" : ""} />)}
                  </div>
                  <small>
                    {plan.paidCount} de {plan.count} cuotas facturadas · {formatMoney(plan.perInstallmentMinor, plan.currency)} cada una
                    {removedQuotasLabel(plan) ? ` · ${removedQuotasLabel(plan)}` : ""}
                    {plan.nextPaidOn ? ` · la siguiente se paga el ${dayMonthMaybeYear(plan.nextPaidOn, today)}` : " · completa"}
                  </small>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="statement-section" aria-label="Todos los movimientos">
          <header className="statement-section-head"><h3>Todos los movimientos</h3><span>{movements.length} {movements.length === 1 ? "registro" : "registros"}</span></header>
          {movements.length === 0
            ? <p className="card-ledger-empty">Aún no hay compras ni pagos con esta tarjeta.</p>
            : <div className="card-ledger-group">
                {movements.map((row) => (
                  <div className={`card-ledger-row${row.opening ? " is-opening" : ""}`} key={row.id}>
                    <time dateTime={row.date}>{dayMonthMaybeYear(row.date, today)}</time>
                    <span>{row.label}</span>
                    <strong className={row.out ? "ledger-out" : "ledger-in"}>{row.out ? "" : "−"}{formatMoney(row.amountMinor, row.currency)}</strong>
                  </div>
                ))}
              </div>}
        </section>
      </div>
    </DetailSheet>
  );
}
