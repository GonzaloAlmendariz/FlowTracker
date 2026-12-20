/* Lo que llega del buzón de Atajos (ADR-0012), leído contra el libro.
 *
 * Un atajo del iPhone deja en el servidor una PROPUESTA de gasto: el monto tal
 * como lo dio Wallet o la persona, y si lo sabe, el comercio, la tarjeta, el
 * medio (Yape, Plin) y la categoría. Aquí se decide, sin tocar nada, con qué
 * cuenta o tarjeta y en qué categoría se anotaría; la persona lo confirma con
 * un toque en Inicio › Por revisar o lo descarta.
 *
 * Nada se anota solo. El disparador de Wallet a veces llega tarde o se
 * dispara con un pago rechazado: por eso el gasto entra al libro sólo cuando
 * alguien lo mira.
 */

import type { ProfileDocument } from "./model";
import { parseMoneyToMinor } from "./money";
import { cardCurrencies, categoryRuleFor, normalizeForMatch } from "./selectors";
import type { ExpenseInput } from "./validate";

/** Un gasto que dejó el atajo, como lo devuelve el servidor. */
export interface CapturaDelAtajo {
  id: string;
  /** Cuándo llegó al buzón (ms). Da la fecha y la hora si el atajo no mandó fecha. */
  receivedAt: number;
  /** El monto sin símbolo, tal como vino («12.50», «1,234.90»). */
  monto: string;
  moneda?: string;
  comercio?: string;
  tarjeta?: string;
  medio?: string;
  categoria?: string;
  nota?: string;
  fecha?: string;
}

const textoOpcional = (valor: unknown): string | undefined => (typeof valor === "string" && valor.trim() ? valor.trim() : undefined);

/** La frontera: lo que no tenga la forma esperada se deja fuera, sin romper
 *  la lista entera por un elemento raro. */
export function leerCapturas(raw: unknown): CapturaDelAtajo[] {
  const items = (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  const fuera: CapturaDelAtajo[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== "string" || !r.id || typeof r.receivedAt !== "number" || !Number.isFinite(r.receivedAt)) continue;
    const monto = textoOpcional(r.monto);
    if (!monto) continue;
    const fecha = textoOpcional(r.fecha);
    fuera.push({
      id: r.id,
      receivedAt: r.receivedAt,
      monto,
      moneda: textoOpcional(r.moneda)?.toUpperCase(),
      comercio: textoOpcional(r.comercio),
      tarjeta: textoOpcional(r.tarjeta),
      medio: textoOpcional(r.medio),
      categoria: textoOpcional(r.categoria),
      nota: textoOpcional(r.nota),
      fecha: fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : undefined
    });
  }
  return fuera.sort((a, b) => b.receivedAt - a.receivedAt);
}

/** Con qué se pagaría: una cuenta (débito, quizá con su Yape o Plin) o una
 *  tarjeta de crédito. La clave es la que usan los selectores de la app
 *  («acc:…», «card:…»). */
export type PagoPropuesto =
  | { key: string; method: "debit"; accountId: string; instrumentId?: string }
  | { key: string; method: "credit"; cardId: string };

export interface PropuestaDeGasto {
  pago?: PagoPropuesto;
  categoryId?: string;
  /** Por qué se eligió el pago: «por la tarjeta que dijo Wallet». Para la fila. */
  pagoPorque?: "tarjeta" | "medio" | "moneda";
  date: string;
  time?: string;
  note?: string;
}

const dosDigitos = (n: number) => String(n).padStart(2, "0");
const fechaLocal = (ms: number) => {
  const d = new Date(ms);
  return { date: `${d.getFullYear()}-${dosDigitos(d.getMonth() + 1)}-${dosDigitos(d.getDate())}`, time: `${dosDigitos(d.getHours())}:${dosDigitos(d.getMinutes())}` };
};

const vivo = (r: { deletedAt?: number; archived?: boolean }) => r.deletedAt == null && !r.archived;

/** ¿Se refieren a lo mismo? «BCP Visa Signature» y «Visa BCP», «Yape» y
 *  «yape». Se compara por palabras para que el orden no importe. */
