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
