/* Fundir un registro CAMPO POR CAMPO, no entero (2026-12-21).
 *
 * El libro de la casa lo escriben dos personas a la vez. Con «gana el registro
 * más nuevo», si él corregía el monto de un gasto mientras ella le cambiaba la
 * categoría, una de las dos correcciones desaparecía sin decir nada; y si uno
 * borraba lo que el otro recategorizaba, el gasto volvía a medias y la caja de
 * la casa dejaba de valer cero. Las preferencias ya lo resolvían con una marca
 * por campo (`Preferences.fieldUpdatedAt`): esto lleva la misma idea a los
 * registros.
 *
 * Cómo se lee `fieldUpdatedAt` en un registro:
 *   · `"*"` es la marca de todo lo que no aparece aparte;
 *   · cada grupo de campos editado lleva la suya.
 * Un registro sin marcas, o cuyas marcas no llegan hasta su `updatedAt`, lo
 * escribió un build anterior: vale entero con su `updatedAt`, la regla de
 * siempre.
 *
 * Los campos que sólo tienen sentido juntos viajan juntos: el monto con su
 * reparto entre categorías, el medio de pago con su cuenta o su tarjeta. */
import { SYNC_ARRAYS, type ProfileDocument, type SyncArrayKey, type Versioned } from "../data/model";

export const TODO = "*";

const DINERO = ["amountMinor", "amountToMinor", "splits", "owedMinor", "from", "to", "juntaDue", "juntaDeducts"];
const MEDIO = ["paymentMethod", "accountId", "cardId", "cardCurrency", "installments", "paymentMedium", "instrumentId"];
const SALDO = ["openingBalanceMinor", "openingAsOf", "checkpoints", "currency"];
const LIMITE = ["budgetMinor", "budgetNext"];
/* El monto de una partida de la casa con su vigencia, y el porcentaje de alguien con los anteriores. */
const PARTIDA = ["plannedMinor", "onlyThisCycle", "onwardMinor"];
const PARTE = ["sharePercent", "shareUntil"];
const grupos = new Map<string, string>([
  ...PARTIDA.map((campo) => [campo, "plannedMinor"] as const),
  ...PARTE.map((campo) => [campo, "sharePercent"] as const),
  ...DINERO.map((campo) => [campo, "amountMinor"] as const),
  ...MEDIO.map((campo) => [campo, "paymentMethod"] as const),
  ...SALDO.map((campo) => [campo, "openingBalanceMinor"] as const),
  ...LIMITE.map((campo) => [campo, "budgetMinor"] as const)
]);
/* En una tarjeta la deuda con la que se registró (con su fecha y su moneda), sus días y su línea son tres
   cosas distintas. En un préstamo lo vencido es parte del saldo inicial. */
const gruposDeTarjeta = new Map<string, string>([
  /* La fecha y la moneda no van con el grupo del saldo: ese lo marca también cada
     punto de partida, para los aparatos sin actualizar. */
  ...["openingDebtMinor", "openingDebtMinorByCurrency", "openingDebtSince", "openingOverdue", "openingAsOf", "currency"].map((campo) => [campo, "openingDebtMinor"] as const),
  ...["closingDay", "dueDay", "pastCycles"].map((campo) => [campo, "closingDay"] as const),
  ...["creditLimitMinor", "creditLineCurrency", "creditLimitsMinor"].map((campo) => [campo, "creditLimitMinor"] as const)
]);
const gruposDePrestamo = new Map<string, string>([["openingOverdue", "openingBalanceMinor"], ["pastInstallments", "installmentMinor"],
  // La forma de pago va junta: una cuota mensual o días de pago, nunca una mezcla.
  ["dueDay", "installmentMinor"], ["firstDueOn", "installmentMinor"], ["variable", "installmentMinor"], ["installmentsOn", "installmentMinor"], ["schedule", "installmentMinor"], ["scheduleBaseMinor", "installmentMinor"]]);
