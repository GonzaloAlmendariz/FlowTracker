// Boundary validation (ADR-0003 §5). Nothing enters the store without passing here:
// amounts are integer minor units > 0 (the sign comes from `kind`, never the number),
// dates are calendar-valid ISO strings (built at local noon downstream), and every
// referenced account/card/category/source is LIVE. A Movement has no currency of its
// own; cross-currency transfers must carry an explicit `amountToMinor`. The same check
// lets the importer QUARANTINE bad rows instead of dropping them silently.

import { isPositiveMinor, isValidMinor } from "./money";
import { compareISO, isValidISODate } from "./dates";
import { accountBalance, availableReal, cardCurrencies, cardDebt, goalReserved, ledgerCurrency } from "./selectors";
import type {
  ExpenseMovement,
  IncomeMovement,
  Account,
  Profile,
  ProfileDocument,
  Registry,
  RecurringRule,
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
  /** Hallazgos que NO invalidan el documento: ver `validateDocumentIntegrity`. */
  warnings?: string[];
}

interface MovementValidationContext {
  /** Existing movement being edited; excluded from aggregate integrity checks. */
  movementId?: string;
  /** Restore/merge may contain historical references to archived or tombstoned records. */
  allowHistoricalReferences?: boolean;
  /** Document-wide validation checks final aggregates instead of replaying current-funds guards. */
  enforceCurrentFunds?: boolean;
  /** Al EDITAR: ids que el movimiento ya usaba. Si están archivados, siguen
   *  valiendo para ESTE movimiento (U1); cambiar a otro archivado, no. */
  preservedIds?: ReadonlySet<string>;
}

/* La vista de validación: lo archivado que el movimiento ya usaba cuenta como
   vigente. Sin esto, editar un gasto de una cuenta archivada obligaba a
   moverlo de cuenta: la única forma de guardarlo era cambiarla. */
const conConservados = (doc: ProfileDocument, preservados?: ReadonlySet<string>): ProfileDocument => {
  if (!preservados?.size) return doc;
  const vigente = <T extends { id: string; archived?: boolean }>(item: T): T =>
    item.archived && preservados.has(item.id) ? { ...item, archived: false } : item;
  return {
    ...doc,
    accounts: doc.accounts.map(vigente),
    creditCards: doc.creditCards.map(vigente),
    categories: doc.categories.map(vigente),
    incomeSources: doc.incomeSources.map(vigente),
    savingsGoals: doc.savingsGoals.map(vigente),
    loans: doc.loans?.map(vigente)
  };
};

const ok: ValidationResult = { ok: true, errors: [] };
const fail = (errors: string[]): ValidationResult => ({ ok: false, errors });

export function validateAccountHolders(
  account: Pick<Account, "name" | "holderProfileIds">,
  profile: Profile,
  profiles: readonly Profile[]
): ValidationResult {
  const holders = [...new Set(account.holderProfileIds ?? [])];
  if (profile.kind === "personal") {
    return holders.length ? fail([`La cuenta “${account.name}” no puede tener titulares de otro perfil.`]) : ok;
  }
  if (!holders.length) return fail([`Selecciona al menos un titular para “${account.name}”.`]);
  const members = new Set(profile.linkedProfileIds ?? []);
  const personalProfiles = new Set(profiles.filter((candidate) => candidate.kind === "personal").map((candidate) => candidate.id));
  if (holders.some((id) => !members.has(id) || !personalProfiles.has(id))) {
    return fail([`La cuenta “${account.name}” incluye un titular que no pertenece al perfil compartido.`]);
  }
  return ok;
}

export function validateProfileAccountHolders(doc: ProfileDocument, registry: Registry): ValidationResult {
  const profile = registry.profiles.find((candidate) => candidate.id === doc.profileId);
  if (!profile) return fail(["El documento pertenece a un perfil que no existe."]);
  const errors = doc.accounts
    .filter((account) => account.deletedAt == null)
    .flatMap((account) => validateAccountHolders(account, profile, registry.profiles).errors);
  return errors.length ? fail(errors) : ok;
}

