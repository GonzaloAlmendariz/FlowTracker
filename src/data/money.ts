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

// String → minor units: the ONLY entry point for amounts the user types.
//
// Written for how people in Peru type money. Before, the last separator was
// always the decimal point: «1,500» (mil quinientos) was stored as S/ 1.50 and
// «1,234» as S/ 1.23 — a 100–1000× error that entered the ledger silently.
//   · both «.» and «,» present → the LAST one is the decimal point, the other
//     groups thousands («1,234.56», «1.234,56»);
//   · one kind repeated → thousands («1,234,567», «1.234.567»);
//   · one separator followed by EXACTLY three digits, after 1–3 leading digits
//     → thousands («1,500», «12.000»): nobody types tenths of a céntimo;
//   · otherwise it is the decimal point («12.5», «12,50», «0,5»).
// Spaces and apostrophes group too («1 234,50»). A currency symbol may lead
// («S/ 45», «$ 12»). Anything else — letters, «e», a stray «-», more decimals
// than the currency has — is rejected (null), never «cleaned» into a number.
const SIMBOLO = /^(?:S\/\.?|US\$|\$|€|PEN|USD|EUR)\s*/i;

export const parseMoneyToMinor = (input: string, currency: string): Minor | null => {
  let texto = input.trim().replace(SIMBOLO, "");
  let negativo = false;
  if (texto.startsWith("-")) {
    negativo = true;
    texto = texto.slice(1).trim().replace(SIMBOLO, "");
  }
  texto = texto.replace(/[\s\u00a0']/g, "");
  if (!/^[\d.,]+$/.test(texto) || !/\d/.test(texto)) return null;

  const exp = exponentOf(currency);
  const puntos = texto.split(".").length - 1;
  const comas = texto.split(",").length - 1;
  const gruposValidos = (grupos: string[]) => /^\d{1,3}$/.test(grupos[0]) && grupos.slice(1).every((g) => /^\d{3}$/.test(g));
  let entero: string;
  let fraccion = "";

  if (puntos && comas) {
    const decimal = texto.lastIndexOf(".") > texto.lastIndexOf(",") ? "." : ",";
    const miles = decimal === "." ? "," : ".";
    const corte = texto.lastIndexOf(decimal);
    if (texto.indexOf(decimal) !== corte) return null;
    const grupos = texto.slice(0, corte).split(miles);
    if (!gruposValidos(grupos)) return null;
    entero = grupos.join("");
    fraccion = texto.slice(corte + 1);
  } else if (puntos + comas === 0) {
    entero = texto;
  } else {
    const separador = puntos ? "." : ",";
    const partes = texto.split(separador);
    if (partes.length > 2) {
      if (!gruposValidos(partes)) return null;
      entero = partes.join("");
    } else if (partes[1].length === 3 && /^[1-9]\d{0,2}$/.test(partes[0])) {
      entero = partes[0] + partes[1];
    } else {
      [entero, fraccion] = partes;
    }
  }

  if (!/^\d*$/.test(entero) || !/^\d*$/.test(fraccion) || (!entero && !fraccion)) return null;
  if (fraccion.length > exp) return null;
  const minor = Number(entero || "0") * 10 ** exp + Number((fraccion + "0".repeat(exp)).slice(0, exp) || "0");
  if (!Number.isSafeInteger(minor)) return null;
  return negativo ? -minor : minor;
};

/* Por qué no se puede guardar un monto escrito a mano, o `undefined` si vale.
 * «12.505» o «12a» no son «menos que cero»: decir «Ingresa un monto mayor que
 * cero» ante algo que no se entendió deja a la persona sin saber qué corregir. */
export const errorDeMonto = (raw: string, currency: string): string | undefined => {
  const minor = parseMoneyToMinor(raw, currency);
  if (minor == null && raw.trim()) return "Monto no válido. Ejemplo: 12.50";
  return minor == null || minor <= 0 ? "Ingresa un monto mayor que cero." : undefined;
};

/** Un porcentaje escrito a mano, de 0 a 100 y con un decimal, que es como se
 *  muestra. `null` si no se entiende o está vacío. */
export const parsePercent = (raw: string): number | null => {
  const texto = raw.replace("%", "").replace(",", ".").trim();
  const valor = Number(texto);
  return texto && Number.isFinite(valor) && valor >= 0 && valor <= 100 ? Math.round(valor * 10) / 10 : null;
};

/** El monto guardado, como se escribe en un campo: 12.5 es «12.50» y 45 es «45». */
export const montoEditable = (major: number | undefined): string =>
  major == null || !Number.isFinite(major) ? "" : Number.isInteger(major) ? String(major) : major.toFixed(2);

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
/* U7: crear un Intl.NumberFormat cuesta ~20 µs y la app formatea miles de
   cifras por pantalla; se guarda uno por (idioma, moneda). Un código de moneda
   inválido lanza al construirse y no se guarda: el guión sigue saliendo igual. */
const formatos = new Map<string, Intl.NumberFormat>();
const formatoDe = (locale: string, currency: string): Intl.NumberFormat => {
  const clave = `${locale}|${currency}`;
  let formato = formatos.get(clave);
  if (!formato) {
    formato = new Intl.NumberFormat(locale, { style: "currency", currency });
    formatos.set(clave, formato);
  }
  return formato;
};

export const formatMoney = (minor: Minor, currency: string, locale = "es-PE"): string => {
  // Un importe que no es un número imprimía «S/ NaN». Es el mismo caso que la
  // moneda ausente y la fecha ausente: no hay cifra que afirmar, y el guión lo
  // dice sin mentir.
  if (!Number.isFinite(minor)) return NO_FIGURE;
  try {
    /* `Intl` escribe el negativo con guion; la app, con el signo menos. */
    return formatoDe(locale, currency).format(toMajor(minor, currency)).replace(/^-/, "−");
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

/** El símbolo que acompaña a un campo de monto: «S/», «$» o el código. */
export const simboloDeMoneda = (currency: string): string =>
  currency === "PEN" ? "S/" : currency === "USD" ? "$" : currency;

/* U8.10: un gasto simulado es positivo o no es nada. «-50» se leía −S/ 50, lo
   disponible subía y la respuesta decía «Cabe» con más de lo que hay. */
export const montoSimulado = (raw: string, currency: string): number => {
  const minor = parseMoneyToMinor(raw, currency);
  return minor != null && minor > 0 ? minor : 0;
};

/** El tipo de cambio que resulta de mover dinero entre soles y dólares, para
    compararlo con el del banco antes de guardar. */
export const tipoDeCambioResultante = (
  sent: { minor?: Minor | null; currency: string },
  received: { minor?: Minor | null; currency: string }
): string | undefined => {
  const soles = [sent, received].find((side) => side.currency === "PEN")?.minor;
  const dolares = [sent, received].find((side) => side.currency === "USD")?.minor;
  return soles && dolares ? `Tipo de cambio: S/ ${(soles / dolares).toFixed(3)} por dólar` : undefined;
};
