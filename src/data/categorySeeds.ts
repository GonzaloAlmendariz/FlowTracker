/* Las categorías con las que nace un perfil (Gonzalo, 2026-12-22).
 *
 * Nacían nueve, y las nueve eran tan amplias que «Salud» juntaba la farmacia
 * con el gimnasio y «Comer fuera» el delivery con el café. Ahora cada grupo
 * trae las que casi cualquiera usa en el Perú, sin marcas ni nombres de nadie.
 *
 * Sólo cambian el perfil NUEVO. A quien ya tiene su libro no se le agrega ni
 * se le renombra nada: las ve en Ajustes › Categorías › «Categorías
 * sugeridas» y elige cuáles suma (`suggestedCategories`).
 *
 * Los ids que ya existían se conservan (`food`, `health`, `fees`…): lo
 * guardado es una clave, y hay código que busca `food`, `fees` y `other`.
 *
 * Nacen SIN presupuesto (2026-12-21): los montos de ejemplo hacían decir «te
 * queda» sobre un plan que nadie había puesto. */
import type { Category, CategoryGroup, ColorRole, IconKey, ProfileDocument } from "./model";
import { normalizeForMatch } from "./selectors";

type SeedCategory = readonly [id: string, name: string, emoji: string, iconKey: IconKey];
interface SeedGroup { id: string; name: string; emoji: string; colorRole: ColorRole; categories: readonly SeedCategory[] }

/* La primera de cada grupo es la más común: es la que el registro ofrece
 * mientras la persona no tiene historial. */