/* De una junta, la cuota con sus fechas y lo que ya había pasado describen lo mismo. */
const gruposDeJunta = new Map<string, string>(["quotaMinor", "dates", "currency", "openingAsOf", "openingPaid", "openingPot"].map((campo) => [campo, "quotaMinor"] as const));
const FORMA_DE_PAGO = [...gruposDePrestamo].filter(([, grupo]) => grupo === "installmentMinor").map(([campo]) => campo);
/** Los puntos de partida de una cuenta, y también los estados de una tarjeta o un
 *  préstamo, son hechos con id propio: cada uno lleva su marca (`checkpoints/<id>`). Así se conservan los
 *  dos si cada aparato agregó uno, y quitar uno lo quita en los dos. */
const HECHOS: ReadonlySet<string> = new Set(["checkpoints", "statements"]);
/** Los días de pago de un préstamo y las cuotas ya conocidas también son varios: agregar
 *  un día en un aparato y pagar otro en el otro no se pisan. Su clave es la fecha o el
 *  mes. Que la lista exista o no es la forma de pago, y eso va con su grupo. */
const PAGOS: ReadonlyMap<string, "date" | "month"> = new Map([["schedule", "date"], ["installmentsOn", "month"]]);
/** Listas y mapas donde dos aparatos agregan cosas distintas a la vez: las fechas de un
 *  fijo, los valores de una inversión, lo acordado para cada ciclo de la casa. Cada
 *  entrada lleva su marca (`skippedDates/<fecha>`), como un punto de partida. */
const LISTAS: ReadonlyMap<string, "texto" | "fecha" | "mapa"> = new Map([
  ["skippedDates", "texto"], ["partialDates", "texto"], ["tags", "texto"], ["distinctFrom", "texto"],
  ["valuations", "fecha"], ["capByCycle", "mapa"], ["saldoCredit", "mapa"]
] as const);
const esTarjeta = (registro: object) => "closingDay" in registro;
const esPrestamo = (registro: object) => "installmentMinor" in registro;
const esJunta = (registro: object) => "quotaMinor" in registro;
const esMeta = (registro: object) => "targetMode" in registro;
/* De un ahorro, el objetivo, de dónde sale el dinero y lo ya usado son tres cosas. */
const gruposDeMeta = new Map<string, string>([
  ...["targetAmountMinor", "targetMode", "monthsOfExpenses", "monthlyPayments"].map((campo) => [campo, "targetAmountMinor"] as const),
  ...["funding", "backingAccountId", "currency", "shared", "ownerProfileId", "participantProfileIds"].map((campo) => [campo, "funding"] as const),
  ...["usedMinor", "usedAt", "archived"].map((campo) => [campo, "usedMinor"] as const)
]);
const esCuenta = (registro: object) => "openingBalanceMinor" in registro;
const tieneHechos = (registro: object) => esTarjeta(registro) || esPrestamo(registro) || esCuenta(registro);
const porEntradas = (campo: string, registro: object) => LISTAS.has(campo) || (HECHOS.has(campo) && tieneHechos(registro));
const grupoComun = (campo: string): string => grupos.get(campo) ?? campo;
const grupoDe = (campo: string, registro: object): string =>
  (esTarjeta(registro) ? gruposDeTarjeta : esPrestamo(registro) ? gruposDePrestamo : esJunta(registro) ? gruposDeJunta : esMeta(registro) ? gruposDeMeta : undefined)?.get(campo) ?? grupoComun(campo);

/** Las colecciones que se funden por campo: una persona usa varios aparatos y una
 *  de las dos correcciones se perdía sin aviso. */
const POR_CAMPO: ReadonlySet<string> = new Set<SyncArrayKey>([
  "movements", "accounts", "creditCards", "loans", "categories", "categoryGroups", "recurringRules", "householdPlan", "householdAgreements", "savingsGoals", "assets", "juntas"
]);

const SIN_CAMPO = new Set(["id", "updatedAt", "createdAt", "fieldUpdatedAt", "bornAt"]);
/* Cambiar qué ES un registro (de gasto a ingreso) lo cambia entero. */
const IDENTIDAD = ["kind", "type"];

type Suelto = Record<string, unknown>;
const suelto = (registro: Versioned) => registro as unknown as Suelto;
const igual = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const cambiaDeIdentidad = (a: Versioned, b: Versioned) => IDENTIDAD.some((campo) => !igual(suelto(a)[campo], suelto(b)[campo]));

