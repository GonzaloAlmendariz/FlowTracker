/* La franja sobre «Guardar gasto» (INT-14): una sola línea con lo que conviene
 * saber de este gasto antes de guardarlo. Por orden: un posible repetido, el
 * pago fijo que cumple, un monto fuera de lo usual y, si no hay nada de eso,
 * cómo quedan el límite y «Disponible» (eso lo dibuja la franja con
 * `afterExpense` o con `efectoEnCasa`).
 *
 * Aquí sólo se lee: nada se guarda ni se bloquea. */
import type { ExpenseMovement, Movement, ProfileDocument } from "./model";
import type { Minor } from "./money";
import { capturaDelGasto } from "./captures";
import { daysBetween, financialMonthKeyOf } from "./dates";
import { houseCycle, houseUpcoming } from "./houseCycle";
import { houseAvailable } from "./houseInsight";
import { ruleCurrency } from "./readings";
import { memoPorTexto } from "./memo";
import { householdCommonAccountId, isLive, movementCurrency, normalizeForMatch, upcomingDues } from "./selectors";

export interface GastoEnCurso {
  amountMinor: Minor;
  currency: string;
  note: string;
  categoryId?: string;
  date: string;
  source?: { kind: "account"; id: string } | { kind: "card"; id: string };
  /** Pagado con tu dinero para la casa: sus pagos fijos están en otro libro. */
  forHousehold?: boolean;
}

export type Franja =
  | { tipo: "repetido"; id: string; label: string; amountMinor: Minor; date: string; time?: string; paidWith?: string }
  | { tipo: "fijo"; ruleId: string; label: string; previstoMinor: Minor; dueOn: string; encendido: boolean }
  | { tipo: "monto"; desdeMinor: Minor; hastaMinor: Minor; sugeridoMinor?: Minor };

/** Días antes y después de su fecha en que un gasto puede ser el pago de un fijo. */
const VENTANA_DEL_FIJO = 15;
/** Con menos compras del mismo nombre no hay un monto usual que comparar. */
const COMPRAS_PARA_COMPARAR = 5;

const palabras = (texto: string) => normalizeForMatch(texto).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const enPalabras = memoPorTexto((texto) => palabras(texto).join(" "));
const nombre = (texto: string | undefined) => enPalabras(texto ?? "");
/* «Pago de celular», «Recibo de luz»: lo que se escribe antes del nombre. */
const PREVIAS = new Set(["pago", "recibo", "plan", "cuota", "mensualidad", "servicio", "de", "del", "la", "el"]);

type Compra = Extract<Movement, { kind: "expense" | "transfer" }>;
/** Una compra: un gasto, o la transferencia que deja una compra de la casa pagada con cuenta. */
const esCompra = (m: Movement): m is Compra =>
  isLive(m) && ((m.kind === "expense" && !m.refundOf) || (m.kind === "transfer" && Boolean(m.forHousehold)));
const monedaDe = (doc: ProfileDocument, m: Compra) => m.kind === "expense"
  ? movementCurrency(doc, m)
  : doc.accounts.find((account) => account.id === m.from.id)?.currency;

const pagadoCon = (doc: ProfileDocument, m: ExpenseMovement): string | undefined =>
  doc.paymentInstruments.find((one) => one.id === m.instrumentId)?.name
  ?? (m.paymentMethod === "credit" ? doc.creditCards.find((card) => card.id === m.cardId)?.name : doc.accounts.find((account) => account.id === m.accountId)?.name);

/** `descartados`: los que la persona ya dijo que son otro gasto. */
export const franjaDelGasto = (doc: ProfileDocument, gasto: GastoEnCurso, today: string, descartados: ReadonlySet<string> = new Set()): Franja | null => {
  if (gasto.amountMinor <= 0) return null;
  const nota = nombre(gasto.note);
  const compras = doc.movements.filter((m): m is Compra => esCompra(m) && monedaDe(doc, m) === gasto.currency);

  /* Sólo contra lo que llegó del iPhone: dos pasajes iguales escritos a mano el
     mismo día son dos pasajes. */
  const repetido = compras.find((m): m is ExpenseMovement => m.kind === "expense" && m.amountMinor === gasto.amountMinor && !descartados.has(m.id)
    && capturaDelGasto(m.id) != null && Math.abs(daysBetween(m.date, gasto.date)) <= 1
    && ((nota !== "" && nombre(m.note) === nota)
      || (gasto.source != null && gasto.source.id === (m.paymentMethod === "credit" ? m.cardId : m.accountId))));
  if (repetido) return {
    tipo: "repetido", id: repetido.id, label: repetido.note?.trim() || doc.categories.find((c) => c.id === repetido.categoryId)?.name || "Gasto",
    amountMinor: repetido.amountMinor, date: repetido.date, time: repetido.time, paidWith: pagadoCon(doc, repetido)
  };

  if (!gasto.forHousehold) {
    const escritas = palabras(gasto.note);
    const pendientes = upcomingDues(doc, today, VENTANA_DEL_FIJO).filter((due) => {
      const rule = doc.recurringRules.find((one) => one.id === due.ruleId);
      return rule != null && (ruleCurrency(doc, rule) ?? gasto.currency) === gasto.currency && Math.abs(daysBetween(gasto.date, due.dueOn)) <= VENTANA_DEL_FIJO;
    });
    const porNombre = pendientes.filter((due) => { const suyas = palabras(due.label); return suyas.length > 0 && suyas.every((palabra) => escritas.includes(palabra)); });
    const porCategoria = porNombre.length ? [] : pendientes.filter((due) => gasto.categoryId != null
      && doc.recurringRules.find((rule) => rule.id === due.ruleId)?.categoryId === gasto.categoryId
      && Math.abs(gasto.amountMinor - due.amountMinor) <= due.amountMinor * 0.5);
    const [due] = porNombre.length ? porNombre : porCategoria;
    if (due) {
      const cerca = gasto.amountMinor * 2 >= due.amountMinor && gasto.amountMinor <= due.amountMinor * 2;
      /* «Luz del Sur» paga la luz; «Funda para celular» no paga el celular. */
      const sinPrevias = escritas.filter((palabra, index) => !(index < 3 && PREVIAS.has(palabra)));
      const alInicio = palabras(due.label).filter((palabra, index) => !(index < 3 && PREVIAS.has(palabra))).every((palabra, index) => sinPrevias[index] === palabra);
      return { tipo: "fijo", ruleId: due.ruleId, label: due.label, previstoMinor: due.amountMinor, dueOn: due.dueOn, encendido: porNombre.length === 1 && cerca && alInicio };
    }
  }

  const montos = nota ? compras.filter((m) => nombre(m.note) === nota).map((m) => m.amountMinor).sort((a, b) => a - b) : [];
  if (montos.length >= COMPRAS_PARA_COMPARAR) {
    const mediana = montos[montos.length >> 1]!;
    const [desdeMinor, hastaMinor] = [montos[0]!, montos[montos.length - 1]!];
    if (gasto.amountMinor > 5 * mediana && gasto.amountMinor > 2.5 * hastaMinor) {
      /* Un punto que faltó: 2850 por 28.50. */
      const sugeridoMinor = [10, 100].map((veces) => Math.round(gasto.amountMinor / veces)).find((minor) => minor <= hastaMinor * 1.5 && minor * 1.5 >= desdeMinor);
      return { tipo: "monto", desdeMinor, hastaMinor, ...(sugeridoMinor ? { sugeridoMinor } : {}) };
    }
  }
  return null;
};