const PERSONAL: readonly SeedGroup[] = [
  { id: "pg-comida", name: "Comida", emoji: "🍽️", colorRole: "food", categories: [
    ["groceries", "Mercado", "🛒", "food"],
    ["food", "Comer fuera", "🍽️", "food"],
    ["delivery", "Delivery", "🛵", "food"],
    ["snacks", "Bodega y snacks", "🥤", "food"],
    ["coffee", "Café y postres", "☕", "food"],
    ["lunch", "Almuerzo del trabajo", "🍱", "food"],
    ["bakery", "Panadería", "🥖", "food"],
    ["drinks", "Licores y bebidas", "🍷", "food"]
  ] },
  { id: "pg-moverme", name: "Transporte", emoji: "🚌", colorRole: "transport", categories: [
    ["transport", "Transporte público", "🚌", "transport"],
    ["taxi", "Taxi", "🚕", "transport"],
    ["fuel", "Gasolina", "⛽", "transport"],
    ["parking", "Peajes y estacionamiento", "🅿️", "transport"],
    ["car", "Mantenimiento del auto", "🚗", "transport"],
    ["bus-trips", "Pasajes interprovinciales", "🚍", "transport"],
    ["bike", "Bicicleta y moto", "🚲", "transport"]
  ] },
  { id: "pg-vivienda", name: "Vivienda", emoji: "🏠", colorRole: "housing", categories: [
    ["rent", "Alquiler", "🔑", "housing"],
    ["utilities", "Luz y agua", "💡", "services"],
    ["gas", "Gas", "🔥", "services"],
    ["internet", "Internet y cable", "📶", "services"],
    ["phone", "Celular", "📱", "services"],
    ["building", "Mantenimiento del edificio", "🏢", "housing"],
    ["cleaning", "Limpieza", "🧽", "housing"],
    ["laundry", "Lavandería", "🧺", "housing"],
    ["furniture", "Muebles y hogar", "🛋️", "housing"],
    ["appliances", "Electrodomésticos", "🔌", "housing"],
    ["repairs", "Reparaciones", "🔧", "housing"]
  ] },
  { id: "pg-salud", name: "Salud", emoji: "❤️", colorRole: "health", categories: [
    ["pharmacy", "Farmacia", "💊", "health"],
    ["health", "Consultas médicas", "🩺", "health"],
    ["dentist", "Dentista", "🦷", "health"],
    ["tests", "Análisis y exámenes", "🧪", "health"],
    ["therapy", "Terapia", "🧠", "health"],
    ["glasses", "Lentes y óptica", "👓", "health"],
    ["sport", "Gimnasio y deporte", "🏋️", "health"]
  ] },
  { id: "pg-yo", name: "Personal", emoji: "🧍", colorRole: "other", categories: [
    ["care", "Ropa", "👕", "other"],
    ["shoes", "Calzado", "👟", "other"],
    ["grooming", "Cuidado personal", "🧴", "other"],
    ["hair", "Peluquería y barbería", "💈", "other"],
    ["accessories", "Accesorios y joyas", "⌚", "other"],
    ["shopping", "Compras personales", "🛍️", "other"],
    ["tech", "Tecnología", "💻", "other"]
  ] },
  { id: "pg-estudios", name: "Educación", emoji: "🎓", colorRole: "services", categories: [
    ["education", "Cursos", "📚", "education"],
    ["tuition", "Pensión y matrícula", "🎓", "education"],
    ["books", "Libros", "📖", "education"],
    ["stationery", "Útiles y copias", "✏️", "education"]
  ] },
  { id: "pg-familia", name: "Familia", emoji: "👪", colorRole: "education", categories: [
    ["gifts", "Regalos", "🎁", "other"],
    ["family", "Apoyo a la familia", "🤲", "other"],
    ["kids", "Hijos", "🧒", "other"],
    ["parties", "Cumpleaños y fiestas", "🎂", "other"]
  ] },
  { id: "pg-mascotas", name: "Mascotas", emoji: "🐾", colorRole: "custom", categories: [
    ["pets", "Comida de mascotas", "🥣", "other"],
    ["vet", "Veterinario", "🩺", "other"],
    ["pet-care", "Cosas de mascotas", "🦴", "other"]
  ] },
  { id: "pg-disfrutar", name: "Ocio", emoji: "🎉", colorRole: "leisure", categories: [
    ["leisure", "Salidas", "🎉", "leisure"],
    ["events", "Cine y teatro", "🎬", "leisure"],
    ["concerts", "Conciertos y eventos", "🎫", "leisure"],
    ["bars", "Bares y discotecas", "🍻", "leisure"],
    ["subscriptions", "Suscripciones", "📺", "services"],
    ["apps", "Apps y programas", "🧩", "services"],
    ["travel", "Viajes", "✈️", "leisure"],
    ["lodging", "Hoteles y alojamiento", "🏨", "leisure"],
    ["games", "Videojuegos", "🎮", "leisure"],
    ["hobbies", "Pasatiempos", "🎨", "leisure"]
  ] },
  { id: "pg-plata", name: "Mi dinero", emoji: "💳", colorRole: "savings", categories: [
    ["other", "Otros", "📦", "other"],
    ["fees", "Intereses y comisiones", "💳", "card"],
    ["taxes", "Impuestos", "🧾", "other"],
    ["paperwork", "Trámites y documentos", "🗂️", "other"],
    ["fines", "Multas", "🚨", "other"],
    ["work", "Gastos de trabajo", "💼", "other"],
    ["insurance", "Seguros", "🛡️", "other"],
    ["donations", "Donaciones", "🤝", "other"]
  ] }
];

/* Lo que gasta una casa compartida. Sus ids llevan `hg-`/`h-` a propósito: los
 * dos libros nacían con los MISMOS ids, y esa coincidencia escondió durante
 * meses que el registro ofrecía categorías de la casa con grupos del libro
 * personal. Sin salud, educación ni transporte: eso es de cada persona. */
const HOUSEHOLD: readonly SeedGroup[] = [
  { id: "hg-vivienda", name: "Vivienda y servicios", emoji: "🏠", colorRole: "housing", categories: [
    ["h-alquiler", "Alquiler", "🔑", "housing"],
    ["h-servicios", "Luz y agua", "💡", "services"],
    ["h-gas", "Gas", "🔥", "services"],
    ["h-internet", "Internet y cable", "📶", "services"],
    ["h-mantenimiento", "Mantenimiento del edificio", "🏢", "housing"]
  ] },
  { id: "hg-alimentacion", name: "Alimentación", emoji: "🍽️", colorRole: "food", categories: [
    ["h-mercado", "Mercado", "🥕", "food"],
    ["h-despensa", "Despensa", "🥫", "food"],
    ["h-bodega", "Pan y bodega", "🥖", "food"],
    ["h-delivery", "Delivery", "🛵", "food"]
  ] },
  { id: "hg-aseo", name: "Aseo y limpieza", emoji: "🧽", colorRole: "services", categories: [
    ["h-limpieza", "Limpieza", "🧽", "services"],
    ["h-aseo", "Aseo personal", "🧴", "health"],
    ["h-lavanderia", "Lavandería", "🧺", "services"]
  ] },
  { id: "hg-hogar", name: "Muebles y arreglos", emoji: "🛋️", colorRole: "leisure", categories: [
    ["h-muebles", "Muebles", "🛋️", "housing"],
    ["h-electro", "Electrodomésticos", "🔌", "housing"],
    ["h-cocina", "Cosas de cocina", "🍳", "housing"],
    ["h-reparaciones", "Reparaciones", "🔧", "housing"],
    ["h-otros", "Otros", "📦", "other"]
  ] },
  { id: "hg-mascotas", name: "Mascotas", emoji: "🐾", colorRole: "other", categories: [
    ["h-mascota", "Comida de la mascota", "🐾", "other"],
    ["h-veterinario", "Veterinario", "🩺", "health"]
  ] }
];

