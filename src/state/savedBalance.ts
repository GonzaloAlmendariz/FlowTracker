/* Un pago frente al último saldo del banco que se guardó (DEU-60): si es de
 * antes, ese saldo ya lo incluye; si es del mismo día, lo dice la persona. */
import type { ProfileDocument } from "../data/model";
import { compareISO, todayISO } from "../data/dates";
import { checkpointAt, type Checkpoint } from "../data/selectors";

export interface DebtRef { kind: "card" | "loan"; id: string }
const debtCheckpoint = (doc: ProfileDocument, debt: DebtRef): Checkpoint | undefined =>
  checkpointAt<Checkpoint>(debt.kind === "card" ? doc.creditCards.find((card) => card.id === debt.id)?.checkpoints : doc.loans?.find((loan) => loan.id === debt.id)?.checkpoints);

export interface SavedBalance {
  /** El último saldo guardado que alcanza a esta fecha; sin él no hay nada que decir. */
  at?: number;
  date?: string;
  sameDay: boolean;
  accountKept: boolean;
  debtKept: boolean;
}

export function savedBalanceFor(doc: ProfileDocument, debt: DebtRef, accountId: string, date: string, inBalance: boolean): SavedBalance {
  const reaches = (cp: Checkpoint | undefined) => (cp && date && compareISO(date, cp.date) <= 0 ? cp : undefined);
  const account = reaches(checkpointAt(doc.accounts.find((item) => item.id === accountId)?.checkpoints));
  const owed = reaches(debtCheckpoint(doc, debt));
  const last = [account, owed].filter((cp) => cp != null).sort((a, b) => compareISO(b.date, a.date) || b.at - a.at)[0];
  const kept = (cp: Checkpoint | undefined) => cp != null && (compareISO(date, cp.date) < 0 || inBalance);
  return { at: last?.at, date: last?.date, sameDay: account?.date === date || owed?.date === date, accountKept: kept(account), debtKept: kept(owed) };
}

/** Hoy, salvo que se pague algo vencido antes del último saldo guardado: ese
 *  pago pudo hacerse antes y hay que elegir su fecha. */
export function paymentDateFor(doc: ProfileDocument, debt: DebtRef, overdueOn: string | undefined, today = todayISO()): string {
  const cp = debtCheckpoint(doc, debt);
  return cp && overdueOn && compareISO(overdueOn, cp.date) < 0 ? "" : today;
}

/** El saldo inicial de una cuenta ya trae todo lo anterior a su fecha, pero sin un
 *  saldo guardado después `accountBalance` lo sumaría otra vez. Devuelve esa cuenta. */
export function openingAlreadyHas(doc: ProfileDocument, accountId: string, date: string): ProfileDocument["accounts"][number] | undefined {
  const account = doc.accounts.find((item) => item.id === accountId);
  return account && !account.checkpoints?.length && account.openingBalanceMinor !== 0 && compareISO(date, account.openingAsOf) < 0 ? account : undefined;
}

/** La hora de un saldo guardado, HH:MM, para compararla con la de un movimiento. */
export const horaDelSaldo = (at: number): string => { const d = new Date(at); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

/** Los saldos guardados a distinta hora, del más antiguo al más nuevo: uno por minuto. */
export const horasDistintas = (horas: readonly number[]): number[] =>
  [...horas].sort((a, b) => a - b).filter((at, i, todas) => i === 0 || horaDelSaldo(at) !== horaDelSaldo(todas[i - 1]!));

/** Qué se guarda según el primer saldo que ya incluía el movimiento. Lo incluido en
 *  un saldo lo está también en los que se guardaron después. */
export const marcaDelSaldo = (horas: readonly number[], primero: number | undefined): { inBalance: boolean; inBalanceFrom?: number } =>
  primero == null ? { inBalance: false } : { inBalance: true, ...(horas.some((at) => at < primero) ? { inBalanceFrom: primero } : {}) };

export interface SavedAccount { name: string; date: string; at: number; sameDay: boolean }
/** El último saldo guardado de una cuenta, si alcanza a un movimiento de esa fecha.
 *  Con otra fecha posterior al saldo, o ya contado en él (`createdAt`), no hay nada que decir. */
export function savedAccountFor(doc: ProfileDocument, accountId: string, date: string, createdAt?: number): SavedAccount | undefined {
  const account = doc.accounts.find((item) => item.id === accountId);
  const cp = checkpointAt(account?.checkpoints);
  if (!account || !cp || !date || compareISO(date, cp.date) > 0) return undefined;
  const sameDay = cp.date === date;
  return sameDay && createdAt != null && createdAt <= cp.at ? undefined : { name: account.name, date: cp.date, at: cp.at, sameDay };
}
