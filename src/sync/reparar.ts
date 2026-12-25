/* Lo que dos aparatos escribieron bien por separado y junto no cuadra.
 *
 * Fundir registro a registro no mira el conjunto. Con dos teléfonos de prueba
 * (`dos-aparatos/casa.test.ts`) se midieron estos casos, todos con cada persona
 * haciendo algo normal:
 *   · los dos adelantan el primer gasto sin señal: nacen DOS cajas, y cada
 *     teléfono cuenta como adelantado sólo lo de la que ve primero;
 *   · los dos cambian el acuerdo de la misma persona: dos filas, y cada
 *     teléfono enseña un porcentaje distinto;
 *   · los dos ajustan la misma partida del ciclo: el alquiler cuenta dos veces;
 *   · uno borra una categoría que el otro acaba de usar en un fijo: el libro no
 *     pasa la revisión y ese aparato deja de sincronizar para siempre;
 *   · los dos retiran lo mismo de un ahorro, o uno adelanta el fin de un fijo y
 *     el otro retrasa su inicio: tampoco pasa la revisión;
 *   · uno elimina el pago que definió el monto de un día y el otro cambia ese
 *     préstamo: el día queda con el monto de un pago que ya no está.
 *
 * Reglas de este archivo:
 *   1. Lo mismo entra, lo mismo sale, venga en el orden que venga: los dos
 *      aparatos llegan solos al mismo libro. Por eso las marcas nuevas salen de
 *      las que ya había (la mayor más uno) y nunca del reloj.
 *   2. Ante la duda no se borra nada que alguien esté viendo.
 *   3. Si no hay nada que arreglar devuelve EL MISMO documento. */
import type { Account, ExpenseMovement, HouseholdAgreement, HouseholdPlanLine, Movement, ProfileDocument, SavingsAllocation, TransferMovement, Versioned } from "../data/model";
import { monthKeyOf } from "../data/dates";
import { isJuntaLeg, juntaCloseId } from "../data/juntas";
import { absorbedBy, checkpointAt, goalReserved } from "../data/selectors";
import { conCambios, marcaDeCampo } from "./camposMarcados";

const vivo = (registro: { deletedAt?: number }) => registro.deletedAt == null;
const porId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const despuesDe = (...registros: Versioned[]) => Math.max(...registros.map((registro) => registro.updatedAt)) + 1;
/** El más nuevo primero; en un empate, un orden que no depende de quién funde. */
const masNuevo = (a: Versioned, b: Versioned) => b.updatedAt - a.updatedAt || porId(a, b);

export function repararDocumento(doc: ProfileDocument): ProfileDocument {
  let salida = porcentajesDeDos(unaSolaCaja(doc));
  salida = unaFilaPorClave(salida, "householdAgreements", (fila: HouseholdAgreement) => fila.profileId);
  salida = unaFilaPorClave(salida, "householdPlan", (linea: HouseholdPlanLine) => (linea.ruleId ? `${linea.cycle}·${linea.ruleId}` : undefined));
  salida = unEstadoPorCierre(salida);
  salida = gastosYaDevueltos(actosEnteros(salida));
  salida = fijosQueEmpiezanAntesDeTerminar(salida);
  salida = prestamosConPago(salida);
  salida = prestamosEnSuMoneda(salida);
  salida = juntasQueCuadran(salida);
  salida = diasSinSuPago(salida);
  return retirosQueCaben(referenciasVivas(cadaGastoUnaVez(salida)));
}

/** Una casa tiene UNA caja: es el ancla de lo que alguien adelanta, y las
 *  cuentas miran una sola. Las demás se vacían en la primera que nació. */