const liveAccount = (doc: ProfileDocument, id?: string) => doc.accounts.find((a) => a.id === id && a.deletedAt == null && !a.archived);
const liveLoan = (doc: ProfileDocument, id?: string) => (doc.loans ?? []).find((l) => l.id === id && l.deletedAt == null && !l.archived);
const liveCard = (doc: ProfileDocument, id?: string) => doc.creditCards.find((c) => c.id === id && c.deletedAt == null && !c.archived);
const liveCategory = (doc: ProfileDocument, id?: string) => doc.categories.find((c) => c.id === id && c.deletedAt == null && !c.archived);
const liveSource = (doc: ProfileDocument, id?: string) => doc.incomeSources.find((s) => s.id === id && s.deletedAt == null && !s.archived);
const liveGoal = (doc: ProfileDocument, id?: string) => doc.savingsGoals.find((g) => g.id === id && g.deletedAt == null && !g.archived);

const expenseCurrency = (doc: ProfileDocument, expense: Pick<ExpenseMovement, "paymentMethod" | "accountId" | "cardId" | "cardCurrency">, allowHistorical = false): string | undefined =>
  expense.paymentMethod === "debit"
    ? (allowHistorical ? doc.accounts.find((account) => account.id === expense.accountId) : liveAccount(doc, expense.accountId))?.currency
    : expense.cardCurrency ?? (allowHistorical ? doc.creditCards.find((card) => card.id === expense.cardId) : liveCard(doc, expense.cardId))?.currency;

const refExists = (doc: ProfileDocument, ref: { kind: string; id: string; profileId?: string }, allowHistorical = false): boolean => {
  if (ref.profileId != null && ref.profileId !== doc.profileId) return true; // cross-profile leg: trusted, resolved elsewhere
  if (ref.kind === "account") return allowHistorical ? doc.accounts.some((item) => item.id === ref.id) : !!liveAccount(doc, ref.id);
  if (ref.kind === "card") return allowHistorical ? doc.creditCards.some((item) => item.id === ref.id) : !!liveCard(doc, ref.id);
  if (ref.kind === "savings") return allowHistorical ? doc.savingsGoals.some((item) => item.id === ref.id) : !!liveGoal(doc, ref.id);
  if (ref.kind === "loan") return allowHistorical ? (doc.loans ?? []).some((item) => item.id === ref.id) : !!liveLoan(doc, ref.id);
  return false;
};

