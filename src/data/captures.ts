/* Lo que llega del buzón de Atajos (ADR-0012), leído contra el libro.
 *
 * Un atajo del iPhone deja en el servidor una PROPUESTA de gasto: el monto tal
 * como lo dio Wallet o la persona, y si lo sabe, el comercio, la tarjeta, el
 * medio (Yape, Plin) y la categoría. Aquí se decide, sin tocar nada, con qué
 * cuenta o tarjeta y en qué categoría se anotaría; la persona lo confirma con
 * un toque en Movimientos › Por anotar o lo descarta.
 *
 * Nada se anota solo. El disparador de Wallet a veces llega tarde o se
 * dispara con un pago rechazado: por eso el gasto entra al libro sólo cuando
 * alguien lo mira.
 */

import type { Movement, ProfileDocument } from "./model";
import { parseMoneyToMinor } from "./money";
import { cardCurrencies, categoryRuleFor, confirmedRecurrenceDates, isHouseAdvanceLeg, normalizeForMatch, totals, upcomingDues } from "./selectors";
import { recurringOccurrenceDates } from "./recurrenceSchedule";
import { addDays, financialMonthKeyOf, financialMonthRange, todayISO } from "./dates";
import type { ExpenseInput, IncomeInput, TransferInput } from "./validate";
import { categoriaParaTipo, comercioConocido, nombreDeComercio, normalizar } from "./comercios";
import { householdAsSpending } from "./houseSpending";

