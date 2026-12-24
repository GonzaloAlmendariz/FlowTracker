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
  | "supermercado" | "bodega" | "restaurante" | "delivery" | "cafe" | "transporte" | "taxi" | "estacionamiento" | "combustible"
  | "farmacia" | "salud" | "gimnasio" | "suscripcion" | "telefonia" | "servicios"
  | "ropa" | "hogar" | "tecnologia" | "cine" | "conciertos" | "veterinario" | "dentista" | "laboratorio" | "optica" | "panaderia" | "internet" | "gas" | "utiles" | "buses" | "hotel" | "educacion" | "libros" | "viajes" | "mascotas";

interface Tipo {
  /** Cómo suele llamarse la categoría, en orden de preferencia y sin tildes. */
  nombres: readonly string[];
  /** El icono de la categoría, sólo donde no hay confusión posible. */
  icono?: IconKey;
  /** Sólo palabras enteras: «gas» no es «Gasolina» ni «Gastos de trabajo». */
  exactos?: boolean;
}

const TIPOS: Readonly<Record<TipoDeComercio, Tipo>> = {
  supermercado: { nombres: ["supermercado", "super", "mercado", "despensa", "viveres", "abarrotes", "compras", "alimentacion", "comida"] },
  bodega: { nombres: ["bodega", "snacks", "supermercado", "super", "mercado", "despensa", "viveres", "abarrotes", "compras", "alimentacion", "comida"] },
  restaurante: { nombres: ["comer fuera", "restaurant", "comidas fuera", "comida", "salidas", "antojos"] },
  delivery: { nombres: ["delivery", "comer fuera", "restaurant", "comida", "antojos"] },
  cafe: { nombres: ["cafe", "comer fuera", "antojos", "salidas", "comida"] },
  transporte: { nombres: ["transporte", "taxi", "movilidad", "pasajes", "auto", "carro"], icono: "transport" },
  taxi: { nombres: ["taxi", "transporte", "movilidad", "pasajes", "auto", "carro"], icono: "transport" },
  estacionamiento: { nombres: ["estacionamiento", "peaje", "transporte", "movilidad", "auto", "carro"], icono: "transport" },
  combustible: { nombres: ["gasolina", "combustible", "auto", "carro", "transporte"], icono: "transport" },
  farmacia: { nombres: ["farmacia", "medicinas", "medicamentos", "botica", "salud"], icono: "health" },
  salud: { nombres: ["salud", "medico", "consultas medicas", "clinica", "doctor"], icono: "health" },
  gimnasio: { nombres: ["gimnasio", "gym", "deporte", "salud"] },
  suscripcion: { nombres: ["suscripciones", "suscripcion", "streaming", "apps", "servicios digitales"] },
  telefonia: { nombres: ["celular", "telefono", "internet", "servicios"] },
  servicios: { nombres: ["luz", "agua", "servicios", "gas"] },
  ropa: { nombres: ["ropa", "vestimenta", "moda", "ropa y cuidado"] },
  hogar: { nombres: ["hogar", "casa", "mejoras del hogar", "mantenimiento"] },
  tecnologia: { nombres: ["tecnologia", "electronica", "equipos"] },
  cine: { nombres: ["cine", "entretenimiento", "salidas", "ocio"], icono: "leisure" },
  educacion: { nombres: ["educacion", "estudios", "cursos", "universidad", "libros"], icono: "education" },
  libros: { nombres: ["libros", "utiles", "educacion", "estudios", "cursos", "universidad"], icono: "education" },
  conciertos: { nombres: ["conciertos", "eventos", "cine", "entretenimiento", "salidas", "ocio"], icono: "leisure" },
  dentista: { nombres: ["dentista", "odontolog", "salud", "medico", "consultas medicas"], icono: "health" },
  laboratorio: { nombres: ["analisis", "examenes", "salud", "medico", "consultas medicas"], icono: "health" },
  optica: { nombres: ["lentes", "optica", "salud", "medico"], icono: "health" },
  panaderia: { nombres: ["panaderia", "cafe", "comer fuera", "antojos", "salidas", "comida"] },
  internet: { nombres: ["internet", "celular", "telefono", "servicios"] },
  gas: { nombres: ["gas", "luz", "agua", "servicios"], exactos: true },
  utiles: { nombres: ["utiles", "libros", "educacion", "estudios", "cursos", "universidad"], icono: "education" },
  buses: { nombres: ["pasajes interprovinciales", "viajes", "vuelos", "vacaciones", "pasajes"] },
  hotel: { nombres: ["hotel", "alojamiento", "viajes", "vacaciones"] },
  viajes: { nombres: ["viajes", "vuelos", "vacaciones", "pasajes"] },
  veterinario: { nombres: ["veterinari", "mascota", "gato", "perro"] },
  mascotas: { nombres: ["mascota", "veterinari", "gato", "perro"] }
};

