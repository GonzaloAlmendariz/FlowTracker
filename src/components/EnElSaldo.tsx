/* Un movimiento con la fecha del último saldo guardado de la cuenta, o anterior
 * (T-110). Si es anterior, ese saldo ya lo incluye; si es del mismo día, lo dice
 * la persona, como en los pagos de tarjeta y de préstamo (`SaldosDelPago`). */
import { useState, type ReactNode } from "react";
import type { ProfileDocument } from "../data/model";
import { dayMonthLabel } from "../data/format";
import { horaDe } from "../lib/cuando";
import { horaDelSaldo, horasDistintas, marcaDelSaldo, savedAccountFor } from "../state/savedBalance";
import { SwitchRow } from "./ProductPrimitives";

/** `inBalance` e `inBalanceFrom` van con el movimiento; `campo`, después de la cuenta y la fecha.
 *  `previo` es el movimiento que se corrige, si ya existía. */
export function useEnElSaldo(doc: ProfileDocument | null | undefined, accountId: string | readonly string[], date: string, previo?: { inBalance?: boolean; inBalanceFrom?: number; createdAt: number }): { inBalance: boolean; inBalanceFrom?: number; campo: ReactNode } {
  const [on, setOn] = useState<number | null>(previo?.inBalance ? previo.inBalanceFrom ?? 0 : null);
  const found = doc ? [accountId].flat().flatMap((id) => savedAccountFor(doc, id, date, previo && !previo.inBalance ? previo.createdAt : undefined) ?? []) : [];
  const sameDay = found.filter((one) => one.sameDay);
  const saved = sameDay[0] ?? found[0];
  if (!saved) return { inBalance: false, campo: null };
  const dia = dayMonthLabel(saved.date);
  if (!saved.sameDay) return { inBalance: false, campo: <p className="detail-note">El saldo de {saved.name} guardado el {dia} ya incluye este movimiento y no cambia.</p> };
  /* Dos cuentas con el saldo guardado a la misma hora son una sola respuesta; a
     distinta hora, una por cuenta: el movimiento pudo ocurrir entre las dos. */
  const horas = horasDistintas(sameDay.map((one) => one.at));
  const primero = horas.find((at) => on != null && at >= on);
  const filas = horas.map((at, i) => {
    const suyas = sameDay.filter((one) => horaDelSaldo(one.at) === horaDelSaldo(at));
    const checked = primero != null && at >= primero;
    return <SwitchRow key={at} className="retake-check" checked={checked} onChange={() => setOn(checked ? horas[i + 1] ?? null : at)}
      label={suyas.length > 1 ? "Incluido en los saldos" : `Incluido en el saldo de ${suyas[0]!.name}`}
      detail={suyas.length > 1 ? `Saldos guardados el ${dia}` : `Saldo guardado el ${dia}, ${horaDe(at)}`} />;
  });
  return { ...marcaDelSaldo(horas, primero), campo: <>{filas}</> };
}
