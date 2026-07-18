import {
  IconEducationCategory,
  IconFoodCategory,
  IconHealthCategory,
  IconHousingCategory,
  IconIncomeCategory,
  IconLeisureCategory,
  IconOtherCategory,
  IconTransactions,
  IconTransportCategory
} from "./lib/icons";
import type { Category, Transaction } from "./types";

export const currency = new Intl.NumberFormat("es-PE", {
  style: "currency",
  currency: "PEN",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2
});

export const compactCurrency = new Intl.NumberFormat("es-PE", {
  style: "currency",
  currency: "PEN",
  notation: "compact",
  maximumFractionDigits: 1
});

export const dateLabel = new Intl.DateTimeFormat("es-PE", {
  day: "2-digit",
  month: "short"
});

export const defaultCategories: Category[] = [
  { id: "income", name: "Ingresos", color: "var(--color-data-income)", icon: IconIncomeCategory },
  { id: "housing", name: "Vivienda", color: "var(--color-data-housing)", icon: IconHousingCategory, budget: 1900 },
  { id: "food", name: "Alimentación", color: "var(--color-data-food)", icon: IconFoodCategory, budget: 780 },
  { id: "transport", name: "Transporte", color: "var(--color-data-transport)", icon: IconTransportCategory, budget: 420 },
  { id: "health", name: "Salud", color: "var(--color-status-info)", icon: IconHealthCategory, budget: 340 },
  { id: "leisure", name: "Tiempo libre", color: "var(--color-data-leisure)", icon: IconLeisureCategory, budget: 460 },
  { id: "education", name: "Educación", color: "var(--color-accent-olive-bright)", icon: IconEducationCategory, budget: 300 },
  { id: "services", name: "Servicios", color: "var(--color-status-warning)", icon: IconTransactions, budget: 380 },
  { id: "other", name: "Otros", color: "var(--color-data-other)", icon: IconOtherCategory, budget: 240 }
];

export const seedTransactions: Transaction[] = [
  { id: "t1", description: "Sueldo mensual", amount: 6800, type: "income", categoryId: "income", date: "2026-07-01" },
  { id: "t2", description: "Proyecto editorial", amount: 1450, type: "income", categoryId: "income", date: "2026-07-08" },
  { id: "t3", description: "Alquiler", amount: 1750, type: "expense", behavior: "fixed", categoryId: "housing", date: "2026-07-02" },
  { id: "t4", description: "Mercado semanal", amount: 286.4, type: "expense", behavior: "flexible", categoryId: "food", date: "2026-07-13" },
  { id: "t5", description: "Electricidad + internet", amount: 218.6, type: "expense", behavior: "fixed", categoryId: "services", date: "2026-07-10" },
  { id: "t6", description: "Corredor y taxi", amount: 96.2, type: "expense", behavior: "flexible", categoryId: "transport", date: "2026-07-12" },
  { id: "t7", description: "Cena con amigos", amount: 164, type: "expense", behavior: "flexible", categoryId: "leisure", date: "2026-07-11" },
  { id: "t8", description: "Farmacia", amount: 76.9, type: "expense", behavior: "flexible", categoryId: "health", date: "2026-07-09" },
  { id: "t9", description: "Curso de escritura", amount: 210, type: "expense", behavior: "fixed", categoryId: "education", date: "2026-07-06" },
  { id: "t10", description: "Café y pan", amount: 32.5, type: "expense", behavior: "flexible", categoryId: "food", date: "2026-07-15" }
];

export const monthlyTrend = [
  { month: "FEB", income: 6450, expense: 3900 },
  { month: "MAR", income: 6800, expense: 4280 },
  { month: "ABR", income: 7150, expense: 4450 },
  { month: "MAY", income: 6700, expense: 4010 },
  { month: "JUN", income: 7350, expense: 4620 },
  { month: "JUL", income: 8250, expense: 2835 }
];