const coincide = (nombre: string, dicho: string): number => {
  const a = normalizeForMatch(nombre);
  const b = normalizeForMatch(dicho);
  if (!a || !b) return 0;
  if (a === b) return 100;
  if (b.includes(a) || a.includes(b)) return 60 + Math.min(a.length, b.length);
  const palabrasA = a.split(" ").filter((p) => p.length > 2);
  const palabrasB = new Set(b.split(" ").filter((p) => p.length > 2));
  const comunes = palabrasA.filter((p) => palabrasB.has(p)).length;
  return comunes ? comunes * 10 : 0;
};

const mejor = <T>(candidatos: T[], puntaje: (c: T) => number): T | undefined => {
  let elegido: T | undefined;
  let tope = 0;
  for (const c of candidatos) {
    const p = puntaje(c);
    if (p > tope) { tope = p; elegido = c; }
  }
  return elegido;
};

/** Cómo se ve una categoría en la lista de un toque del atajo: su emoji y su
 *  nombre. La misma forma vuelve en `categoria` cuando la persona la elige. */
export const etiquetaDeCategoria = (category: { name: string; emoji?: string }): string =>
  `${category.emoji ? `${category.emoji} ` : ""}${category.name}`.trim();

/** La categoría que nombró el atajo, si existe en este libro. */
function categoriaNombrada(doc: ProfileDocument, dicha: string): string | undefined {
  const vivas = doc.categories.filter(vivo);
  const exacta = vivas.find((c) => etiquetaDeCategoria(c) === dicha);
  if (exacta) return exacta.id;
  /* Sin emoji y sin tildes: «comida» encuentra «🍔 Comida». */
  const sinSimbolos = normalizeForMatch(dicha.replace(/[^\p{L}\p{N}\s]/gu, " "));
  return vivas.find((c) => normalizeForMatch(c.name) === sinSimbolos)?.id
    ?? mejor(vivas, (c) => coincide(c.name, sinSimbolos))?.id;
}

/** Lo que el atajo dejó, leído contra el libro: con qué y en qué se anotaría. */
export function proponerGasto(doc: ProfileDocument, captura: CapturaDelAtajo): PropuestaDeGasto {
  const llegada = fechaLocal(captura.receivedAt);
  const date = captura.fecha ?? llegada.date;
  const time = captura.fecha ? undefined : llegada.time;
  const note = [captura.comercio, captura.nota].filter(Boolean).join(" · ") || undefined;

  const cuentas = doc.accounts.filter((a) => vivo(a) && a.liquidity !== "caja");
  const tarjetas = doc.creditCards.filter(vivo);
  const medios = (doc.paymentInstruments ?? []).filter(vivo);
  let pago: PagoPropuesto | undefined;
  let pagoPorque: PropuestaDeGasto["pagoPorque"];

  /* 1. Lo que dijo Wallet: el nombre de la tarjeta. Puede ser de crédito o
        una de débito que en la app es su cuenta. */
  if (captura.tarjeta) {
    const tarjeta = mejor(tarjetas, (c) => coincide(c.name, captura.tarjeta!));
    const cuenta = mejor(cuentas, (a) => coincide(a.name, captura.tarjeta!));
    const pTarjeta = tarjeta ? coincide(tarjeta.name, captura.tarjeta) : 0;
    const pCuenta = cuenta ? coincide(cuenta.name, captura.tarjeta) : 0;
    if (tarjeta && pTarjeta >= pCuenta) pago = { key: `card:${tarjeta.id}`, method: "credit", cardId: tarjeta.id };
    else if (cuenta) pago = { key: `acc:${cuenta.id}`, method: "debit", accountId: cuenta.id };
    if (pago) pagoPorque = "tarjeta";
  }
  /* 2. El medio («Yape», «Plin»): la app ya sabe de qué cuenta sale. */
  if (!pago && captura.medio) {
    const medio = mejor(medios, (m) => coincide(m.name, captura.medio!));
    const cuenta = medio?.accountId ? cuentas.find((a) => a.id === medio.accountId) : undefined;
    if (medio && cuenta) {
      pago = { key: `acc:${cuenta.id}`, method: "debit", accountId: cuenta.id, instrumentId: medio.id };
      pagoPorque = "medio";
    }
  }
  /* 3. Sin pista: la primera cuenta en la moneda del gasto, para que el toque
        de «Anotar» tenga con qué. La fila lo dice y se cambia ahí mismo. */
  if (!pago) {
    const moneda = captura.moneda;
    const cuenta = cuentas.find((a) => !moneda || a.currency === moneda);
    if (cuenta) { pago = { key: `acc:${cuenta.id}`, method: "debit", accountId: cuenta.id }; pagoPorque = "moneda"; }
  }

  const categoryId = (captura.categoria ? categoriaNombrada(doc, captura.categoria) : undefined)
    ?? (captura.comercio ? categoryRuleFor(doc, captura.comercio, "expense")?.categoryId : undefined);

  return { pago, pagoPorque, categoryId, date, time, note };
}

