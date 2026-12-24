/* «Empezar de cero» en la casa, con su resultado antes de confirmar (2026-12-24).
 *
 * La hoja y el guardado usan la misma función: lo que se ve en «Después» es la
 * cuenta de la casa hecha sobre el libro que se va a guardar, no otra parecida. */
import { addDays, todayISO } from "./dates";
import type { ProfileDocument } from "./model";
import type { Minor } from "./money";
import { nextDeposits } from "./houseCycle";
import { accountBalance, householdCommonAccountId } from "./selectors";

export interface FreshStart {
  date: string;
  /** El saldo de la cuenta común al abrir ese día, si se corrige. */
  balance?: { accountId: string; minor: Minor };
  /** Las compras anteriores dejan de descontarse del próximo depósito. */
  forgive?: boolean;
}

const CLAVES = ["householdFreshStartOn", "householdFreshStartForgive"] as const;

const conPreferencias = (doc: ProfileDocument, at: number, on?: string, forgive?: boolean): ProfileDocument => ({
  ...doc,
  preferences: {
    ...doc.preferences, householdFreshStartOn: on, householdFreshStartForgive: forgive || undefined,
    fieldUpdatedAt: { ...doc.preferences.fieldUpdatedAt, ...Object.fromEntries(CLAVES.map((key) => [key, at])) },
    updatedAt: at
  }
});

export const withFreshStart = (doc: ProfileDocument, start: FreshStart, at: number, checkpointId: string): ProfileDocument => {
  /* El punto de partida es el saldo AL ABRIR el día del corte: se ancla la
     víspera, para que lo que se registre desde el corte se sume encima. */
  const eve = addDays(start.date, -1);
  const accounts = !start.balance ? doc.accounts : doc.accounts.map((account) => account.id !== start.balance!.accountId ? account : {
    ...account, updatedAt: at,
    checkpoints: [...(account.checkpoints ?? []), { id: checkpointId, date: eve < account.openingAsOf ? account.openingAsOf : eve, at, balanceMinor: start.balance!.minor }]
  });
  return conPreferencias({ ...doc, accounts }, at, start.date, start.forgive);
};

/** Quita el corte y el saldo que se escribió con él: los dos llevan la misma marca de tiempo. */
export const withoutFreshStart = (doc: ProfileDocument, at: number): ProfileDocument => {
  const markedAt = doc.preferences.householdFreshStartOn ? doc.preferences.fieldUpdatedAt?.householdFreshStartOn : undefined;
  const accounts = markedAt == null ? doc.accounts : doc.accounts.map((account) => account.checkpoints?.some((cp) => cp.at === markedAt)
    ? { ...account, checkpoints: account.checkpoints.filter((cp) => cp.at !== markedAt), updatedAt: at } : account);
  return conPreferencias({ ...doc, accounts }, at);
};

export interface FreshStartRow { key: string; profileId?: string; beforeMinor: Minor; afterMinor: Minor }

/** La cuenta común y el próximo depósito de cada persona, hoy y después. */
export const freshStartResult = (before: ProfileDocument, after: ProfileDocument, members: string[], asOf = todayISO(), currency = "PEN"): FreshStartRow[] => {
  const commonId = householdCommonAccountId(before, members);
  const then = new Map(nextDeposits(after, members, asOf, currency).map((entry) => [entry.row.profileId, entry.amountMinor]));
  return [
    ...(commonId ? [{ key: "comun", beforeMinor: accountBalance(before, commonId, asOf), afterMinor: accountBalance(after, commonId, asOf) }] : []),
    ...nextDeposits(before, members, asOf, currency).map(({ row, amountMinor }) => ({ key: row.profileId, profileId: row.profileId, beforeMinor: amountMinor, afterMinor: then.get(row.profileId) ?? 0 }))
  ];
};

/** Cuánto bajan los próximos depósitos por las compras de antes de esa fecha: es
 *  lo que deja de descontarse si no se cuentan, medido con la misma cuenta. */
export const discountBefore = (doc: ProfileDocument, members: string[], start: FreshStart, asOf = todayISO(), currency = "PEN"): Minor => {
  const total = (forgive: boolean) => nextDeposits(withFreshStart(doc, { ...start, forgive }, 0, "cp-vista"), members, asOf, currency).reduce((sum, entry) => sum + entry.amountMinor, 0);
  return total(true) - total(false);
};
