/* Comercios comunes en el Perú y el tipo de gasto que suelen ser.
 *
 * Es la base con la que el buzón de Atajos (ADR-0012) propone una categoría
 * cuando el gasto llega sin una, ninguna regla de Plan › Categorías la decide
 * y la persona nunca anotó nada en ese comercio. Sólo PROPONE: la fila de
 * Inicio › Por revisar la muestra como sugerencia y la persona la cambia ahí.
 *
 * Por qué así y no de otra forma:
 *
 * - Las categorías son de cada persona («Comer fuera», «Mercado», «Antojos»).
 *   La base no nombra ninguna: dice el TIPO de comercio y, para cada tipo, las
 *   palabras con que la gente suele llamar a esa categoría. Se elige la
 *   categoría viva cuyo nombre empieza por una de esas palabras. Sólo los tipos
 *   que no se confunden caen además en el `iconKey` de la categoría (una
 *   farmacia es «health» se llame como se llame); comida no, porque «food» es
 *   tanto el mercado como el restaurante.
 * - Se compara por palabras enteras: «tambo» encuentra «TAMBO+ 0345 LARCO»
 *   pero no «Tambopata». El patrón más largo gana: «metro de lima» es
 *   transporte aunque «metro» sea un supermercado.
 * - Sin nada de esto la fila llega sin categoría y la persona elige: un
 *   comercio que la base no conoce no es un error.
 */

import type { Category, IconKey } from "./model";
import { normalizeForMatch } from "./selectors";

export type TipoDeComercio =
  | "supermercado" | "restaurante" | "delivery" | "cafe" | "transporte" | "combustible"
  | "farmacia" | "salud" | "gimnasio" | "suscripcion" | "telefonia" | "servicios"
  | "ropa" | "hogar" | "tecnologia" | "cine" | "educacion" | "viajes" | "mascotas";

interface Tipo {
  /** Cómo suele llamarse la categoría, en orden de preferencia y sin tildes. */
  nombres: readonly string[];
  /** El icono de la categoría, sólo donde no hay confusión posible. */
  icono?: IconKey;
}

const TIPOS: Readonly<Record<TipoDeComercio, Tipo>> = {
  supermercado: { nombres: ["supermercado", "super", "mercado", "despensa", "viveres", "abarrotes", "compras", "alimentacion", "comida"] },
  restaurante: { nombres: ["comer fuera", "restaurant", "comidas fuera", "comida", "salidas", "antojos"] },
  delivery: { nombres: ["delivery", "comer fuera", "restaurant", "comida", "antojos"] },
  cafe: { nombres: ["cafe", "comer fuera", "antojos", "salidas", "comida"] },
  transporte: { nombres: ["transporte", "taxi", "movilidad", "pasajes", "auto", "carro"], icono: "transport" },
  combustible: { nombres: ["gasolina", "combustible", "auto", "carro", "transporte"], icono: "transport" },
  farmacia: { nombres: ["farmacia", "medicinas", "medicamentos", "botica", "salud"], icono: "health" },
  salud: { nombres: ["salud", "medico", "clinica", "doctor"], icono: "health" },
  gimnasio: { nombres: ["gimnasio", "gym", "deporte", "salud"] },
  suscripcion: { nombres: ["suscripciones", "suscripcion", "streaming", "apps", "servicios digitales"] },
  telefonia: { nombres: ["celular", "telefono", "internet", "servicios"] },
  servicios: { nombres: ["luz", "agua", "servicios", "gas"] },
  ropa: { nombres: ["ropa", "vestimenta", "moda", "ropa y cuidado"] },
  hogar: { nombres: ["hogar", "casa", "mejoras del hogar", "mantenimiento"] },
  tecnologia: { nombres: ["tecnologia", "electronica", "equipos"] },
  cine: { nombres: ["cine", "entretenimiento", "salidas", "ocio"], icono: "leisure" },
  educacion: { nombres: ["educacion", "estudios", "cursos", "universidad", "libros"], icono: "education" },
  viajes: { nombres: ["viajes", "vuelos", "vacaciones", "pasajes"] },
  mascotas: { nombres: ["mascota", "veterinari", "gato", "perro"] }
};

/* Escritos ya como los deja `normalizar`: minúsculas, sin tildes y con un
   espacio entre palabras («APPLE.COM/BILL» queda «apple com bill»). */
