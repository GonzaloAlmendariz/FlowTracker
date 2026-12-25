/* Inicio › Resumen (Gonzalo, 2026-12-23: «el inicio es súper largo»; aprobó la
 * maqueta el mismo día).
 *
 * Lo que antes eran seis secciones abiertas, una bajo otra, es una fila cada
 * una: su nombre, un dato y su monto. Tocarla abre en una hoja la misma sección
 * de siempre, sin quitarle nada. Las cifras salen de las mismas funciones que
 * usa esa sección, para que la fila y su detalle digan lo mismo. */
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { cashNow } from "../data/cashNow";
import { addDays } from "../data/dates";
import { FIGURES, moneyLens } from "../data/figures";
import { dayMonthLabel } from "../data/format";
import { householdAsSpending } from "../data/houseSpending";
import { juntaReading, juntasOf } from "../data/juntas";
import type { ProfileDocument } from "../data/model";
import { formatMoney } from "../data/money";
import { PAYMENT_DAYS, categoryReading, comparisonHolds, debtReading, juntarMonedasDeTarjeta, notInPending, paymentsAhead } from "../data/readings";
import type { KnownCashEvent } from "../data/selectors";
import type { SavingsRoom } from "../data/savingsRoom";
import type { DisplayTx } from "../state/display";
import { IconOpen } from "../visual-kit/icons";
import { recentMovements } from "./CashNow";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { DetailSheet } from "./TaskPrimitives";
import { Glifo } from "./Glifo";

export type DigestId = "cuentas" | "gasto" | "movimientos" | "pagos" | "ahorro" | "deuda" | "junta";

interface DigestRow { id: DigestId; name: string; note: string; amounts: string[]; glyph: string; tone: string }

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function digestRows({ doc, spendDoc, monthKey, today, currency, transactions, savings, houseEvents }: {
  doc: ProfileDocument; spendDoc: ProfileDocument; monthKey: string; today: string; currency: string;
  transactions?: readonly DisplayTx[]; savings?: SavingsRoom | null;
  /** Los aportes a la casa, que viven en otro libro. */
  houseEvents?: readonly KnownCashEvent[];
}): DigestRow[] {
  const rows: DigestRow[] = [];
  const lens = moneyLens(doc, currency);
  const cash = cashNow(lens.doc, lens.currency, today);
  const shown = new Set([...cash.accounts, ...cash.foreign.flatMap((entry) => entry.accounts)].map((account) => account.id));
  /* Aquí entran los dólares y en «Disponible» no: la fila lo dice. */
  const mixed = new Set(doc.accounts.filter((account) => shown.has(account.id)).map((account) => account.currency));
  if (cash.accounts.length > 0 || cash.foreign.length > 0) {
    rows.push({
      id: "cuentas", name: FIGURES.enCuentas.label, glyph: "💳", tone: "var(--cat-transport)",
      note: mixed.size === 2 && mixed.has("PEN") && mixed.has("USD") ? "Soles y dólares" : count(shown.size, "cuenta", "cuentas"),
      amounts: [formatMoney(cash.totalMinor, cash.currency), ...cash.foreign.map((entry) => formatMoney(entry.totalMinor, entry.currency))]
    });
  }

  const reading = categoryReading(householdAsSpending(spendDoc), monthKey, "expense", currency, today);
  const purchases = reading.rows.reduce((total, row) => total + row.count, 0);
  const change = reading.comparable && reading.previousToDateMinor > 0 && comparisonHolds(doc, monthKey, today)
    ? Math.round(((reading.totalMinor - reading.aheadMinor - reading.previousToDateMinor) / reading.previousToDateMinor) * 100) : null;
  rows.push({
    id: "gasto", name: "Gasto del ciclo", glyph: "🧾", tone: "var(--cat-food)",
    note: change == null ? purchases > 0 ? count(purchases, "compra", "compras") : reading.totalMinor > 0 ? "Por categoría" : "Sin gastos" : change === 0 ? "Igual que el anterior" : `${Math.abs(change)}% ${change > 0 ? "más" : "menos"}`,
    amounts: [formatMoney(reading.totalMinor, currency)]
  });

  const last = transactions ? recentMovements([...transactions], "todos", today, 1)[0] : undefined;
  if (last) {
    rows.push({
      id: "movimientos", name: "Movimientos", note: last.description, glyph: "🔁", tone: "var(--cat-housing)",
      amounts: [`${last.type === "income" || last.refund ? "+" : "−"}${formatMoney(Math.round(last.amount * 100), last.currency)}`]
    });
  }

  /* Lo vencido no se repite: está en los pendientes. */
  const payments = juntarMonedasDeTarjeta(paymentsAhead(doc, today, houseEvents).filter(notInPending));
  const next = payments[0];
  rows.push({
    id: "pagos", name: "Próximos pagos", glyph: "📅", tone: "var(--cat-leisure)",
    note: next ? `${next.kind === "casa" ? "Casa" : next.label}, ${next.overdue ? "vencido" : next.kind === "junta" && next.daysAway < 0 ? "pendiente" : dayMonthLabel(next.date)}${payments.length > 1 ? ` y ${payments.length - 1} más` : ""}` : `Ninguno hasta el ${dayMonthLabel(addDays(today, PAYMENT_DAYS))}`,
    amounts: next?.open ? ["Por definir"] : next ? [next, ...(next.otrasMonedas ?? [])].map((amount) => formatMoney(amount.amountMinor, amount.currency)) : []
  });

  if (savings) rows.push({ id: "ahorro", name: "Capacidad de ahorro", note: savings.goals.length ? count(savings.goals.length, "ahorro", "ahorros") : "Sin ahorros", glyph: "🎯", tone: "var(--cat-income)", amounts: [formatMoney(savings.roomMinor, savings.currency)] });

  const debt = debtReading(doc, today);
  if (debt.byCurrency.length > 0) {
    rows.push({ id: "deuda", name: "Deuda total", note: count(debt.cards + debt.loans + debt.juntas, "deuda", "deudas"), glyph: "🏦", tone: "var(--cat-debt)", amounts: debt.byCurrency.map((entry) => formatMoney(entry.totalMinor, entry.currency)) });
  }
  /* Una junta cambia de lado al recibir el pozo: suma en el patrimonio o en la deuda. */
  const juntas = juntasOf(doc).map((junta) => juntaReading(doc, junta.id, today)!).filter((reading) => reading.balanceMinor !== 0);
  if (juntas.length > 0) {
    const favor = juntas.filter((reading) => reading.balanceMinor > 0);
    const owed = juntas.filter((reading) => reading.balanceMinor < 0);
    const mine = favor.length > 0 ? favor : owed;
    const sums = new Map<string, number>();
    for (const reading of mine) sums.set(reading.junta.currency, (sums.get(reading.junta.currency) ?? 0) + Math.abs(reading.balanceMinor));
    rows.push({
      id: "junta", name: favor.length > 0 ? "A favor en juntas" : "Por pagar en juntas", glyph: "🤝", tone: "var(--cat-transport)",
      note: favor.length > 0 && owed.length > 0 ? `${count(owed.length, "junta", "juntas")} por pagar` : juntas.length === 1 ? juntas[0]!.junta.name : count(juntas.length, "junta", "juntas"),
      amounts: [...sums].map(([code, minor]) => formatMoney(minor, code))
    });
  }
  return rows;
}