/** Las marcas de un registro, si cuentan toda su historia. */
export function marcasDe(registro: Versioned): Record<string, number> | undefined {
  const marcas = registro.fieldUpdatedAt;
  if (!marcas || marcas[TODO] == null) return undefined;
  return Math.max(...Object.values(marcas)) === registro.updatedAt ? marcas : undefined;
}

/** La marca de un grupo. Hasta la 3.50.1 cada dato de la forma de pago tenía la suya: un
 *  cambio del día hecho allá se perdía al juntarlo, porque aquí se lee la del grupo. */
const marcaDeGrupo = (marcas: Record<string, number>, grupo: string, registro: object): number | undefined => {
  if (grupo !== "installmentMinor" || !esPrestamo(registro)) return marcas[grupo];
  const suyas = [grupo, ...FORMA_DE_PAGO].flatMap((campo) => marcas[campo] ?? []);
  return suyas.length ? Math.max(...suyas) : undefined;
};

/** Cuándo se escribió por última vez el grupo de `campo`. */
export function marcaDeCampo(registro: Versioned, campo: string): number {
  const marcas = marcasDe(registro);
  return marcas ? marcaDeGrupo(marcas, grupoDe(campo, registro), registro) ?? marcas[TODO] : registro.updatedAt;
}

/** `siguiente` con la marca de lo que cambió respecto de `previo`. */
export function marcarRegistro<T extends Versioned>(previo: T, siguiente: T): T {
  if (siguiente.updatedAt <= previo.updatedAt) return siguiente;
  if (cambiaDeIdentidad(previo, siguiente)) return sinMarcas(siguiente);
  const a = suelto(previo);
  const b = suelto(siguiente);
  const marcas: Record<string, number> = { ...(marcasDe(previo) ?? { [TODO]: previo.updatedAt }) };
  for (const campo of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (SIN_CAMPO.has(campo) || igual(a[campo], b[campo])) continue;
    /* También con el grupo de siempre: es el que entiende un aparato que todavía
       no se actualizó. */
    marcas[grupoComun(campo)] = siguiente.updatedAt;
    marcas[grupoDe(campo, siguiente)] = siguiente.updatedAt;
    if (porEntradas(campo, siguiente)) {
      const [antes, ahora] = [entradasDe(campo, a[campo]), entradasDe(campo, b[campo])];
      for (const id of new Set([...antes.keys(), ...ahora.keys()])) if (!igual(antes.get(id), ahora.get(id))) marcas[`${campo}/${id}`] = siguiente.updatedAt;
    }
    const clave = esPrestamo(siguiente) ? PAGOS.get(campo) : undefined;
    if (clave) {
      const [antes, ahora] = [pagosDe(a[campo], clave), pagosDe(b[campo], clave)];
      for (const id of new Set([...antes.keys(), ...ahora.keys()])) if (!igual(antes.get(id), ahora.get(id))) marcas[`${campo}/${id}`] = siguiente.updatedAt;
    }
  }
  // Guardar sin cambiar nada: la marca del registro sigue contando toda su historia.
  if (Math.max(...Object.values(marcas)) !== siguiente.updatedAt) return previo;
  return { ...siguiente, fieldUpdatedAt: marcas };
}

function sinMarcas<T extends Versioned>(registro: T): T {
  if (registro.fieldUpdatedAt === undefined) return registro;
  const { fieldUpdatedAt: _marcas, ...resto } = registro;
  return resto as T;
}

const sinCopias = <T extends Versioned>(registro: T): T => {
  if (registro.bornAt === undefined) return registro;
  const { bornAt: _copias, ...resto } = registro;
  return resto as T;
};

/** Cuándo nació cada copia que este registro ya juntó, incluida la suya. */
const copiasDe = (registro: Versioned): number[] => {
  const nacio = suelto(registro).createdAt;
  return [...(typeof nacio === "number" ? [nacio] : []), ...(registro.bornAt ?? [])];
};

/** Cambia campos de un registro dejando su marca. Para lo que escribe la propia
 *  fusión: con el mismo `t` en los dos aparatos, los dos escriben lo mismo. */