function unaSolaCaja(doc: ProfileDocument): ProfileDocument {
  const cajas = doc.accounts.filter((cuenta) => cuenta.liquidity === "caja").sort(porId);
  if (!cajas.length) return doc;
  const vivas = cajas.filter(vivo);
  const ids = new Set(cajas.map((caja) => caja.id));
  const usa = (m: Movement, id: string) => (m.kind === "transfer" ? m.to.id === id || m.from.id === id : m.accountId === id);
  const enUso = (caja: Account) => doc.movements.some((m) => vivo(m) && usa(m, caja.id));

  /* Deshacer el primer adelanto retira la caja que creó; si la otra persona ya
     la había usado, lo suyo quedaba sin caja y dejaba de contar. */
  const buena = vivas[0] ?? cajas.find(enUso);
  if (!buena) return doc;
  const sobran = new Set(vivas.slice(1).map((caja) => caja.id));
  const perdidas = new Set([...ids].filter((id) => id !== buena.id && doc.movements.some((m) => vivo(m) && usa(m, id))));
  if (vivo(buena) && !sobran.size && !perdidas.size) return doc;

  const alBueno = (id: string) => (perdidas.has(id) ? buena.id : id);
  return {
    ...doc,
    accounts: doc.accounts.map((cuenta) => {
      if (cuenta.id === buena.id && !vivo(cuenta)) return conCambios(cuenta, { deletedAt: undefined }, cuenta.updatedAt + 1);
      if (!sobran.has(cuenta.id)) return cuenta;
      const t = cuenta.updatedAt + 1;
      return conCambios(cuenta, { deletedAt: t }, t);
    }),
    movements: !perdidas.size ? doc.movements : doc.movements.map((m): Movement => {
      if (!vivo(m) || ![...perdidas].some((id) => usa(m, id))) return m;
      const t = m.updatedAt + 1;
      if (m.kind === "transfer") return conCambios<TransferMovement>(m, { from: { ...m.from, id: alBueno(m.from.id) }, to: { ...m.to, id: alBueno(m.to.id) } }, t);
      return conCambios(m as ExpenseMovement, { accountId: alBueno(m.accountId!) }, t);
    })
  };
}

/** Dos filas vivas que dicen lo mismo (el acuerdo de una persona, la partida de
 *  un fijo en un ciclo) quedan en una: manda la más nueva, y lo que ella no
 *  dice lo completa la otra. */
function unaFilaPorClave<K extends "householdAgreements" | "householdPlan">(
  doc: ProfileDocument, coleccion: K, claveDe: (fila: ProfileDocument[K][number] & never) => string | undefined
): ProfileDocument {
  type Fila = Versioned & Record<string, unknown>;
  const filas = (doc[coleccion] ?? []) as unknown as Fila[];
  const porClave = new Map<string, Fila[]>();
  for (const fila of filas) {
    if (!vivo(fila)) continue;
    const clave = claveDe(fila as never);
    if (clave) porClave.set(clave, [...(porClave.get(clave) ?? []), fila]);
  }
  const cambios = new Map<string, Fila>();
  for (const repetidas of porClave.values()) {
    if (repetidas.length < 2) continue;
    const orden = [...repetidas].sort(masNuevo);
    const queda = [...repetidas].sort(porId)[0];
    const t = despuesDe(...repetidas);
    const contenido: Record<string, unknown> = {};
    for (const fila of [...orden].reverse()) {
      for (const [campo, valor] of Object.entries(fila)) if (valor !== undefined) contenido[campo] = valor;
    }
    const { id: _id, updatedAt: _u, fieldUpdatedAt: _f, deletedAt: _d, ...resto } = contenido;
    cambios.set(queda.id, { ...queda, ...resto, id: queda.id, updatedAt: t, fieldUpdatedAt: undefined } as Fila);
    for (const fila of repetidas) if (fila.id !== queda.id) cambios.set(fila.id, conCambios(fila, { deletedAt: t } as Partial<Fila>, t));
  }
  if (!cambios.size) return doc;
  return { ...doc, [coleccion]: filas.map((fila) => cambios.get(fila.id) ?? fila) };
}

