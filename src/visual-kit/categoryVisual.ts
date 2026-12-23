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
  if ((drawn === "familia" || (id && PET_CARE.has(id))) && FAMILY_STORED.has(stored)) return FAMILY;
  return colorVar(stored === "other" && drawn && drawn !== "familia" ? drawn : stored);
};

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
    if (!out.some((choice) => choice.color === color)) out.push({ role, name: color === FAMILY ? "Familia" : name, color });
  }
  return out;
};

/* Dos categorías del mismo grupo comparten color. Donde van pegadas en una
 * misma barra o gráfico, la segunda toma un tono más oscuro y la tercera uno
 * más claro del MISMO color: se distinguen sin fingir que son de otro grupo. */
const SHADES = [
  (color: string) => color,
  (color: string) => `color-mix(in srgb, ${color} 66%, var(--color-ink-primary))`,
  (color: string) => `color-mix(in srgb, ${color} 62%, var(--color-surface-paper))`,
  (color: string) => `color-mix(in srgb, ${color} 42%, var(--color-ink-primary))`
];
export const categoryShades = (rows: readonly (Painted & { id: string })[]): Map<string, string> => {
  const seen = new Map<string, number>();
  return new Map(rows.map((row) => {
    const color = categoryColor(row);
    const turn = seen.get(color) ?? 0;
    seen.set(color, turn + 1);
    return [row.id, SHADES[turn % SHADES.length](color)];
  }));
};
