/* Inicio › «En tus cuentas hoy» y «Últimos movimientos» (Gonzalo,
 * 2026-12-13, opción A de la maqueta): «no hay nada que me diga cuánto tengo
 * ahora», «cuánto representa en la suma de entre mis distintas cuentas» y
 * «cuáles han sido los últimos movimientos principales».
 *
 * Arriba de la proyección: el total de hoy, la parte de cada cuenta en una
 * barra y una fila por cuenta. Tocar una cuenta la elige en el selector de
 * Inicio, como elegirla arriba. Debajo, los cinco movimientos más recientes ya
 * ocurridos, con un filtro de ingresos y gastos. Las transferencias entre tus
 * propias cuentas no están: la lista de la app ya las deja fuera. */

import { useMemo, useState, type CSSProperties } from "react";
import { cashNow, type CashNowAccount } from "../data/cashNow";
import { FIGURES, moneyLens } from "../data/figures";
import { formatMoney } from "../data/money";
import { todayISO } from "../data/dates";
import type { ProfileDocument } from "../data/model";
import type { DisplayCategory, DisplayTx } from "../state/display";
import { colorVar } from "../visual-kit/categoryVisual";
import { RollingMoney } from "./RollingMoney";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { TransactionList } from "./TransactionList";
import { IconEdit, IconOpen } from "../visual-kit/icons";

/** «0%» junto a S/ 119.85 dice que ahí no hay nada: lo que no llega al uno se dice «<1%». */
const shareLabel = (row: CashNowAccount) => row.sharePercent == null ? "" : row.sharePercent === 0 && row.minor > 0 ? "<1%" : `${row.sharePercent}%`;
type Role = Parameters<typeof colorVar>[0];
/* Tres cuentas del mismo banco guardan el mismo color y la barra era un solo
   bloque verde. La primera conserva el suyo; las demás toman uno libre. */
const SPARE_ROLES: Role[] = ["transport", "food", "education", "housing", "leisure", "services", "health"];
/* Ingreso y ahorro comparten verde en la paleta de datos. */
const toneOf = (role: string) => (role === "savings" ? "income" : role);
export const accountColors = (rows: readonly { id: string; colorRole: string }[]): Map<string, string> => {
  const out = new Map<string, string>();
  const used = new Set<string>();
  const repeated: string[] = [];
  for (const row of rows) {
    const tone = toneOf(row.colorRole);
    if (used.has(tone)) repeated.push(row.id); else { used.add(tone); out.set(row.id, colorVar(row.colorRole as Role)); }
  }
  for (const id of repeated) {
    const role = SPARE_ROLES.find((option) => !used.has(option)) ?? "other";
    used.add(role);
    out.set(id, colorVar(role));
  }
  return out;
};