export const conCambios = <T extends Versioned>(registro: T, cambios: Partial<T>, t: number): T =>
  marcarRegistro(registro, { ...registro, ...cambios, updatedAt: t });

/** Copia campos de otro registro CON la hora en que allá se escribieron. Con la
 *  de ahora, una corrección hecha allá un minuto antes y que llega un minuto
 *  después parecía más vieja que la copia, y no se aplicaba nunca. */
export function copiarCampos<T extends Versioned>(registro: T, cambios: Partial<T>, marca: (campo: string) => number): T {
  const marcas: Record<string, number> = { ...(marcasDe(registro) ?? { [TODO]: registro.updatedAt }) };
  for (const campo of Object.keys(cambios)) marcas[grupoDe(campo, registro)] = Math.max(marca(campo), marcaDeCampo(registro, campo));
  return { ...registro, ...cambios, updatedAt: Math.max(...Object.values(marcas)), fieldUpdatedAt: marcas };
}

/** Un cambio hecho sobre `previo` es posterior a él, diga lo que diga el reloj de
 *  este aparato: con una marca menor, la fusión lo revertía sin aviso. */
const despuesDe = <T extends Versioned>(previo: T, registro: T): T =>
  registro.updatedAt > previo.updatedAt || igual({ ...previo, updatedAt: 0 }, { ...registro, updatedAt: 0 }) ? registro : { ...registro, updatedAt: previo.updatedAt + 1 };

/** Pone las marcas en una colección entera, comparando con cómo estaba. Lo que
 *  no se tocó conserva su identidad, así que casi todo se salta sin mirar. */
export function marcarColeccion<T extends Versioned>(clave: string, antes: T[] | undefined, ahora: T[] | undefined): T[] | undefined {
  if (!ahora || ahora === antes) return ahora;
  const previos = new Map((antes ?? []).map((registro) => [registro.id, registro]));
  let tocado = false;
  const salida = ahora.map((registro) => {
    const previo = previos.get(registro.id);
    const posterior = previo && previo !== registro ? despuesDe(previo, registro) : registro;
    const marcado = previo === registro || !POR_CAMPO.has(clave) ? posterior : previo ? marcarRegistro(previo, posterior) : sinMarcas(sinCopias(registro));
    if (marcado !== registro) tocado = true;
    return marcado;
  });
  return tocado ? salida : ahora;
}

/** `registro` con lo que cambió entre `antes` y `despues`, por grupos enteros. */
export function traerCambios<T extends Versioned>(registro: T, antes: T | undefined, despues: T): T {
  if (!antes) return despues;
  const a = suelto(antes);
  const b = suelto(despues);
  const campos = [...new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(registro)])].filter((campo) => !SIN_CAMPO.has(campo));
  /* La fusión no guarda una lista vacía de hechos: la quita. Que falte no es un cambio.
     Leído como tal, el grupo entero entraba en la foto y «Deshacer», después de
     «Empezar de nuevo», devolvía las cuentas con el saldo inicial en cero. */
  const sinHechos = (campo: string) => HECHOS.has(campo) && [a, b].every((r) => !hechosDe(r[campo]).size);
  const cambiados = new Set(campos.filter((campo) => !sinHechos(campo) && !igual(a[campo], b[campo])).map((campo) => grupoDe(campo, registro)));
  if (!cambiados.size) return registro;
  const salida: Suelto = { ...suelto(registro) };
  for (const campo of campos) {
    if (!cambiados.has(grupoDe(campo, registro))) continue;
    if (LISTAS.has(campo)) {
      const [antesDe, ahora, juntas] = [entradasDe(campo, a[campo]), entradasDe(campo, b[campo]), entradasDe(campo, salida[campo])];
      for (const id of new Set([...antesDe.keys(), ...ahora.keys()])) {
        if (igual(antesDe.get(id), ahora.get(id))) continue;
        if (ahora.has(id)) juntas.set(id, ahora.get(id)); else juntas.delete(id);
      }
      const lista = listaDe(campo, juntas) ?? b[campo];
      if (lista === undefined) delete salida[campo];
      else salida[campo] = lista;
      continue;
    }
    if (b[campo] === undefined) delete salida[campo];
    else salida[campo] = b[campo];
  }
  return salida as unknown as T;
}