/* Escritos ya como los deja `normalizar`: minúsculas, sin tildes y con un
   espacio entre palabras («APPLE.COM/BILL» queda «apple com bill»). */
const COMERCIOS: ReadonlyArray<readonly [TipoDeComercio, readonly string[]]> = [
  ["supermercado", ["plaza vea", "tottus", "hipermercados tottus", "wong", "metro", "vivanda", "mass", "makro", "market", "mercado", "tienda mass", "maxiahorro", "precio uno", "economax", "candado"]],
  ["bodega", ["bodega", "minimarket", "mi market", "oxxo", "tambo", "repshop", "listo"]],
  ["restaurante", ["kfc", "bembos", "pizza hut", "papa johns", "mcdonalds", "mc donalds", "burger king", "chilis", "norkys", "roky", "rokys", "pardos", "pardos chicken", "la lucha", "popeyes", "dominos", "little caesars", "china wok", "chifa", "cevicheria", "polleria", "restaurant", "restaurante", "sangucheria", "subway", "tanta", "papachos", "la nacional", "don belisario", "madam tusan", "dunkin", "pinkberry"]],
  ["delivery", ["rappi", "pedidosya", "pedidos ya", "uber eats", "didi food"]],
  ["cafe", ["starbucks", "juan valdez", "tostaduria", "cafeteria", "cafe", "coffee", "the coffee", "la baguette", "san antonio"]],
  ["transporte", ["metropolitano", "metro de lima", "linea 1", "linea 2", "corredor"]],
  ["taxi", ["uber", "uber trip", "cabify", "indrive", "indriver", "didi", "beat", "taxi"]],
  ["estacionamiento", ["estacionamiento", "los portales estacionamientos", "apparka", "peaje", "rutas de lima", "lima expresa"]],
  ["combustible", ["primax", "repsol", "pecsa", "petroperu", "petro peru", "grifo", "shell", "mobil", "energigas"]],
  ["farmacia", ["inkafarma", "mifarma", "boticas peru", "botica", "boticas", "farmacia", "farmacias universal", "hogar y salud"]],
  ["salud", ["clinica", "auna", "sanna", "oncosalud", "ricardo palma", "clinica internacional", "medicentro"]],
  ["gimnasio", ["smart fit", "smartfit", "bodytech", "sportlife", "gimnasio", "gym"]],
  ["suscripcion", ["netflix", "spotify", "disney", "disney plus", "hbo", "hbo max", "prime video", "amazon prime", "youtube premium", "youtube", "apple com bill", "apple com", "icloud", "google one", "google play", "chatgpt", "openai", "anthropic", "claude ai", "crunchyroll", "paramount", "star plus", "deezer", "duolingo", "canva", "adobe", "microsoft"]],
  ["telefonia", ["claro", "movistar", "entel", "bitel"]],
  ["servicios", ["luz del sur", "enel", "sedapal", "edelnor"]],
  ["ropa", ["saga falabella", "falabella", "ripley", "oechsle", "zara", "h&m", "topitop", "tennis", "adidas", "nike", "bata", "platanitos", "forever 21"]],
  ["hogar", ["promart", "sodimac", "maestro", "casa ideas", "casaideas", "cassinelli", "ferreteria"]],
  ["tecnologia", ["hiraoka", "coolbox", "ishop", "apple store", "samsung", "xiaomi", "tiendas efe", "curacao", "la curacao", "carsa"]],
  ["cine", ["cineplanet", "cinemark", "cinepolis", "uvk", "cinestar"]],
  ["educacion", ["upc", "ulima", "universidad", "upch", "usil", "unmsm", "instituto", "coursera", "udemy", "platzi"]],
  ["libros", ["libreria", "crisol", "ibero", "sbs libreria"]],
  ["dentista", ["dental", "odontologia", "odontologica", "odontologico", "odontologo", "odontologa"]],
  ["laboratorio", ["laboratorio", "suiza lab", "laboratorio roe"]],
  ["optica", ["optica", "oftalmologia", "oftalmologica", "oftalmologico", "oftalmologo", "oftalmologa"]],
  ["panaderia", ["panaderia"]],
  ["internet", ["win internet", "wow peru"]],
  ["gas", ["calidda"]],
  ["utiles", ["tai loy"]],
  ["buses", ["cruz del sur", "oltursa", "movil bus"]],
  ["hotel", ["booking", "airbnb", "hotel"]],
  ["conciertos", ["teleticket", "joinnus", "ticketmaster"]],
  ["viajes", ["latam", "sky airline", "jetsmart", "jet smart", "despegar"]],
  ["veterinario", ["veterinaria", "veterinario"]],
  ["mascotas", ["superpet", "pet shop", "petshop", "mascotas", "dog chow"]]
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
  const { nombres, icono, exactos } = TIPOS[tipo];
  const vivas = categorias.filter(viva);
  for (const nombre of nombres) {
    const buscado = normalizar(nombre);
    const hallada = vivas.find((c) => {
      const propio = normalizar(c.name);
      return propio === buscado || propio.startsWith(`${buscado} `) || propio.split(" ").some((palabra) => (exactos ? palabra === buscado : palabra.startsWith(buscado)));
    });
    if (hallada) return hallada;
  }
  return icono ? vivas.find((c) => c.iconKey === icono) : undefined;
}