const groupsOf = (seeds: readonly SeedGroup[], now: number): CategoryGroup[] =>
  seeds.map(({ id, name, colorRole, emoji }, sortOrder) => ({ id, name, colorRole, emoji, sortOrder, updatedAt: now }));

const categoriesOf = (seeds: readonly SeedGroup[], now: number): Category[] =>
  seeds.flatMap((group) => group.categories.map(([id, name, emoji, iconKey]) => ({ id, name, groupId: group.id, colorRole: group.colorRole, iconKey, emoji })))
    .map((category, sortOrder) => ({ ...category, sortOrder, updatedAt: now }));

export const seedCategoryGroups = (now: number): CategoryGroup[] => groupsOf(PERSONAL, now);
export const seedCategories = (now: number): Category[] => categoriesOf(PERSONAL, now);
export const seedHouseholdCategoryGroups = (now: number): CategoryGroup[] => groupsOf(HOUSEHOLD, now);
export const seedHouseholdCategories = (now: number): Category[] => categoriesOf(HOUSEHOLD, now);

/* Las que el registro muestra primero en un perfil sin historial: una por
 * grupo ofrecía «Alquiler», que se paga una vez al mes. */
export const STARTING_CATEGORY_IDS: readonly string[] = ["groceries", "food", "transport", "taxi", "snacks", "pharmacy", "leisure"];

/* Lo que se sembraba hasta el 2026-12-22. Sirve para una sola cosa: reconocer
 * que un perfil de entonces sigue sin estrenar (`sinEstrenar` en el store). Sin
 * esto, ese perfil vacío quedaría como un segundo «Personal» al entrar a una
 * cuenta. No se edita. */
export const seededBefore20261222 = (now: number): Pick<ProfileDocument, "categories" | "categoryGroups"> => ({
  categories: [
    { id: "health", name: "Salud", groupId: "pg-yo", colorRole: "health", iconKey: "health", emoji: "❤️", sortOrder: 0, updatedAt: now },
    { id: "care", name: "Ropa y cuidado", groupId: "pg-yo", colorRole: "other", iconKey: "other", emoji: "👕", sortOrder: 1, updatedAt: now },
    { id: "education", name: "Educación", groupId: "pg-yo", colorRole: "education", iconKey: "education", emoji: "📚", sortOrder: 2, updatedAt: now },
    { id: "transport", name: "Transporte", groupId: "pg-moverme", colorRole: "transport", iconKey: "transport", emoji: "🚌", sortOrder: 3, updatedAt: now },
    { id: "food", name: "Comer fuera", groupId: "pg-disfrutar", colorRole: "food", iconKey: "food", emoji: "🍽️", sortOrder: 4, updatedAt: now },
    { id: "leisure", name: "Salidas", groupId: "pg-disfrutar", colorRole: "leisure", iconKey: "leisure", emoji: "🎉", sortOrder: 5, updatedAt: now },
    { id: "subscriptions", name: "Suscripciones", groupId: "pg-disfrutar", colorRole: "services", iconKey: "services", emoji: "📺", sortOrder: 6, updatedAt: now },
    { id: "fees", name: "Deudas y comisiones", groupId: "pg-plata", colorRole: "debt", iconKey: "card", emoji: "💳", sortOrder: 7, updatedAt: now },
    { id: "other", name: "Otros", groupId: "pg-plata", colorRole: "other", iconKey: "other", emoji: "📦", sortOrder: 8, updatedAt: now }
  ],
  categoryGroups: [
    { id: "pg-yo", name: "Yo", colorRole: "health", emoji: "🧍", sortOrder: 0, updatedAt: now },
    { id: "pg-moverme", name: "Moverme", colorRole: "transport", emoji: "🚌", sortOrder: 1, updatedAt: now },
    { id: "pg-disfrutar", name: "Disfrutar", colorRole: "leisure", emoji: "🎉", sortOrder: 2, updatedAt: now },
    { id: "pg-plata", name: "Mi dinero", colorRole: "savings", emoji: "💳", sortOrder: 3, updatedAt: now }
  ]
});