/** Las marcas de todo un libro antes de guardarlo. Devuelve el mismo objeto si
 *  no hizo falta ninguna. */
export function marcarCambios(antes: ProfileDocument, ahora: ProfileDocument): ProfileDocument {
  let salida = ahora;
  for (const clave of SYNC_ARRAYS) {
    const marcada = marcarColeccion(clave, antes[clave] as Versioned[], ahora[clave] as Versioned[]);
    if (marcada !== ahora[clave]) salida = { ...salida, [clave]: marcada };
  }
  return salida;
}

/** Funde dos versiones del mismo registro. `enteros` decide cuando no hay
 *  marcas que comparar: la regla de siempre.
 *
 *  Un gasto con id propio (el pago de un fijo, uno del iPhone) puede anotarse
 *  por separado en dos aparatos: son dos copias con distinto `createdAt`. Al
 *  juntarlas se apunta de cuáles salió (`bornAt`). Con eso se distingue quien
 *  borra el gasto ya junto, y lo borra para todos aunque después aparezca un
 *  aparato atrasado, de quien deshace el suyo sin saber del otro. */
export function fundirRegistro<T extends Versioned>(x: T, y: T, enteros: (x: T, y: T) => T): T {
  if (x === y) return x;
  const fundido = fundirContenido(x, y, enteros);
  const borrado = (x.deletedAt == null) === (y.deletedAt == null) ? undefined : x.deletedAt != null ? x : y;
  /* Si gana un borrado, vale sólo lo que ese borrado conocía. */
  const copias = [...new Set(borrado && fundido.deletedAt != null ? copiasDe(borrado) : [...copiasDe(x), ...copiasDe(y)])].sort((a, b) => a - b);
  if (copias.length < 2) return sinCopias(fundido);
  return igual(fundido.bornAt, copias) ? fundido : { ...fundido, bornAt: copias };
}