/** En una casa de dos, declarar la parte de uno deja al otro con lo que falta.
 *  Si los dos la cambian a la vez quedaban las dos, 70 y 60, y la casa repartía
 *  54 y 46. Vale la última que se escribió. Con más personas la suma puede no
 *  llegar a 100, y cada una tiene su fila. */
function porcentajesDeDos(doc: ProfileDocument): ProfileDocument {
  const vivas = (doc.householdAgreements ?? []).filter(vivo);
  const filas = vivas.filter((fila) => fila.sharePercent != null);
  // Antes de unir las filas de una persona: ahí se pierde cuál se escribió después.
  if (filas.length !== 2 || filas[0].profileId === filas[1].profileId || new Set(vivas.map((fila) => fila.profileId)).size !== 2) return doc;
  const suma = filas[0].sharePercent! + filas[1].sharePercent!;
  if (Math.abs(suma - 100) < 0.05 || (suma < 100 && !vivas.some((fila) => fila.shareUntil))) return doc;
  const [, anterior] = [...filas].sort((a, b) => marcaDeCampo(b, "sharePercent") - marcaDeCampo(a, "sharePercent") || porId(a, b));
  return { ...doc, householdAgreements: doc.householdAgreements!.map((fila) => fila === anterior ? conCambios(fila, { sharePercent: undefined }, despuesDe(...filas)) : fila) };
}

/** Uno elimina su gasto de la casa mientras el otro le registra la devolución.
 *  Seguidos, la app pide quitar primero la devolución; a la vez, el gasto vuelve. */
function gastosYaDevueltos(doc: ProfileDocument): ProfileDocument {
  const devueltos = new Set(doc.movements.flatMap((m) => (vivo(m) && m.kind === "transfer" && m.returnOf ? [m.returnOf] : [])));
  const vuelven = new Set([...devueltos].filter((linkId) => {
    const acto = doc.movements.filter((m) => m.linkId === linkId);
    return acto.some((m) => m.kind === "expense" && m.paidBy) && !acto.some(vivo);
  }));
  if (!vuelven.size) return doc;
  return { ...doc, movements: doc.movements.map((m): Movement => (m.linkId && vuelven.has(m.linkId) ? conCambios(m, { deletedAt: undefined }, m.updatedAt + 1) : m)) };
}

/** El estado de un mes anotado en dos aparatos queda una vez, aunque uno haya
 *  corregido el día de cierre (`cardStatementOf` también busca por mes): vale el
 *  último, y el gasto que creó la diferencia del otro se retira con él. */
function unEstadoPorCierre(doc: ProfileDocument): ProfileDocument {
  const sobrantes = new Set<string>();
  const creditCards = doc.creditCards.map((card) => {
    const ultimos = new Map([...(card.statements ?? [])].sort((a, b) => a.at - b.at || porId(a, b)).map((estado) => [monthKeyOf(estado.closeOn), estado]));
    if (ultimos.size === (card.statements?.length ?? 0)) return card;
    const quedan = card.statements!.filter((estado) => ultimos.get(monthKeyOf(estado.closeOn)) === estado);
    for (const estado of card.statements!) if (!quedan.includes(estado)) for (const id of estado.differenceIds ?? []) sobrantes.add(id);
    return conCambios(card, { statements: quedan }, card.updatedAt + 1);
  });
  if (creditCards.every((card, i) => card === doc.creditCards[i])) return doc;
  const devueltos = new Set(doc.movements.flatMap((m) => (vivo(m) && m.kind === "expense" && m.refundOf ? [m.refundOf] : [])));
  return {
    ...doc,
    creditCards,
    movements: !sobrantes.size ? doc.movements : doc.movements.map((m) =>
      sobrantes.has(m.id) && vivo(m) && !devueltos.has(m.id) ? conCambios(m, { deletedAt: m.updatedAt + 1 }, m.updatedAt + 1) : m)
  };
}

