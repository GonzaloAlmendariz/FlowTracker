/* La forma de pago, a la vista y elegida cada vez (Gonzalo, 2026-12-13: «la
 * forma de pago sí es algo que siempre debo agregar al registrar un gasto o
 * ingreso»). El formulario corto la escondía en el renglón de abajo y ponía
 * sola la última cuenta usada en el aparato, así que un gasto podía quedar en
 * la cuenta equivocada sin que nadie lo eligiera.
 *
 * Aquí se arma la fila de botones: cuentas, medios que salen de una cuenta
 * (Yape, Plin…) y tarjetas, las que más usas primero. Nada viene marcado: el
 * diálogo pide un toque antes de guardar. */
import { STARTING_CATEGORY_IDS } from "../data/categorySeeds";
import { addDays } from "../data/dates";
import type { Movement, ProfileDocument } from "../data/model";
import { repeatedExpenses } from "../data/selectors";
import type { LedgerOption } from "./display";
import { normalizeSearch } from "./movementSearch";

export type PaymentChoiceKind = "account" | "medio" | "card";

export interface PaymentChoice {
  /** `acc:{id}`, `medio:{id}` o `card:{id}:{moneda}`: el mismo vocabulario que el selector. */
  key: string;
  kind: PaymentChoiceKind;
  id: string;
  label: string;
  emoji?: string;
  /** La cuenta de la que sale (cuenta: ella misma; medio: la que declara). */
  accountId?: string;
  /** La cuenta y el medio que se llaman igual («Efectivo») son un solo botón, y
   *  elegirlo guarda los dos: el gasto sigue contando como pagado en efectivo. */
  instrumentId?: string;
  /** Moneda de la tarjeta para esta opción. */
  currency?: string;
}

export interface InstrumentOption { value: string; label: string; emoji?: string; accountId?: string }

export const conMoneda = (name: string, currency: string | undefined) =>
  currency && currency !== "PEN" ? `${name} · ${currency}` : name;

const mismoNombre = (a: string, b: string) => a.trim().localeCompare(b.trim(), "es", { sensitivity: "base" }) === 0;

/* Las tarjetas se cuentan por tarjeta, no por moneda: los gastos antiguos no
   guardan la moneda de la tarjeta. */
const rankKey = (choice: PaymentChoice) => choice.kind === "card" ? `card:${choice.id}` : choice.key;

export const paymentKey = {
  account: (id: string) => `acc:${id}`,
  medio: (id: string) => `medio:${id}`,
  card: (id: string, currency: string) => `card:${id}:${currency}`
};

/** El medio que se guarda: el elegido y, si la única forma de pago venía ya
 *  elegida sin tocarla, el que ella trae («Efectivo»). Sin él, ese gasto se
 *  contaba como débito sin más. */
export const medioAlGuardar = (elegido: string, sinTocar?: PaymentChoice): string => elegido || sinTocar?.instrumentId || "";

/** Las opciones de la fila, en orden: primero las más usadas, luego cuentas, medios y tarjetas. */
export function paymentChoices(input: {
  type: "income" | "expense";
  accounts: LedgerOption[];
  cards: LedgerOption[];
  instruments: InstrumentOption[];
  frequent?: string[];
}): PaymentChoice[] {
  const accounts = input.accounts.filter((account) => !account.archived);
  const accountIds = new Set(accounts.map((account) => account.id));
  const base: PaymentChoice[] = accounts.map((account) => ({ key: paymentKey.account(account.id), kind: "account", id: account.id, label: conMoneda(account.name, account.currency), emoji: account.emoji, accountId: account.id }));
  const rank = new Map((input.frequent ?? []).map((key, index) => [key, index]));
  if (input.type === "expense") {
    /* Sólo los medios que declaran una cuenta viva: elegir uno ya dice de
       dónde salió la plata. Los que no la declaran siguen en «Más detalles». */
    for (const instrument of input.instruments) {
      if (!instrument.accountId || !accountIds.has(instrument.accountId)) continue;
      /* «Efectivo» cuenta y «Efectivo» medio son la misma plata: salían dos
         botones iguales. Queda la cuenta, y hereda lo usado que estaba el medio. */
      const gemela = accounts.find((account) => account.id === instrument.accountId && mismoNombre(account.name, instrument.label));
      if (gemela) {
        const suya = base.find((choice) => choice.id === gemela.id);
        if (suya) suya.instrumentId ??= instrument.value;
        const usada = Math.min(rank.get(paymentKey.account(gemela.id)) ?? Infinity, rank.get(paymentKey.medio(instrument.value)) ?? Infinity);
        if (usada !== Infinity) rank.set(paymentKey.account(gemela.id), usada);
        continue;
      }
      base.push({ key: paymentKey.medio(instrument.value), kind: "medio", id: instrument.value, label: instrument.label, emoji: instrument.emoji, accountId: instrument.accountId });
    }
    for (const card of input.cards) {
      if (card.archived) continue;
      base.push({ key: paymentKey.card(card.id, card.currency), kind: "card", id: card.id, label: conMoneda(card.name, card.currency), emoji: card.emoji, currency: card.currency });
    }
  }
  const rankOf = (choice: PaymentChoice) => rank.get(rankKey(choice)) ?? Infinity;
  return base
    .map((choice, index) => ({ choice, index }))
    .sort((a, b) => rankOf(a.choice) - rankOf(b.choice) || a.index - b.index)
    .map(({ choice }) => choice);
}