function fundirContenido<T extends Versioned>(x: T, y: T, enteros: (x: T, y: T) => T): T {
  /* Un borrado que no conocía la copia viva no la borra. */
  if ((x.deletedAt == null) !== (y.deletedAt == null)) {
    const [vivo, borrado] = x.deletedAt == null ? [x, y] : [y, x];
    const nacio = suelto(vivo).createdAt;
    const conocidas = copiasDe(borrado);
    if (typeof nacio === "number" && conocidas.length && !conocidas.includes(nacio)) return vivo;
  }
  const deX = marcasDe(x);
  const deY = marcasDe(y);
  if ((!deX && !deY) || cambiaDeIdentidad(x, y)) return enteros(x, y);
  const mx = deX ?? { [TODO]: x.updatedAt };
  const my = deY ?? { [TODO]: y.updatedAt };
  const a = suelto(x);
  const b = suelto(y);
  // En un empate decide una comparación que no depende de quién funde primero.
  const base = mx[TODO] !== my[TODO] ? (mx[TODO] > my[TODO] ? x : y) : textoDe(a) >= textoDe(b) ? x : y;

  const campos = new Set([...Object.keys(a), ...Object.keys(b)]);
  const porGrupo = new Map<string, string[]>();
  for (const campo of campos) {
    if (SIN_CAMPO.has(campo) || porEntradas(campo, x)) continue;
    const grupo = grupoDe(campo, x);
    porGrupo.set(grupo, [...(porGrupo.get(grupo) ?? []), campo]);
  }
  const marcas: Record<string, number> = { [TODO]: Math.max(mx[TODO], my[TODO]) };
  const salida: Suelto = { ...suelto(base) };
  delete salida.fieldUpdatedAt;
  for (const [grupo, suyos] of porGrupo) {
    const [gx, gy] = [marcaDeGrupo(mx, grupo, x), marcaDeGrupo(my, grupo, y)];
    if (gx == null && gy == null) continue; // va con la base
    const tx = gx ?? mx[TODO];
    const ty = gy ?? my[TODO];
    const elegido = tx !== ty ? (tx > ty ? a : b) : desempate(grupo, suyos, a, b);
    marcas[grupo] = Math.max(tx, ty);
    for (const campo of suyos) {
      if (elegido[campo] === undefined) delete salida[campo];
      else salida[campo] = elegido[campo];
    }
  }
  for (const campo of [...HECHOS, ...LISTAS.keys()]) {
    if (!porEntradas(campo, x) || (a[campo] === undefined && b[campo] === undefined)) continue;
    const hechos = igual(a[campo], b[campo]) ? a[campo] : juntarHechos(campo, a, b, mx, my);
    if (hechos === undefined) delete salida[campo];
    else salida[campo] = hechos;
    /* Un aparato sin actualizar se queda con la lista entera de quien tenga la
       marca más nueva de la cuenta. Si esa lista no es la junta, la junta lleva una
       marca mayor: si no, cada aparato devolvería la suya sin acabar. */
    if (!LISTAS.has(campo) && (campo !== "checkpoints" || !esCuenta(x) || esPrestamo(x))) continue;
    const grupo = grupoDe(campo, x);
    const [tx, ty] = [mx[grupo] ?? mx[TODO], my[grupo] ?? my[TODO]];
    const ultima = Math.max(tx, ty);
    if ((tx === ultima && !igual(a[campo], hechos)) || (ty === ultima && !igual(b[campo], hechos))) marcas[grupo] = ultima + 1;
  }
  if (esPrestamo(x)) for (const [campo, clave] of PAGOS) {
    /* Si uno de los dos ya no paga así, vale la forma de pago que ganó. Una cuota variable
       sin montos conocidos todavía no tiene lista, y sigue siendo la misma forma. */
    if (campo === "schedule" ? !a[campo] || !b[campo] : !a.variable || !b.variable) continue;
    const juntos: Suelto = {};
    if (igual(a[campo], b[campo])) juntos[campo] = a[campo];
    else {
      const lista = juntarPagos(campo, clave, a, b, mx, my);
      juntos[campo] = campo === "installmentsOn" && !lista.length ? undefined : lista;
    }
    /* El saldo sobre el que se programaron los días va con quien los programó, no con
       quien pagó después: con el otro, lo pagado antes cubría los días nuevos. */
    if (campo === "schedule") {
      const base = "scheduleBaseMinor";
      const [tx, ty] = [mx[base] ?? mx[TODO], my[base] ?? my[TODO]];
      juntos[base] = (tx !== ty ? (tx > ty ? a : b) : salida)[base];
    }
    for (const [suyo, valor] of Object.entries(juntos)) {
      if (valor === undefined) delete salida[suyo];
      else salida[suyo] = valor;
    }
    /* Igual que con los puntos de partida: si la junta no es lo de quien tiene la
       marca más nueva, la lleva mayor para que un aparato sin actualizar la tome. */
    const [tx, ty] = [marcaDeGrupo(mx, "installmentMinor", x) ?? mx[TODO], marcaDeGrupo(my, "installmentMinor", y) ?? my[TODO]];
    const ultima = Math.max(tx, ty);
    const difiere = (r: Suelto) => Object.keys(juntos).some((suyo) => !igual(r[suyo], juntos[suyo]));
    if ((tx === ultima && difiere(a)) || (ty === ultima && difiere(b))) marcas.installmentMinor = ultima + 1;
  }
  /* Una marca de un grupo que en ninguno de los dos existe ya (se borró el
     campo) sigue contando: si no, volvería de un aparato que no se enteró. */
  for (const marcasSuyas of [mx, my]) for (const [grupo, t] of Object.entries(marcasSuyas)) marcas[grupo] = Math.max(marcas[grupo] ?? 0, t);
  salida.updatedAt = Math.max(x.updatedAt, y.updatedAt, ...Object.values(marcas));
  salida.fieldUpdatedAt = marcas;
  return salida as unknown as T;
}

interface Hecho { id: string; at: number }
const hechosDe = (lista: unknown): Map<string, Hecho> => new Map(((lista ?? []) as Hecho[]).map((hecho) => [hecho.id, hecho]));