/** Un gasto adelantado son dos piernas en la casa: el gasto contra la caja y la
 *  reposición que la deja en cero. Desde que los campos llevan marca las dos
 *  cambian juntas; esto es para cuando uno de los dos teléfonos todavía no se
 *  actualizó. Manda el GASTO, que es lo que la gente ve en la lista. */
function actosEnteros(doc: ProfileDocument): ProfileDocument {
  const cajas = new Set(doc.accounts.filter((cuenta) => cuenta.liquidity === "caja").map((cuenta) => cuenta.id));
  if (!cajas.size) return doc;
  const gastos = new Map<string, ExpenseMovement>();
  const reposiciones = new Map<string, TransferMovement>();
  for (const m of doc.movements) {
    if (!m.linkId) continue;
    if (m.kind === "expense" && m.accountId && cajas.has(m.accountId) && m.paidBy) gastos.set(m.linkId, m);
    else if (m.kind === "transfer" && m.from.profileId && cajas.has(m.to.id)) reposiciones.set(m.linkId, m);
  }
  const cambios = new Map<string, Movement>();
  for (const [linkId, gasto] of gastos) {
    const reposicion = reposiciones.get(linkId);
    if (!reposicion) continue;
    const t = despuesDe(gasto, reposicion);
    if (vivo(gasto) !== vivo(reposicion)) {
      cambios.set(reposicion.id, conCambios(reposicion, { deletedAt: vivo(gasto) ? undefined : t }, t));
      continue;
    }
    if (!vivo(gasto) || gasto.amountMinor === reposicion.amountMinor) continue;
    /* Con distinto monto, el último que se escribió a propósito. Sin marcas, la
       reposición sólo cambia cuando alguien corrige el monto: si se tocó
       después de nacer, su monto es el corregido. */
    const mg = marcaDeCampo(gasto, "amountMinor");
    const mr = marcaDeCampo(reposicion, "amountMinor");
    const mandaReposicion = gasto.fieldUpdatedAt ? mr > mg : reposicion.updatedAt > reposicion.createdAt;
    if (mandaReposicion && !gasto.splits?.length) cambios.set(gasto.id, conCambios(gasto, { amountMinor: reposicion.amountMinor }, t));
    else cambios.set(reposicion.id, conCambios(reposicion, { amountMinor: gasto.amountMinor }, t));
  }
  return cambios.size ? { ...doc, movements: doc.movements.map((m) => cambios.get(m.id) ?? m) } : doc;
}

/** Una fusión, o el pago de un gasto que pasó a la casa, ocupa el lugar de otros
 *  gastos (`insteadOf`). Si en otro aparato se cambió uno de ellos a la vez, contaba
 *  en los dos lados. Aquí cada uno queda en un solo lugar:
 *   · lo que pasó a la casa o está en otra fusión gana: esta se deshace y vuelven
 *     los gastos que solo ella tenía;
 *   · el reembolso de un gasto fusionado pasa a la fusión. */
