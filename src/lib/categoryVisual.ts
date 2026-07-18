// Resolve stored SEMANTIC KEYS (colorRole/iconKey) to concrete render values at
// render time — so a rebrand never rewrites stored data (house rule). Emojis, when
// present, are literal glyphs stored alongside; components render them with an
// aria-label. This map is the one place a new palette/icon set gets swapped.

import {
  IconBalance,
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

const ICONS: Record<IconKey, IconComponent> = {
  income: IconIncomeCategory,
  housing: IconHousingCategory,
  food: IconFoodCategory,
  transport: IconTransportCategory,
  health: IconHealthCategory,
  leisure: IconLeisureCategory,
  education: IconEducationCategory,
  services: IconTransactions,
  savings: IconPlan,
  card: IconWallet,
  bank: IconBalance,
  wallet: IconWallet,
  cash: IconBalance,
  goal: IconPlan,
  other: IconOtherCategory,
  custom: IconCustomCategory
};

export const iconComponentFor = (key: IconKey): IconComponent => ICONS[key] ?? IconOtherCategory;

// colorRole → a token variable (never a raw hex). Values reference the compiled
// identity tokens; Phase C's new identity reskins these variables, not this map.
const COLORS: Record<ColorRole, string> = {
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

export const colorVar = (role: ColorRole): string => COLORS[role] ?? "var(--color-data-other)";