/** Las categorías a la vista del registro rápido: las que más usas, y si aún
 *  son pocas se completan con las primeras de cada grupo, de grupo en grupo.
 *  Con un libro recién abierto la fila salía vacía y el registro pedía grupo y
 *  después categoría; así también empieza a un toque.
 *
 *  No cuentan los adelantos de la casa ni las devoluciones: nadie los clasificó
 *  a mano, y ponían «Para la casa» entre «tus categorías de siempre». */
export function categoriasFrecuentes(movements: readonly Movement[], since: string): string[] {
  const counts = new Map<string, number>();
  for (const movement of movements) {
    if (movement.deletedAt != null || movement.kind !== "expense" || movement.date < since || !movement.categoryId) continue;
    if (movement.advanceFor || movement.refundOf) continue;
    counts.set(movement.categoryId, (counts.get(movement.categoryId) ?? 0) + 1);
  }
  return [...counts].sort((x, y) => y[1] - x[1]).map(([id]) => id);
}

/** «Lo que más repites», para volver a anotarlo de un toque: el pasaje de S/ 1
 *  dos veces al día se escribía entero cada vez. Tres veces o más en dos meses,
 *  con el monto típico y sólo si su categoría sigue vigente. Lo de la casa, lo
 *  repartido, lo que te deben y las cuotas no cuentan: un toque los anotaría
 *  como un gasto simple y tuyo, y dejaría fuera la otra parte.
 *  Con la hora («19:30»), los que más se registran cerca de ella (INT-13): a la
 *  noche salía el desayuno. Conservan su orden, para no cambiar de lugar. */
export function gastosQueRepites(doc: ProfileDocument, today: string, hora?: string, limit = 3): GastoRepetido[] {
  const vigentes = new Map(doc.categories.filter((c) => c.deletedAt == null && !c.archived).map((c) => [c.id, c]));
  const simples = doc.movements.filter((m) => m.kind === "expense" && !m.linkId && !m.splits?.length && !m.reimbursable && !m.installments);
  const desde = addDays(today, -60);
  const repetidos = repeatedExpenses({ ...doc, movements: simples }, desde, today, "PEN")
    .filter((entry) => entry.count >= 3 && vigentes.has(entry.categoryId))
    .map((entry, orden) => ({ entry, orden, peso: 0 }));
  if (hora && repetidos.length > limit) {
    const pesos = pesosPorHora(simples, desde, hora, (id) => vigentes.get(id)?.name);
    for (const uno of repetidos) uno.peso = pesos.get(normalizeSearch(uno.entry.label)) ?? 0;
    repetidos.sort((a, b) => b.peso - a.peso || a.orden - b.orden);
  }
  return repetidos.slice(0, limit).sort((a, b) => a.orden - b.orden)
    .map(({ entry }) => ({ label: entry.label, amountMinor: entry.medianMinor, categoryId: entry.categoryId, emoji: vigentes.get(entry.categoryId)!.emoji }));
}
/** Cuántas veces se registró cada nombre cerca de esa hora. Uno sin hora cuenta un cuarto. */
function pesosPorHora(movements: readonly Movement[], desde: string, hora: string, nombreDe: (categoryId: string) => string | undefined): Map<string, number> {
  const enHoras = (texto: string) => Number(texto.slice(0, 2)) + Number(texto.slice(3, 5)) / 60;
  const pesos = new Map<string, number>();
  for (const m of movements) {
    if (m.deletedAt != null || m.date < desde || m.kind !== "expense") continue;
    let peso = 0.25;
    if (m.time) {
      const lejos = Math.abs(enHoras(m.time) - enHoras(hora));
      peso = Math.exp(-(Math.min(lejos, 24 - lejos) ** 2) / 8);
    }
    const clave = normalizeSearch(m.note?.trim() || nombreDe(m.categoryId) || "");
    pesos.set(clave, (pesos.get(clave) ?? 0) + peso);
  }
  return pesos;
}
export interface GastoRepetido { label: string; amountMinor: number; categoryId: string; emoji?: string }