// ---- sugeridas para un libro que ya existe ------------------------------------

const live = (item: { deletedAt?: number; archived?: boolean }) => item.deletedAt == null && !item.archived;
const sameName = (a: string, b: string) => normalizeForMatch(a).trim() === normalizeForMatch(b).trim();

export interface SuggestedCategory { id: string; name: string; emoji: string }
export interface SuggestedGroup { id: string; name: string; emoji: string; categories: SuggestedCategory[] }

/** El grupo del libro donde cae uno de fábrica: el que se llama igual o, si la
 *  persona lo conserva con otro nombre («Moverme»), el que nació siendo ése. */
const homeOf = (groups: readonly CategoryGroup[], seed: SeedGroup): CategoryGroup | undefined =>
  groups.find((group) => live(group) && sameName(group.name, seed.name)) ?? groups.find((group) => live(group) && group.id === seed.id);

/** Las de fábrica que a este libro le faltan, por grupo. Se compara por NOMBRE:
 *  «Transporte» tiene el id de «Transporte público» y no es lo mismo. */
export function suggestedCategories(doc: Pick<ProfileDocument, "categories" | "categoryGroups">, household: boolean): SuggestedGroup[] {
  const names = doc.categories.filter(live).map((category) => category.name);
  return (household ? HOUSEHOLD : PERSONAL)
    .map((seed) => ({
      id: seed.id, name: homeOf(doc.categoryGroups, seed)?.name ?? seed.name, emoji: homeOf(doc.categoryGroups, seed)?.emoji ?? seed.emoji,
      categories: seed.categories.filter(([, own]) => !names.some((existing) => sameName(existing, own))).map(([categoryId, own, icon]) => ({ id: categoryId, name: own, emoji: icon }))
    }))
    .filter((group) => group.categories.length > 0);
}

/** Suma al libro las sugeridas elegidas. Van al grupo del libro que les
 *  toca (`homeOf`); si no hay, se crea. Lo que ya existe no se toca. */
export function withSuggestedCategories(doc: ProfileDocument, chosen: readonly string[], household: boolean, now: number, newId: (prefix: string) => string): ProfileDocument {
  const seeds = household ? HOUSEHOLD : PERSONAL;
  const missing = new Set(suggestedCategories(doc, household).flatMap((group) => group.categories.map((category) => category.id)));
  const wanted = new Set(chosen.filter((id) => missing.has(id)));
  if (wanted.size === 0) return doc;
  // Un id usado —también por algo retirado— no se repite: reviviría lo retirado en otro aparato.
  const freeId = (id: string, taken: readonly { id: string }[], prefix: string) => (taken.some((item) => item.id === id) ? newId(prefix) : id);
  const nextOrder = (rows: readonly { sortOrder?: number }[]) => rows.reduce((max, row) => Math.max(max, row.sortOrder ?? 0), -1) + 1;
  const categoryGroups = [...doc.categoryGroups];
  const categories = [...doc.categories];
  for (const seed of seeds) {
    const adding = seed.categories.filter(([id]) => wanted.has(id));
    if (adding.length === 0) continue;
    let group = homeOf(categoryGroups, seed);
    if (!group) {
      group = { id: freeId(seed.id, categoryGroups, "pg"), name: seed.name, colorRole: seed.colorRole, emoji: seed.emoji, sortOrder: nextOrder(categoryGroups), updatedAt: now };
      categoryGroups.push(group);
    }
    for (const [id, name, emoji, iconKey] of adding) {
      categories.push({ id: freeId(id, categories, "cat"), name, groupId: group.id, colorRole: seed.colorRole, iconKey, emoji, sortOrder: nextOrder(categories), updatedAt: now });
    }
  }
  return { ...doc, categories, categoryGroups };
}