/** Cuántas compras seguidas con ese nombre fueron de la casa, desde la última.
 *  Con menos de tres, o si la última fue personal, no se propone nada. */
export const comprasDeLaCasa = (doc: ProfileDocument): ReadonlyMap<string, number> => {
  const cuenta = new Map<string, { seguidas: number; cortada: boolean }>();
  const recientes = doc.movements.filter(esCompra).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  for (const m of recientes) {
    const clave = nombre(m.note);
    if (!clave) continue;
    const actual = cuenta.get(clave) ?? { seguidas: 0, cortada: false };
    if (m.kind === "transfer" || m.advanceFor) { if (!actual.cortada) actual.seguidas += 1; } else actual.cortada = true;
    cuenta.set(clave, actual);
  }
  return new Map([...cuenta].filter(([, { seguidas }]) => seguidas >= 3).map(([clave, { seguidas }]) => [clave, seguidas]));
};
export const claveDeCompra = nombre;

export interface EfectoEnCasa {
  /** El gasto del plan de la casa al que se carga, y lo que le queda. */
  partida?: { name: string; plannedMinor: Minor; leftMinor: Minor };
  /** La cuenta común, sólo cuando la compra sale de ella. */
  comun?: { beforeMinor: Minor; leftMinor: Minor };
}

/** Cómo quedan el plan de la casa y su cuenta con esta compra encima. */
export const efectoEnCasa = (house: ProfileDocument, members: string[], gasto: GastoEnCurso, today: string): EfectoEnCasa | null => {
  if (gasto.amountMinor <= 0) return null;
  const comunId = householdCommonAccountId(house, members);
  const currency = house.accounts.find((account) => account.id === comunId)?.currency ?? "PEN";
  if (gasto.currency !== currency) return null;
  const out: EfectoEnCasa = {};
  /* Lo que alguien paga con lo suyo entra al libro de la casa por la caja: el id
     de su cuenta o tarjeta no existe ahí y el gasto quedaría sin moneda y sin contar. */
  const accountId = gasto.forHousehold
    ? house.accounts.find((account) => account.deletedAt == null && account.liquidity === "caja" && account.currency === currency)?.id ?? comunId
    : gasto.source?.id ?? comunId;
  const compra: ExpenseMovement = {
    kind: "expense", id: "gasto-en-curso", amountMinor: gasto.amountMinor, date: gasto.date, categoryId: gasto.categoryId ?? "", behavior: "flexible",
    paymentMethod: "debit", accountId, createdAt: Date.now(), updatedAt: Date.now()
  };
  const despues: ProfileDocument = { ...house, movements: [compra, ...house.movements] };
  if (gasto.categoryId) {
    const ciclo = financialMonthKeyOf(gasto.date, house.preferences.startDayOfMonth ?? 1);
    // Un gasto con fecha (el alquiler) se paga de una vez: no tiene un resto que mostrar.
    const suyas = houseCycle(despues, ciclo, members, today, currency).partidas.filter((one) => one.kind === "bolsa" && one.categoryId === gasto.categoryId && one.included);
    const name = suyas.length === 1 ? suyas[0]!.label : house.categories.find((category) => category.id === gasto.categoryId)?.name;
    const plannedMinor = suyas.reduce((sum, one) => sum + one.plannedMinor, 0);
    if (name && plannedMinor > 0) out.partida = { name, plannedMinor, leftMinor: plannedMinor - suyas.reduce((sum, one) => sum + one.spentMinor, 0) };
  }
  if (comunId && !gasto.forHousehold && gasto.source?.kind === "account" && gasto.source.id === comunId) {
    const saldo = (doc: ProfileDocument) => houseAvailable(houseUpcoming(doc, members, today, currency)).availableMinor;
    out.comun = { beforeMinor: saldo(house), leftMinor: saldo(despues) };
  }
  return out.partida || out.comun ? out : null;
};