/** Cuántos comercios conoce la base (para la guía y las pruebas). */
export const COMERCIOS_CONOCIDOS = PATRONES.length;

/* Cómo se escribe la marca cuando su patrón, puesto en mayúscula inicial, no
   queda bien («apple com bill» es Apple; «kfc» es KFC). */
const COMO_SE_ESCRIBE: Readonly<Record<string, string>> = {
  "uber trip": "Uber", "uber eats": "Uber Eats", "apple com bill": "Apple", "apple com": "Apple", "icloud": "iCloud",
  "hipermercados tottus": "Tottus", "tienda mass": "Mass", "h y m": "H&M", "kfc": "KFC", "mcdonalds": "McDonald's",
  "mc donalds": "McDonald's", "papa johns": "Papa John's", "chilis": "Chili's", "norkys": "Norky's", "roky": "Roky's",
  "rokys": "Roky's", "dominos": "Domino's", "pedidosya": "PedidosYa", "pedidos ya": "PedidosYa", "indrive": "inDrive",
  "indriver": "inDrive", "didi": "DiDi", "didi food": "DiDi Food", "smartfit": "Smart Fit", "hbo": "HBO", "hbo max": "HBO Max",
  "youtube": "YouTube", "youtube premium": "YouTube Premium", "chatgpt": "ChatGPT", "openai": "OpenAI", "claude ai": "Claude",
  "uvk": "UVK", "latam": "LATAM", "jetsmart": "JetSMART", "jet smart": "JetSMART", "petroperu": "Petroperú", "petro peru": "Petroperú",
  "upc": "UPC", "upch": "UPCH", "usil": "USIL", "unmsm": "UNMSM", "ulima": "U. de Lima", "oxxo": "OXXO",
  "casaideas": "Casaideas", "casa ideas": "Casaideas", "coolbox": "Coolbox", "ishop": "iShop", "tiendas efe": "Efe",
  "la curacao": "La Curacao", "smart fit": "Smart Fit", "suiza lab": "Suiza Lab", "laboratorio roe": "Laboratorio Roe",
  "sky airline": "Sky Airline", "movil bus": "Movil Bus", "disney plus": "Disney+", "star plus": "Star+", "google one": "Google One",
  "google play": "Google Play", "amazon prime": "Amazon Prime", "prime video": "Prime Video", "win internet": "WIN",
  "wow peru": "WOW", "mi market": "Mi Market", "listo": "Listo!", "tambo": "Tambo", "repshop": "Repshop", "dog chow": "Dog Chow"
};

