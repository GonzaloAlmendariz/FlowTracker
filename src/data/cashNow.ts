/* «¿Cuánto tengo ahora?» (Gonzalo, 2026-12-13): Inicio decía cuánto puedes
 * gastar hasta el sueldo y cuánto te faltaría, pero no cuánto tienes hoy ni
 * en qué cuentas está. Esto lo responde con la MISMA cifra que ya usa la app
 * («En tus cuentas», `liquidBalancesByCurrency`, de la que parte la
 * proyección), partida por cuenta: la suma de las partes es el total, sin
 * redondeos que la descuadren.
 *
 * Qué entra: las cuentas vivas que no son CTS ni detracciones, como en el
 * total. Una cuenta en cero no ocupa fila. Una cuenta en rojo resta del total
 * y se lista, pero no tiene parte en la barra: una parte negativa no se dibuja.
 * Las otras monedas no se suman (el lente ya convirtió el documento si así lo
 * pide la preferencia): van aparte, cada una con su total. */

import type { ProfileDocument } from "./model";
import type { Minor } from "./money";
import { accountBalance, isLive } from "./selectors";
import { todayISO } from "./dates";

export interface CashNowAccount {
  id: string;
  name: string;
  bankName?: string;
  /** Archivada con saldo: suma en el total y se dice que está archivada. */
  archived?: boolean;
  colorRole: string;
  minor: Minor;
  /** Su parte del total en puntos enteros; las partes suman 100. Sin parte si el saldo es negativo o el total no es positivo. */
  sharePercent?: number;
}

export interface CashNowForeign {
  currency: string;
  totalMinor: Minor;
  accounts: CashNowAccount[];
}

export interface CashNow {
  currency: string;
  totalMinor: Minor;
  /** De mayor a menor saldo. */
  accounts: CashNowAccount[];
  /** Cuentas en otras monedas, una entrada por moneda. */
  foreign: CashNowForeign[];
}

const spendable = (doc: ProfileDocument) => doc.accounts.filter((account) =>
  isLive(account) && account.liquidity !== "cts" && account.liquidity !== "detracciones");

/** Partes enteras que suman 100 (resto mayor): 53.9 / 35.4 / 7.8 / 2.8 da 54 / 35 / 8 / 3. */
export const wholeShares = (values: Minor[]): number[] => {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return values.map(() => 0);
  const exact = values.map((value) => (value / total) * 100);
  const floors = exact.map(Math.floor);
  let left = 100 - floors.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, index) => ({ index, rest: value - floors[index] })).sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order) {
    if (left <= 0) break;
    floors[index] += 1;
    left -= 1;
  }
  return floors;
};

const byCurrency = (doc: ProfileDocument, currency: string, asOf: string): { totalMinor: Minor; accounts: CashNowAccount[] } => {
  const rows = spendable(doc).filter((account) => account.currency === currency)
    .map((account) => ({ id: account.id, name: account.name, bankName: account.bankName, archived: account.archived, colorRole: account.colorRole, minor: accountBalance(doc, account.id, asOf) }));
  const totalMinor = rows.reduce((sum, row) => sum + row.minor, 0);
  const shown = rows.filter((row) => row.minor !== 0).sort((a, b) => b.minor - a.minor || a.name.localeCompare(b.name, "es"));
  const positive = shown.filter((row) => row.minor > 0);
  const shares = totalMinor > 0 ? wholeShares(positive.map((row) => row.minor)) : [];
  const shareOf = new Map(positive.map((row, index) => [row.id, shares[index]]));
  return { totalMinor, accounts: shown.map((row) => ({ ...row, sharePercent: shareOf.get(row.id) })) };
};

/** Lo que tienes hoy en tus cuentas de uso diario, y cuánto aporta cada una. */
export const cashNow = (doc: ProfileDocument, currency: string, asOf: string = todayISO()): CashNow => {
  const main = byCurrency(doc, currency, asOf);
  const others = [...new Set(spendable(doc).map((account) => account.currency).filter((code) => code !== currency))].sort();
  const foreign = others.map((code) => ({ currency: code, ...byCurrency(doc, code, asOf) })).filter((entry) => entry.accounts.length > 0);
  return { currency, ...main, foreign };
};
