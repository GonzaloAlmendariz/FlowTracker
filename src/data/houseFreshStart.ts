/* «Empezar de cero» en la casa, con su resultado antes de confirmar (2026-12-24).
 *
 * La hoja y el guardado usan la misma función: lo que se ve en «Después» es la
 * cuenta de la casa hecha sobre el libro que se va a guardar, no otra parecida. */
import { addDays, todayISO } from "./dates";
import type { ProfileDocument } from "./model";
import type { Minor } from "./money";
import { houseCycle, nextDeposits } from "./houseCycle";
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

/* El saldo nombra a su corte por la fecha. La marca de tiempo de la preferencia
   no sirve para hallarlo: deshacer la vuelve a escribir. */
const delCorte = (date: string) => `corte-${date}-`;

export const withFreshStart = (doc: ProfileDocument, start: FreshStart, at: number, checkpointId: string): ProfileDocument => {
  /* El punto de partida es el saldo AL ABRIR el día del corte: se ancla la
     víspera, para que lo que se registre desde el corte se sume encima. */
  const eve = addDays(start.date, -1);
  /* Una cuenta que abre el día del corte no tiene víspera: el saldo se ancla a las
     cero horas de ese día, o lo ya registrado en él dejaba de contarse. */
  const anchor = (openingAsOf: string) => (eve < openingAsOf ? { date: openingAsOf, at: Math.min(at, Date.parse(`${openingAsOf}T00:00:00-05:00`)) } : { date: eve, at });
  const accounts = !start.balance ? doc.accounts : doc.accounts.map((account) => account.id !== start.balance!.accountId ? account : {
    ...account, updatedAt: at,
    checkpoints: [...(account.checkpoints ?? []).filter((cp) => !cp.id.startsWith(delCorte(start.date))), { id: `${delCorte(start.date)}${checkpointId}`, ...anchor(account.openingAsOf), balanceMinor: start.balance!.minor }]
  });
  return conPreferencias({ ...doc, accounts }, at, start.date, start.forgive);
};

/** Quita el corte y el saldo que se escribió con él: se reconoce por
 *  la fecha del corte o, en los de versiones anteriores, por la marca de tiempo. */
export const withoutFreshStart = (doc: ProfileDocument, at: number): ProfileDocument => {
  const on = doc.preferences.householdFreshStartOn;
  const markedAt = doc.preferences.fieldUpdatedAt?.householdFreshStartOn;
  const suyo = (cp: { id: string; at: number }) => on != null && (cp.id.startsWith(delCorte(on)) || cp.at === markedAt);
  const accounts = doc.accounts.map((account) => account.checkpoints?.some(suyo)
    ? { ...account, checkpoints: account.checkpoints.filter((cp) => !suyo(cp)), updatedAt: at } : account);
  return conPreferencias({ ...doc, accounts }, at);
};

export interface FreshStartRow { key: string; profileId?: string; beforeMinor: Minor; afterMinor: Minor }

const pendingOf = (doc: ProfileDocument, cycle: string, profileId: string, members: string[], asOf: string, currency: string): Minor =>
  houseCycle(doc, cycle, members, asOf, currency).members.find((row) => row.profileId === profileId)?.pendingMinor ?? 0;

/** El ciclo del primer depósito que hay en cualquiera de los dos libros. Uno
 *  cubierto con compras vuelve a estar pendiente si dejan de contarse, y ahí se
 *  compara ese mismo ciclo, no uno con el siguiente. */
const nextOf = (before: ProfileDocument, after: ProfileDocument, profileId: string, members: string[], asOf: string, currency: string): string | undefined =>
  [before, after].flatMap((doc) => nextDeposits(doc, members, asOf, currency).filter((entry) => entry.row.profileId === profileId).map((entry) => entry.cycle)).sort()[0];

/** La cuenta común y el próximo depósito de cada persona, hoy y después. */
export const freshStartResult = (before: ProfileDocument, after: ProfileDocument, members: string[], asOf = todayISO(), currency = "PEN"): FreshStartRow[] => {
  const commonId = householdCommonAccountId(before, members);
  return [
    ...(commonId ? [{ key: "comun", beforeMinor: accountBalance(before, commonId, asOf), afterMinor: accountBalance(after, commonId, asOf) }] : []),
    ...members.flatMap((profileId) => {
      const cycle = nextOf(before, after, profileId, members, asOf, currency);
      return cycle ? [{ key: profileId, profileId, beforeMinor: pendingOf(before, cycle, profileId, members, asOf, currency), afterMinor: pendingOf(after, cycle, profileId, members, asOf, currency) }] : [];
    })
  ];
};

/** Cuánto bajan los próximos depósitos por las compras de antes de esa fecha: es
 *  lo que deja de descontarse si no se cuentan, medido con la misma cuenta. */
export const discountBefore = (doc: ProfileDocument, members: string[], start: FreshStart, asOf = todayISO(), currency = "PEN"): Minor => {
  return freshStartResult(withFreshStart(doc, start, 0, "vista"), withFreshStart(doc, { ...start, forgive: true }, 0, "vista"), members, asOf, currency)
    .reduce((sum, row) => (row.profileId ? sum + row.afterMinor - row.beforeMinor : sum), 0);
};