export function HomeDigest({ detail, actions = {}, ...data }: Parameters<typeof digestRows>[0] & {
  /** La sección completa que abre cada fila. */
  detail: (id: DigestId, close: () => void) => ReactNode;
  /** El botón de la cabecera de la hoja, si esa sección tiene uno. */
  actions?: Partial<Record<DigestId, { label: string; run: () => void }>>;
}) {
  const { doc, spendDoc, monthKey, today, currency, transactions, savings, houseEvents } = data;
  const rows = useMemo(() => digestRows({ doc, spendDoc, monthKey, today, currency, transactions, savings, houseEvents }), [doc, spendDoc, monthKey, today, currency, transactions, savings, houseEvents]);
  const [openId, setOpenId] = useState<DigestId | null>(null);
  const close = () => setOpenId(null);
  const open = rows.find((row) => row.id === openId);
  const action = openId ? actions[openId] : undefined;
  return (
    <DomainPanel className="home-digest">
      <PanelHeading title="Resumen" />
      <ul className="panel-body home-digest-rows">
        {rows.map((row) => (
          <li key={row.id}>
            <button type="button" className="home-digest-row" onClick={() => setOpenId(row.id)} aria-haspopup="dialog">
              <span className="home-digest-glyph" style={{ "--tono": row.tone } as CSSProperties} aria-hidden="true"><Glifo emoji={row.glyph} /></span>
              <span className="home-digest-name"><b>{row.name}</b><small>{row.note}</small></span>
              <span className="home-digest-amount">{row.amounts.map((amount) => <b key={amount}>{amount}</b>)}</span>
              <IconOpen size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <DetailSheet open={open != null} title={open?.name ?? "Resumen"} onClose={close}
        action={action ? <button type="button" className="pill-button" onClick={action.run}>{action.label}</button> : undefined}>
        {open && <div className="home-summary home-digest-sheet">{detail(open.id, close)}</div>}
      </DetailSheet>
    </DomainPanel>
  );
}