export function CashNowCard({ doc, baseCurrency, onOpenAccount, onAdjust, today = todayISO() }: {
  doc: ProfileDocument;
  baseCurrency: string;
  /** Elige la cuenta en el selector de Inicio. */
  onOpenAccount: (accountId: string) => void;
  /** Corrige el saldo de esa cuenta, desde el lápiz de su fila. */
  onAdjust?: (accountId: string) => void;
  today?: string;
}) {
  const lens = useMemo(() => moneyLens(doc, baseCurrency), [doc, baseCurrency]);
  const now = useMemo(() => cashNow(lens.doc, lens.currency, today), [lens, today]);
  const colors = useMemo(() => accountColors(now.accounts), [now]);
  const colorOf = (row: CashNowAccount) => colors.get(row.id) ?? "var(--color-data-other)";
  if (now.accounts.length === 0 && now.foreign.length === 0) return null;
  const m = (minor: number) => formatMoney(minor, now.currency);
  const shared = now.accounts.filter((row) => row.sharePercent != null);
  const foreignLine = now.foreign.map((entry) => entry.accounts.length === 1
    ? `${formatMoney(entry.totalMinor, entry.currency)} en ${entry.accounts[0].name}`
    : `${formatMoney(entry.totalMinor, entry.currency)} en ${entry.accounts.length} cuentas`).join(" y ");

  return (
    <section className="house-card cash-now" aria-label={`${FIGURES.enCuentas.label} hoy`}>
      <span className="house-eyebrow">{FIGURES.enCuentas.label} hoy</span>
      <div className="personal-available-figure">
        <strong><RollingMoney rueda="cuentas" text={m(now.totalMinor)} /></strong>
      </div>
      {foreignLine && <span className="cash-now-note">y {foreignLine}</span>}
      {lens.combined && lens.estimateShort && <span className="cash-now-note">{lens.estimateShort}</span>}
      {shared.length > 1 && (
        <span className="personal-stack" role="img" aria-label={shared.map((row) => `${row.name} ${row.sharePercent}%`).join(", ")}>
          {shared.map((row) => <i key={row.id} style={{ width: `${row.sharePercent}%`, background: colorOf(row) }} />)}
        </span>
      )}
      {now.accounts.length > 0 && (
        <ul className="cash-now-rows">
          {now.accounts.map((row) => (
            <li key={row.id} className={onAdjust ? "has-ajuste" : undefined}>
              <button type="button" className="cash-now-row" onClick={() => onOpenAccount(row.id)} aria-label={`Ver ${row.name}: ${m(row.minor)}${row.sharePercent != null ? `, ${shareLabel(row)} del total` : ""}`}>
                <span className="cash-now-dot" style={{ ["--dot" as string]: colorOf(row) } as CSSProperties} aria-hidden="true" />
                <span className="cash-now-name"><b>{row.name}</b>{(row.archived || row.bankName) && <small>{row.archived ? "Archivada" : row.bankName}</small>}</span>
                <strong className={row.minor < 0 ? "is-negative" : undefined}>{m(row.minor)}</strong>
                {!onAdjust && <span className="cash-now-share">{shareLabel(row)}</span>}
              </button>
              {onAdjust && (row.archived ? <span /> : <button type="button" className="icon-button cash-now-ajuste" onClick={() => onAdjust(row.id)} aria-haspopup="dialog" aria-label={`Ajustar saldo de ${row.name}`} title="Ajustar saldo"><IconEdit size={16} aria-hidden="true" /></button>)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export type RecentFilter = "todos" | "ingresos" | "gastos";
const FILTERS: Array<{ key: RecentFilter; label: string }> = [
  { key: "todos", label: "Todos" },
  { key: "ingresos", label: "Ingresos" },
  { key: "gastos", label: "Gastos" }
];

/** Los cinco movimientos más recientes que ya ocurrieron. Lo fechado adelante
 *  (un sueldo registrado para el 25) no es un «último» movimiento. */
export const recentMovements = (transactions: DisplayTx[], filter: RecentFilter, today: string, count = 5): DisplayTx[] =>
  recentPool(transactions, filter, today).slice(0, count);

/** De dónde salen esos cinco: con esto el total de un día cuenta el día entero
 *  aunque sólo quepan algunas de sus filas. */
const recentPool = (transactions: DisplayTx[], filter: RecentFilter, today: string): DisplayTx[] =>
  transactions
    .filter((tx) => tx.date <= today)
    .filter((tx) => filter === "todos" || (filter === "ingresos" ? tx.type === "income" : tx.type !== "income"));

export function RecentMovesPanel({ transactions, categories, onEdit, onDelete, onSeeAll, onAdd, today = todayISO() }: {
  /** Todos los movimientos, del más nuevo al más viejo (`displayTransactions`). */
  transactions: DisplayTx[];
  categories: DisplayCategory[];
  onEdit?: (transaction: DisplayTx) => void;
  onDelete?: (id: string) => boolean;
  /** Recibe el filtro puesto: «Ver todos» con Ingresos marcado abre los ingresos. */
  onSeeAll: (filter: RecentFilter) => void;
  onAdd: () => void;
  today?: string;
}) {
  const [filter, setFilter] = useState<RecentFilter>("todos");
  const pool = useMemo(() => recentPool(transactions, filter, today), [transactions, filter, today]);
  const rows = pool.slice(0, 5);
  return (
    <DomainPanel className="cash-now-recent">
      <PanelHeading title="Últimos movimientos">
        <button type="button" className="pill-button" onClick={() => onSeeAll(filter)}>Ver todos <IconOpen size={14} aria-hidden="true" /></button>
      </PanelHeading>
      <div className="panel-body">
        <div className="house-seg" role="group" aria-label="Filtrar movimientos">
          {FILTERS.map((option) => (
            <button key={option.key} type="button" aria-pressed={filter === option.key} onClick={() => setFilter(option.key)}>{option.label}</button>
          ))}
        </div>
        <TransactionList transactions={rows} categories={categories} onEdit={onEdit} onDelete={onDelete} showDate byDay={false}
          emptyLabel={filter === "ingresos" ? "Aún no hay ingresos registrados" : filter === "gastos" ? "Aún no hay gastos registrados" : "Aún no hay movimientos"}
          emptyDetail="Los registros aparecen aquí y se corrigen al tocarlos."
          emptyAction={filter === "todos" ? onAdd : undefined} emptyActionLabel="Registrar un gasto" />
      </div>
    </DomainPanel>
  );
}
