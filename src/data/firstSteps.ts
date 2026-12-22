/* Primeros pasos: qué se le pregunta a quien estrena la app (2026-12-21).
 *
 * Una cuenta nueva nacía con saldo cero, así que el primer gasto de S/ 15
 * dejaba "Mi cuenta" en rojo sin que nadie hubiera dicho cuánto había. Aquí se
 * decide, sólo a partir del documento, si toca preguntarlo.
 *
 * Quien ya usaba la app no tiene la marca `firstSteps` y nunca ve nada de esto. */

import type { Account, PaymentInstrument, ProfileDocument } from "./model";
import type { Minor } from "./money";
import { isLive, movementCurrency } from "./selectors";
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

/** Un perfil recién estrenado en el que todavía no hay nada que leer: ni un
 *  movimiento, ni una tarjeta, ni algo que se repita. Inicio ofrece ahí por
 *  dónde empezar en lugar de gráficos y listas vacías. Quien ya usaba la app no
 *  tiene la marca y conserva su Inicio, aunque haya borrado todo. */
export const isUntouched = (doc: ProfileDocument): boolean => doc.preferences.firstSteps != null
  && [doc.movements, doc.creditCards, doc.loans, doc.recurringRules, doc.savingsGoals, doc.assets]
    .every((rows) => !(rows as readonly { deletedAt?: number | null }[] | undefined)?.some((row) => row.deletedAt == null));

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
