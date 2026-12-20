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

import type { ExpenseMovement, ProfileDocument } from "./model";
import { parseMoneyToMinor } from "./money";
import { cardCurrencies, categoryRuleFor, normalizeForMatch } from "./selectors";
import type { ExpenseInput } from "./validate";
import { categoriaParaTipo, comercioConocido, normalizar } from "./comercios";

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
  /** El número de operación de una constancia de Yape o Plin. */
  operacion?: string;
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
      operacion: textoOpcional(r.operacion),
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
  /** De dónde salió la categoría: la eligió la persona en el atajo, la dice
   *  una regla, es la que usó antes en ese comercio, o es la sugerencia de la
   *  base de comercios. La fila avisa cuando es sólo esto último. */
  categoriaPorque?: "atajo" | "regla" | "historial" | "comercio";
  /** Por qué se eligió el pago: «por la tarjeta que dijo Wallet». Para la fila. */
  pagoPorque?: "recordado" | "tarjeta" | "medio" | "moneda";
  date: string;
  time?: string;
  note?: string;
}

const dosDigitos = (n: number) => String(n).padStart(2, "0");
const fechaLocal = (ms: number) => {
  const d = new Date(ms);
  return { date: `${d.getFullYear()}-${dosDigitos(d.getMonth() + 1)}-${dosDigitos(d.getDate())}`, time: `${dosDigitos(d.getHours())}:${dosDigitos(d.getMinutes())}` };
};

const NOMBRE_DE_MONEDA: Record<string, string> = { PEN: "soles", USD: "dólares", EUR: "euros" };
const enPalabras = (moneda: string) => NOMBRE_DE_MONEDA[moneda] ?? moneda;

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

/** «Carlos Wong» por Yape es una persona, no el supermercado: con Yape o Plin
 *  y sin tarjeta, un patrón de una sola palabra dentro de un nombre más largo
 *  no cuenta. «Tambo» a secas por Yape sí. */
const esPersonaConApellidoDeComercio = (captura: CapturaDelAtajo, patron: string): boolean =>
  !captura.tarjeta && /yape|plin/i.test(captura.medio ?? "") && !patron.includes(" ") && normalizar(captura.comercio ?? "") !== patron;

/** La categoría que la persona usó antes en ese mismo comercio, en el último
 *  año: la más repetida y, si empatan, la más reciente. Se busca el comercio
 *  en la nota de lo anotado, que es donde el buzón y la persona lo escriben. */
function categoriaPorHistorial(doc: ProfileDocument, claves: readonly string[], fecha: string): string | undefined {
  if (!claves.length) return undefined;
  const desde = `${Number(fecha.slice(0, 4)) - 1}${fecha.slice(4)}`;
  const vivas = new Set(doc.categories.filter(vivo).map((c) => c.id));
  const cuenta = new Map<string, { n: number; ultimo: string }>();
  for (const m of doc.movements) {
    if (m.kind !== "expense" || m.deletedAt != null || !m.note || !m.categoryId || !vivas.has(m.categoryId) || m.date < desde) continue;
    const nota = ` ${normalizar(m.note)} `;
    if (!claves.some((clave) => nota.includes(` ${clave} `))) continue;
    const previo = cuenta.get(m.categoryId) ?? { n: 0, ultimo: "" };
    cuenta.set(m.categoryId, { n: previo.n + 1, ultimo: m.date > previo.ultimo ? m.date : previo.ultimo });
  }
  let elegida: string | undefined;
  let tope = { n: 0, ultimo: "" };
  for (const [id, dato] of cuenta) {
    if (dato.n > tope.n || (dato.n === tope.n && dato.ultimo > tope.ultimo)) { elegida = id; tope = dato; }
  }
  return elegida;
}

/** La categoría propuesta, de lo más firme a lo más tentativo: la que eligió
 *  la persona en el atajo, la de una regla, la que usó antes en ese comercio
 *  y, por último, la que sugiere la base de comercios comunes. */
