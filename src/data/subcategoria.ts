/* La subcategoría que se propone para una descripción (INT-01). Es una sola
 * respuesta para toda la app: el formulario, «Por anotar» y los pagos fijos
 * tenían cada uno su cálculo, y el mismo comercio recibía tres propuestas.
 *
 * De lo más firme a lo más tentativo: la regla que escribió la persona, su
 * costumbre con ese nombre y, sin registros, la lista de comercios comunes. Si
 * nada alcanza, no se propone. */
import { categoriaParaTipo, comercioConocido, esPalabraComun, normalizar, type ComercioConocido } from "./comercios";
import { compareISO } from "./dates";
import type { Movement, ProfileDocument, RecurringRule } from "./model";
import { categoryRuleFor, isLive, liveMovements, normalizeForMatch } from "./selectors";

export interface SubcategoriaPropuesta {
  categoryId: string;
  porque: "regla" | "historial" | "comercio";
  /** El texto de la regla que la decidió. */
  regla?: string;
}

interface Uso { nombre: string; categoryId: string; date: string; time: string; createdAt: number }

/* Se pregunta con cada tecla: los nombres se leen una vez por versión del libro. */
const USOS = new WeakMap<readonly Movement[], Uso[]>();
/** Los gastos clasificados con un nombre, del más reciente al más antiguo. Lo
 *  repartido, los adelantos de la casa y las devoluciones no dicen a qué
 *  subcategoría va el nombre. */
const usosDe = (doc: ProfileDocument): Uso[] => {
  const listos = USOS.get(doc.movements);
  if (listos) return listos;
  const usos = doc.movements.flatMap((m): Uso[] =>
    m.kind === "expense" && m.deletedAt == null && m.note && m.categoryId && !m.advanceFor && !m.refundOf && !m.splits?.length
      ? [{ nombre: normalizar(m.note), categoryId: m.categoryId, date: m.date, time: m.time ?? "", createdAt: m.createdAt }] : [])
    .sort((a, b) => compareISO(b.date, a.date) || b.time.localeCompare(a.time) || b.createdAt - a.createdAt);
  USOS.set(doc.movements, usos);
  return usos;
};

/** Dos de los tres últimos y, con uno solo, ese. Una excepción no cambia la
 *  costumbre, y dos seguidas sí. `undefined` es que no hay registros y `null`,
 *  que no coinciden: ahí tampoco vale la lista de comercios. */
const costumbre = (usos: readonly Uso[]): string | null | undefined => {
  const [a, b, c] = usos.map((uso) => uso.categoryId);
  if (!b || a === b || a === c) return a;
  return b === c ? b : null;
};

function costumbreCon(doc: ProfileDocument, texto: string, fecha: string, conocido?: ComercioConocido): string | null | undefined {
  /* Sin los números de la sucursal o del terminal: «TAMBO 0345 LARCO» y
     «Tambo Larco» son el mismo sitio. */
  const nombre = normalizar(texto).split(" ").filter((palabra) => !/\d/.test(palabra)).join(" ");
  if (nombre.length < 3) return undefined;
  const desde = `${Number(fecha.slice(0, 4)) - 1}${fecha.slice(4)}`;
  const vivas = new Set(doc.categories.filter((c) => isLive(c) && !c.archived).map((c) => c.id));
  const usos = usosDe(doc).filter((uso) => uso.date >= desde && vivas.has(uso.categoryId));
  const con = (cumple: (uso: Uso) => boolean) => costumbre(usos.filter(cumple));
  /* «Taxi» o «Bodega» solos valen por sí mismos, pero no se buscan dentro de
     otros nombres: «Bodega Sur» no dice nada de «Bodega Rosita». */
  const comun = esPalabraComun(nombre);
  /* Una marca vale para todas sus sucursales. */
  const marca = conocido && !esPalabraComun(conocido.patron) ? conocido.patron : undefined;
  const deLaMarca = () => (marca ? con((uso) => ` ${uso.nombre} `.includes(` ${marca} `)) : undefined);
  if (marca === nombre) return deLaMarca();
  const exacto = con((uso) => uso.nombre === nombre);
  const propio = exacto === undefined && !comun ? con((uso) => uso.nombre.startsWith(`${nombre} `)) : exacto;
  if (propio !== undefined) return propio;
  /* «Bodega Rosita con Rocco» sigue siendo Bodega Rosita. */
  const inicio = usos.map((uso) => uso.nombre)
    .filter((usado) => usado.length >= 3 && usado !== marca && !esPalabraComun(usado) && nombre.startsWith(`${usado} `))
    .sort((a, b) => b.length - a.length)[0];
  return inicio ? con((uso) => uso.nombre === inicio) : deLaMarca();
}

/** La marca que dice lo escrito a mano. Una de una sola palabra vale si el texto
 *  empieza con ella: «Carlos Wong» es una persona. */
const marcaEscrita = (texto: string): ComercioConocido | undefined => {
  const conocido = comercioConocido(texto);
  return conocido && (conocido.patron.includes(" ") || ` ${normalizar(texto)} `.startsWith(` ${conocido.patron} `)) ? conocido : undefined;
};

/** `marca` la da quien sabe más que el texto (con qué se pagó); `null` es que no hay. */
export function proponerSubcategoria(doc: ProfileDocument, texto: string, fecha: string, marca?: ComercioConocido | null): SubcategoriaPropuesta | undefined {
  const conocido = marca === undefined ? marcaEscrita(texto) : marca ?? undefined;
  const regla = categoryRuleFor(doc, texto, "expense");
  if (regla) return { categoryId: regla.categoryId, porque: "regla", regla: regla.match };
  const antes = costumbreCon(doc, texto, fecha, conocido);
  if (antes) return { categoryId: antes, porque: "historial" };
  if (antes === null) return undefined;
  const sugerida = conocido && categoriaParaTipo(doc.categories, conocido.tipo)?.id;
  return sugerida ? { categoryId: sugerida, porque: "comercio" } : undefined;
}

/** La categoría (o la fuente) que le toca a un fijo nuevo por su nombre: la que
 *  se propone en toda la app o la que se llama igual. Vacío si nada lo dice: el
 *  formulario elegía la primera de la lista y «Netflix» quedaba en Alquiler sin
 *  que nadie lo notara. */
export const recurringTargetFor = (doc: ProfileDocument, label: string, type: RecurringRule["type"], fecha: string): string => {
  const options = (type === "expense" ? doc.categories : doc.incomeSources).filter((item) => isLive(item) && !item.archived);
  if (options.length === 1) return options[0]!.id;
  const name = normalizeForMatch(label);
  if (!name) return "";
  const igual = options.find((item) => normalizeForMatch(item.name) === name)?.id;
  if (type === "expense") {
    const propuesta = proponerSubcategoria(doc, label, fecha);
    return (propuesta?.porque === "comercio" ? igual : undefined) ?? propuesta?.categoryId ?? igual ?? "";
  }
  const last = liveMovements(doc)
    .filter((m) => m.kind === "income" && normalizeForMatch(m.note ?? "") === name)
    .sort((a, b) => compareISO(b.date, a.date))
    .map((m) => (m.kind === "income" ? m.sourceId : undefined))
    .find((id) => options.some((item) => item.id === id));
  return categoryRuleFor(doc, label, type)?.categoryId ?? igual ?? last ?? "";
};