// Validate a movement input against the current document. Errors are user-facing (es-PE).
export function validateMovement(input: MovementInput, docEntero: ProfileDocument, context: MovementValidationContext = {}): ValidationResult {
  const doc = conConservados(docEntero, context.preservedIds);
  const errors: string[] = [];
  const allowHistorical = context.allowHistoricalReferences === true;
  const referencedAccount = (id?: string) => allowHistorical ? doc.accounts.find((account) => account.id === id) : liveAccount(doc, id);
  const referencedCard = (id?: string) => allowHistorical ? doc.creditCards.find((card) => card.id === id) : liveCard(doc, id);
  const referencedCategory = (id?: string) => allowHistorical ? doc.categories.find((category) => category.id === id) : liveCategory(doc, id);
  const referencedSource = (id?: string) => allowHistorical ? doc.incomeSources.find((source) => source.id === id) : liveSource(doc, id);
  /* U7: sólo lo necesitan los topes de fondos de una transferencia. Armarlo
     siempre hacía O(n²) la validación del documento entero (un filtro de
     todos los movimientos por cada movimiento), que no los usa. */
  let aggregateMemo: ProfileDocument | undefined;
  const aggregateDoc = (): ProfileDocument => aggregateMemo ??= context.movementId
    ? { ...doc, movements: doc.movements.filter((movement) => movement.id !== context.movementId) }
    : doc;
  if (!isPositiveMinor(input.amountMinor)) errors.push("El monto debe ser un entero de céntimos mayor que cero.");
  if (!isValidISODate(input.date)) errors.push("La fecha no es válida (usa AAAA-MM-DD).");
  if (input.time != null && !/^\d{2}:\d{2}$/.test(input.time)) errors.push("La hora debe tener formato HH:MM.");

  if (input.kind === "income") {
    if (!referencedAccount(input.accountId)) errors.push("La cuenta de destino no existe o está archivada.");
    if (!referencedSource(input.sourceId)) errors.push("La fuente de ingreso no existe o está archivada.");
    if (input.categoryId != null && !referencedCategory(input.categoryId)) errors.push("La subcategoría no existe o está archivada.");
    if (input.withholdingMinor != null && !isValidMinor(input.withholdingMinor)) errors.push("La retención debe ser un entero de céntimos.");
    if (input.grossAmountMinor != null && !isPositiveMinor(input.grossAmountMinor)) errors.push("El monto bruto debe ser un entero de céntimos mayor que cero.");
  } else if (input.kind === "expense") {
    if (input.paymentMethod === "debit") {
      if (!referencedAccount(input.accountId)) errors.push("La cuenta de débito no existe o está archivada.");
    } else if (input.paymentMethod === "credit") {
      const card = referencedCard(input.cardId);
      if (!card) errors.push("La tarjeta no existe o está archivada.");
      else {
        const currencies = cardCurrencies(card);
        const currency = input.cardCurrency ?? card.currency;
        if (!currencies.includes(currency)) errors.push("La moneda elegida no está habilitada en esta tarjeta.");
      }
    } else {
      errors.push("El método de pago debe ser débito o crédito.");
    }
    if (!referencedCategory(input.categoryId)) errors.push("La subcategoría no existe o está archivada.");
    if (input.splits && input.splits.length) {
      const sum = input.splits.reduce((s, x) => s + x.amountMinor, 0);
      if (sum !== input.amountMinor) errors.push("La suma de los splits debe igualar el monto del movimiento.");
      for (const s of input.splits) if (!referencedCategory(s.categoryId)) errors.push("Un split apunta a una subcategoría inexistente o archivada.");
    }
    if (input.installments) {
      // Installments are a CREDIT instrument: a debit expense leaves the account once,
      // so there is nothing to split across statements. The dialog already hides the
      // field; this keeps an import or a future caller from creating the impossible.
      if (input.paymentMethod !== "credit") errors.push("Solo un gasto con tarjeta de crédito puede pagarse en cuotas.");
      if (!Number.isInteger(input.installments.count) || input.installments.count < 1) errors.push("Las cuotas deben ser un número entero ≥ 1.");
      /* Un mes imposible daba «NaN-NaN-NaN» como fecha de cobro —una cuota
         futura para siempre— y un número de cuotas sin tope hacía iterar al
         calendario de la tarjeta sin fin (D15). */
      else if (input.installments.count > 120) errors.push("Más de 120 cuotas no es un plan de tarjeta.");
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.installments.startMonth ?? "")) errors.push("Las cuotas necesitan un mes de inicio válido (AAAA-MM).");
      if (input.installments.interestMinor != null && input.installments.interestMinor < 0) errors.push("El interés de las cuotas no puede ser negativo.");
    }
    if (input.householdSpread) {
      const { count, startCycle } = input.householdSpread;
      if (!Number.isInteger(count) || count < 2) errors.push("Repartir un gasto de la casa necesita dos ciclos o más.");
      if (!/^\d{4}-\d{2}$/.test(startCycle ?? "")) errors.push("El ciclo inicial del reparto debe ser un mes AAAA-MM.");
    }
    if (input.refundOf) {
      const original = doc.movements.find((movement): movement is ExpenseMovement => movement.id === input.refundOf && movement.deletedAt == null && movement.kind === "expense");
      if (!original) errors.push("El gasto original del reembolso no existe o fue retirado.");
      else {
        if (original.id === context.movementId) errors.push("Un movimiento no puede reembolsarse a sí mismo.");
        if (original.refundOf) errors.push("Un reembolso debe apuntar a un gasto original, no a otro reembolso.");
        if (original.categoryId !== input.categoryId) errors.push("El reembolso debe conservar la subcategoría del gasto original.");
        const originalCurrency = expenseCurrency(doc, original, allowHistorical);
        const refundCurrency = expenseCurrency(doc, input, allowHistorical);
        if (originalCurrency && refundCurrency && originalCurrency !== refundCurrency) {
          errors.push("El reembolso debe registrarse en la misma moneda que el gasto original.");
        }
        const alreadyRefundedMinor = doc.movements.reduce((sum, movement) => {
          if (movement.id === context.movementId || movement.deletedAt != null || movement.kind !== "expense" || movement.refundOf !== original.id) return sum;
          return sum + movement.amountMinor;
        }, 0);
        if (alreadyRefundedMinor + input.amountMinor > original.amountMinor) {
          errors.push("Los reembolsos acumulados no pueden superar el gasto original.");
        }
      }
    }
  } else if (input.kind === "transfer") {
    if (!refExists(doc, input.from, allowHistorical)) errors.push("El origen de la transferencia no existe o está archivado.");
    if (!refExists(doc, input.to, allowHistorical)) errors.push("El destino de la transferencia no existe o está archivado.");
    if (input.from.kind === input.to.kind && input.from.id === input.to.id) errors.push("Una transferencia no puede ir de un ledger a sí mismo.");
    /* Ningún saldo descuenta lo que SALE de una tarjeta: aceptarlo creaba plata
       en la cuenta de destino sin deuda que la respaldara (D15). Un avance de
       efectivo todavía no tiene su propio registro; mientras tanto, no se acepta. */
    if (input.from.kind === "card") errors.push("Una transferencia no puede salir de una tarjeta.");
    /* El DESEMBOLSO de un préstamo sí tiene deuda detrás: lo que entró ya está
       dentro de su saldo de apertura (2026-12-13, el préstamo de Yape que no
       subió a ninguna cuenta). Se acepta sólo así —uno por préstamo, hacia una
       cuenta tuya y, si es del día del ancla o después, no más de lo que se
       debía— para que siga sin poder crearse plata de la nada. */
    if (input.from.kind === "loan" && (input.from.profileId == null || input.from.profileId === doc.profileId)) {
      const loan = (doc.loans ?? []).find((item) => item.id === input.from.id);
      const toOwnAccount = input.to.kind === "account" && (input.to.profileId == null || input.to.profileId === doc.profileId);
      /* Un acuerdo toma la deuda de una tarjeta: baja allá y queda aquí, sin
         pasar por ninguna cuenta. El tope es la deuda de la tarjeta, abajo. */
      const takesCard = loan?.agreement != null && input.to.kind === "card" && (input.to.profileId == null || input.to.profileId === doc.profileId);
      if (takesCard) {
        if (ledgerCurrency(doc, input.to) !== loan.currency) errors.push("El acuerdo y la deuda de la tarjeta deben estar en la misma moneda.");
      } else if (loan?.agreement) errors.push("Un acuerdo con el banco no entrega dinero a una cuenta.");
      else if (!toOwnAccount) errors.push("El dinero de un préstamo solo puede entrar a una cuenta tuya.");
      const otherDisbursement = doc.movements.some((movement) => movement.id !== context.movementId && movement.deletedAt == null
        && movement.kind === "transfer" && movement.from.kind === "loan" && movement.from.id === input.from.id
        && (movement.from.profileId == null || movement.from.profileId === doc.profileId));
      if (!takesCard && otherDisbursement) errors.push("Este préstamo ya tiene registrado dónde entró su dinero.");
      if (loan && !takesCard && compareISO(input.date, loan.openingAsOf) >= 0 && input.amountMinor > loan.openingBalanceMinor) {
        errors.push("Lo que recibiste no puede ser más de lo que debes por el préstamo.");
      }
    }
    const fromCur = ledgerCurrency(doc, input.from);
    const toCur = ledgerCurrency(doc, input.to);
    if (fromCur && toCur && fromCur !== toCur) {
      if (!isPositiveMinor(input.amountToMinor)) errors.push("Una transferencia entre monedas necesita el monto recibido (amountToMinor).");
    } else if (input.amountToMinor != null && input.amountToMinor !== input.amountMinor) {
      // En la misma moneda, recibir otra cifra que la enviada rompe la conservación.
      errors.push("En la misma moneda, el monto recibido tiene que ser el enviado.");
    }
    if (input.amountToMinor != null && !isPositiveMinor(input.amountToMinor)) errors.push("El monto recibido debe ser un entero de céntimos mayor que cero.");
    const savingsRefs = [input.from, input.to].filter((ref) => ref.kind === "savings");
    const localSavingsIds = savingsRefs
      .filter((ref) => ref.kind === "savings" && (ref.profileId == null || ref.profileId === doc.profileId))
      .map((ref) => ref.id);
    if (localSavingsIds.length > 0) {
      if (!input.goalId || !localSavingsIds.includes(input.goalId)) errors.push("La transferencia debe identificar el mismo ahorro que su ledger.");
      for (const goalId of localSavingsIds) {
        const goal = allowHistorical ? doc.savingsGoals.find((item) => item.id === goalId) : liveGoal(doc, goalId);
        if (goal && goal.funding !== "backed") errors.push("Solo un ahorro fuera de la cuenta puede recibir o devolver transferencias.");
      }
    } else if (input.goalId != null && savingsRefs.length === 0) {
      errors.push("La transferencia identifica un ahorro, pero no contiene un ledger de ahorro.");
    }
    if (input.to.kind === "savings" && (input.to.profileId == null || input.to.profileId === doc.profileId)) {
      const goal = allowHistorical ? doc.savingsGoals.find((item) => item.id === input.to.id) : liveGoal(doc, input.to.id);
      if (goal?.funding !== "backed") errors.push("Este ahorro no recibe aportes mediante transferencias.");
      if (context.enforceCurrentFunds !== false && (input.from.kind !== "account" || (input.from.profileId != null && input.from.profileId !== doc.profileId))) {
        errors.push("El aporte debe salir de una cuenta real de este perfil.");
      } else if (context.enforceCurrentFunds !== false && input.amountMinor > availableReal(aggregateDoc(), input.from.id)) {
        errors.push("El aporte supera el dinero disponible real de la cuenta de origen.");
      }
    }
    if (input.to.kind === "card" && (input.to.profileId == null || input.to.profileId === doc.profileId)) {
      const card = referencedCard(input.to.id);
      const currencies = card ? cardCurrencies(card) : [];
      const paymentCurrency = input.to.currency ?? card?.currency;
      if (card && paymentCurrency && !currencies.includes(paymentCurrency)) errors.push("La moneda elegida no está habilitada en esta tarjeta.");
      const paymentMinor = input.amountToMinor ?? input.amountMinor;
      if (context.enforceCurrentFunds !== false && paymentCurrency && paymentMinor > cardDebt(aggregateDoc(), input.to.id, undefined, paymentCurrency)) errors.push(`El pago no puede superar la deuda actual en ${paymentCurrency}.`);
    }
  } else {
    errors.push("Tipo de movimiento desconocido.");
  }

  return errors.length ? fail(errors) : ok;
}

