/* Buscar un movimiento como se le recuerda (ronda del 2026-12-21).
 *
 * La búsqueda comparaba la frase entera contra un solo texto que llevaba dentro
 * la fecha ISO y el monto con punto. De ahí salían tres tropiezos:
 *   - «12» encontraba TODO diciembre, porque «2026-12-05» lo contiene;
 *   - «taxi visa» no encontraba el taxi pagado con la Visa, porque entre las
 *     dos palabras había otras;
 *   - «12,50», «1,350» o «20 dic» no encontraban nada.
 *
 * Ahora cada palabra se busca por su lado y todas tienen que estar. Un número
 * es un monto o parte del nombre, nunca un pedazo de la fecha. Una fecha se
 * escribe como se dice: «20 dic», «20 de diciembre», «20/12», «noviembre»,
 * «hoy», «ayer». */
import { addDays, compareISO, isValidISODate, todayISO } from "../data/dates";
import { formatMoney, parseMoneyToMinor, toMinor } from "../data/money";
import { estaPorCobrar, type DisplayCategory, type DisplayTx } from "./display";
import { memoPorTexto } from "../data/memo";
import { HOUSE_SPEND_CATEGORY_ID } from "../data/houseSpending";

export const normalizeSearch = memoPorTexto((value: string): string => value
  .normalize("NFD")
  .replace(/\p{Diacritic}/gu, "")
  .toLocaleLowerCase("es-PE")
  .trim());

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** El mes de una palabra: el nombre entero o su abreviatura. «set» y «setiembre» también, que es como se escribe acá. */
const mesDe = (palabra: string): number | undefined => {
  const limpia = palabra.replace(/\.$/, "");
  if (limpia === "set" || limpia === "sept" || limpia === "setiembre") return 9;
  const index = MESES.findIndex((mes) => mes === limpia || (limpia.length === 3 && mes.startsWith(limpia)));
  return index >= 0 ? index + 1 : undefined;
};

type Termino =
  | { kind: "texto"; texto: string }
  | { kind: "numero"; texto: string; minor: number; decimales: number; moneda?: string }
  /** Una fecha escrita con palabras. `texto`: también vale si el nombre la dice («Abril Farma»). */
  | { kind: "fecha"; day?: number; month?: number; year?: number; texto?: string };

const DOS = (n: number) => String(n).padStart(2, "0");
const anioDe = (texto: string) => (texto.length === 2 ? 2000 + Number(texto) : Number(texto));
const fechaPosible = (day: number, month: number) => day >= 1 && month >= 1 && month <= 12 && isValidISODate(`2024-${DOS(month)}-${DOS(day)}`);

/** La frase, partida en lo que hay que encontrar. */
export const parseMovementQuery = (query: string, today: string = todayISO()): Termino[] => {
  const palabras = normalizeSearch(query)
    // «S/ 45», «US$ 20» y «$20» son un solo monto.
    .replace(/(s\/\.?|us\$|\$)\s+(?=\d)/g, "$1")
    .split(/\s+/).filter(Boolean);
  const out: Termino[] = [];
  for (let i = 0; i < palabras.length; i += 1) {
    const palabra = palabras[i];
    if (palabra === "hoy" || palabra === "ayer") {
      const iso = palabra === "hoy" ? today : addDays(today, -1);
      out.push({ kind: "fecha", year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)), day: Number(iso.slice(8, 10)), texto: palabra });
      continue;
    }
    const iso = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(palabra);
    if (iso && Number(iso[2]) >= 1 && Number(iso[2]) <= 12) {
      out.push({ kind: "fecha", year: Number(iso[1]), month: Number(iso[2]), day: iso[3] ? Number(iso[3]) : undefined });
      continue;
    }
    const barras = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?$/.exec(palabra);
    if (barras && fechaPosible(Number(barras[1]), Number(barras[2]))) {
      out.push({ kind: "fecha", day: Number(barras[1]), month: Number(barras[2]), year: barras[3] ? anioDe(barras[3]) : undefined });
      continue;
    }
    /* «20 dic», «20 de diciembre», «20 dic 2025», «diciembre 2025», «diciembre». */
    const dia = /^\d{1,2}$/.test(palabra) ? Number(palabra) : undefined;
    let j = i + (dia != null ? 1 : 0);
    if (dia != null && palabras[j] === "de") j += 1;
    const mes = palabras[j] ? mesDe(palabras[j]) : undefined;
    if (mes && (dia == null || fechaPosible(dia, mes))) {
      let k = j + 1;
      if (palabras[k] === "de" || palabras[k] === "del") k += 1;
      const conAnio = /^(19|20)\d{2}$/.test(palabras[k] ?? "");
      const fin = conAnio ? k : j;
      out.push({ kind: "fecha", day: dia, month: mes, year: conAnio ? Number(palabras[k]) : undefined, texto: dia == null && !conAnio ? palabras[j].replace(/\.$/, "") : undefined });
      i = fin;
      continue;
    }
    const sinSimbolo = palabra.replace(/^(s\/\.?|us\$|\$)/, "");
    const minor = /^\d[\d.,']*$/.test(sinSimbolo) ? parseMoneyToMinor(sinSimbolo.replace(/[.,]$/, ""), "PEN") : null;
    if (minor != null) {
      out.push({ kind: "numero", texto: sinSimbolo, minor, decimales: (/[.,](\d{1,2})$/.exec(sinSimbolo)?.[1] ?? "").length, moneda: sinSimbolo === palabra ? undefined : palabra.startsWith("s/") ? "PEN" : "USD" });
      continue;
    }
    // Las palabras de enlace no buscan nada: «pan de yema» son «pan» y «yema».
    if (/^(de|del|en|con|la|el|los|las|y|a|al|s\/\.?)$/.test(palabra) && palabras.length > 1) continue;
    out.push({ kind: "texto", texto: palabra });
  }
  return out;
};