function cadaGastoUnaVez(doc: ProfileDocument): ProfileDocument {
  const conLugar = doc.movements.filter((m) => m.insteadOf?.length);
  if (!conLugar.length) return doc;
  const cambios = new Map<string, Movement>();
  const originales = new Map(doc.movements.map((m) => [m.id, m]));
  const hoy = (id: string) => cambios.get(id) ?? originales.get(id);
  const estaVivo = (id: string) => { const m = hoy(id); return m != null && vivo(m); };
  const poner = (m: Movement, campos: Partial<ExpenseMovement>, t: number) => cambios.set(m.id, conCambios(m, campos as Partial<Movement>, t));

  const enLaCasa = new Set(conLugar.filter((m) => m.linkId && vivo(m)).flatMap((m) => m.insteadOf!));
  const fusiones = conLugar.filter((m): m is ExpenseMovement => m.kind === "expense" && !m.linkId)
    .sort((a, b) => b.insteadOf!.length - a.insteadOf!.length || porId(a, b));
  const ocupados = new Set(enLaCasa);
  for (const fusion of fusiones) {
    if (!estaVivo(fusion.id)) continue;
    const suyos = fusion.insteadOf!;
    const cede = suyos.some((id) => ocupados.has(id));
    if (cede) poner(hoy(fusion.id)!, { deletedAt: fusion.updatedAt + 1 }, fusion.updatedAt + 1);
    for (const id of suyos) {
      if (ocupados.has(id)) continue;
      if (!cede) ocupados.add(id);
      const m = hoy(id);
      if (!m || vivo(m) === cede) continue;
      const t = despuesDe(m, fusion);
      poner(m, { deletedAt: cede ? undefined : t }, t);
    }
  }

  /* Una fusión cuenta aunque esté eliminada, si a su vez pasó a la casa o a otra fusión. */
  const ocupa = (id: string) => estaVivo(id) || ocupados.has(id);
  for (const m of doc.movements) {
    if (!vivo(m) || m.kind !== "expense" || !m.refundOf) continue;
    let destino = m.refundOf;
    for (let paso = 0; paso <= fusiones.length && !estaVivo(destino); paso += 1) {
      const contiene = fusiones.find((fusion) => fusion.insteadOf!.includes(destino) && ocupa(fusion.id));
      if (contiene) { destino = contiene.id; continue; }
      const partes = (fusiones.find((fusion) => fusion.id === destino)?.insteadOf ?? []).flatMap((id) => { const uno = hoy(id); return uno && vivo(uno) ? [uno] : []; });
      destino = partes.sort((a, b) => ("amountMinor" in b ? b.amountMinor : 0) - ("amountMinor" in a ? a.amountMinor : 0) || porId(a, b))[0]?.id ?? destino;
      break;
    }
    const original = hoy(destino);
    if (destino === m.refundOf || original?.kind !== "expense") continue;
    poner(m, { refundOf: destino, categoryId: original.categoryId }, despuesDe(m, original));
  }
  return cambios.size ? { ...doc, movements: doc.movements.map((m) => cambios.get(m.id) ?? m) } : doc;
}

/** Un fijo, una meta o una devolución vivos necesitan lo que nombran. Si el
 *  otro lo retiró a la vez, vuelve: perder la categoría de nuevo es un toque;
 *  un libro que no pasa la revisión deja de sincronizar. */
function referenciasVivas(doc: ProfileDocument): ProfileDocument {
  const faltan = { categories: new Set<string>(), accounts: new Set<string>(), creditCards: new Set<string>(), incomeSources: new Set<string>() };
  for (const regla of doc.recurringRules) {
    if (!vivo(regla)) continue;
    if (regla.type === "income") {
      if (regla.accountId) faltan.accounts.add(regla.accountId);
      if (regla.sourceId) faltan.incomeSources.add(regla.sourceId);
      continue;
    }
    if (regla.categoryId) faltan.categories.add(regla.categoryId);
    if (regla.paymentMethod === "debit" && regla.accountId) faltan.accounts.add(regla.accountId);
    if (regla.paymentMethod === "credit" && regla.cardId) faltan.creditCards.add(regla.cardId);
  }
  for (const meta of doc.savingsGoals) if (vivo(meta) && !meta.archived && meta.backingAccountId) faltan.accounts.add(meta.backingAccountId);

  let salida = doc;
  for (const [coleccion, ids] of Object.entries(faltan) as [keyof typeof faltan, Set<string>][]) {
    if (!ids.size) continue;
    const lista = doc[coleccion] as unknown as (Versioned & { archived?: boolean })[];
    if (!lista.some((item) => ids.has(item.id) && (!vivo(item) || item.archived))) continue;
    salida = { ...salida, [coleccion]: lista.map((item) => (ids.has(item.id) && (!vivo(item) || item.archived)
      ? conCambios(item, { deletedAt: undefined, archived: false }, item.updatedAt + 1)
      : item)) };
  }
  return devolucionesEnteras(salida);
}