/** Un nombre que ya se usó y con qué categoría (o fuente) quedó la última vez. */
export interface NombreUsado { label: string; categoryId: string; type: "income" | "expense" }

/** Los nombres ya escritos, del más reciente al más antiguo y sin repetir. Lo de
 *  la casa, lo dividido y las devoluciones no entran: su categoría no se copia. */
export function nombresUsados(movements: readonly Movement[]): NombreUsado[] {
  const seen = new Set<string>();
  const out: NombreUsado[] = [];
  for (const m of [...movements].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)))) {
    if (m.deletedAt != null || m.kind === "transfer") continue;
    if (m.kind === "expense" && (m.advanceFor || m.refundOf || m.splits?.length)) continue;
    const label = m.note?.trim();
    const categoryId = m.kind === "income" ? m.sourceId : m.categoryId;
    if (!label || !categoryId) continue;
    const key = `${m.kind}:${normalizeSearch(label)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label, categoryId, type: m.kind });
  }
  return out;
}

/** Los que empiezan por lo escrito y, después, los que lo llevan en otra palabra. */
export function sugerirNombres(names: readonly NombreUsado[], text: string, type: "income" | "expense", limit = 3): NombreUsado[] {
  const wanted = normalizeSearch(text);
  if (wanted.length < 2) return [];
  const starts: NombreUsado[] = [];
  const inside: NombreUsado[] = [];
  for (const name of names) {
    if (name.type !== type) continue;
    const label = normalizeSearch(name.label);
    if (label === wanted) return [];
    if (label.startsWith(wanted)) starts.push(name);
    else if (label.includes(` ${wanted}`)) inside.push(name);
  }
  return [...starts, ...inside].slice(0, limit);
}

export function categoriasALaVista<T extends { id: string; groupId?: string }>(categories: readonly T[], frequent: readonly string[], limit = 7): T[] {
  const elegidas = frequent.map((id) => categories.find((category) => category.id === id)).filter((category): category is T => Boolean(category)).slice(0, limit);
  /* Sin historial suficiente, primero las de todos los días. Sólo en un libro
     nacido con ellas: a los demás no se les reordena lo que ya conocen. */
  if (categories.some((category) => category.id === STARTING_CATEGORY_IDS[0])) {
    for (const id of STARTING_CATEGORY_IDS) {
      const category = categories.find((candidate) => candidate.id === id);
      if (category && !elegidas.includes(category) && elegidas.length < limit) elegidas.push(category);
    }
  }
  const porGrupo = new Map<string, T[]>();
  for (const category of categories) {
    if (elegidas.includes(category)) continue;
    const grupo = category.groupId ?? "";
    porGrupo.set(grupo, [...(porGrupo.get(grupo) ?? []), category]);
  }
  const filas = [...porGrupo.values()];
  for (let vuelta = 0; elegidas.length < limit && filas.some((fila) => fila.length > vuelta); vuelta++) {
    for (const fila of filas) if (fila[vuelta] && elegidas.length < limit) elegidas.push(fila[vuelta]!);
  }
  return elegidas;
}

/** Con qué se pagó (o a dónde entró) cada movimiento de los últimos meses, de más a menos usado. */
export function frequentPaymentKeys(movements: readonly Movement[], kind: "income" | "expense", since: string): string[] {
  const counts = new Map<string, number>();
  for (const movement of movements) {
    if (movement.deletedAt != null || movement.date < since) continue;
    let key: string | undefined;
    if (kind === "expense" && movement.kind === "expense") {
      if (movement.paymentMethod === "credit" && movement.cardId) key = `card:${movement.cardId}`;
      else if (movement.instrumentId) key = paymentKey.medio(movement.instrumentId);
      else if (movement.accountId) key = paymentKey.account(movement.accountId);
    } else if (kind === "income" && movement.kind === "income" && movement.accountId) {
      key = paymentKey.account(movement.accountId);
    }
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort((x, y) => y[1] - x[1]).map(([key]) => key);
}

const CUOTAS_USUALES = [2, 3, 6, 9, 12, 18, 24, 36];
/** Con las de la compra que se corrige: desde la tarjeta se pasa a cualquier
 *  número, y con 10 cuotas el campo salía vacío. */
export const opcionesDeCuotas = (deLaCompra = 1) => [{ value: "1", label: "Sin cuotas" }, ...[...new Set([...CUOTAS_USUALES, deLaCompra])]
  .filter((count) => count >= 2).sort((a, b) => a - b).map((count) => ({ value: String(count), label: `${count} cuotas` }))];
