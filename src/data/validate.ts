// Boundary validation (ADR-0003 §5). Nothing enters the store without passing here:
// amounts are integer minor units > 0 (the sign comes from `kind`, never the number),
// dates are calendar-valid ISO strings (built at local noon downstream), and every
// referenced account/card/category/source is LIVE. A Movement has no currency of its
// own; cross-currency transfers must carry an explicit `amountToMinor`. The same check
// lets the importer QUARANTINE bad rows instead of dropping them silently.

import { isPositiveMinor, isValidMinor } from "./money";
import { isValidISODate } from "./dates";
import { ledgerCurrency } from "./selectors";
import type {
  ExpenseMovement,
  IncomeMovement,
  ProfileDocument,
  TransferMovement,
  Versioned
} from "./model";

type StampFields = keyof Versioned | "createdAt";
export type IncomeInput = Omit<IncomeMovement, StampFields>;
export type ExpenseInput = Omit<ExpenseMovement, StampFields>;
export type TransferInput = Omit<TransferMovement, StampFields>;
export type MovementInput = IncomeInput | ExpenseInput | TransferInput;

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

const ok: ValidationResult = { ok: true, errors: [] };
const fail = (errors: string[]): ValidationResult => ({ ok: false, errors });

const liveAccount = (doc: ProfileDocument, id?: string) => doc.accounts.find((a) => a.id === id && a.deletedAt == null && !a.archived);
const liveCard = (doc: ProfileDocument, id?: string) => doc.creditCards.find((c) => c.id === id && c.deletedAt == null && !c.archived);
const liveCategory = (doc: ProfileDocument, id?: string) => doc.categories.find((c) => c.id === id && c.deletedAt == null && !c.archived);
const liveSource = (doc: ProfileDocument, id?: string) => doc.incomeSources.find((s) => s.id === id && s.deletedAt == null && !s.archived);
const liveGoal = (doc: ProfileDocument, id?: string) => doc.savingsGoals.find((g) => g.id === id && g.deletedAt == null && !g.archived);

const refExists = (doc: ProfileDocument, ref: { kind: string; id: string; profileId?: string }): boolean => {
  if (ref.profileId != null && ref.profileId !== doc.profileId) return true; // cross-profile leg: trusted, resolved elsewhere
  if (ref.kind === "account") return !!liveAccount(doc, ref.id);
  if (ref.kind === "card") return !!liveCard(doc, ref.id);
  if (ref.kind === "savings") return !!liveGoal(doc, ref.id);
  return false;
};

// Validate a movement input against the current document. Errors are user-facing (es-PE).
export function validateMovement(input: MovementInput, doc: ProfileDocument): ValidationResult {
  const errors: string[] = [];
  if (!isPositiveMinor(input.amountMinor)) errors.push("El monto debe ser un entero de céntimos mayor que cero.");
  if (!isValidISODate(input.date)) errors.push("La fecha no es válida (usa AAAA-MM-DD).");
  if (input.time != null && !/^\d{2}:\d{2}$/.test(input.time)) errors.push("La hora debe tener formato HH:MM.");

  if (input.kind === "income") {
    if (!liveAccount(doc, input.accountId)) errors.push("La cuenta de destino no existe o está archivada.");
    if (!liveSource(doc, input.sourceId)) errors.push("La fuente de ingreso no existe o está archivada.");
    if (input.categoryId != null && !liveCategory(doc, input.categoryId)) errors.push("La categoría no existe o está archivada.");
    if (input.withholdingMinor != null && !isValidMinor(input.withholdingMinor)) errors.push("La retención debe ser un entero de céntimos.");
    if (input.grossAmountMinor != null && !isPositiveMinor(input.grossAmountMinor)) errors.push("El monto bruto debe ser un entero de céntimos mayor que cero.");
  } else if (input.kind === "expense") {
    if (input.paymentMethod === "debit") {
      if (!liveAccount(doc, input.accountId)) errors.push("La cuenta de débito no existe o está archivada.");
    } else if (input.paymentMethod === "credit") {
      if (!liveCard(doc, input.cardId)) errors.push("La tarjeta no existe o está archivada.");
    } else {
      errors.push("El método de pago debe ser débito o crédito.");
    }
    if (!liveCategory(doc, input.categoryId)) errors.push("La categoría no existe o está archivada.");
    if (input.splits && input.splits.length) {
      const sum = input.splits.reduce((s, x) => s + x.amountMinor, 0);
      if (sum !== input.amountMinor) errors.push("La suma de los splits debe igualar el monto del movimiento.");
      for (const s of input.splits) if (!liveCategory(doc, s.categoryId)) errors.push("Un split apunta a una categoría inexistente o archivada.");
    }
    if (input.installments && (!Number.isInteger(input.installments.count) || input.installments.count < 1)) errors.push("Las cuotas deben ser un número entero ≥ 1.");
  } else if (input.kind === "transfer") {
    if (!refExists(doc, input.from)) errors.push("El origen de la transferencia no existe o está archivado.");
    if (!refExists(doc, input.to)) errors.push("El destino de la transferencia no existe o está archivado.");
    if (input.from.kind === input.to.kind && input.from.id === input.to.id) errors.push("Una transferencia no puede ir de un ledger a sí mismo.");
    const fromCur = ledgerCurrency(doc, input.from);
    const toCur = ledgerCurrency(doc, input.to);
    if (fromCur && toCur && fromCur !== toCur) {
      if (!isPositiveMinor(input.amountToMinor)) errors.push("Una transferencia entre monedas necesita el monto recibido (amountToMinor).");
    }
    if (input.amountToMinor != null && !isPositiveMinor(input.amountToMinor)) errors.push("El monto recibido debe ser un entero de céntimos mayor que cero.");
  } else {
    errors.push("Tipo de movimiento desconocido.");
  }

  return errors.length ? fail(errors) : ok;
}