function devolucionesEnteras(doc: ProfileDocument): ProfileDocument {
  const devoluciones = doc.movements.filter((m): m is ExpenseMovement => m.kind === "expense" && vivo(m) && Boolean(m.refundOf));
  if (!devoluciones.length) return doc;
  const originales = new Map(doc.movements.map((m) => [m.id, m]));
  const cambios = new Map<string, Movement>();
  for (const devolucion of devoluciones) {
    const original = originales.get(devolucion.refundOf!);
    if (!original || original.kind !== "expense") continue;
    if (!vivo(original)) cambios.set(original.id, conCambios(original, { deletedAt: undefined }, original.updatedAt + 1));
    if (original.categoryId !== devolucion.categoryId) {
      const t = despuesDe(original, devolucion);
      cambios.set(devolucion.id, conCambios(devolucion, { categoryId: original.categoryId }, t));
    }
  }
  return devolucionesQueCaben(cambios.size ? { ...doc, movements: doc.movements.map((m) => cambios.get(m.id) ?? m) } : doc);
}

/** Los dos anotan la misma devolución a la vez y juntas pasan del gasto. Queda
 *  la que se anotó primero; la que ya no cabe se retira, con sus piernas. */
function devolucionesQueCaben(doc: ProfileDocument): ProfileDocument {
  const porOriginal = new Map<string, ExpenseMovement[]>();
  for (const m of doc.movements) {
    if (m.kind === "expense" && vivo(m) && m.refundOf) porOriginal.set(m.refundOf, [...(porOriginal.get(m.refundOf) ?? []), m]);
  }
  const fuera = new Set<string>();
  const actos = new Set<string>();
  for (const [originalId, devoluciones] of porOriginal) {
    const original = doc.movements.find((m) => m.id === originalId);
    if (!original) continue;
    let devuelto = 0;
    for (const m of [...devoluciones].sort((a, b) => a.createdAt - b.createdAt || porId(a, b))) {
      if (devuelto + m.amountMinor <= original.amountMinor) { devuelto += m.amountMinor; continue; }
      fuera.add(m.id);
      if (m.linkId) actos.add(m.linkId);
    }
  }
  if (!fuera.size) return doc;
  return { ...doc, movements: doc.movements.map((m): Movement => {
    if (!vivo(m) || !(fuera.has(m.id) || (m.linkId && actos.has(m.linkId)))) return m;
    const t = m.updatedAt + 1;
    return conCambios(m, { deletedAt: t }, t);
  }) };
}

/** El inicio y el fin de un fijo cambiados a la vez pueden cruzarse. Vale el
 *  último que se escribió: un inicio nuevo quita el fin de antes, y un fin nuevo
 *  trae el inicio a su fecha. */
function fijosQueEmpiezanAntesDeTerminar(doc: ProfileDocument): ProfileDocument {
  const cruzado = (regla: ProfileDocument["recurringRules"][number]) => vivo(regla) && regla.endDate != null && regla.endDate < regla.startDate;
  if (!doc.recurringRules.some(cruzado)) return doc;
  return { ...doc, recurringRules: doc.recurringRules.map((regla) => !cruzado(regla) ? regla
    : conCambios(regla, marcaDeCampo(regla, "endDate") > marcaDeCampo(regla, "startDate") ? { startDate: regla.endDate } : { endDate: undefined }, regla.updatedAt + 1)) };
}

/** Uno elimina un préstamo sin pagos mientras el otro registra el primero: el dinero ya
 *  salió de la cuenta, así que el préstamo vuelve, con lo que se anotó como recibido.
 *  Uno retirado con saldo cero no se toca. */
