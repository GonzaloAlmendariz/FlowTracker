/* La línea rápida (plan 2027, fases 3 y 5): «taxi 12.50 yape» se lee en el
 * aparato, sin IA ni servidor, y abre el registro ya lleno. Lo que no se
 * reconoce queda como descripción; nada se adivina en silencio: el diálogo se
 * abre con lo leído y la persona confirma.
 *
 *   «taxi 12.50 yape»          → gasto · taxi · 12.50 · medio Yape
 *   «nuevo gasto 25 comida»    → gasto · 25 · categoría Comida
 *   «+1500 sueldo»             → ingreso · 1500 · fuente Sueldo
 *   «almuerzo 18,90 visa»      → gasto · 18.90 · tarjeta Visa
 *   «taxi 12 ayer»             → gasto · 12 · con la fecha de ayer
 */
import { addDays, todayISO } from "../data/dates";

export interface QuickLineContext {
  categories: ReadonlyArray<{ id: string; name: string; isIncome?: boolean }>;
  instruments: ReadonlyArray<{ value: string; label: string; accountId?: string }>;
  accounts: ReadonlyArray<{ id: string; name: string }>;
  cards: ReadonlyArray<{ id: string; name: string; currency: string }>;
}

export interface QuickLine {
  type: "income" | "expense";
  /** Tal como se escribió, normalizado a punto decimal («18,90» → «18.90»). */
  amount: string;
  description: string;
  categoryId?: string;
  instrumentId?: string;
  accountId?: string;
  cardId?: string;
  cardCurrency?: string;
  /** Sólo si se escribió «ayer» o «anteayer»: AAAA-MM-DD. */
  date?: string;
}

const DIAS = new Map([["hoy", 0], ["ayer", -1], ["anteayer", -2]]);
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es-PE").trim();
const FILLER = new Set(["nuevo", "nueva", "registrar", "anotar", "gasto", "gaste", "pague", "de", "en", "con", "por", "s/", "s/.", "soles"]);
const INCOME_WORDS = new Set(["ingreso", "cobre", "recibi", "llego"]);
/* Las que unen dos palabras del nombre («pan de yema»). Fuera del nombre son relleno. */
const ENLACES = new Set(["de", "en", "con", "por"]);
/* Un monto: 12 · 12.5 · 12.50 · 12,50 · 1,500 · 1,500.00 · S/12. */
const AMOUNT = /^\+?(?:s\/\.?)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?)$/i;

function readAmount(token: string): string | null {
  const m = AMOUNT.exec(token);
  if (!m) return null;
  let raw = m[1];
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(raw)) raw = raw.replace(/,/g, "");
  else raw = raw.replace(",", ".");
  return Number(raw) > 0 ? raw : null;
}

/** Busca un nombre (de una o más palabras) al principio de `words[i..]`. */
function matchName<T>(words: string[], i: number, items: ReadonlyArray<T>, nameOf: (item: T) => string): { item: T; length: number } | null {
  let best: { item: T; length: number } | null = null;
  for (const item of items) {
    const parts = fold(nameOf(item)).split(/\s+/).filter(Boolean);
    if (!parts.length) continue;
    /* El nombre entero, o su primera palabra si es distintiva («visa» por «Visa Signature»). */
    const whole = parts.every((part, k) => words[i + k] === part);
    if (whole && (!best || parts.length > best.length)) best = { item, length: parts.length };
    else if (!best && parts[0].length >= 3 && words[i] === parts[0]) best = { item, length: 1 };
  }
  return best;
}

/** Devuelve null si la línea no trae un monto: sin monto no es un registro. */
export function parseQuickLine(text: string, ctx: QuickLineContext): QuickLine | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const words = fold(trimmed).split(/\s+/);
  const original = trimmed.split(/\s+/);
  let type: "income" | "expense" = trimmed.startsWith("+") ? "income" : "expense";
  let amount: string | null = null;
  const rest: string[] = [];
  const out: Partial<QuickLine> = {};
  /* Un enlace espera a la palabra que sigue: «café con leche» lo conserva y
     «taxi con yape» no. */
  let enlace: string | undefined;
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const pendiente = enlace;
    enlace = undefined;
    const money: string | null = amount == null ? readAmount(word) : null;
    if (money) { amount = money; continue; }
    if (INCOME_WORDS.has(word)) { type = "income"; continue; }
    if (ENLACES.has(word) && rest.length) { enlace = original[i]; continue; }
    if (FILLER.has(word)) continue;
    const dias = DIAS.get(word);
    if (dias != null) { if (dias) out.date = addDays(todayISO(), dias); continue; }
    const instrument = !out.instrumentId && matchName(words, i, ctx.instruments, (x) => x.label);
    if (instrument) {
      out.instrumentId = instrument.item.value;
      if (instrument.item.accountId) out.accountId = instrument.item.accountId;
      i += instrument.length - 1;
      continue;
    }
    const card = !out.cardId && matchName(words, i, ctx.cards, (x) => x.name);
    if (card) { out.cardId = card.item.id; out.cardCurrency = card.item.currency; i += card.length - 1; continue; }
    const account = !out.accountId && matchName(words, i, ctx.accounts, (x) => x.name);
    if (account) { out.accountId = account.item.id; i += account.length - 1; continue; }
    if (pendiente) rest.push(pendiente);
    rest.push(original[i] ?? word);
  }
  if (amount == null) return null;
  /* La categoría se busca en lo que quedó, después de saber si es ingreso. */
  const pool = ctx.categories.filter((c) => Boolean(c.isIncome) === (type === "income"));
  const restFolded = rest.map(fold);
  for (let i = 0; i < restFolded.length && !out.categoryId; i++) {
    const hit = matchName(restFolded, i, pool, (c) => c.name);
    if (hit) {
      out.categoryId = hit.item.id;
      /* Si la categoría era toda la línea, también es la descripción. */
      if (rest.length > hit.length) {
        rest.splice(i, hit.length);
        while (ENLACES.has(fold(rest[0] ?? ""))) rest.shift();
        while (ENLACES.has(fold(rest.at(-1) ?? ""))) rest.pop();
      }
    }
  }
  const description = rest.join(" ").replace(/^\+/, "").trim();
  return {
    type,
    amount,
    description: description ? description[0].toLocaleUpperCase("es-PE") + description.slice(1) : "",
    ...out
  };
}
