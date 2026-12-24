// Resolve persisted semantic keys to governed runtime visuals. Rebrands update
// this Kit map and tokens; financial data never stores raw colors or icon nodes.
import {
  IconBalance,
  IconCard,
  IconCustomCategory,
  IconEducationCategory,
  IconFoodCategory,
  IconHealthCategory,
  IconHousingCategory,
  IconIncomeCategory,
  IconLeisureCategory,
  IconOtherCategory,
  IconPlan,
  IconTransactions,
  IconTransportCategory,
  IconWallet
} from "./icons";
import type { ColorRole, IconKey } from "../data/model";
import { glyphOf } from "./categoryGlyphs";

type IconComponent = typeof IconOtherCategory;

const KIT_CATEGORY_ICONS: Record<IconKey, IconComponent> = {
  income: IconIncomeCategory,
  housing: IconHousingCategory,
  food: IconFoodCategory,
  transport: IconTransportCategory,
  health: IconHealthCategory,
  leisure: IconLeisureCategory,
  education: IconEducationCategory,
  services: IconTransactions,
  savings: IconPlan,
  card: IconCard,
  bank: IconBalance,
  wallet: IconWallet,
  cash: IconBalance,
  goal: IconPlan,
  other: IconOtherCategory,
  custom: IconCustomCategory
};

/* `--cat-<rol>` deja que un material (el vidrio) remapee la paleta de
   categorías sin tocar los acentos de la interfaz ni los datos guardados, que
   sólo dicen el rol (investigación de cifras: categorías en piedra). */
const KIT_CATEGORY_COLORS: Record<ColorRole, string> = {
  income: "var(--cat-income, var(--color-data-income))",
  housing: "var(--cat-housing, var(--color-data-housing))",
  food: "var(--cat-food, var(--color-data-food))",
  transport: "var(--cat-transport, var(--color-data-transport))",
  health: "var(--cat-health, var(--color-status-info))",
  leisure: "var(--cat-leisure, var(--color-data-leisure))",
  education: "var(--cat-education, var(--color-accent-olive))",
  services: "var(--cat-services, var(--color-accent-citron))",
  savings: "var(--cat-savings, var(--color-data-income))",
  debt: "var(--cat-debt, var(--color-data-outflow))",
  other: "var(--cat-other, var(--color-data-other))",
  custom: "var(--cat-custom, var(--color-accent-olive-bright))"
};

export const iconComponentFor = (key: IconKey): IconComponent => KIT_CATEGORY_ICONS[key] ?? IconOtherCategory;
export const colorVar = (role: ColorRole): string => KIT_CATEGORY_COLORS[role] ?? "var(--color-data-other)";

/* El color de una categoría o de un grupo (Gonzalo, 2026-12-23): uno solo, el
 * mismo en toda la app. Manda el rol guardado, con dos arreglos al pintar que
 * no reescriben ningún dato: familia, regalos y mascotas tienen color propio, y
 * lo que se guardó como «otros» toma el color de lo que su dibujo representa
 * («Regalos» salía gris en Inicio y con un color prestado en Análisis). */
type Painted = { id?: string; emoji?: string; colorRole?: string };
const HOUSE = new Set(["para-la-casa", "pg-casa"]);
const PET_CARE = new Set(["vet", "h-veterinario"]);
const FAMILY = "var(--cat-people, var(--tono-familia))";
/* Los roles con que nacen Familia y Mascotas. Otro rol lo escogió la persona en
 * «Color» y se respeta. */
const FAMILY_STORED = new Set<string>(["other", "education", "custom"]);

export const categoryColor = ({ id, emoji, colorRole }: Painted): string => {
  if (id && HOUSE.has(id)) return "var(--cat-casa, var(--color-data-housing))";
  const drawn = glyphOf(emoji)?.role;
  const stored = (colorRole ?? "other") as ColorRole;
  /* De fábrica, Mascotas nace «custom» y Familia, «education»: con el mismo color
   * serían la misma categoría. */
  if (drawn === "familia" && stored === "custom") return colorVar("education");
  if ((drawn === "familia" || (id && PET_CARE.has(id))) && FAMILY_STORED.has(stored)) return FAMILY;
  return colorVar(stored === "other" && drawn && drawn !== "familia" ? drawn : stored);
};

/** El color de una subcategoría es el de su categoría (Gonzalo, 2026-12-24): el
 *  color dice la categoría y el dibujo, la subcategoría. Se resuelve al pintar:
 *  el color que una subcategoría tenga guardado sólo vale si no tiene categoría. */
export const subcategoryColor = (category: Painted & { groupId?: string }, groups: readonly (Painted & { id: string; deletedAt?: number })[]): string =>
  categoryColor(groups.find((group) => group.id === category.groupId && group.deletedAt == null) ?? category);

/* Los colores que se pueden elegir. Se nombran por lo que representan y no por
 * su tinte: Comida es marrón en claro y ámbar en oscuro. */
const COLOR_CHOICES: readonly (readonly [ColorRole, string])[] = [
  ["food", "Comida"], ["services", "Servicios"], ["custom", "Compras"], ["transport", "Transporte"], ["housing", "Vivienda"],
  ["education", "Educación"], ["leisure", "Ocio"], ["health", "Salud"], ["other", "Otros"]
];
export interface ColorChoice { role: ColorRole; name: string; color: string }

/** Las opciones para ESTE dibujo, sin repetir: dos roles que se pintarían igual
 *  serían dos círculos idénticos donde uno no hace nada. */
export const colorChoices = (item: Painted): ColorChoice[] => {
  const out: ColorChoice[] = [];
  const stored = item.colorRole as ColorRole | undefined;
  const roles = stored && !COLOR_CHOICES.some(([role]) => role === stored) ? [...COLOR_CHOICES, [stored, "Color actual"] as const] : COLOR_CHOICES;
  for (const [role, name] of roles) {
    const color = categoryColor({ ...item, colorRole: role });
    if (!out.some((choice) => choice.color === color)) out.push({ role, name: color === FAMILY ? "Familia" : color === colorVar("education") ? "Educación" : name, color });
  }
  return out;
};

/** El primer color que ninguna categoría usa; si no queda ninguno, «Otros». */
export const freeColorRole = (groups: readonly Painted[]): ColorRole => {
  const used = new Set(groups.map(categoryColor));
  return COLOR_CHOICES.find(([role]) => role !== "other" && !used.has(colorVar(role)))?.[0] ?? "other";
};

/** Las partes de una barra apilada, con las de un mismo color seguidas: así la
 *  barra se lee por categoría aunque liste subcategorías. */
export const stackByColor = <T>(rows: readonly T[], colorOf: (row: T) => string, amountOf: (row: T) => number): T[] => {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(colorOf(row), (totals.get(colorOf(row)) ?? 0) + amountOf(row));
  const order = [...totals].sort((a, b) => b[1] - a[1]).map(([color]) => color);
  return [...rows].sort((a, b) => order.indexOf(colorOf(a)) - order.indexOf(colorOf(b)) || amountOf(b) - amountOf(a));
};