const matchesDate = (date: string, termino: Extract<Termino, { kind: "fecha" }>): boolean =>
  (termino.year == null || Number(date.slice(0, 4)) === termino.year)
  && (termino.month == null || Number(date.slice(5, 7)) === termino.month)
  && (termino.day == null || Number(date.slice(8, 10)) === termino.day);

/** Un comprobador para esta búsqueda. Vacía, todo pasa. */
export const movementMatcher = (
  query: string,
  categories: readonly Pick<DisplayCategory, "id" | "name">[],
  today: string = todayISO(),
  /** En la casa, el nombre de quien pagó: «luz María». */
  people?: ReadonlyMap<string, string>
): ((tx: DisplayTx) => boolean) => {
  const terminos = parseMovementQuery(query, today);
  if (!terminos.length) return () => true;
  const names = new Map(categories.map((category) => [category.id, category.name]));
  return (tx) => {
    // Cada parte por su lado: el nombre y la cuenta se repiten entre movimientos; la frase entera, no.
    const texto = [
      tx.description, tx.note, names.get(tx.categoryId) ?? tx.categoryName, ...(tx.splits ?? []).map((part) => names.get(part.categoryId)),
      tx.householdLabel, tx.householdLabel || tx.type === "household" ? "para la casa" : undefined,
      tx.type === "transfer" ? `transferencia ${tx.transferTo ?? ""}` : undefined, tx.paymentLabel, tx.paymentMethod === "credit" ? "credito tarjeta" : undefined, tx.mediumLabel, tx.owedBy, tx.paidBy ? people?.get(tx.paidBy) : undefined, estaPorCobrar(tx) ? "por cobrar" : undefined,
      tx.refund ? `reembolso devolucion ${tx.refundOfLabel ?? ""}` : undefined, (tx.installmentCount ?? 0) >= 2 ? "cuotas" : undefined,
      ...(tx.tags ?? []).map((tag) => `#${tag}`)
    ].map((parte) => (parte ? normalizeSearch(parte) : "")).filter(Boolean).join(" ");
    const minor = toMinor(tx.amount, tx.currency);
    return terminos.every((termino) => {
      if (termino.kind === "texto") return texto.includes(termino.texto);
      if (termino.kind === "fecha") return matchesDate(tx.date, termino) || Boolean(termino.texto && texto.includes(termino.texto));
      /* «45» encuentra S/ 45.00 y S/ 45.90; «45.9», sólo S/ 45.90. Con símbolo
         («$20») la moneda también cuenta. Y siempre puede ser parte del nombre
         («Pan 5», «ticket 4521»). */
      const paso = [100, 10, 1][termino.decimales] ?? 1;
      const monto = Math.floor(minor / paso) * paso === termino.minor
        && (termino.moneda == null || termino.moneda === tx.currency);
      return monto || (termino.moneda == null && texto.split(/[^\p{L}\p{N}#]+/u).some((palabra) => palabra.startsWith(termino.texto)));
    });
  };
};

/** Lo que deja pasar el filtro de categoría: una subcategoría o, con «g:<id>», todo un grupo. */
export const categoryFilterMatcher = (filter: string, categories: readonly Pick<DisplayCategory, "id" | "groupId">[]): ((categoryId: string) => boolean) => {
  if (!filter.startsWith("g:")) return (id) => id === filter;
  const inGroup = new Set(categories.filter((category) => category.groupId === filter.slice(2)).map((category) => category.id));
  return (id) => inGroup.has(id);
};

export interface MovementTotals {
  count: number;
  /** Lo que salió, por moneda: gastos y lo que pusiste para la casa, menos devoluciones. Primero los soles. */
  spent: { currency: string; minor: number }[];
  earned: { currency: string; minor: number }[];
}

const enOrden = (totals: Map<string, number>) => [...totals].filter(([, minor]) => minor !== 0)
  .sort(([a], [b]) => Number(b === "PEN") - Number(a === "PEN") || a.localeCompare(b)).map(([currency, minor]) => ({ currency, minor }));

/** Lo que suma una lista de movimientos, sin mezclar monedas ni callar ninguna. */
export const movementTotals = (
  transactions: readonly DisplayTx[],
  /** Con una categoría elegida, un gasto dividido suma sólo la parte que le toca. */
  counts?: (categoryId: string) => boolean
): MovementTotals => {
  const spent = new Map<string, number>();
  const earned = new Map<string, number>();
  for (const tx of transactions) {
    // Pasar dinero de una cuenta a otra no es gastarlo ni recibirlo.
    if (tx.type === "transfer") continue;
    const minor = counts && tx.splits?.length
      ? tx.splits.filter((part) => counts(part.categoryId)).reduce((sum, part) => sum + part.amountMinor, 0)
      : toMinor(tx.amount, tx.currency);
    if (tx.type === "income") earned.set(tx.currency, (earned.get(tx.currency) ?? 0) + minor);
    else spent.set(tx.currency, (spent.get(tx.currency) ?? 0) + (tx.refund ? -minor : minor));
  }
  return { count: transactions.length, spent: enOrden(spent), earned: enOrden(earned) };
};

/** «S/ 400.00 y USD 20.00» */
export const amountsLabel = (amounts: MovementTotals["spent"]): string => amounts.map((amount) => formatMoney(amount.minor, amount.currency)).join(" y ");

/** Lo que movió un día: entradas menos salidas, en céntimos, o nada si ese día
 *  mezcla monedas. Lo que pusiste para la casa también salió. */
export const dayNet = (transactions: readonly DisplayTx[], date: string): { count: number; currency: string; minor: number } | null => {
  const day = transactions.filter((tx) => tx.type !== "transfer" && compareISO(tx.date, date) === 0);
  if (!day.length || new Set(day.map((tx) => tx.currency)).size !== 1) return null;
  return { count: day.length, currency: day[0].currency, minor: day.reduce((sum, tx) => sum + (tx.type === "income" || tx.refund ? 1 : -1) * toMinor(tx.amount, tx.currency), 0) };
};

/** El nombre partido en trozos, con lo que la búsqueda encontró marcado. Se
 *  compara sin tildes ni mayúsculas, pero se devuelve el texto tal como está. */
export const highlightParts = (text: string, words: readonly string[]): { text: string; hit: boolean }[] => {
  if (!words.length) return [{ text, hit: false }];
  // Letra por letra: así cada posición del texto comparable apunta a la suya en el original.
  let plain = "";
  const from: number[] = [];
  let at = 0;
  for (const char of text) {
    const clean = char.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es-PE");
    for (let i = 0; i < clean.length; i += 1) from.push(at);
    plain += clean;
    at += char.length;
  }
  from.push(text.length);
  const hits = new Array<boolean>(text.length).fill(false);
  for (const word of words) {
    for (let i = word ? plain.indexOf(word) : -1; i >= 0; i = plain.indexOf(word, i + word.length)) {
      for (let k = from[i]; k < from[i + word.length]; k += 1) hits[k] = true;
    }
  }
  const out: { text: string; hit: boolean }[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const last = out.at(-1);
    if (last && last.hit === hits[i]) last.text += text[i]; else out.push({ text: text[i], hit: hits[i] });
  }
  return out;
};

/** Las palabras de la búsqueda que se pueden marcar en un nombre. */
export const highlightWords = (query: string): string[] =>
  parseMovementQuery(query).flatMap((term) => (term.kind === "numero" ? (term.moneda ? [] : [term.texto]) : term.texto ? [term.texto] : []));

export interface MovementShare { id: string; minor: number }

/** En qué se fue (o de dónde vino) lo que está en la lista, de mayor a menor.
 *  Una sola moneda, la primera de `movementTotals`: dos no comparten una barra. */
export const movementShares = (
  transactions: readonly DisplayTx[],
  kind: "expense" | "income",
  currency: string,
  counts?: (categoryId: string) => boolean,
  /** En el libro de la casa cada gasto ya tiene su categoría. */
  shared = false
): MovementShare[] => {
  const sums = new Map<string, number>();
  const add = (id: string, minor: number) => sums.set(id, (sums.get(id) ?? 0) + minor);
  for (const tx of transactions) {
    if (tx.type === "transfer" || tx.currency !== currency || (tx.type === "income") !== (kind === "income")) continue;
    const sign = tx.refund ? -1 : 1;
    if (!shared && (tx.type === "household" || tx.householdLabel)) add(HOUSE_SPEND_CATEGORY_ID, sign * toMinor(tx.amount, tx.currency));
    else if (tx.splits?.length) for (const part of tx.splits) { if (!counts || counts(part.categoryId)) add(part.categoryId, sign * part.amountMinor); }
    else add(tx.categoryId, sign * toMinor(tx.amount, tx.currency));
  }
  return [...sums].map(([id, minor]) => ({ id, minor })).filter((row) => row.minor > 0).sort((a, b) => b.minor - a.minor);
};