const validateRecurringRule = (rule: RecurringRule, doc: ProfileDocument): string | undefined => {
  if (!isPositiveMinor(rule.amountMinor)) return "una recurrencia tiene un monto inválido";
  if (!isValidISODate(rule.startDate) || (rule.endDate != null && !isValidISODate(rule.endDate))) return "una recurrencia tiene una fecha inválida";
  if (rule.endDate != null && rule.endDate < rule.startDate) return "una recurrencia termina antes de comenzar";
  if (rule.dueDay != null && (!Number.isInteger(rule.dueDay) || rule.dueDay < 1 || rule.dueDay > 31)) return "una recurrencia tiene un día de vencimiento inválido";
  if (rule.time != null && !/^\d{2}:\d{2}$/.test(rule.time)) return "una recurrencia tiene una hora inválida";

  if (rule.type === "income") {
    if (rule.accountId != null && !liveAccount(doc, rule.accountId)) return "una recurrencia apunta a una cuenta de ingreso inexistente o archivada";
    if (rule.sourceId != null && !liveSource(doc, rule.sourceId)) return "una recurrencia apunta a una fuente inexistente o archivada";
    if (rule.autoPost === true && (!rule.accountId || !rule.sourceId)) return "una recurrencia automática de ingreso no tiene cuenta y fuente completas";
    return undefined;
  }

  if (rule.categoryId != null && !liveCategory(doc, rule.categoryId)) return "una recurrencia apunta a una subcategoría inexistente o archivada";
  if (rule.paymentMethod === "debit" && !liveAccount(doc, rule.accountId)) return "una recurrencia de débito apunta a una cuenta inexistente o archivada";
  if (rule.paymentMethod === "credit") {
    const card = liveCard(doc, rule.cardId);
    if (!card) return "una recurrencia de crédito apunta a una tarjeta inexistente o archivada";
    if (rule.cardCurrency != null && !cardCurrencies(card).includes(rule.cardCurrency)) return "una recurrencia usa una moneda no habilitada en su tarjeta";
  }
  if (rule.autoPost === true && (!rule.categoryId || !rule.paymentMethod)) return "una recurrencia automática de gasto no tiene subcategoría y método de pago completos";
  return undefined;
};

