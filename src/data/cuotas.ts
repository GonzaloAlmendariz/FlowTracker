/* ¿Vale la pena en cuotas, y en cuántas? (Gonzalo, 2026-12-12)
 *
 * Una compra con tarjeta en N cuotas se cobra con la TEA de la tarjeta por el
 * método francés: cuota fija, interés sobre el saldo que queda. Aquí se calcula
 * lo que cuesta cada opción —cuota al mes, intereses, total— y qué parte de lo
 * disponible del ciclo se come la cuota. Sin TEA declarada no se inventa una
 * tasa: la cuota se muestra sin intereses y la lectura lo dice.
 *
 * Son números, no un consejo (ADR-0004): la decisión es de quien compra. */
import type { Minor } from "./money";

export interface CuotaOption {
  count: number;
  /** Cuota fija de cada mes. */
  monthlyMinor: Minor;
  /** Total pagado menos el precio. 0 sin TEA o en una sola cuota. */
  interestMinor: Minor;
  totalMinor: Minor;
  /** Qué parte del disponible del ciclo es la cuota (0–∞), si hay disponible. */
  shareOfFree?: number;
}

/** Tasa efectiva mensual equivalente a una TEA en porcentaje. */
export const monthlyRateFromTea = (teaPercent: number): number => Math.pow(1 + teaPercent / 100, 1 / 12) - 1;

export const cuotaOptions = (
  amountMinor: Minor,
  teaPercent: number | undefined,
  freeMinor?: Minor,
  counts: number[] = [1, 3, 6, 12]
): CuotaOption[] => {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) return [];
  const rate = teaPercent != null && teaPercent > 0 ? monthlyRateFromTea(teaPercent) : 0;
  return counts.filter((count) => Number.isInteger(count) && count >= 1).map((count) => {
    /* Una sola cuota se paga en el estado de cuenta sin intereses (pago total).
       Desde dos, el banco amortiza con la tasa mensual. */
    const monthlyExact = count === 1 || rate === 0
      ? amountMinor / count
      : (amountMinor * rate) / (1 - Math.pow(1 + rate, -count));
    const monthlyMinor = Math.ceil(monthlyExact);
    const totalMinor = count === 1 || rate === 0 ? amountMinor : Math.round(monthlyExact * count);
    return {
      count,
      monthlyMinor,
      interestMinor: Math.max(0, totalMinor - amountMinor),
      totalMinor,
      shareOfFree: freeMinor != null && freeMinor > 0 ? monthlyMinor / freeMinor : undefined
    };
  });
};