function prestamosConPago(doc: ProfileDocument): ProfileDocument {
  const vuelven = new Map((doc.loans ?? []).filter((prestamo) => !vivo(prestamo) && prestamo.deletedUnpaid
    && doc.movements.some((m) => vivo(m) && m.kind === "transfer" && m.to.kind === "loan" && m.to.id === prestamo.id)).map((prestamo) => [prestamo.id, prestamo.deletedAt]));
  if (!vuelven.size) return doc;
  return {
    ...doc,
    loans: doc.loans!.map((prestamo) => vuelven.has(prestamo.id) ? conCambios(prestamo, { deletedAt: undefined, deletedUnpaid: undefined }, prestamo.updatedAt + 1) : prestamo),
    movements: doc.movements.map((m) => m.kind === "transfer" && !vivo(m) && m.from.kind === "loan" && vuelven.get(m.from.id) === m.deletedAt
      ? conCambios(m, { deletedAt: undefined }, m.updatedAt + 1) : m)
  };
}

/** Uno cambia la moneda de un préstamo sin pagos mientras el otro registra el
 *  primero: ese pago salió en la moneda de su cuenta, y esa es la del préstamo. */
function prestamosEnSuMoneda(doc: ProfileDocument): ProfileDocument {
  if (!doc.loans?.length) return doc;
  const cuentas = new Map(doc.accounts.map((cuenta) => [cuenta.id, cuenta.currency]));
  const pagos = doc.movements.filter((m): m is TransferMovement => vivo(m) && m.kind === "transfer" && m.amountToMinor == null && !m.from.profileId && !m.to.profileId);
  let cambio = false;
  // También el que ya se retiró: su pago sigue en el libro.
  const loans = doc.loans.map((prestamo) => {
    const monedas = new Set(pagos.flatMap((m) => {
      const cuenta = m.to.kind === "loan" && m.to.id === prestamo.id ? m.from : m.from.kind === "loan" && m.from.id === prestamo.id ? m.to : undefined;
      return cuenta?.kind === "account" && cuentas.has(cuenta.id) ? [cuentas.get(cuenta.id)!] : [];
    }));
    const [moneda] = monedas;
    if (monedas.size !== 1 || moneda === prestamo.currency) return prestamo;
    cambio = true;
    return conCambios(prestamo, { currency: moneda }, prestamo.updatedAt + 1);
  });
  return cambio ? { ...doc, loans } : doc;
}

/** Una junta y sus movimientos, cambiados a la vez en dos aparatos:
 *   · uno cambia la moneda o la retira mientras el otro registra la primera cuota:
 *     vale la moneda de la cuenta que pagó, y la junta vuelve;
 *   · uno la cierra sin pozo mientras el otro registra un movimiento: lo no
 *     recuperado ya no es lo que se anotó, así que el cierre se retira con su
 *     gasto y la junta queda abierta con su saldo. */
function juntasQueCuadran(doc: ProfileDocument): ProfileDocument {
  if (!doc.juntas?.length) return doc;
  const cuentas = new Map(doc.accounts.map((cuenta) => [cuenta.id, cuenta.currency]));
  const fuera = new Set<string>();
  let cambio = false;
  const juntas = doc.juntas.map((junta) => {
    const suyos = doc.movements.filter((m): m is TransferMovement => vivo(m) && m.kind === "transfer" && (isJuntaLeg(doc, m.to, junta.id) || isJuntaLeg(doc, m.from, junta.id)));
    if (!suyos.length) return junta;
    const saldo = suyos.reduce((total, m) => total + (isJuntaLeg(doc, m.to, junta.id) ? m.amountToMinor ?? m.amountMinor : -m.amountMinor),
      (junta.openingPaid ?? []).reduce((total, una) => total + una.amountMinor, 0) - (junta.openingPot?.amountMinor ?? 0));
    const monedas = new Set(suyos.flatMap((m) => cuentas.get(isJuntaLeg(doc, m.to, junta.id) ? m.from.id : m.to.id) ?? []));
    const [moneda] = monedas;
    const cambios: Partial<typeof junta> = {
      ...(monedas.size === 1 && moneda !== junta.currency ? { currency: moneda } : {}),
      ...(!vivo(junta) && saldo !== 0 ? { deletedAt: undefined } : {}),
      ...(junta.closedOn && saldo !== 0 ? { closedOn: undefined } : {})
    };
    if (!Object.keys(cambios).length) return junta;
    cambio = true;
    if ("closedOn" in cambios) fuera.add(juntaCloseId(junta.id));
    return conCambios(junta, cambios, junta.updatedAt + 1);
  });
  if (!cambio) return doc;
  return { ...doc, juntas, movements: !fuera.size ? doc.movements : doc.movements.map((m) =>
    vivo(m) && (fuera.has(m.id) || (m.kind === "expense" && m.juntaFeeOf && fuera.has(m.juntaFeeOf))) ? conCambios(m, { deletedAt: m.updatedAt + 1 }, m.updatedAt + 1) : m) };
}

