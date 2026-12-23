/* Los íconos que se pueden elegir (Gonzalo, 2026-12-23). El selector ofrecía
 * unos 300 emojis del teléfono mientras el resto de la app ya pintaba dibujos
 * de dos tonos: se elegía una cosa y en la lista salía otra. Aquí cada opción
 * es un dibujo, con su nombre y las palabras con que alguien lo buscaría.
 *
 * Se sigue guardando el emoji (`categoryGlyphs`): ningún libro cambia. */
import { normalizeForMatch } from "../data/selectors";
import { glyphOf } from "./categoryGlyphs";

export interface IconChoice { emoji: string; name: string; words: string }
export interface IconGroup { id: string; name: string; icons: readonly IconChoice[] }

const group = (id: string, name: string, rows: readonly (readonly [emoji: string, name: string, words: string])[]): IconGroup =>
  ({ id, name, icons: rows.map(([emoji, label, words]) => ({ emoji, name: label, words })) });

export const ICON_GROUPS: readonly IconGroup[] = [
  group("comida", "Comida", [
    ["🛒", "Mercado", "supermercado compras súper víveres abarrotes"],
    ["🍽️", "Restaurante", "comer fuera cubiertos comida menú"],
    ["🛵", "Delivery", "moto reparto pedido"],
    ["🥤", "Bodega", "tienda snacks gaseosa quiosco"],
    ["☕", "Café", "cafetería postres desayuno"],
    ["🍱", "Almuerzo", "menú tazón comida lonchera"],
    ["🥖", "Panadería", "pan"],
    ["🥕", "Verduras", "mercado frutas feria"],
    ["🥫", "Despensa", "conservas abarrotes"],
    ["🍔", "Hamburguesa", "comida rápida"],
    ["🍕", "Pizza", "comida rápida"],
    ["🍜", "Sopa", "caldo ramen chifa"],
    ["🐟", "Pescado", "cevichería marino"],
    ["🍤", "Mariscos", "cevichería marino camarón"],
    ["🍊", "Fruta", "jugos naranja"],
    ["🥑", "Palta", "saludable dieta"],
    ["🧀", "Queso", "lácteos embutidos"],
    ["🥚", "Huevos", "desayuno"],
    ["🍦", "Helado", "postre dulces"],
    ["🍪", "Galletas", "dulces golosinas snacks postre"],
    ["🍵", "Té", "infusión mate"],
    ["🍷", "Vino", "licores bebidas trago"],
    ["🍺", "Cerveza", "licores bebidas trago"]
  ]),
  group("transporte", "Transporte", [
    ["🚌", "Bus", "transporte público micro combi metropolitano pasaje"],
    ["🚕", "Taxi", "uber cabify movilidad"],
    ["🚗", "Auto", "carro vehículo mantenimiento"],
    ["⛽", "Gasolina", "combustible grifo"],
    ["🅿️", "Estacionamiento", "cochera parqueo peaje"],
    ["🚍", "Carretera", "viaje interprovincial peaje pasaje"],
    ["🚲", "Bicicleta", "ciclismo"],
    ["🏍️", "Moto", "motocicleta"],
    ["🚇", "Metro", "tren eléctrico subterráneo"],
    ["🚆", "Tren", "pasaje viaje"],
    ["🛴", "Scooter", "patín eléctrico"],
    ["🚢", "Barco", "crucero lancha ferry"],
    ["🚚", "Mudanza", "camión flete envío courier"],
    ["🛞", "Llantas", "neumático taller auto"],
    ["🔋", "Carga eléctrica", "batería auto"],
    ["📍", "Lugar", "ubicación destino"]
  ]),
  group("hogar", "Hogar", [
    ["🏠", "Casa", "vivienda hogar hipoteca"],
    ["🔑", "Alquiler", "renta llave departamento"],
    ["🏢", "Edificio", "mantenimiento condominio oficina departamento"],
    ["🛋️", "Muebles", "sala sofá decoración"],
    ["🔌", "Electrodomésticos", "enchufe electricidad"],
    ["🔧", "Reparaciones", "arreglos gasfitero técnico mantenimiento"],
    ["🍳", "Cocina", "ollas utensilios"],
    ["💡", "Luz", "electricidad recibo servicios foco"],
    ["🚰", "Agua", "recibo servicios sedapal"],
    ["🔥", "Gas", "balón calefacción cocina servicios"],
    ["📶", "Internet", "wifi cable servicios"],
    ["📱", "Celular", "teléfono plan móvil servicios"],
    ["☎️", "Teléfono", "llamadas fijo servicios"],
    ["🧽", "Limpieza", "aseo detergente escoba"],
    ["🧺", "Lavandería", "ropa lavadora tintorería"],
    ["🚿", "Ducha", "baño agua"],
    ["🧻", "Baño", "papel higiénico aseo"],
    ["🪑", "Sillón", "muebles silla decoración"],
    ["🚪", "Puerta", "habitación cuarto"],
    ["🔨", "Obras", "construcción martillo remodelación"],
    ["🧰", "Herramientas", "ferretería"],
    ["🖌️", "Pintura", "remodelación decoración"],
    ["🪴", "Plantas", "jardín macetas"],
    ["🔒", "Seguridad", "vigilancia candado alarma"],
    ["❄️", "Aire acondicionado", "frío refrigeración"],
    ["🗑️", "Basura", "arbitrios limpieza pública"]
  ]),
  group("salud", "Salud", [
    ["❤️", "Salud", "corazón bienestar amor"],
    ["💊", "Farmacia", "medicinas pastillas botica"],
    ["🩺", "Médico", "consulta doctor veterinario clínica"],
    ["🦷", "Dentista", "odontólogo muela"],
    ["🧪", "Análisis", "laboratorio exámenes"],
    ["🧠", "Terapia", "psicólogo mental"],
    ["👓", "Lentes", "óptica vista oftalmólogo"],
    ["🏥", "Clínica", "hospital emergencia eps"],
    ["🩹", "Primeros auxilios", "curitas herida"],
    ["💉", "Vacunas", "inyección"],
    ["🏋️", "Gimnasio", "deporte pesas gym entrenamiento"],
    ["🏃", "Correr", "deporte running maratón"],
    ["🏊", "Natación", "piscina deporte"],
    ["🧘", "Yoga", "meditación spa bienestar relajación"],
    ["⚽", "Fútbol", "deporte cancha pichanga"],
    ["🏀", "Básquet", "deporte cancha"],
    ["🏐", "Vóley", "deporte cancha"],
    ["🎾", "Tenis", "deporte pádel cancha"],
    ["🥊", "Boxeo", "deporte artes marciales"],
    ["🚬", "Cigarros", "tabaco fumar"]
  ]),
  group("compras", "Compras", [
    ["🛍️", "Compras", "bolsa tienda centro comercial"],
    ["👕", "Ropa", "polo vestir prendas"],
    ["👟", "Zapatillas", "calzado zapatos"],
    ["🧴", "Cuidado personal", "crema cosmética aseo belleza maquillaje perfume"],
    ["💈", "Peluquería", "barbería corte cabello"],
    ["⌚", "Reloj", "accesorios joyas"],
    ["💻", "Computadora", "tecnología laptop"],
    ["🌿", "Natural", "ecológico planta"],
    ["👖", "Pantalón", "ropa vestir jean"],
    ["👗", "Vestido", "ropa vestir"],
    ["🧥", "Abrigo", "ropa casaca polera"],
    ["👠", "Tacos", "calzado zapatos"],
    ["👜", "Cartera", "bolso accesorios"],
    ["🎒", "Mochila", "colegio accesorios"],
    ["🧢", "Gorra", "accesorios sombrero"],
    ["🕶️", "Lentes de sol", "accesorios"],
    ["💇", "Salón de belleza", "cabello secadora peinado"],
    ["🎧", "Audífonos", "tecnología música"],
    ["📷", "Cámara", "fotografía fotos tecnología"],
    ["🖥️", "Monitor", "tecnología computadora pantalla trabajo"],
    ["🖨️", "Impresora", "copias impresiones"],
    ["☂️", "Paraguas", "lluvia seguro"],
    ["👔", "Colgador", "ropa tintorería sastre uniforme"]
  ]),
  group("familia", "Familia", [
    ["👪", "Familia", "padres hijos personas"],
    ["🧒", "Hijos", "niños bebé"],
    ["👶", "Bebé", "coche pañales cuna"],
    ["🧸", "Juguetes", "niños juegos"],
    ["🎁", "Regalos", "cumpleaños navidad obsequio"],
    ["🎂", "Cumpleaños", "torta fiesta"],
    ["🎈", "Fiesta infantil", "globo celebración"],
    ["💐", "Flores", "floristería aniversario detalle"],
    ["🤲", "Apoyo", "ayuda familia donación caridad"],
    ["🧍", "Personal", "persona yo"],
    ["🐾", "Mascotas", "animal comida perro gato"],
    ["🐕", "Perro", "mascota"],
    ["🐈", "Gato", "mascota"],
    ["🦴", "Accesorios de mascota", "perro juguete hueso"],
    ["🐦", "Ave", "mascota pájaro loro"],
    ["🐇", "Conejo", "mascota"],
    ["⛪", "Iglesia", "misa religión diezmo"],
    ["🙏", "Ofrenda", "religión oración diezmo"]
  ]),
  group("ocio", "Ocio", [
    ["🎉", "Salidas", "fiesta diversión celebración"],
    ["🎬", "Cine", "película teatro"],
    ["📺", "Televisión", "suscripciones streaming series"],
    ["🎮", "Videojuegos", "juegos consola"],
    ["🎫", "Entradas", "conciertos eventos boleto"],
    ["🍻", "Bares", "discoteca cerveza trago"],
    ["🎨", "Arte", "pasatiempos pintura hobby"],
    ["🧩", "Apps", "programas rompecabezas juegos"],
    ["✨", "Gustos", "estilo de vida especial antojos"],
    ["🎵", "Música", "suscripción canciones"],
    ["🎤", "Concierto", "karaoke show música"],
    ["🎸", "Guitarra", "instrumento música clases"],
    ["🎹", "Piano", "instrumento música clases"],
    ["🎭", "Teatro", "obra espectáculo"],
    ["🍿", "Canchita", "cine snacks"],
    ["🪩", "Discoteca", "baile fiesta"],
    ["🎲", "Juegos de mesa", "apuestas dados casino"],
    ["🎳", "Bowling", "bolos salida"],
    ["🏆", "Premios", "torneo competencia logro"],
    ["✈️", "Viajes", "vuelo pasajes vacaciones avión"],
    ["🏨", "Hotel", "alojamiento cama hospedaje dormitorio"],
    ["🧳", "Maleta", "viajes vacaciones equipaje"],
    ["🏝️", "Playa", "vacaciones verano isla"],
    ["⛺", "Campamento", "camping aventura"],
    ["🏔️", "Montaña", "trekking viajes naturaleza"],
    ["🌎", "Extranjero", "mundo viajes internacional"],
    ["📅", "Fechas", "calendario evento mensual"]
  ]),
  group("estudio", "Trabajo", [
    ["🎓", "Universidad", "pensión matrícula educación colegio"],
    ["📚", "Cursos", "libros educación estudio"],
    ["📖", "Libros", "lectura educación"],
    ["✏️", "Útiles", "lápiz colegio papelería"],
    ["📓", "Cuaderno", "apuntes papelería colegio"],
    ["📐", "Diseño", "regla arquitectura papelería"],
    ["🧑‍🏫", "Clases", "profesor academia tutor"],
    ["🗣️", "Idiomas", "inglés traducción clases"],
    ["🔬", "Ciencia", "laboratorio investigación"],
    ["💼", "Trabajo", "maletín oficina negocio sueldo"],
    ["🗂️", "Documentos", "trámites papeles archivo"],
    ["⚖️", "Abogado", "legal notaría justicia"],
    ["🏭", "Negocio", "empresa producción fábrica"],
    ["📰", "Noticias", "periódico diario revista"],
    ["✉️", "Correo", "envío carta"],
    ["☁️", "Nube", "almacenamiento suscripción programas"]
  ]),
  group("dinero", "Dinero", [
    ["💳", "Tarjeta", "intereses comisiones banco deuda"],
    ["🏦", "Banco", "cuenta ahorro transferencia"],
    ["💵", "Efectivo", "billetes dinero"],
    ["💰", "Monedas", "dinero ahorro inversión"],
    ["💲", "Dólares", "cambio moneda"],
    ["🐷", "Ahorro", "alcancía reserva"],
    ["👛", "Billetera", "dinero efectivo yape"],
    ["📲", "Pago con celular", "yape plin transferencia"],
    ["🧾", "Recibo", "impuestos factura boleta sunat"],
    ["🧮", "Contador", "cálculo impuestos contabilidad"],
    ["🏷️", "Ofertas", "etiqueta descuento precio"],
    ["📊", "Finanzas", "inversión reporte"],
    ["📈", "Inversión", "acciones fondo rendimiento"],
    ["🛡️", "Seguro", "protección póliza"],
    ["🛟", "Emergencia", "fondo imprevistos rescate"],
    ["🚨", "Multas", "policía papeleta infracción"],
    ["🤝", "Donaciones", "acuerdo préstamo apoyo"],
    ["🪪", "Identidad", "dni pasaporte brevete trámite"],
    ["🔁", "Transferencias", "cambio reparto movimiento"],
    ["🎯", "Meta", "objetivo"],
    ["🚩", "Proyecto", "bandera meta"],
    ["⭐", "Favoritos", "especial"],
    ["⚡", "Imprevistos", "urgente rápido"],
    ["🔔", "Avisos", "recordatorio suscripción"],
    ["♻️", "Reciclaje", "ecológico"],
    ["📦", "Otros", "paquete varios envío caja"]
  ])
];

