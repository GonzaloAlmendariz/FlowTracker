/* El saldo con que cierra un ciclo de la casa y qué se hizo con él (CAS-70). */
import { addDays, compareISO, financialMonthKeyOf, financialMonthRange, todayISO } from "./dates";
import { houseCycle, houseFund, isSaldoTransfer, saldoCreditsOf, type AbonoMember } from "./houseCycle";
import type { Account, ProfileDocument } from "./model";
import type { Minor } from "./money";
import { accountBalance, householdCommonAccountId, householdContributions, isLive, shareOut, VIGENCIA_DESDE } from "./selectors";

export type SaldoDestino = "conservar" | "descontar" | "ahorro";

export interface HouseSaldo {
  /** El ciclo que cerró con ese saldo. */
  cycle: string;
  amountMinor: Minor;
  destino: SaldoDestino;
  /** El ciclo cuyos depósitos bajan si se descuenta: el actual, o el siguiente si alguien ya depositó. */
  discountCycle: string;
  /** Lo que baja el depósito de cada persona, en proporción a su parte del ciclo cerrado. */
  parts: { profileId: string; amountMinor: Minor }[];
  accountId: string;
  /** La cuenta de ahorro de la casa, si existe. */
  savings?: Account;
  /** La cuenta común dispone hoy del monto. */
  canSave: boolean;
  /** El descuento ya se usó en un depósito. */
  locked: boolean;
}

/** Un saldo menor no se anuncia. */
export const SALDO_MINIMO: Minor = 5_000;

/* Lo que la cuenta común ya debe devolver o descontar: no es saldo de nadie. */
const comprometido = (rows: AbonoMember[]): Minor =>
  rows.reduce((total, row) => total + Math.max(0, row.nextCreditMinor) + Math.max(0, row.owedBackPendingMinor) + row.carryOutMinor, 0);

/** Lo que dejó un ciclo: lo que entró a la cuenta común menos lo que salió, sin
 *  los pagos pendientes ni lo que falta descontar. Lo de ciclos anteriores no
 *  entra. Un ajuste del saldo que lo sube no se le atribuye al ciclo, y uno que
 *  lo baja sí: era un gasto sin registrar. */
const leftOver = (doc: ProfileDocument, cycle: string, members: string[], accountId: string, currency: string): Minor => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const { startDate, endDate } = financialMonthRange(cycle, startDay);
  const before = addDays(startDate, -1);
  const previous = financialMonthKeyOf(before, startDay);
  const next = financialMonthKeyOf(addDays(endDate, 1), startDay);
  const plain = { ...doc, accounts: doc.accounts.map((account) => (account.id === accountId ? { ...account, checkpoints: undefined } : account)) };
  const opened = compareISO(doc.accounts.find((account) => account.id === accountId)!.openingAsOf, before) > 0;
  const flow = (book: ProfileDocument) => accountBalance(book, accountId, endDate)
    - (opened ? doc.accounts.find((account) => account.id === accountId)!.openingBalanceMinor : accountBalance(book, accountId, before));

  /* Un depósito cuenta en su ciclo aunque se haga antes o después. */
  const outside = (key: string, counts: (date: string) => boolean) => householdContributions(doc, key, members, currency)
    .reduce((total, entry) => (entry.accountId === accountId && counts(entry.date) ? total + entry.amountMinor : total), 0);
  const inside = (date: string) => compareISO(date, startDate) >= 0 && compareISO(date, endDate) <= 0;
  const moved = outside(cycle, (date) => !inside(date)) - outside(previous, inside) - outside(next, inside);

  /* Pasar a Ahorro el saldo de otro ciclo no es un gasto de éste. */
  const saved = doc.movements.reduce((total, m) => (isSaldoTransfer(m) && m.from.id === accountId && inside(m.date) ? total + m.amountMinor : total), 0);
  const view = houseCycle(doc, cycle, members, endDate, currency);
  const discounted = view.members.reduce((total, row) => total + row.saldoMinor, 0);
  // Un pago pendiente tiene fecha. Una partida suelta sin gasto es presupuesto sin usar.
  const unpaid = view.partidas.reduce((total, partida) => (partida.kind === "fecha" && partida.dueOn && partida.included && !partida.paid ? total + partida.plannedMinor : total), 0);
  return Math.min(flow(plain), flow(doc)) + moved + saved + discounted - unpaid
    - comprometido(view.members) + comprometido(houseCycle(doc, previous, members, before, currency).members);
};

/** El saldo del último ciclo cerrado, con su destino. Ausente si es menor a S/ 50. */
export const houseSaldo = (doc: ProfileDocument, members: string[], asOf = todayISO(), currency = "PEN"): HouseSaldo | undefined => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const current = financialMonthKeyOf(asOf, startDay);
  const currentRange = financialMonthRange(current, startDay);
  const cycle = financialMonthKeyOf(addDays(currentRange.startDate, -1), startDay);
  const { startDate } = financialMonthRange(cycle, startDay);
  if (compareISO(startDate, VIGENCIA_DESDE) < 0) return undefined;
  const cut = doc.preferences.householdFreshStartOn;
  if (cut && compareISO(cut, startDate) > 0) return undefined;
  const accountId = householdCommonAccountId(doc, members);
  const common = doc.accounts.find((account) => account.id === accountId);
  if (!accountId || common?.currency !== currency) return undefined;

  const transfer = doc.movements.filter(isSaldoTransfer).find((m) => m.saldoOf === cycle);
  const credits = members.flatMap((profileId) => saldoCreditsOf(doc, profileId).filter((credit) => credit.closed === cycle).map((credit) => ({ profileId, ...credit })));
  const amountMinor = transfer ? transfer.amountMinor
    : credits.length ? credits.reduce((total, credit) => total + credit.amountMinor, 0)
      : Math.min(leftOver(doc, cycle, members, accountId, currency), houseFund(doc, members, asOf, currency));
  if (!transfer && !credits.length && amountMinor < SALDO_MINIMO) return undefined;

  const deposited = (key: string) => householdContributions(doc, key, members, currency).length > 0;
  const discountCycle = credits[0]?.cycle ?? (deposited(current) ? financialMonthKeyOf(addDays(currentRange.endDate, 1), startDay) : current);
  const shares = houseCycle(doc, cycle, members, asOf, currency).members.map((row) => row.shareMinor);
  const divided = shareOut(amountMinor, shares.some((share) => share > 0) ? shares : members.map(() => 1));
  return {
    cycle, amountMinor, accountId, discountCycle,
    destino: transfer ? "ahorro" : credits.length ? "descontar" : "conservar",
    parts: members.map((profileId, index) => ({ profileId, amountMinor: credits.length ? credits.find((credit) => credit.profileId === profileId)?.amountMinor ?? 0 : divided[index] ?? 0 })),
    savings: doc.accounts.filter((account) => isLive(account) && !account.archived && account.id !== accountId && account.liquidity === "ahorro" && account.currency === currency)
      .sort((a, b) => (a.id < b.id ? -1 : 1))[0],
    canSave: transfer != null || accountBalance(doc, accountId, asOf) >= amountMinor,
    locked: credits.length > 0 && deposited(discountCycle)
  };
};