/** Los dos retiran a la vez de un ahorro y juntos pasan de lo guardado, o uno
 *  retira lo que el otro corrige. Queda el retiro que se anotó primero; el que
 *  ya no cabe se retira, como una devolución repetida. */
function retirosQueCaben(doc: ProfileDocument): ProfileDocument {
  const fuera = new Set<string>();
  for (const meta of doc.savingsGoals) {
    if (!vivo(meta) || meta.archived || goalReserved(doc, meta.id) >= 0) continue;
    const retiros = meta.funding === "earmark"
      ? doc.savingsAllocations.filter((a) => vivo(a) && a.goalId === meta.id && a.amountMinor < 0).map((a) => ({ id: a.id, monto: -a.amountMinor, desde: a.updatedAt }))
      : doc.movements.filter((m): m is TransferMovement => vivo(m) && m.kind === "transfer" && m.from.kind === "savings" && m.from.id === meta.id && (m.from.profileId == null || m.from.profileId === doc.profileId))
        .map((m) => ({ id: m.id, monto: m.amountMinor, desde: m.createdAt }));
    let queda = goalReserved(doc, meta.id) + retiros.reduce((total, retiro) => total + retiro.monto, 0);
    for (const retiro of retiros.sort((a, b) => a.desde - b.desde || porId(a, b))) {
      if (retiro.monto <= queda) queda -= retiro.monto;
      else fuera.add(retiro.id);
    }
  }
  if (!fuera.size) return doc;
  const retirar = <T extends Versioned>(fila: T): T => fuera.has(fila.id) && vivo(fila) ? conCambios(fila, { deletedAt: fila.updatedAt + 1 } as Partial<T>, fila.updatedAt + 1) : fila;
  return { ...doc, movements: doc.movements.map(retirar), savingsAllocations: doc.savingsAllocations.map((a: SavingsAllocation) => retirar(a)) };
}

/** Un día «Por definir» toma el monto de su pago. Sin ese pago vuelve a estar por
 *  definir, salvo que un ajuste posterior del saldo ya lo contara. */
function diasSinSuPago(doc: ProfileDocument): ProfileDocument {
  let tocado = false;
  const loans = doc.loans?.map((loan) => {
    if (!vivo(loan)) return loan;
    const punto = checkpointAt(loan.checkpoints);
    const sinPago = (dia: { open?: true; paidBy?: string }) => {
      const pago = dia.paidBy && !dia.open ? doc.movements.find((m) => m.id === dia.paidBy) : undefined;
      return Boolean(pago && !vivo(pago) && !(punto && absorbedBy(pago, punto)));
    };
    if (!loan.schedule?.some(sinPago) && !loan.installmentsOn?.some(sinPago)) return loan;
    tocado = true;
    const abierto = <T extends { open?: true; paidBy?: string }>(dia: T): T => (sinPago(dia) ? { ...dia, open: true } : dia);
    return conCambios(loan, {
      ...(loan.schedule ? { schedule: loan.schedule.map(abierto) } : {}),
      ...(loan.installmentsOn ? { installmentsOn: loan.installmentsOn.map(abierto) } : {})
    }, loan.updatedAt + 1);
  });
  return tocado ? { ...doc, loans } : doc;
}
