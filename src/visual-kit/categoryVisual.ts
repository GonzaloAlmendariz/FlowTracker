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

const KIT_CATEGORY_COLORS: Record<ColorRole, string> = {
  income: "var(--color-data-income)",
  housing: "var(--color-data-housing)",
  food: "var(--color-data-food)",
  transport: "var(--color-data-transport)",
  health: "var(--color-status-info)",
  leisure: "var(--color-data-leisure)",
  education: "var(--color-accent-olive)",
  services: "var(--color-accent-citron)",
  savings: "var(--color-data-income)",
  debt: "var(--color-data-outflow)",
  other: "var(--color-data-other)",
  custom: "var(--color-accent-olive-bright)"
};

export const iconComponentFor = (key: IconKey): IconComponent => KIT_CATEGORY_ICONS[key] ?? IconOtherCategory;
export const colorVar = (role: ColorRole): string => KIT_CATEGORY_COLORS[role] ?? "var(--color-data-other)";