function categoriaPropuesta(doc: ProfileDocument, captura: CapturaDelAtajo, fecha: string): Pick<PropuestaDeGasto, "categoryId" | "categoriaPorque"> {
  const nombrada = captura.categoria ? categoriaNombrada(doc, captura.categoria) : undefined;
  if (nombrada) return { categoryId: nombrada, categoriaPorque: "atajo" };
  if (!captura.comercio) return {};
  const regla = categoryRuleFor(doc, captura.comercio, "expense")?.categoryId;
  if (regla) return { categoryId: regla, categoriaPorque: "regla" };
  const conocido = comercioConocido(captura.comercio);
  const util = conocido && !esPersonaConApellidoDeComercio(captura, conocido.patron) ? conocido : undefined;
  /* Sin los números de la sucursal o del terminal: «TAMBO 0345 LARCO» y
     «Tambo Larco» son el mismo sitio. */
  const propio = normalizar(captura.comercio).split(" ").filter((p) => !/\d/.test(p)).join(" ");
  const claves = [...new Set([propio.length >= 3 ? propio : "", util?.patron ?? ""].filter(Boolean))];
  const antes = categoriaPorHistorial(doc, claves, fecha);
  if (antes) return { categoryId: antes, categoriaPorque: "historial" };
  const sugerida = util ? categoriaParaTipo(doc.categories, util.tipo)?.id : undefined;
  return sugerida ? { categoryId: sugerida, categoriaPorque: "comercio" } : {};
}

/** Lo que la persona ya eligió antes para un nombre de Wallet o un medio:
 *  «BCP Visa» → `card:visa`. La clave es el nombre normalizado. */
export type PagosRecordados = Readonly<Record<string, string>>;

export const claveRecordada = (captura: Pick<CapturaDelAtajo, "tarjeta" | "medio">): string | undefined => {
  const dicho = captura.tarjeta ?? captura.medio;
  return dicho ? normalizeForMatch(dicho) : undefined;
};