/* Patrones que son una palabra común y no una marca: «Panadería Santa Rosa»
   no se reduce a «Panaderia». */
const GENERICOS = new Set([
  "bodega", "mercado", "minimarket", "market", "restaurant", "restaurante", "chifa", "cevicheria", "polleria", "sangucheria",
  "cafeteria", "cafe", "coffee", "the coffee", "panaderia", "taxi", "estacionamiento", "peaje", "grifo", "botica", "boticas",
  "farmacia", "clinica", "laboratorio", "dental", "odontologia", "odontologica", "odontologico", "odontologo", "odontologa", "oftalmologia", "oftalmologica", "oftalmologico", "oftalmologo", "oftalmologa", "optica", "gimnasio", "gym", "ferreteria",
  "universidad", "instituto", "libreria", "veterinaria", "veterinario", "mascotas", "pet shop", "petshop", "hotel", "corredor"
].map(normalizar));

/** Un nombre común («Bodega», «Taxi») y no una marca. */
export const esPalabraComun = (nombre: string): boolean => GENERICOS.has(nombre);

/* Lo que Wallet agrega al final del nombre y no dice nada: la ciudad y el país. */
const COLA_DE_LUGAR = /(?:\s+(?:lima|lim|pe|per|peru|callao|arequipa|cusco|trujillo|piura))+$/i;

const MENORES = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "en"]);
const mayusculaInicial = (texto: string) => texto.split(" ").map((palabra, i) =>
  i > 0 && MENORES.has(palabra) ? palabra : palabra.replace(/^\p{L}/u, (a) => a.toLocaleUpperCase("es-PE"))).join(" ");

/** El nombre del comercio para mostrar y guardar en la nota. Una marca que la
 *  base conoce queda con su nombre («TAMBO+ 0345 LARCO LIMA PE» → «Tambo»).
 *  Sólo se toca lo que vino todo en mayúsculas, como lo escribe Wallet: una
 *  marca conocida queda con su nombre y lo demás pierde los números de
 *  sucursal y el «LIMA PE» del final. Lo escrito por una persona («Rosa
 *  Quispe», «Tambo Larco») se deja tal cual. */
export function nombreDeComercio(crudo: string | undefined): string | undefined {
  const original = crudo?.replace(/\s+/g, " ").trim();
  if (!original) return undefined;
  /* Escrito por una persona (no todo en mayúsculas): tal cual, con la
     sucursal que haya puesto. */
  const letras = original.replace(/[^\p{L}]/gu, "");
  if (!letras || letras !== letras.toLocaleUpperCase("es-PE")) return original;
  const conocido = comercioConocido(original);
  if (conocido && !GENERICOS.has(conocido.patron)) {
    return COMO_SE_ESCRIBE[conocido.patron] ?? mayusculaInicial(conocido.patron);
  }
  const limpio = original
    .replace(/[*#_]+/g, " ")
    .split(/\s+/)
    .filter((palabra) => !/\d/.test(palabra))
    .join(" ")
    .replace(COLA_DE_LUGAR, "")
    .replace(/[\s.,/-]+$/, "")
    .trim();
  return limpio ? mayusculaInicial(limpio.toLocaleLowerCase("es-PE")) : original;
}

/** Lo que se guarda como regla al marcar «Usar siempre»: la marca si la base
 *  la conoce (vale para todas las sucursales) y si no, el nombre limpio. */
export function claveDeRegla(crudo: string): string {
  const conocido = comercioConocido(crudo);
  if (conocido && !GENERICOS.has(conocido.patron)) return conocido.patron;
  return nombreDeComercio(crudo) ?? crudo;
}