const ALL = ICON_GROUPS.flatMap((entry) => entry.icons);

/** El ícono del catálogo que pinta lo mismo que este emoji: «🥣» y «🐾» son la misma huella. */
export const iconChoiceOf = (emoji: string | undefined): IconChoice | undefined => {
  const drawn = glyphOf(emoji)?.icon;
  return drawn ? ALL.find((choice) => glyphOf(choice.emoji)?.icon === drawn) : undefined;
};

const wordsOf = (text: string) => normalizeForMatch(text).split(/[^a-z0-9]+/).filter(Boolean);

/** Busca por el nombre del ícono y por sus palabras, desde el comienzo de cada
 *  una y sin tildes. Con varias palabras, tienen que estar todas. */
export function searchIcons(query: string): IconChoice[] {
  const asked = wordsOf(query);
  if (asked.length === 0) return [];
  const score = (choice: IconChoice) => {
    const name = wordsOf(choice.name);
    const rest = wordsOf(choice.words);
    if (asked.every((word) => name.some((own) => own.startsWith(word)))) return 2;
    return asked.every((word) => [...name, ...rest].some((own) => own.startsWith(word))) ? 1 : 0;
  };
  return ALL.map((choice) => ({ choice, points: score(choice) })).filter((row) => row.points > 0).sort((a, b) => b.points - a.points).map((row) => row.choice);
}

/** Íconos para el nombre que la persona está escribiendo («Pasaje de tren»).
 *  Sólo se ofrecen: ninguno se pone solo. */
export function suggestIcons(name: string, limit = 6): IconChoice[] {
  const written = wordsOf(name).filter((word) => word.length > 2);
  /* «Libro» y «libros», «taxis» y «taxi»: una empieza con la otra. Más de dos
   * letras de diferencia ya es otra palabra: «comer» no es «comercial». */
  const near = (a: string, b: string) => a === b || (Math.min(a.length, b.length) > 3 && Math.abs(a.length - b.length) <= 2 && (a.startsWith(b) || b.startsWith(a)));
  const points = (choice: IconChoice) => written.reduce((sum, word) =>
    sum + (wordsOf(choice.name).some((own) => near(own, word)) ? 3 : wordsOf(choice.words).some((own) => near(own, word)) ? 1 : 0), 0);
  return ALL.map((choice) => ({ choice, points: points(choice) })).filter((row) => row.points > 0).sort((a, b) => b.points - a.points).slice(0, limit).map((row) => row.choice);
}