/** Lo que el atajo dejó, leído contra el libro: con qué y en qué se anotaría. */
export function proponerGasto(doc: ProfileDocument, captura: CapturaDelAtajo, recordados: PagosRecordados = {}): PropuestaDeGasto {
  const llegada = fechaLocal(captura.receivedAt);
  const date = captura.fecha ?? llegada.date;
  const time = captura.fecha ? undefined : llegada.time;
  /* El número de operación va en la nota: es lo que se busca en el
     estado de cuenta para cuadrar, y lo que delata un gasto repetido. */
  const note = [captura.comercio, captura.nota, captura.operacion ? `op. ${captura.operacion}` : undefined].filter(Boolean).join(" · ") || undefined;

  const cuentas = doc.accounts.filter((a) => vivo(a) && a.liquidity !== "caja");
  const tarjetas = doc.creditCards.filter(vivo);
  const medios = (doc.paymentInstruments ?? []).filter(vivo);
  let pago: PagoPropuesto | undefined;
  let pagoPorque: PropuestaDeGasto["pagoPorque"];

  /* 0. Lo que la persona eligió la última vez para este mismo nombre: gana a
        cualquier parecido, si esa cuenta o tarjeta sigue viva. */
  const recordada = claveRecordada(captura);
  const elegidaAntes = recordada ? recordados[recordada] : undefined;
  if (elegidaAntes) {
    const [tipo, id] = elegidaAntes.split(/:(.*)/s);
    if (tipo === "card" && tarjetas.some((c) => c.id === id)) pago = { key: elegidaAntes, method: "credit", cardId: id };
    if (tipo === "acc" && cuentas.some((a) => a.id === id)) {
      const medio = captura.medio ? mejor(medios.filter((m) => m.accountId === id), (m) => coincide(m.name, captura.medio!)) : undefined;
      pago = { key: elegidaAntes, method: "debit", accountId: id, instrumentId: medio?.id };
    }
    if (pago) pagoPorque = "recordado";
  }
  /* 1. Lo que dijo Wallet: el nombre de la tarjeta. Puede ser de crédito o
        una de débito que en la app es su cuenta. */
  if (!pago && captura.tarjeta) {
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

  const { categoryId, categoriaPorque } = categoriaPropuesta(doc, captura, date);

  return { pago, pagoPorque, categoryId, categoriaPorque, date, time, note };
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
    if (!monedas.includes(moneda)) return { error: `Este gasto está en ${enPalabras(moneda)} y ${tarjeta.name} no tiene consumos en esa moneda. Elige otra tarjeta o cuenta.` };
    const amountMinor = parseMoneyToMinor(captura.monto, moneda);
    if (amountMinor == null || amountMinor <= 0) return { error: "No se entiende el monto. Descártalo y anótalo a mano." };
    return { ...base, amountMinor, paymentMethod: "credit", cardId: tarjeta.id, cardCurrency: monedas.length > 1 ? moneda : undefined };
  }

  if (tipo === "acc") {
    const cuenta = doc.accounts.find((a) => a.id === id && vivo(a));
    if (!cuenta) return { error: "Elige con qué se pagó." };
    if (captura.moneda && captura.moneda !== cuenta.currency) return { error: `Este gasto está en ${enPalabras(captura.moneda)} y ${cuenta.name} es en ${enPalabras(cuenta.currency)}. Elige otra cuenta o tarjeta.` };
    const amountMinor = parseMoneyToMinor(captura.monto, cuenta.currency);
    if (amountMinor == null || amountMinor <= 0) return { error: "No se entiende el monto. Descártalo y anótalo a mano." };
    /* El medio sólo si sale de esta misma cuenta: si la persona cambió la
       cuenta en la fila, el Yape propuesto ya no es cierto. */
    const medio = captura.medio
      ? mejor((doc.paymentInstruments ?? []).filter((m) => vivo(m) && m.accountId === cuenta.id), (m) => coincide(m.name, captura.medio!))
      : undefined;
    const instrumentId = medio?.id ?? (propuesta.pago?.method === "debit" && propuesta.pago.accountId === cuenta.id ? propuesta.pago.instrumentId : undefined);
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

/** ¿Ya está en el libro? Wallet a veces avisa dos veces, y a veces la persona
 *  ya lo anotó a mano antes de abrir el buzón. Busca un gasto vivo del mismo
 *  monto, del mismo día o del anterior o siguiente, que además coincida en el
 *  pago elegido o en el comercio. Sólo avisa: decidir es de la persona. */
export function posibleRepetido(
  doc: ProfileDocument,
  captura: CapturaDelAtajo,
  elegido: { pagoKey?: string } = {}
): ExpenseMovement | undefined {
  /* La misma operación ya anotada es el mismo gasto, sin importar el día
     ni el monto que leyó el reconocimiento de texto. */
  if (captura.operacion) {
    /* La operación entera: «op. 0351234» no es «op. 03512345». */
    const marca = new RegExp(`(?:^|\\s)op\\. ${captura.operacion.toLowerCase().replace(/[^a-z0-9-]/g, "")}(?![a-z0-9-])`);
    const igual = doc.movements.find((m): m is ExpenseMovement => m.kind === "expense" && m.deletedAt == null && marca.test(normalizeForMatch(m.note ?? "")));
    if (igual) return igual;
  }
  const propuesta = proponerGasto(doc, captura);
  const pagoKey = elegido.pagoKey ?? propuesta.pago?.key;
  const [tipo, id] = (pagoKey ?? "").split(/:(.*)/s);
  const moneda = captura.moneda
    ?? (tipo === "card" ? doc.creditCards.find((c) => c.id === id)?.currency : doc.accounts.find((a) => a.id === id)?.currency)
    ?? "PEN";
  const minor = parseMoneyToMinor(captura.monto, moneda);
  if (minor == null) return undefined;
  const dia = Date.parse(`${propuesta.date}T00:00:00Z`);
  const comercio = captura.comercio ? normalizeForMatch(captura.comercio) : "";
  return doc.movements.find((m): m is ExpenseMovement => {
    if (m.kind !== "expense" || m.deletedAt != null || m.amountMinor !== minor) return false;
    if (Math.abs(Date.parse(`${m.date}T00:00:00Z`) - dia) > 86_400_000) return false;
    const mismoPago = (tipo === "card" && m.cardId === id) || (tipo === "acc" && m.accountId === id);
    const mismoComercio = comercio.length > 2 && normalizeForMatch(m.note ?? "").includes(comercio);
    return mismoPago || mismoComercio;
  });
}