/** El gasto que se anota al tocar «Anotar», con lo que la persona dejó
 *  elegido en la fila. Ya revisado: lo miró al anotarlo. */
export function gastoDesdeCaptura(
  doc: ProfileDocument,
  captura: CapturaDelAtajo,
  elegido: { pagoKey: string; categoryId: string },
  ahora = Date.now()
): ExpenseInput | { error: string } {
  const propuesta = proponerGasto(doc, captura);
  if (!elegido.categoryId || !doc.categories.some((c) => c.id === elegido.categoryId && vivo(c))) return { error: "Elige una categoría." };
  const [tipo, id] = elegido.pagoKey.split(/:(.*)/s);
  const base = {
    kind: "expense" as const,
    date: propuesta.date,
    time: propuesta.time,
    note: propuesta.note,
    categoryId: elegido.categoryId,
    behavior: "flexible" as const,
    reviewedAt: ahora
  };

  if (tipo === "card") {
    const tarjeta = doc.creditCards.find((c) => c.id === id && vivo(c));
    if (!tarjeta) return { error: "Elige con qué se pagó." };
    const monedas = cardCurrencies(tarjeta);
    const moneda = captura.moneda ?? tarjeta.currency;
    if (!monedas.includes(moneda)) return { error: `Este gasto vino en ${moneda} y ${tarjeta.name} no registra consumos en esa moneda.` };
    const amountMinor = parseMoneyToMinor(captura.monto, moneda);
    if (amountMinor == null || amountMinor <= 0) return { error: "No se entiende el monto que mandó el atajo." };
    return { ...base, amountMinor, paymentMethod: "credit", cardId: tarjeta.id, cardCurrency: monedas.length > 1 ? moneda : undefined };
  }

  if (tipo === "acc") {
    const cuenta = doc.accounts.find((a) => a.id === id && vivo(a));
    if (!cuenta) return { error: "Elige con qué se pagó." };
    if (captura.moneda && captura.moneda !== cuenta.currency) return { error: `Este gasto vino en ${captura.moneda} y ${cuenta.name} es en ${cuenta.currency}.` };
    const amountMinor = parseMoneyToMinor(captura.monto, cuenta.currency);
    if (amountMinor == null || amountMinor <= 0) return { error: "No se entiende el monto que mandó el atajo." };
    /* El medio sólo si sale de esta misma cuenta: si la persona cambió la
       cuenta en la fila, el Yape propuesto ya no es cierto. */
    const instrumentId = propuesta.pago?.method === "debit" && propuesta.pago.accountId === cuenta.id ? propuesta.pago.instrumentId : undefined;
    return { ...base, amountMinor, paymentMethod: "debit", accountId: cuenta.id, instrumentId };
  }

  return { error: "Elige con qué se pagó." };
}

/** Las categorías que el atajo ofrece para elegir con un toque: las más
 *  usadas primero (las mismas del registro rápido), y si faltan, las demás en
 *  su orden. Sólo etiquetas: el servidor no necesita ningún id del libro. */
export function categoriasParaElAtajo(doc: ProfileDocument, frecuentes: readonly string[], tope = 10): string[] {
  const vivas = doc.categories.filter(vivo);
  const porId = new Map(vivas.map((c) => [c.id, c]));
  const orden = [
    ...frecuentes.map((id) => porId.get(id)).filter((c): c is NonNullable<typeof c> => Boolean(c)),
    ...[...vivas].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
  ];
  const vistas = new Set<string>();
  const fuera: string[] = [];
  for (const c of orden) {
    const etiqueta = etiquetaDeCategoria(c);
    if (vistas.has(etiqueta)) continue;
    vistas.add(etiqueta);
    fuera.push(etiqueta);
    if (fuera.length >= tope) break;
  }
  return fuera;
}