const COMERCIOS: ReadonlyArray<readonly [TipoDeComercio, readonly string[]]> = [
  ["supermercado", ["plaza vea", "tottus", "hipermercados tottus", "wong", "metro", "vivanda", "mass", "makro", "minimarket", "market", "bodega", "mercado", "tienda mass", "maxiahorro", "precio uno", "oxxo", "tambo", "repshop", "listo", "mi market", "economax", "candado"]],
  ["restaurante", ["kfc", "bembos", "pizza hut", "papa johns", "mcdonalds", "mc donalds", "burger king", "chilis", "norkys", "roky", "rokys", "pardos", "pardos chicken", "la lucha", "popeyes", "dominos", "little caesars", "china wok", "chifa", "cevicheria", "polleria", "restaurant", "restaurante", "sangucheria", "subway", "tanta", "papachos", "la nacional", "don belisario", "madam tusan", "dunkin", "pinkberry"]],
  ["delivery", ["rappi", "pedidosya", "pedidos ya", "uber eats", "didi food"]],
  ["cafe", ["starbucks", "juan valdez", "tostaduria", "cafeteria", "cafe", "coffee", "the coffee", "la baguette", "san antonio", "panaderia"]],
  ["transporte", ["uber", "uber trip", "cabify", "indrive", "indriver", "didi", "beat", "taxi", "metropolitano", "metro de lima", "linea 1", "linea 2", "corredor", "estacionamiento", "los portales estacionamientos", "apparka", "peaje", "rutas de lima", "lima expresa"]],
  ["combustible", ["primax", "repsol", "pecsa", "petroperu", "petro peru", "grifo", "shell", "mobil", "energigas"]],
  ["farmacia", ["inkafarma", "mifarma", "boticas peru", "botica", "boticas", "farmacia", "farmacias universal", "hogar y salud"]],
  ["salud", ["clinica", "laboratorio", "suiza lab", "laboratorio roe", "auna", "sanna", "oncosalud", "ricardo palma", "clinica internacional", "medicentro", "dental", "odontolog", "oftalmolog", "optica"]],
  ["gimnasio", ["smart fit", "smartfit", "bodytech", "sportlife", "gimnasio", "gym"]],
  ["suscripcion", ["netflix", "spotify", "disney", "disney plus", "hbo", "hbo max", "prime video", "amazon prime", "youtube premium", "youtube", "apple com bill", "apple com", "icloud", "google one", "google play", "chatgpt", "openai", "anthropic", "claude ai", "crunchyroll", "paramount", "star plus", "deezer", "duolingo", "canva", "adobe", "microsoft"]],
  ["telefonia", ["claro", "movistar", "entel", "bitel", "win internet", "wow peru"]],
  ["servicios", ["luz del sur", "enel", "sedapal", "calidda", "edelnor"]],
  ["ropa", ["saga falabella", "falabella", "ripley", "oechsle", "zara", "h&m", "topitop", "tennis", "adidas", "nike", "bata", "platanitos", "forever 21"]],
  ["hogar", ["promart", "sodimac", "maestro", "casa ideas", "casaideas", "cassinelli", "ferreteria"]],
  ["tecnologia", ["hiraoka", "coolbox", "ishop", "apple store", "samsung", "xiaomi", "tiendas efe", "curacao", "la curacao", "carsa"]],
  ["cine", ["cineplanet", "cinemark", "cinepolis", "uvk", "cinestar", "teleticket", "joinnus", "ticketmaster"]],
  ["educacion", ["empresa", "upc", "ulima", "universidad", "upch", "usil", "unmsm", "instituto", "libreria", "crisol", "ibero", "sbs libreria", "tai loy", "coursera", "udemy", "platzi"]],
  ["viajes", ["latam", "sky airline", "jetsmart", "jet smart", "cruz del sur", "oltursa", "movil bus", "booking", "airbnb", "despegar", "hotel"]],
  ["mascotas", ["veterinaria", "veterinario", "superpet", "pet shop", "petshop", "mascotas", "dog chow"]]
];

/** Minúsculas, sin tildes, y sólo letras y números separados por un espacio. */
export const normalizar = (texto: string): string =>
  normalizeForMatch(texto.replace(/&/g, " y ")).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Los patrones, del más largo al más corto: gana el más específico. */
const PATRONES = COMERCIOS
  .flatMap(([tipo, patrones]) => patrones.map((p) => ({ tipo, patron: normalizar(p) })))
  .filter((p) => p.patron.length > 0)
  .sort((a, b) => b.patron.length - a.patron.length);

export interface ComercioConocido { tipo: TipoDeComercio; patron: string }

/** El tipo de comercio, si la base lo conoce. `patron` es lo que se reconoció
 *  («tambo» en «TAMBO+ 0345 LARCO»): sirve también para buscar en lo anotado
 *  antes sin depender de la sucursal. */
export function comercioConocido(comercio: string | undefined): ComercioConocido | undefined {
  if (!comercio) return undefined;
  const texto = ` ${normalizar(comercio)} `;
  if (texto.trim().length < 2) return undefined;
  const hallado = PATRONES.find(({ patron }) => texto.includes(` ${patron} `));
  return hallado ? { tipo: hallado.tipo, patron: hallado.patron } : undefined;
}

const viva = (c: Category) => c.deletedAt == null && !c.archived;

/** La categoría de la persona que corresponde a un tipo de comercio: la que
 *  se llama como suele llamarse (por la primera palabra de preferencia que
 *  calce), o la de su icono donde el icono no se presta a confusión. */
export function categoriaParaTipo(categorias: readonly Category[], tipo: TipoDeComercio): Category | undefined {
  const { nombres, icono } = TIPOS[tipo];
  const vivas = categorias.filter(viva);
  for (const nombre of nombres) {
    const buscado = normalizar(nombre);
    const hallada = vivas.find((c) => {
      const propio = normalizar(c.name);
      return propio === buscado || propio.startsWith(`${buscado} `) || propio.split(" ").some((palabra) => palabra.startsWith(buscado));
    });
    if (hallada) return hallada;
  }
  return icono ? vivas.find((c) => c.iconKey === icono) : undefined;
}

/** Cuántos comercios conoce la base (para la guía y las pruebas). */
export const COMERCIOS_CONOCIDOS = PATRONES.length;