// Semantic validation for an already shape-checked prospective restore/merge document.
// Historical movements may refer to archived/tombstoned entities, but never to missing
// records; live goals and recurring rules must still point at usable backing entities.
/** Revisa el documento entero y separa DOS cosas que no son lo mismo.
 *
 *  `errors` son referencias rotas: una meta que apunta a una cuenta que no
 *  existe, un movimiento con una categoría muerta, una reserva sin fecha
 *  válida. Un documento así está roto y no se adopta.
 *
 *  `warnings` son POSICIONES, no defectos: las reservas quedaron por encima
 *  del saldo, la tarjeta terminó sobrepagada. Son estados a los que llega
 *  cualquier persona gastando —y a los que la app deja llegar sin objetar,
 *  porque `commit` no valida nada—, así que tratarlos como errores hacía que
 *  el documento del propio usuario fuera rechazado al volver de su cuenta y
 *  **el sync se detuviera en silencio con los datos aún en el aparato**. La
 *  regla que lo evita: la ruta que lee no puede ser más estricta que la que
 *  escribe. */
export function validateDocumentIntegrity(doc: ProfileDocument): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const goal of doc.savingsGoals) {
    if (goal.deletedAt != null || goal.archived || !goal.backingAccountId) continue;
    const account = liveAccount(doc, goal.backingAccountId);
    if (!account) errors.push(`El ahorro “${goal.name}” apunta a una cuenta de respaldo inexistente o archivada.`);
    else if (account.currency !== goal.currency) errors.push(`El ahorro “${goal.name}” y su cuenta de respaldo usan monedas distintas.`);
  }

  for (const movement of doc.movements) {
    if (movement.deletedAt != null) continue;
    const result = validateMovement(movement, doc, {
      movementId: movement.id,
      allowHistoricalReferences: true,
      enforceCurrentFunds: false
    });
    if (!result.ok) errors.push(`El movimiento “${movement.note || movement.id}” es inválido: ${result.errors[0]}`);
    if ((movement.kind === "expense" || movement.kind === "income") && movement.recurringRuleId != null
      && !doc.recurringRules.some((rule) => rule.id === movement.recurringRuleId)) {
      errors.push(`El movimiento “${movement.note || movement.id}” apunta a una recurrencia inexistente.`);
    }
  }

  for (const allocation of doc.savingsAllocations) {
    if (allocation.deletedAt != null) continue;
    const goal = doc.savingsGoals.find((candidate) => candidate.id === allocation.goalId);
    if (!goal) {
      errors.push(`La reserva “${allocation.id}” apunta a un ahorro inexistente.`);
      continue;
    }
    if (goal.funding !== "earmark") errors.push(`La reserva “${allocation.id}” pertenece a un ahorro que no admite reservas.`);
    if (!isValidMinor(allocation.amountMinor) || allocation.amountMinor === 0) errors.push(`La reserva “${allocation.id}” tiene un monto inválido.`);
    if (!isValidISODate(allocation.date)) errors.push(`La reserva “${allocation.id}” tiene una fecha inválida.`);
    const accountId = allocation.accountId ?? goal.backingAccountId;
    const account = accountId ? doc.accounts.find((candidate) => candidate.id === accountId) : undefined;
    if (!account) errors.push(`La reserva “${allocation.id}” no tiene una cuenta de respaldo válida.`);
    else if (account.currency !== goal.currency) errors.push(`La reserva “${allocation.id}” mezcla monedas entre el ahorro y su cuenta.`);
    if (allocation.accountId != null && goal.backingAccountId != null && allocation.accountId !== goal.backingAccountId) {
      errors.push(`La reserva “${allocation.id}” no coincide con la cuenta de respaldo de su ahorro.`);
    }
  }

  for (const goal of doc.savingsGoals.filter((candidate) => candidate.deletedAt == null && !candidate.archived)) {
    if (goalReserved(doc, goal.id) < 0) errors.push(`El ahorro “${goal.name}” tiene un saldo reservado negativo.`);
  }
  for (const account of doc.accounts.filter((candidate) => candidate.deletedAt == null && !candidate.archived)) {
    const reserved = doc.savingsAllocations
      .filter((allocation) => allocation.deletedAt == null)
      .filter((allocation) => {
        const goal = doc.savingsGoals.find((candidate) => candidate.id === allocation.goalId && candidate.deletedAt == null && !candidate.archived && candidate.funding === "earmark");
        return goal && (allocation.accountId ?? goal.backingAccountId) === account.id;
      })
      .reduce((sum, allocation) => sum + allocation.amountMinor, 0);
    if (reserved > accountBalance(doc, account.id)) warnings.push(`Las reservas superan el saldo real de la cuenta “${account.name}”.`);
  }
  for (const card of doc.creditCards.filter((candidate) => candidate.deletedAt == null && !candidate.archived)) {
    for (const currency of cardCurrencies(card)) {
      if (cardDebt(doc, card.id, undefined, currency) < 0) warnings.push(`La tarjeta “${card.name}” tiene un pago mayor que su deuda en ${currency}.`);
    }
  }
  for (const rule of doc.recurringRules) {
    if (rule.deletedAt != null) continue;
    const error = validateRecurringRule(rule, doc);
    if (error) errors.push(`El documento contiene ${error}.`);
  }

  return { ok: errors.length === 0, errors, warnings };
}
