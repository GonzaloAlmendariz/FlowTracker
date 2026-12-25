/* Un movimiento con la fecha del último saldo guardado de la cuenta, o anterior
 * (T-110). Si es anterior, ese saldo ya lo incluye; si es del mismo día, lo dice
 * la persona, como en los pagos de tarjeta y de préstamo (`SaldosDelPago`). */
import { useState, type ReactNode } from "react";
import type { ProfileDocument } from "../data/model";
import { dayMonthLabel } from "../data/format";
import { horaDe } from "../lib/cuando";
import { savedAccountFor } from "../state/savedBalance";
import { SwitchRow } from "./ProductPrimitives";

/** `inBalance` va con el movimiento; `campo`, después de la cuenta y la fecha.
 *  `previo` es el movimiento que se corrige, si ya existía. */
export function useEnElSaldo(doc: ProfileDocument | null | undefined, accountId: string, date: string, previo?: { inBalance?: boolean; createdAt: number }): { inBalance: boolean; campo: ReactNode } {
  const [on, setOn] = useState(previo?.inBalance === true);
  const saved = doc ? savedAccountFor(doc, accountId, date, previo && !previo.inBalance ? previo.createdAt : undefined) : undefined;
  if (!saved) return { inBalance: false, campo: null };
  const dia = dayMonthLabel(saved.date);
  return saved.sameDay
    ? { inBalance: on, campo: <SwitchRow className="retake-check" checked={on} onChange={setOn} label={`Incluido en el saldo de ${saved.name}`} detail={`Saldo guardado el ${dia}, ${horaDe(saved.at)}`} /> }
    : { inBalance: false, campo: <p className="detail-note">El saldo de {saved.name} guardado el {dia} ya incluye este movimiento y no cambia.</p> };
}
