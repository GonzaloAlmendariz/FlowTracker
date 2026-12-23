/* Cómo baja un préstamo hasta su última cuota, y qué cambia con un pago adicional.
 * La misma cuenta que `loanReading`: interés del mes sobre el saldo, redondeado al
 * céntimo, y después la cuota. No incluye seguros ni comisiones del banco. */
import type { Minor } from "./money";

export interface LoanPlan {
  /** El saldo hoy y después de cada pago; termina en cero. */
  balances: Minor[];
  months: number;
  interestMinor: Minor;
}

const LONGEST = 1200;

/** `null` si la cuota no cubre el interés: el saldo no bajaría nunca. */
export const loanPlan = (balanceMinor: Minor, monthlyRate: number, installmentMinor: Minor, extraMinor: Minor = 0): LoanPlan | null => {
  const payment = installmentMinor + extraMinor;
  if (balanceMinor <= 0 || payment <= 0) return null;
  const balances = [balanceMinor];
  let running = balanceMinor;
  let interestMinor = 0;
  while (running > 0 && balances.length <= LONGEST) {
    const interest = Math.round(running * monthlyRate);
    if (payment <= interest) return null;
    interestMinor += interest;
    running = Math.max(0, running + interest - payment);
    balances.push(running);
  }
  return running > 0 ? null : { balances, months: balances.length - 1, interestMinor };
};

/** Hasta cuánto se simula y de a cuánto: montos redondos, con tope cerca de la cuota. */
export const extraScale = (installmentMinor: Minor): { stepMinor: Minor; maxMinor: Minor; startMinor: Minor } => {
  const rough = Math.max(100, installmentMinor / 10);
  const power = 10 ** Math.floor(Math.log10(rough));
  const stepMinor = [5, 2, 1].map((unit) => unit * power).find((candidate) => candidate <= rough) ?? power;
  return { stepMinor, maxMinor: stepMinor * 10, startMinor: stepMinor * 2 };
};
