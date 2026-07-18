import type { LucideIcon } from "./vendor/lucide-react";

export type RouteId = "overview" | "transactions" | "plan" | "reports" | "settings";
export type MovementType = "income" | "expense";
export type ExpenseBehavior = "fixed" | "flexible";

export interface Category {
  id: string;
  name: string;
  color: string;
  icon: LucideIcon;
  budget?: number;
}

export interface Transaction {
  id: string;
  description: string;
  amount: number;
  type: MovementType;
  behavior?: ExpenseBehavior;
  categoryId: string;
  date: string;
  note?: string;
}

export interface BudgetSnapshot {
  categoryId: string;
  planned: number;
}

export interface NewMovement {
  description: string;
  amount: number;
  type: MovementType;
  behavior: ExpenseBehavior;
  categoryId: string;
  date: string;
  note: string;
}
