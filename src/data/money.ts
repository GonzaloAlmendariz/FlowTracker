// Integer money (ADR-0003 §2). Every amount is stored as an INTEGER number of
// minor units (e.g. céntimos). A Movement has no currency of its own — it inherits
// the currency of the account/card it touches, so currencies can never be mixed by
// accident. Never do float arithmetic on amounts; convert once at the edge with
// `parseMoneyToMinor`/`toMinor`, sum with integer math, and format only at display.

export type Minor = number; // integer minor units; runtime-validated at the store boundary

// Minor-unit exponent per ISO-4217 currency. Extend as accounts add currencies.
export const CURRENCY_EXPONENT: Record<string, number> = {
  PEN: 2,
  USD: 2,
  EUR: 2
};

export const exponentOf = (currency: string): number => CURRENCY_EXPONENT[currency] ?? 2;

// A valid stored amount is a finite integer (opening balances may be negative/zero).
export const isValidMinor = (n: unknown): n is Minor => typeof n === "number" && Number.isInteger(n) && Number.isFinite(n);

// A valid MOVEMENT amount is additionally strictly positive (the sign comes from `kind`).
export const isPositiveMinor = (n: unknown): n is Minor => isValidMinor(n) && n > 0;

// Convert a major-unit number (e.g. 12.34) to integer minor units. `toFixed` first
// collapses float representation error (1.005 → "1.01"), then we round to integer.
export const toMinor = (major: number, currency: string): Minor => {
  if (!Number.isFinite(major)) return NaN;
  const exp = exponentOf(currency);
  return Math.round(Number(major.toFixed(exp)) * 10 ** exp);
};

// Convert integer minor units back to a major-unit number (display/edit only).
export const toMajor = (minor: Minor, currency: string): number => minor / 10 ** exponentOf(currency);

// Robust string → minor parser: the correct entry point for user input. Accepts
// "1234.5", "1 234,50", "S/ 12.34"; rejects anything non-numeric. Truncates extra
// fractional digits to the currency exponent (never rounds silently up a céntimo).
export const parseMoneyToMinor = (input: string, currency: string): Minor | null => {
  const cleaned = input.replace(/[^\d.,-]/g, "").trim();
  if (!cleaned) return null;
  // Last separator (. or ,) is the decimal point; the rest are thousands separators.
  const lastSep = Math.max(cleaned.lastIndexOf("."), cleaned.lastIndexOf(","));
  const neg = cleaned.startsWith("-");
  const digitsOnly = cleaned.replace(/[.,-]/g, "");
  if (!/^\d+$/.test(digitsOnly)) return null;
  const exp = exponentOf(currency);
  let intPart: string;
  let fracPart: string;
  if (lastSep === -1) {
    intPart = digitsOnly;
    fracPart = "";
  } else {
    const fracRaw = cleaned.slice(lastSep + 1).replace(/[.,-]/g, "");
    fracPart = fracRaw;
    intPart = digitsOnly.slice(0, digitsOnly.length - fracRaw.length);
  }
  const fracMinor = (fracPart + "0".repeat(exp)).slice(0, exp); // pad/truncate to exponent
  const minor = Number(intPart || "0") * 10 ** exp + Number(fracMinor || "0");
  if (!Number.isSafeInteger(minor)) return null;
  return neg ? -minor : minor;
};

// Integer-safe sum. Caller guarantees a single currency.
export const sumMinor = (values: Minor[]): Minor => values.reduce((a, b) => a + b, 0);

// Split an amount into `parts` integer shares that sum back EXACTLY to the original.
// The first parts−1 shares are equal and the last absorbs the remainder — the way a
// bank amortizes an installment purchase, where the final quota settles the céntimos.
// Never loses or invents a minor unit, which is what makes the installment schedule
// reconcile against the card debt.
export const splitMinor = (total: Minor, parts: number): Minor[] => {
  if (!Number.isInteger(parts) || parts < 1) return [];
  const base = Math.trunc(total / parts);
  const shares = new Array<Minor>(parts).fill(base);
  shares[parts - 1] = total - base * (parts - 1);
  return shares;
};

// Per-currency totals: currency → summed minor. NEVER flatten across currencies
// except through an explicit, dated manual rate (see selectors.combinedTotal).
export type CurrencyTotals = Record<string, Minor>;

export const addToTotals = (totals: CurrencyTotals, currency: string, minor: Minor): CurrencyTotals => {
  totals[currency] = (totals[currency] ?? 0) + minor;
  return totals;
};

// Locale-aware currency display. Division is display-only float; Intl rounds to the
// currency's own digits, so stored integers stay authoritative.
/* Un registro sin moneda hacía reventar a `Intl.NumberFormat` durante el
 * render, y React desmonta el árbol entero: una sola meta a medio escribir
 * dejaba las NUEVE rutas en blanco, sin manera de volver salvo borrar el
 * almacenamiento (medido el 2026-09-20). La causa se ataja en la frontera —el
 * esquema ya describe la meta entera—, pero que un campo ausente pueda apagar
 * la aplicación es desproporcionado, así que aquí se degrada al guión que este
 * mismo archivo define para el dato que no existe. Decir «—» es honesto:
 * sin saber la moneda no hay cifra que afirmar. */
export const NO_FIGURE = "—";
export const formatMoney = (minor: Minor, currency: string, locale = "es-PE"): string => {
  // Un importe que no es un número imprimía «S/ NaN». Es el mismo caso que la
  // moneda ausente y la fecha ausente: no hay cifra que afirmar, y el guión lo
  // dice sin mentir.
  if (!Number.isFinite(minor)) return NO_FIGURE;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(toMajor(minor, currency));
  } catch {
    // `Intl` ya rechaza lo que no es un código de moneda, así que comprobarlo
    // antes no añadía nada: el mutante que quitaba esa comprobación pasaba
    // verde. Basta con no dejar que la excepción llegue al render.
    return NO_FIGURE;
  }
};

// The absent figure. A number states a fact, and formatMoney will happily state one
// about nothing: with no account there is no balance of zero, there is no balance.
// When the fact does not exist the screen says so with a dash — the convention
// Cuentas, Metas and "Ritmo de gasto" already used before it had a name.

export const factOr = <T,>(exists: boolean, figure: T): T | string => exists ? figure : NO_FIGURE;
