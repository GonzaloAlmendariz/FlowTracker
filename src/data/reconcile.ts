/* Conciliar con el banco (plan 2027, fase 6).
 *
 * Lee el CSV que bajas de la banca por internet (BCP, Interbank u otro) y lo
 * cruza con los movimientos que registraste: qué coincide, qué está en el
 * banco y no en la app, y qué anotaste que el banco no muestra. No escribe
 * nada en el libro: es una lectura, y el archivo no sale del aparato.
 *
 * Los bancos cambian sus columnas sin aviso, así que no se fija un formato por
 * banco: se reconoce la cabecera por sus nombres habituales en español
 * (Fecha / Fecha de operación, Descripción / Concepto / Detalle, Monto /
 * Importe, o Cargo y Abono por separado). */
import { isValidISODate } from "./dates";
import { parseMoneyToMinor, type Minor } from "./money";

export interface BankRow {
  date: string; // ISO
  description: string;
  /** Positivo = cargo (consumo o salida); negativo = abono (pago o devolución). */
  amountMinor: Minor;
  /** La moneda que dice el archivo, en su columna, en el monto o en la cabecera.
   *  Sin ella no se supone: la elige la persona (DEU-32). */
  currency?: "PEN" | "USD";
}

export interface ParsedBankCsv {
  rows: BankRow[];
  skipped: number;
  /** Por qué no se pudo leer, si no se pudo. */
  error?: string;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const splitLine = (line: string, sep: string): string[] => {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (quoted && line[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted; }
    else if (c === sep && !quoted) { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((v) => v.trim());
};

/** El texto del archivo. Muchos bancos y Excel guardan el CSV en Windows-1252, no
 *  en UTF-8: leído como UTF-8, «Descripción» perdía la tilde y la cabecera no se
 *  reconocía. */
export const decodeBankFile = (buffer: ArrayBuffer): string => {
  const [first, second] = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (first === 0xff && second === 0xfe) return new TextDecoder("utf-16le").decode(buffer);
  if (first === 0xfe && second === 0xff) return new TextDecoder("utf-16be").decode(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
};

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];

export const parseBankDate = (raw: string): string | null => {
  // «05/02/2026 10:33»: la hora no cambia el día.
  const s = norm(raw).replace(/[\sT,]+\d{1,2}:\d{2}.*$/i, "");
  let parts: [string, string, string] | undefined;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) parts = [m[1], m[2], m[3]];
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (m) parts = [m[3], m[2], m[1]];
  // «5 feb 2022», «05-feb.-22», «5 de febrero de 2022».
  m = /^(\d{1,2})[\s/-]+(?:de )?([a-z]{3})[a-z]*\.?[\s/-]+(?:de )?(\d{2}|\d{4})$/.exec(s);
  if (m) {
    const month = MONTHS.indexOf(m[2] === "sep" ? "set" : m[2]);
    if (month >= 0) parts = [m[3], String(month + 1), m[1]];
  }
  if (!parts) return null;
  const [year, month, day] = parts;
  const iso = `${year.length === 2 ? `20${year}` : year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isValidISODate(iso) ? iso : null;
};

/** La moneda que nombra un texto del banco: «S/», «Soles», «US$», «USD»… */
export const currencyIn = (raw: string): "PEN" | "USD" | undefined => {
  const s = norm(raw);
  if (/us\$|u\$s|\busd\b|dolar/.test(s)) return "USD";
  if (/s\/|\bpen\b|\bsol(es)?\b/.test(s)) return "PEN";
  return s.includes("$") ? "USD" : undefined;
};

/** «S/ 1,234.50», «S/. 45.90», «-45.90», «(45.90)», «1.234,50» → céntimos. Los
 *  miles se leen con la misma regla que lo que escribe la persona: «1,500» son
 *  mil quinientos. */
export const parseBankAmount = (raw: string): Minor | null => {
  let s = raw.replace(/S\/\.?|US\$|\$|PEN|USD|\s/gi, "").replace(/\u2212/g, "-");
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  if (s.startsWith("-")) { negative = !negative; s = s.slice(1); }
  else if (s.startsWith("+")) s = s.slice(1);
  if (s.endsWith("-")) { negative = !negative; s = s.slice(0, -1); }
  // Un banco puede traer más decimales que los de la moneda: «45.9000».
  const minor = parseMoneyToMinor(s, "PEN") ?? (/^\d+\.\d+$/.test(s) ? Math.round(Number(s) * 100) : null);
  if (minor == null) return null;
  return negative ? -minor : minor;
};

/* En el orden de `names`: con «Fecha de proceso» y «Fecha de consumo», manda la
   del consumo, que es la que anota la persona. */
const pick = (headers: string[], names: string[]) => {
  for (const name of names) {
    const index = headers.findIndex((h) => h.startsWith(name));
    if (index >= 0) return index;
  }
  return -1;
};

export const parseBankCsv = (text: string): ParsedBankCsv => {
  const lines = text.replace(/^﻿/, "").split(/\r\n?|\n/).filter((l) => l.trim() !== "");
  const sample = lines.slice(0, 15).join("\n");
  const sep = [";", "\t", ","].map((c) => [c, sample.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  // La cabecera puede no ser la primera línea: los bancos ponen antes el nombre y el período.
  let headerAt = -1;
  let cols = { date: -1, desc: -1, amount: -1, charge: -1, credit: -1, currency: -1 };
  let headers: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 25); i++) {
    const h = splitLine(lines[i], sep).map(norm);
    const date = pick(h, ["fecha de operacion", "fecha operacion", "fecha de consumo", "fecha"]);
    const desc = pick(h, ["descripcion", "concepto", "detalle", "establecimiento", "comercio", "glosa"]);
    const amount = pick(h, ["monto", "importe", "valor"]);
    const charge = pick(h, ["cargo", "debito", "consumo"]);
    const credit = pick(h, ["abono", "credito", "pago"]);
    if (date >= 0 && desc >= 0 && (amount >= 0 || charge >= 0)) { headerAt = i; headers = h; cols = { date, desc, amount, charge, credit, currency: pick(h, ["moneda", "divisa"]) }; break; }
  }
  if (headerAt < 0) return { rows: [], skipped: 0, error: "El archivo no tiene una cabecera con fecha, descripción y monto." };
  /* Una columna de monto por moneda («Monto S/» y «Monto US$»): cada línea trae
     una de las dos, y leer sólo la primera perdía los dólares. */
  const byCurrency = headers.flatMap((header, index) => {
    const kind = /^(monto|importe|valor)/.test(header) ? "monto" as const : /^(cargo|debito|consumo)/.test(header) ? "cargo" as const : /^(abono|credito|pago)/.test(header) ? "abono" as const : undefined;
    const currency = kind ? currencyIn(header) : undefined;
    return kind && currency ? [{ index, currency, kind }] : [];
  });
  const perCurrency = new Set(byCurrency.map((col) => col.currency)).size > 1;
  const rows: BankRow[] = [];
  let skipped = 0;
  for (const line of lines.slice(headerAt + 1)) {
    const v = splitLine(line, sep);
    const date = parseBankDate(v[cols.date] ?? "");
    if (perCurrency) {
      const found = byCurrency.flatMap(({ index, currency, kind }) => {
        const minor = parseBankAmount(v[index] ?? "");
        // Un abono baja la deuda, venga con signo o sin él.
        return minor ? [{ currency, amountMinor: kind === "monto" ? minor : kind === "abono" ? -Math.abs(minor) : Math.abs(minor) }] : [];
      });
      if (!date || found.length === 0) { skipped++; continue; }
      for (const one of found) rows.push({ date, description: (v[cols.desc] ?? "").trim(), ...one });
      continue;
    }
    let amount: Minor | null = null;
    if (cols.amount >= 0) amount = parseBankAmount(v[cols.amount] ?? "");
    else {
      const charge = parseBankAmount(v[cols.charge] ?? "") ?? 0;
      const credit = cols.credit >= 0 ? parseBankAmount(v[cols.credit] ?? "") ?? 0 : 0;
      amount = charge !== 0 || credit !== 0 ? Math.abs(charge) - Math.abs(credit) : null;
    }
    const description = (v[cols.desc] ?? "").trim();
    if (!date || amount == null || amount === 0) { skipped++; continue; }
    const amountCols = cols.amount >= 0 ? [cols.amount] : [cols.charge, cols.credit];
    const currency = currencyIn(v[cols.currency] ?? "")
      ?? amountCols.map((index) => currencyIn(v[index] ?? "")).find(Boolean)
      ?? amountCols.map((index) => currencyIn(headers[index] ?? "")).find(Boolean);
    rows.push({ date, description, amountMinor: amount, ...(currency ? { currency } : {}) });
  }
  return { rows, skipped };
};

export interface LedgerLine { id: string; date: string; description: string; amountMinor: Minor }

export interface Reconciliation {
  matched: { bank: BankRow; ledger: LedgerLine }[];
  onlyInBank: BankRow[];
  onlyInApp: LedgerLine[];
}

const dayDiff = (a: string, b: string) => Math.abs((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000);

/* Cruce uno a uno: mismo monto (al céntimo) y fechas a no más de `toleranceDays`
 * (el banco fecha al procesar, tú al comprar). Gana el par más cercano en fecha,
 * salvo que deje a otro sin pareja: con dos compras del mismo monto en la semana,
 * la primera tomaba la de la segunda, y ésta se ofrecía para registrar otra vez. */
export const reconcile = (bank: BankRow[], ledger: LedgerLine[], toleranceDays = 3): Reconciliation => {
  const rows = [...bank].sort((a, b) => a.date.localeCompare(b.date));
  const near = rows.map((row) => ledger
    .filter((l) => l.amountMinor === row.amountMinor && dayDiff(l.date, row.date) <= toleranceDays)
    .sort((a, b) => dayDiff(a.date, row.date) - dayDiff(b.date, row.date)));
  const takenBy = new Map<string, number>();
  const pair = (index: number, tried: Set<string>): boolean => {
    const free = near[index]!.find((line) => !takenBy.has(line.id));
    if (free) { takenBy.set(free.id, index); return true; }
    for (const line of near[index]!) {
      if (tried.has(line.id)) continue;
      tried.add(line.id);
      if (pair(takenBy.get(line.id)!, tried)) { takenBy.set(line.id, index); return true; }
    }
    return false;
  };
  const nearest = (index: number) => near[index]!.length ? dayDiff(near[index]![0]!.date, rows[index]!.date) : Infinity;
  rows.map((_, index) => index).sort((a, b) => nearest(a) === nearest(b) ? a - b : nearest(a) - nearest(b)).forEach((index) => pair(index, new Set()));
  const lineOf = new Map([...takenBy].map(([id, index]) => [index, ledger.find((line) => line.id === id)!]));
  const matched = rows.flatMap((row, index) => lineOf.has(index) ? [{ bank: row, ledger: lineOf.get(index)! }] : []);
  const onlyInBank = rows.filter((_, index) => !lineOf.has(index));
  const free = new Set(ledger.map((l) => l.id).filter((id) => !takenBy.has(id)));
  // Sólo lo que cae dentro del período que cubre el archivo cuenta como «falta en el banco».
  const dates = bank.map((r) => r.date).sort();
  const from = dates[0];
  const to = dates[dates.length - 1];
  const onlyInApp = ledger.filter((l) => free.has(l.id) && from != null && l.date >= from && l.date <= to);
  return { matched, onlyInBank, onlyInApp };
};
