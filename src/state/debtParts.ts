/* Las partes de la deuda de una tarjeta, en el orden en que se pagan.
 *
 * Lo vencido va aparte. `currentMinor` junta lo que ya venció con el estado
 * cerrado que todavía no vence, y la app fechaba toda la suma con la fecha
 * vencida: S/ 675.66 «venció el 5 jul.» cuando lo vencido eran S/ 283.33 y el
 * resto se paga el 5 nov. (2026-12-23). Una sola función para la fila, la
 * ficha, la hoja de pagar y el estado de cuenta. */
import type { CardCurrencyView, CardView } from "./views";

export type DebtPartKey = "vencido" | "mes" | "proximo" | "luego";

export interface DebtPart {
  key: DebtPartKey;
  label: string;
  amountMinor: number;
  /** La fecha de pago de esta parte; en «luego», la fecha a partir de la cual. */
  date: string;
  /** Lo vencido está en negociación con el banco. */
  aside?: boolean;
}

export const DEBT_PART_LABEL: Record<DebtPartKey, string> = {
  vencido: "Vencido",
  mes: "Pago de este mes",
  proximo: "Pago del próximo mes",
  luego: "Más adelante"
};

export const DEBT_PART_COLOR: Record<DebtPartKey, string> = {
  vencido: "var(--deuda-vencido)",
  mes: "var(--deuda-ahora)",
  proximo: "var(--deuda-proximo)",
  luego: "var(--deuda-luego)"
};

/** Lo del estado cerrado que todavía no vence. */
export const notYetDueMinor = (lane: Pick<CardCurrencyView, "currentMinor" | "overdueMinor">): number =>
  Math.max(0, lane.currentMinor - Math.max(0, lane.overdueMinor));

/** Suman la deuda. «Vencido» sale sólo si lo hay; y con algo vencido, «Pago de
 *  este mes» sale sólo si queda una parte por vencer. */
export const debtParts = (card: Pick<CardView, "dueOfCurrent" | "dueOfNext">, lane: CardCurrencyView): DebtPart[] => {
  const overdueMinor = Math.max(0, Math.min(lane.overdueMinor, lane.currentMinor));
  const part = (key: DebtPartKey, amountMinor: number, date: string): DebtPart => ({ key, label: DEBT_PART_LABEL[key], amountMinor, date });
  return [
    ...(overdueMinor > 0 ? [{ ...part("vencido", overdueMinor, lane.overdueOn ?? card.dueOfCurrent), ...(lane.overdueAside ? { aside: true } : {}) }] : []),
    ...(overdueMinor === 0 || lane.currentMinor > overdueMinor ? [part("mes", lane.currentMinor - overdueMinor, card.dueOfCurrent)] : []),
    part("proximo", lane.nextMinor, card.dueOfNext),
    part("luego", lane.futureMinor, card.dueOfNext)
  ];
};