/** Un gasto que dejó el atajo, como lo devuelve el servidor. */
export interface CapturaDelAtajo {
  id: string;
  /** Cuándo llegó al buzón (ms). Da la fecha y la hora si el atajo no mandó fecha. */
  receivedAt: number;
  /** Lo que no es un gasto: dinero que llegó, o que pasó entre cuentas propias. */
  tipo?: "ingreso" | "traslado";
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

/** El id del movimiento que nace de un gasto del buzón. Es el mismo en todos
 *  los aparatos: anotar dos veces lo mismo deja un solo gasto al sincronizar. */
export const idDelGasto = (capturaId: string): string => `atajo-${capturaId}`;

/** Un gasto del buzón anotado, deshecho y anotado otra vez necesita otro id (el
 *  primero quedó en el libro como borrado): `atajo-c1`, `atajo-c1~2`… Sale del
 *  libro, así que dos aparatos al día eligen el mismo. */
export function idParaAnotar(doc: ProfileDocument, capturaId: string): string {
  const base = idDelGasto(capturaId);
  const ids = new Set(doc.movements.map((m) => m.id));
  if (!ids.has(base)) return base;
  let n = 2;
  while (ids.has(`${base}~${n}`)) n += 1;
  return `${base}~${n}`;
}

/** De qué gasto del buzón nació un movimiento, si nació de uno. */
export const capturaDelGasto = (movimientoId: string): string | undefined =>
  movimientoId.startsWith("atajo-") ? movimientoId.slice("atajo-".length).split("~")[0] : undefined;

/** Lo que nadie anota en este tiempo se borra solo del buzón (el servidor lo
 *  limpia cada día: `CAPTURE_RETENTION_DAYS` en worker/relay/capture.js; una
 *  prueba los mantiene iguales). */
export const DIAS_EN_EL_BUZON = 60;
/** Desde cuántos días antes la fila avisa que se va a borrar. */
export const AVISAR_BORRADO_DIAS = 15;

/** La fecha (local, AAAA-MM-DD) en que el buzón borra este gasto, si ya está
 *  cerca; si falta más que `AVISAR_BORRADO_DIAS`, nada. */
export function seBorraPronto(captura: Pick<CapturaDelAtajo, "receivedAt">, ahora = Date.now()): string | undefined {
  const borrado = captura.receivedAt + DIAS_EN_EL_BUZON * 86_400_000;
  if (borrado - ahora > AVISAR_BORRADO_DIAS * 86_400_000) return undefined;
  const d = new Date(Math.max(borrado, ahora));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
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
      ...(r.tipo === "ingreso" || r.tipo === "traslado" ? { tipo: r.tipo } : {}),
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
  categoriaPorque?: "atajo" | "regla" | "fijo" | "historial" | "comercio";
  /** Un gasto fijo de Plan que este gasto paga: al anotarlo, esa fecha queda
   *  confirmada y deja de avisarse como pendiente. */
  fijo?: { ruleId: string; label: string; dueOn: string };
  /** Por qué se eligió el pago: «por la tarjeta que dijo Wallet». Para la fila. */
  pagoPorque?: "recordado" | "tarjeta" | "medio" | "unica";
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
function categoriaPropuesta(doc: ProfileDocument, captura: CapturaDelAtajo, fecha: string, fijoId?: string): Pick<PropuestaDeGasto, "categoryId" | "categoriaPorque"> {
  const nombrada = captura.categoria ? categoriaNombrada(doc, captura.categoria) : undefined;
  if (nombrada) return { categoryId: nombrada, categoriaPorque: "atajo" };
  const regla = captura.comercio ? categoryRuleFor(doc, captura.comercio, "expense")?.categoryId : undefined;
  if (regla) return { categoryId: regla, categoriaPorque: "regla" };
  const delFijo = fijoId ? doc.recurringRules?.find((r) => r.id === fijoId)?.categoryId : undefined;
  if (delFijo && doc.categories.some((c) => c.id === delFijo && vivo(c))) return { categoryId: delFijo, categoriaPorque: "fijo" };
  if (!captura.comercio) return {};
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

/** El gasto fijo de Plan que este gasto paga, si lo hay: uno que vence en la
 *  semana (o quedó atrasado), cuyo nombre se parece al comercio («Netflix» y
 *  «NETFLIX.COM») o cuya categoría es la que eligió el atajo, y con un monto a
 *  menos de 20 % del previsto (la misma vara con que Plan reconoce un recibo).
 *  Sin nombre ni categoría que lo ate, un monto parecido no basta. */
function fijoQuePaga(doc: ProfileDocument, captura: CapturaDelAtajo, fecha: string, pago?: PagoPropuesto): PropuestaDeGasto["fijo"] {
  const reglas = doc.recurringRules ?? [];
  if (!reglas.length) return undefined;
  const nombre = normalizar(nombreDeComercio(captura.comercio) ?? "");
  const marca = comercioConocido(captura.comercio)?.patron;
  const categoria = captura.categoria ? categoriaNombrada(doc, captura.categoria) : undefined;
  const monedaDelPago = pago?.method === "credit"
    ? doc.creditCards.find((c) => c.id === pago.cardId)?.currency
    : pago ? doc.accounts.find((a) => a.id === pago.accountId)?.currency : undefined;
  const moneda = captura.moneda ?? monedaDelPago ?? doc.accounts[0]?.currency ?? "PEN";
  const minor = parseMoneyToMinor(captura.monto, moneda);
  if (minor == null || minor <= 0) return undefined;
  for (const due of upcomingDues(doc, fecha, 7, 3, "expense")) {
    const regla = reglas.find((r) => r.id === due.ruleId);
    if (!regla || due.amountMinor <= 0) continue;
    const etiqueta = ` ${normalizar(regla.label)} `;
    const porNombre = (nombre.length > 2 && (etiqueta.includes(` ${nombre} `) || coincide(regla.label, nombre) >= 60))
      || (marca !== undefined && etiqueta.includes(` ${marca} `));
    const porCategoria = categoria !== undefined && regla.categoryId === categoria;
    if (!porNombre && !porCategoria) continue;
    if (Math.abs(minor - due.amountMinor) > due.amountMinor * 0.2) continue;
    /* La fecha que paga es la pendiente más cercana al gasto: el Netflix del
       20 de diciembre es el del 18 de diciembre aunque noviembre siga sin
       confirmar. */
    const fechas = recurringOccurrenceDates(regla, addDays(fecha, 7)).filter((d) => d >= addDays(fecha, -45));
    const confirmadas = confirmedRecurrenceDates(doc, regla, fechas);
    const distancia = (d: string) => Math.abs(Date.parse(`${d}T00:00:00Z`) - Date.parse(`${fecha}T00:00:00Z`));
    const dueOn = fechas.filter((d) => !confirmadas.has(d)).sort((a, b) => distancia(a) - distancia(b))[0] ?? due.dueOn;
    return { ruleId: regla.id, label: regla.label, dueOn };
  }
  return undefined;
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
  const note = [nombreDeComercio(captura.comercio), captura.nota, captura.operacion ? `op. ${captura.operacion}` : undefined].filter(Boolean).join(" · ") || undefined;

  const cuentas = doc.accounts.filter((a) => vivo(a) && a.liquidity !== "caja");
  const tarjetas = doc.creditCards.filter(vivo);
  const medios = (doc.paymentInstruments ?? []).filter(vivo);
  let pago: PagoPropuesto | undefined;
  let pagoPorque: PropuestaDeGasto["pagoPorque"];

  /* El medio declarado en Cuentas y medios, si es uno solo: «Yape sale de mi
     cuenta BCP» es una regla de la persona, no un parecido, y gana a lo último
     que eligió. Con dos («Plin Interbank» y «Plin BBVA») «Plin» no dice cuál. */
  const puntajes = captura.medio && !captura.tarjeta ? medios.map((m) => coincide(m.name, captura.medio!)) : [];
  const mayor = Math.max(0, ...puntajes);
  const declarado = mayor > 0 && puntajes.filter((p) => p === mayor).length === 1 ? medios[puntajes.indexOf(mayor)] : undefined;
  const suCuenta = declarado?.accountId ? cuentas.find((a) => a.id === declarado.accountId) : undefined;
  if (declarado && suCuenta) {
    pago = { key: `acc:${suCuenta.id}`, method: "debit", accountId: suCuenta.id, instrumentId: declarado.id };
    pagoPorque = "medio";
  }

  /* 0. Lo que la persona eligió la última vez para este mismo nombre: gana a
        cualquier parecido, si esa cuenta o tarjeta sigue viva. */
  const recordada = claveRecordada(captura);
  const elegidaAntes = recordada ? recordados[recordada] : undefined;
  if (!pago && elegidaAntes) {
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
    /* «Interbank Amex» no es la cuenta Interbank, ni «Visa Débito» la Visa de crédito. */
    const deCredito = /\b(amex|american express|diners|credito)\b/.test(normalizeForMatch(captura.tarjeta));
    const deDebito = /\b(debito|debit)\b/.test(normalizeForMatch(captura.tarjeta));
    const tarjeta = deDebito ? undefined : mejor(tarjetas, (c) => coincide(c.name, captura.tarjeta!));
    const cuenta = deCredito ? undefined : mejor(cuentas, (a) => coincide(a.name, captura.tarjeta!));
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
  /* 3. Con una tarjeta o un medio que la app no reconoce no se adivina: se
        pregunta una vez y se recuerda. Cargarlo a la primera cuenta descontaba
        de la cuenta sueldo lo pagado con otra tarjeta. Sin nombre alguno sólo
        se propone cuando hay una única forma de pagar. */
  if (!pago && !captura.tarjeta && !captura.medio) {
    const opciones = cuentas.filter((a) => !captura.moneda || a.currency === captura.moneda);
    if (opciones.length === 1 && (captura.tipo || tarjetas.length === 0)) {
      pago = { key: `acc:${opciones[0]!.id}`, method: "debit", accountId: opciones[0]!.id };
      pagoPorque = "unica";
    }
  }

  if (captura.tipo) {
    /* Ni ingresos ni traslados tocan una tarjeta, un fijo o una categoría. */
    return { pago: pago?.method === "debit" ? pago : undefined, pagoPorque: pago?.method === "debit" ? pagoPorque : undefined, date, time, note };
  }

  const fijo = fijoQuePaga(doc, captura, date, pago);
  const { categoryId, categoriaPorque } = categoriaPropuesta(doc, captura, date, fijo?.ruleId);

  return { pago, pagoPorque, categoryId, categoriaPorque, fijo, date, time, note };
}

/** El gasto que se anota al tocar «Anotar», con lo que la persona dejó
 *  elegido en la fila. Ya revisado: lo miró al anotarlo. */
export function gastoDesdeCaptura(
  doc: ProfileDocument,
  captura: CapturaDelAtajo,
  elegido: { pagoKey: string; categoryId: string; fijo?: boolean },
  ahora = Date.now()
): ExpenseInput | { error: string } {
  const propuesta = proponerGasto(doc, captura);
  /* El fijo se ata salvo que la persona diga que no es ése. */
  const fijo = propuesta.fijo && elegido.fijo !== false ? doc.recurringRules?.find((r) => r.id === propuesta.fijo!.ruleId) : undefined;
  if (!elegido.categoryId || !doc.categories.some((c) => c.id === elegido.categoryId && vivo(c))) return { error: "Elige una subcategoría." };
  const [tipo, id] = elegido.pagoKey.split(/:(.*)/s);
  const base = {
    kind: "expense" as const,
    date: propuesta.date,
    time: propuesta.time,
    note: propuesta.note,
    categoryId: elegido.categoryId,
    behavior: fijo ? (fijo.behavior ?? "fixed") : ("flexible" as const),
    recurringRuleId: fijo?.id,
    reviewedAt: ahora
  };

  if (tipo === "card") {
    const tarjeta = doc.creditCards.find((c) => c.id === id && vivo(c));
    if (!tarjeta) return { error: "Elige el medio de pago." };
    const monedas = cardCurrencies(tarjeta);
    const moneda = captura.moneda ?? tarjeta.currency;
    if (!monedas.includes(moneda)) return { error: `Este gasto está en ${enPalabras(moneda)} y ${tarjeta.name} no tiene consumos en esa moneda. Elige otra tarjeta o cuenta.` };
    const amountMinor = parseMoneyToMinor(captura.monto, moneda);
    if (amountMinor == null || amountMinor <= 0) return { error: "Monto no válido. Descártalo y regístralo manualmente." };
    return { ...base, amountMinor, paymentMethod: "credit", cardId: tarjeta.id, cardCurrency: monedas.length > 1 ? moneda : undefined };
  }

  if (tipo === "acc") {
    const cuenta = doc.accounts.find((a) => a.id === id && vivo(a));
    if (!cuenta) return { error: "Elige el medio de pago." };
    if (captura.moneda && captura.moneda !== cuenta.currency) return { error: `Este gasto está en ${enPalabras(captura.moneda)} y ${cuenta.name} es en ${enPalabras(cuenta.currency)}. Elige otra cuenta o tarjeta.` };
    const amountMinor = parseMoneyToMinor(captura.monto, cuenta.currency);
    if (amountMinor == null || amountMinor <= 0) return { error: "Monto no válido. Descártalo y regístralo manualmente." };
    /* El medio sólo si sale de esta misma cuenta: si la persona cambió la
       cuenta en la fila, el Yape propuesto ya no es cierto. */
    const medio = captura.medio
      ? mejor((doc.paymentInstruments ?? []).filter((m) => vivo(m) && m.accountId === cuenta.id), (m) => coincide(m.name, captura.medio!))
      : undefined;
    const instrumentId = medio?.id ?? (propuesta.pago?.method === "debit" && propuesta.pago.accountId === cuenta.id ? propuesta.pago.instrumentId : undefined);
    return { ...base, amountMinor, paymentMethod: "debit", accountId: cuenta.id, instrumentId };
  }

  return { error: "Elige el medio de pago." };
}

/** Un ingreso o dinero movido entre cuentas propias, con lo que la persona
 *  dejó elegido en la fila: la cuenta y su fuente, o la cuenta y su destino. */
export function movimientoDesdeCaptura(
  doc: ProfileDocument,
  captura: CapturaDelAtajo,
  elegido: { pagoKey: string; sourceId?: string; destinoKey?: string },
  ahora = Date.now()
): IncomeInput | TransferInput | { error: string } {
  const cuentaDe = (key = "") => doc.accounts.find((a) => `acc:${a.id}` === key && vivo(a) && a.liquidity !== "caja");
  const traslado = captura.tipo === "traslado";
  const cuenta = cuentaDe(elegido.pagoKey);
  if (!cuenta) return { error: traslado ? "Elige la cuenta de origen." : "Elige la cuenta de destino." };
  if (captura.moneda && captura.moneda !== cuenta.currency) return { error: `Este movimiento está en ${enPalabras(captura.moneda)} y ${cuenta.name} es en ${enPalabras(cuenta.currency)}. Elige otra cuenta.` };
  const amountMinor = parseMoneyToMinor(captura.monto, cuenta.currency);
  if (amountMinor == null || amountMinor <= 0) return { error: "Monto no válido. Descártalo y regístralo manualmente." };
  const { date, time, note } = proponerGasto(doc, captura);
  const base = { amountMinor, date, time, note, reviewedAt: ahora };
  if (traslado) {
    const destino = cuentaDe(elegido.destinoKey);
    if (!destino) return { error: "Elige la cuenta de destino." };
    if (destino.id === cuenta.id) return { error: "Elige dos cuentas distintas." };
    if (destino.currency !== cuenta.currency) return { error: "Esas cuentas tienen monedas distintas. Descártalo y regístralo en Mover dinero." };
    return { ...base, kind: "transfer", from: { kind: "account", id: cuenta.id }, to: { kind: "account", id: destino.id } };
  }
  if (!elegido.sourceId || !doc.incomeSources.some((s) => s.id === elegido.sourceId && vivo(s))) return { error: "Elige la fuente." };
  const medio = captura.medio
    ? mejor((doc.paymentInstruments ?? []).filter((m) => vivo(m) && m.accountId === cuenta.id), (m) => coincide(m.name, captura.medio!))
    : undefined;
  return { ...base, kind: "income", accountId: cuenta.id, sourceId: elegido.sourceId, instrumentId: medio?.id };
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
): Movement | undefined {
  if (captura.tipo) {
    const cuenta = doc.accounts.find((a) => `acc:${a.id}` === (elegido.pagoKey ?? proponerGasto(doc, captura).pago?.key));
    const minor = cuenta ? parseMoneyToMinor(captura.monto, cuenta.currency) : null;
    if (!cuenta || minor == null) return undefined;
    const dia = Date.parse(`${proponerGasto(doc, captura).date}T00:00:00Z`);
    return doc.movements.find((m) => m.deletedAt == null && m.amountMinor === minor
      && Math.abs(Date.parse(`${m.date}T00:00:00Z`) - dia) <= 86_400_000
      && (captura.tipo === "ingreso" ? m.kind === "income" && m.accountId === cuenta.id
        : m.kind === "transfer" && (m.from.id === cuenta.id || m.to.id === cuenta.id)));
  }
  /* Una compra de la casa pagada con tu cuenta o con Yape está en tu perfil como
     salida hacia la caja de la casa, no como gasto: también cuenta. */
  const esGasto = (m: Movement) => m.deletedAt == null && (m.kind === "expense" || (m.kind === "transfer" && isHouseAdvanceLeg(doc, m)));
  /* La misma operación ya anotada es el mismo gasto, sin importar el día
     ni el monto que leyó el reconocimiento de texto. */
  if (captura.operacion) {
    /* La operación entera: «op. 0351234» no es «op. 03512345». */
    const marca = new RegExp(`(?:^|\\s)op\\. ${captura.operacion.toLowerCase().replace(/[^a-z0-9-]/g, "")}(?![a-z0-9-])`);
    const igual = doc.movements.find((m) => esGasto(m) && marca.test(normalizeForMatch(m.note ?? "")));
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
  const comercio = captura.comercio ? normalizeForMatch(nombreDeComercio(captura.comercio) ?? "") : "";
  return doc.movements.find((m) => {
    if (!esGasto(m) || m.amountMinor !== minor) return false;
    if (Math.abs(Date.parse(`${m.date}T00:00:00Z`) - dia) > 86_400_000) return false;
    const cuentaId = m.kind === "transfer" ? m.from.id : m.accountId;
    const mismoPago = (tipo === "card" && m.kind === "expense" && m.cardId === id) || (tipo === "acc" && cuentaId === id);
    const mismoComercio = comercio.length > 2 && normalizeForMatch(m.note ?? "").includes(comercio);
    return mismoPago || mismoComercio;
  });
}

/** Lo que la app sube para el total del mes del atajo (ADR-0012, punto 13):
 *  cuánto va gastado en el periodo que corre, por moneda, con la misma cifra
 *  que Inicio: lo devengado (`totals(...).expenseAccrualMinor`) leído con lo
 *  que pusiste para la casa como gasto tuyo (`householdAsSpending`, del PR de
 *  Inicio, #42), y las fechas del periodo. Lo
 *  que espera en el buzón no entra hasta confirmarse. Sólo cuenta si la persona
 *  encendió el total; apagado, el servidor no lo guarda. */
export interface ResumenDelMes {
  desde: string;
  hasta: string;
  diaDeInicio: number;
  base: string;
  gastado: Record<string, number>;
  zona?: string;
}

const MONEDAS_DEL_TOTAL = new Set(["PEN", "USD", "EUR"]);

export function resumenDelMes(doc: ProfileDocument, base: string, hoy = todayISO(), zona?: string): ResumenDelMes {
  const diaDeInicio = doc.preferences.startDayOfMonth ?? 1;
  const periodo = financialMonthRange(financialMonthKeyOf(hoy, diaDeInicio), diaDeInicio);
  const gastado: Record<string, number> = {};
  for (const [moneda, minor] of Object.entries(totals(householdAsSpending(doc), periodo.monthKey).expenseAccrualMinor)) {
    if (MONEDAS_DEL_TOTAL.has(moneda) && Number.isSafeInteger(minor) && minor !== 0) gastado[moneda] = minor;
  }
  return {
    desde: periodo.startDate,
    hasta: periodo.endDate,
    diaDeInicio,
    base: MONEDAS_DEL_TOTAL.has(base) ? base : "PEN",
    gastado,
    ...(zona ? { zona } : {})
  };
}
