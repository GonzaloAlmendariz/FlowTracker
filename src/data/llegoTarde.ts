/* Lo que otro aparato registró ANTES de «Empezar de nuevo» y subió después.
 *
 * Los saldos escritos en la guía ya lo incluyen. La deuda de una tarjeta o un
 * préstamo no: se fijó con lo que este libro sabía ese día. No se puede saber si
 * la persona ya lo tenía en cuenta, así que aquí solo se dice qué llegó. */
import type { Movement, OpeningOverdue, ProfileDocument } from "./model";
import type { Minor } from "./money";
import { absorbedBy, isLive, sortedCheckpoints } from "./selectors";

export interface LlegoTarde { kind: "card" | "loan"; id: string; name: string; currency: string; /** Cuánto cambiaría la deuda; negativo si la baja. */ changeMinor: Minor; movementIds: string[] }

export function llegoTarde(doc: ProfileDocument): LlegoTarde[] {
  /* «Empezar de nuevo» elimina los movimientos y fija las deudas con la misma
     marca. Al ajustar una deuda a mano su punto de partida es otro, y ya no toca. */
  const eliminados = new Set(doc.movements.flatMap((m) => (m.deletedAt == null ? [] : [m.deletedAt])));
  const vivos = doc.movements.filter(isLive);
  const de = (kind: "card" | "loan", deuda: { id: string; name: string; currency: string; checkpoints?: { date: string; at: number }[] }): LlegoTarde[] => {
    const punto = sortedCheckpoints(deuda.checkpoints).at(-1);
    if (!punto || !eliminados.has(punto.at)) return [];
    const suyos = vivos.filter((m) => absorbedBy(m, punto) && m.inBalance !== true).flatMap((m) => {
      const cambio = cambioDe(m, kind, deuda.id, deuda.currency);
      return cambio ? [{ id: m.id, ...cambio }] : [];
    });
    return [...new Set(suyos.map((s) => s.currency))].flatMap((currency) => {
      const filas = suyos.filter((s) => s.currency === currency);
      const changeMinor = filas.reduce((suma, s) => suma + s.minor, 0);
      return changeMinor ? [{ kind, id: deuda.id, name: deuda.name, currency, changeMinor, movementIds: filas.map((s) => s.id) }] : [];
    });
  };
  return [...doc.creditCards.filter(isLive).flatMap((card) => de("card", card)), ...(doc.loans ?? []).filter((loan) => isLive(loan) && !loan.agreement).flatMap((loan) => de("loan", loan))];
}

function cambioDe(m: Movement, kind: "card" | "loan", id: string, currency: string): { minor: Minor; currency: string } | undefined {
  if (m.kind === "transfer" && m.to.kind === kind && m.to.id === id) return { minor: -(m.amountToMinor ?? m.amountMinor), currency: m.to.currency ?? currency };
  if (kind === "card" && m.kind === "expense" && m.paymentMethod === "credit" && m.cardId === id) return { minor: m.refundOf ? -m.amountMinor : m.amountMinor, currency: m.cardCurrency ?? currency };
  return undefined;
}

/** Lo que responde la persona. Incluirlo corrige el mismo punto de partida, sin crear otro:
 *  así se conservan las cuotas y, si se responde en dos aparatos, cuenta una vez. En los dos
 *  casos el movimiento queda marcado como ya contado en ese saldo. */
export function conLoQueLlegoTarde(doc: ProfileDocument, item: LlegoTarde, incluir: boolean, t: number): ProfileDocument {
  const suyos = new Set(item.movementIds);
  const movements = doc.movements.map((m) => (suyos.has(m.id) ? { ...m, inBalance: true, updatedAt: t } as Movement : m));
  if (!incluir) return { ...doc, movements };
  const { currency, changeMinor } = item;
  const con = (minor: Minor | undefined): Minor => Math.max(0, (minor ?? 0) + changeMinor);
  if (item.kind === "loan") return { ...doc, movements, loans: doc.loans.map((loan) => {
    const punto = sortedCheckpoints(loan.checkpoints).at(-1);
    if (loan.id !== item.id || !punto) return loan;
    return { ...loan, openingBalanceMinor: con(loan.openingBalanceMinor), updatedAt: t, checkpoints: loan.checkpoints!.map((cp) => (cp.id === punto.id ? { ...cp, balanceMinor: con(cp.balanceMinor), overdue: menosVencido(cp.overdue, currency, changeMinor) } : cp)) };
  }) };
  return { ...doc, movements, creditCards: doc.creditCards.map((card) => {
    const punto = sortedCheckpoints(card.checkpoints).at(-1);
    if (card.id !== item.id || !punto) return card;
    return {
      ...card, updatedAt: t,
      ...(currency === card.currency ? { openingDebtMinor: con(card.openingDebtMinor) } : {}),
      openingDebtMinorByCurrency: { ...card.openingDebtMinorByCurrency, [currency]: con(card.openingDebtMinorByCurrency?.[currency] ?? (currency === card.currency ? card.openingDebtMinor : 0)) },
      checkpoints: card.checkpoints!.map((cp) => (cp.id !== punto.id ? cp : {
        ...cp,
        debtMinorByCurrency: { ...cp.debtMinorByCurrency, [currency]: con(cp.debtMinorByCurrency[currency]) },
        // Un pago baja primero lo ya facturado. Una compra va al estado abierto.
        ...(cp.statementMinorByCurrency && changeMinor < 0 ? { statementMinorByCurrency: { ...cp.statementMinorByCurrency, [currency]: con(cp.statementMinorByCurrency[currency]) } } : {}),
        overdue: menosVencido(cp.overdue, currency, changeMinor)
      }))
    };
  }) };
}

function menosVencido(overdue: OpeningOverdue | undefined, currency: string, changeMinor: Minor): OpeningOverdue | undefined {
  if (!overdue || changeMinor >= 0 || !overdue.minorByCurrency[currency]) return overdue;
  const { [currency]: antes, ...resto } = overdue.minorByCurrency;
  const minorByCurrency = antes! + changeMinor > 0 ? { ...resto, [currency]: antes! + changeMinor } : resto;
  return Object.keys(minorByCurrency).length ? { ...overdue, minorByCurrency } : undefined;
}
