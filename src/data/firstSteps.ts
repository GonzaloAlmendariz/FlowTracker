/* Primeros pasos: qué se le pregunta a quien estrena la app (2026-12-21).
 *
 * Una cuenta nueva nacía con saldo cero, así que el primer gasto de S/ 15
 * dejaba "Mi cuenta" en rojo sin que nadie hubiera dicho cuánto había. Aquí se
 * decide, sólo a partir del documento, si toca preguntarlo.
 *
 * Quien ya usaba la app no tiene la marca `firstSteps` y nunca ve nada de esto. */

import type { Account, PaymentInstrument, ProfileDocument } from "./model";
import type { Minor } from "./money";
import { isLive, movementCurrency, ruleHasEnded } from "./selectors";
import { todayISO } from "./dates";

/** "ask": preguntar cuánto tiene. "spent": dijo "Ahora no", así que Inicio dice
 *  cuánto gastó hoy en vez de un saldo que nadie declaró. */
export type FirstStepsStage = "ask" | "spent";

const usable = (doc: ProfileDocument): Account[] => doc.accounts.filter((account) =>
  isLive(account) && !account.archived && account.liquidity !== "cts" && account.liquidity !== "detracciones");

/** ¿Alguien dijo ya cuánto hay en alguna cuenta, por la vía que sea? */
export const balanceDeclared = (doc: ProfileDocument): boolean =>
  usable(doc).some((account) => account.openingBalanceMinor !== 0 || (account.checkpoints?.length ?? 0) > 0);

export const firstStepsStage = (doc: ProfileDocument, today: string = todayISO()): FirstStepsStage | null => {
  const mark = doc.preferences.firstSteps;
  if ((mark !== "pending" && mark !== "later") || usable(doc).length === 0 || balanceDeclared(doc)) return null;
  if (mark === "pending") return "ask";
  // Con un ingreso que ya llegó, el saldo parte de algo que la persona escribió.
  // Uno fechado adelante todavía no suma: el saldo seguiría en rojo.
  return doc.movements.some((movement) => movement.deletedAt == null && movement.kind === "income" && movement.date <= today) ? null : "spent";
};

type Rows = readonly { deletedAt?: number | null }[] | undefined;
const countLive = (rows: Rows) => rows?.filter((row) => row.deletedAt == null).length ?? 0;

/** Con cinco movimientos la lista, los grupos y el gráfico ya dicen algo. */
const ENOUGH_MOVEMENTS = 5;

/** Los pasos del arranque que ya están dados, o `null` si no toca mostrarlos:
 *  quien ya usaba la app no tiene la marca y conserva su Inicio, y con una
 *  tarjeta, un ahorro o cinco movimientos ya empezó. */
export interface StartingSteps { expense: boolean; salary: boolean; fixed: boolean }

export const pendingSteps = (doc: ProfileDocument): StartingSteps | null => {
  if (doc.preferences.firstSteps == null) return null;
  if ([doc.creditCards, doc.savingsGoals].some((rows: Rows) => countLive(rows) > 0)) return null;
  if (countLive(doc.movements) >= ENOUGH_MOVEMENTS) return null;
  const has = (type: "income" | "expense") => doc.recurringRules.some((rule) => rule.deletedAt == null && rule.type === type);
  return { expense: doc.movements.some((movement) => movement.deletedAt == null && movement.kind === "expense"), salary: has("income"), fixed: has("expense") };
};

/** Los mismos pasos mientras el tablero no tiene qué mostrar. Un préstamo, una
 *  junta o un bien ya lo llenan, aunque falten pasos. */
export const startingSteps = (doc: ProfileDocument): StartingSteps | null =>
  [doc.loans, doc.assets, doc.juntas].some((rows: Rows) => countLive(rows) > 0) ? null : pendingSteps(doc);

/** ¿Toca la guía? Con la pregunta pendiente y sin ningún movimiento. Quien empieza
 *  de nuevo conserva sus tarjetas y sus fijos, y la guía los muestra escritos. */
export const needsFirstStepsGuide = (doc: ProfileDocument, today: string = todayISO()): boolean =>
  firstStepsStage(doc, today) === "ask" && countLive(doc.movements) === 0;

export interface FirstStepsForm {
  accounts: Account[];
  /** Yape y Plin que aún no dicen de qué cuenta salen. */
  wallets: PaymentInstrument[];
  /** La cuenta de la que saldrían: la primera que no es efectivo. */
  bank?: Account;
}

export const firstStepsForm = (doc: ProfileDocument): FirstStepsForm => {
  const accounts = usable(doc);
  const bank = accounts.find((account) => account.kind === "bank");
  const alive = new Set(accounts.map((account) => account.id));
  return {
    accounts,
    bank,
    wallets: bank ? (doc.paymentInstruments ?? []).filter((instrument) => isLive(instrument) && !instrument.archived
      && (instrument.legacyMedium === "yape" || instrument.legacyMedium === "plin")
      && !(instrument.accountId && alive.has(instrument.accountId))) : []
  };
};

/** Lo gastado hoy en una moneda. Una devolución resta. */
export const spentToday = (doc: ProfileDocument, currency: string, today: string = todayISO()): Minor =>
  doc.movements.reduce((sum, movement) => (movement.deletedAt == null && movement.kind === "expense" && movement.date === today && movementCurrency(doc, movement) === currency
    ? sum + (movement.refundOf ? -movement.amountMinor : movement.amountMinor)
    : sum), 0);

/** Los gastos fijos que ofrece la guía, con la subcategoría de fábrica en que caen.
 *  La luz y el agua cambian con cada recibo: su monto es una estimación. */
export const STARTER_FIXED = [
  { id: "alquiler", label: "Alquiler", subcategory: "Alquiler", emoji: "🔑", varies: false },
  { id: "luz", label: "Luz", subcategory: "Luz y agua", emoji: "💡", varies: true },
  { id: "agua", label: "Agua", subcategory: "Luz y agua", emoji: "🚰", varies: true },
  { id: "internet", label: "Internet", subcategory: "Internet y cable", emoji: "📶", varies: false },
  { id: "celular", label: "Celular", subcategory: "Celular", emoji: "📱", varies: false },
  { id: "suscripciones", label: "Suscripciones", subcategory: "Suscripciones", emoji: "📺", varies: false }
] as const;

const enPalabras = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/);

/** Los gastos fijos que ya paga la casa (Gonzalo, 2026-12-24: quien empieza de nuevo
 *  puede tener casa). `labels` son los suyos, con su nombre. `covered`, los de la guía
 *  que coinciden: preguntarlos los contaría dos veces, en la persona y en su aporte. */
export const houseFixedExpenses = (house: ProfileDocument, today: string = todayISO()): { labels: string[]; covered: Set<string> } => {
  const labels = house.recurringRules
    .filter((rule) => isLive(rule) && rule.type === "expense" && !ruleHasEnded(rule, today) && (rule.dueDay != null || rule.fixedPayment))
    .map((rule) => rule.label.trim()).filter(Boolean);
  return { labels, covered: starterFixedIn(labels) };
};

/** Los gastos de la guía que ya están entre estos nombres. */
export const starterFixedIn = (labels: readonly string[]): Set<string> => {
  const words = new Set(labels.flatMap(enPalabras));
  return new Set(STARTER_FIXED.filter((fixed) => words.has(fixed.id)).map((fixed) => fixed.id));
};