/** Las entradas de una lista o un mapa, cada una con lo que la identifica. */
function entradasDe(campo: string, valor: unknown): Map<string, unknown> {
  const forma = LISTAS.get(campo);
  if (!forma) return hechosDe(valor);
  if (forma === "mapa") return new Map(Object.entries((valor ?? {}) as Suelto));
  return new Map(((valor ?? []) as unknown[]).map((uno) => [forma === "texto" ? String(uno) : (uno as { date: string }).date, uno]));
}

function listaDe(campo: string, entradas: Map<string, unknown>): unknown {
  if (!entradas.size) return undefined;
  if (!LISTAS.has(campo)) return ([...entradas.values()] as Hecho[]).sort((p, q) => p.at - q.at || (p.id < q.id ? -1 : 1));
  const orden = [...entradas].sort(([p], [q]) => (p < q ? -1 : p > q ? 1 : 0));
  return LISTAS.get(campo) === "mapa" ? Object.fromEntries(orden) : orden.map(([, uno]) => uno);
}

/** Cada entrada por su propia marca. Una sin marca es de antes de la última
 *  escritura entera. En un empate gana la que existe. */
function juntarHechos(campo: string, a: Suelto, b: Suelto, mx: Record<string, number>, my: Record<string, number>): unknown {
  const [deA, deB] = [entradasDe(campo, a[campo]), entradasDe(campo, b[campo])];
  const juntos = new Map<string, unknown>();
  for (const id of new Set([...deA.keys(), ...deB.keys()])) {
    const [uno, otro] = [deA.get(id), deB.get(id)];
    const tx = mx[`${campo}/${id}`] ?? mx[TODO];
    const ty = my[`${campo}/${id}`] ?? my[TODO];
    const elegido = tx !== ty ? (tx > ty ? uno : otro)
      : uno !== undefined && otro !== undefined ? (JSON.stringify(uno) >= JSON.stringify(otro) ? uno : otro) : uno ?? otro;
    if (elegido !== undefined) juntos.set(id, elegido);
  }
  // Una lista que quedó vacía se conserva vacía si alguno la tenía: `valuations` es obligatoria.
  return listaDe(campo, juntos) ?? (campo === "valuations" ? [] : undefined);
}

type Pago = Record<string, unknown>;
const pagosDe = (lista: unknown, clave: string): Map<string, Pago> => new Map(((lista ?? []) as Pago[]).map((pago) => [String(pago[clave]), pago]));

/** Cada día por su marca. Uno que solo cambió con la lista entera (un aparato sin
 *  actualizar, que no marca los días) vale con la marca de la forma de pago. */
function juntarPagos(campo: string, clave: string, a: Suelto, b: Suelto, mx: Record<string, number>, my: Record<string, number>): Pago[] {
  const [deA, deB] = [pagosDe(a[campo], clave), pagosDe(b[campo], clave)];
  const porDia = (marcas: Record<string, number>) => Object.keys(marcas).some((marca) => marca.startsWith(`${campo}/`));
  const marca = (marcas: Record<string, number>, id: string) => marcas[`${campo}/${id}`] ?? (porDia(marcas) ? marcas[TODO] : marcaDeGrupo(marcas, "installmentMinor", a) ?? marcas[TODO]);
  const juntos: Pago[] = [];
  for (const id of [...new Set([...deA.keys(), ...deB.keys()])].sort()) {
    const [uno, otro] = [deA.get(id), deB.get(id)];
    const [tx, ty] = [marca(mx, id), marca(my, id)];
    const elegido = tx !== ty ? (tx > ty ? uno : otro) : uno && otro ? (JSON.stringify(uno) >= JSON.stringify(otro) ? uno : otro) : uno ?? otro;
    if (elegido) juntos.push(elegido);
  }
  return juntos;
}

const textoDe = (registro: Suelto): string => {
  const { fieldUpdatedAt: _m, updatedAt: _u, bornAt: _b, ...resto } = registro;
  return JSON.stringify(Object.keys(resto).sort().map((campo) => [campo, resto[campo]]));
};

function desempate(grupo: string, campos: string[], a: Suelto, b: Suelto): Suelto {
  if (grupo === "deletedAt") return a.deletedAt != null ? a : b;
  const valor = (r: Suelto) => JSON.stringify(campos.slice().sort().map((campo) => r[campo] ?? null));
  return valor(a) >= valor(b) ? a : b;
}
