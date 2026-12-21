/* «Este ciclo» de UNA cuenta (Inicio, con una cuenta elegida).
 *
 * Decía «Ingresos» y «Salidas» leyendo sólo ingresos y gastos en soles. Una
 * cuenta en dólares salía «sin movimientos» aunque los tuviera, y en la de
 * sueldo faltaba lo que más plata saca: pagar la tarjeta, pasar a ahorros, el
 * abono a la casa. Entró 7,700 y salió 870 no explicaba el saldo de al lado.
 *
 * Aquí se cuenta lo que cuenta un banco: toda la plata que entró y salió de esa
 * cuenta, en SU moneda y hasta hoy. Sin puntos de partida de por medio,
 * saldo inicial + entró − salió = saldo. */
import { compareISO, isWithinRange } from "./dates";
import type { ProfileDocument } from "./model";
import type { Minor } from "./money";
import { isLive } from "./selectors";

export interface AccountFlow {
  inMinor: Minor;
  outMinor: Minor;
  /** De lo que entró y salió, lo que NO es ingreso ni gasto: pagos de tarjeta, metas, otras cuentas.
   *  Lo que pones para la casa no va aquí: se lee como gasto tuyo (data/houseSpending). */
  transferInMinor: Minor;
  transferOutMinor: Minor;
}

export const accountFlow = (doc: ProfileDocument, accountId: string, range: { startDate: string; endDate: string }, today: string): AccountFlow => {
  const own = (ref: { kind: string; id: string; profileId?: string }) =>
    ref.kind === "account" && ref.id === accountId && (ref.profileId == null || ref.profileId === doc.profileId);
  const otherBook = (ref: { profileId?: string }) => ref.profileId != null && ref.profileId !== doc.profileId;
  const flow: AccountFlow = { inMinor: 0, outMinor: 0, transferInMinor: 0, transferOutMinor: 0 };
  for (const m of doc.movements) {
    if (!isLive(m) || !isWithinRange(m.date, range) || compareISO(m.date, today) > 0) continue;
    if (m.kind === "income") { if (m.accountId === accountId) flow.inMinor += m.amountMinor; continue; }
    if (m.kind === "expense") {
      if (m.paymentMethod !== "debit" || m.accountId !== accountId) continue;
      if (m.refundOf) flow.inMinor += m.amountMinor; else flow.outMinor += m.amountMinor;
      continue;
    }
    if (own(m.from)) { flow.outMinor += m.amountMinor; if (!otherBook(m.to)) flow.transferOutMinor += m.amountMinor; }
    if (own(m.to)) { const received = m.amountToMinor ?? m.amountMinor; flow.inMinor += received; if (!otherBook(m.from)) flow.transferInMinor += received; }
  }
  return flow;
};
