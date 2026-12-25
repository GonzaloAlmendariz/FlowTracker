// Zod boundary schema (C1). One declarative schema validates untrusted input at the
// import/backup boundary and the sync payload — parse, don't hand-check. It guards the
// STRUCTURE + hard invariants (integer minor money, ISO dates, the movement discriminated
// union, schemaVersion). Semantic/referential checks (are refs LIVE?) stay in validate.ts.
// Objects are `loose` so a newer document with extra fields still imports (forward-compat).

import { z } from "zod";
import { MOVEMENT_COMMENT_MAX, SCHEMA_VERSION, type ProfileDocument } from "./model";

const id = z.string().min(1);
const minor = z.number().int();
const posMinor = z.number().int().positive();
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "fecha ISO YYYY-MM-DD");

const ledgerRef = z.looseObject({ kind: z.enum(["account", "card", "savings", "loan", "junta"]), id, profileId: z.string().optional(), currency: z.string().optional() });

const incomeMv = z.looseObject({ kind: z.literal("income"), id, amountMinor: posMinor, date: iso, accountId: id, sourceId: id });
const expenseMv = z.looseObject({ kind: z.literal("expense"), id, amountMinor: posMinor, date: iso, paymentMethod: z.enum(["debit", "credit"]), cardCurrency: z.string().optional(), categoryId: id, behavior: z.enum(["fixed", "flexible"]) });
const transferMv = z.looseObject({ kind: z.literal("transfer"), id, amountMinor: posMinor, date: iso, from: ledgerRef, to: ledgerRef });
export const movementSchema = z.discriminatedUnion("kind", [incomeMv, expenseMv, transferMv]);

const incomeSource = z.looseObject({ id, name: z.string().min(1), parentId: id.optional(), updatedAt: z.number() });
const category = z.looseObject({ id, name: z.string().min(1), groupId: id.optional(), budgetMinor: minor.nonnegative().optional(), budgetNext: z.looseObject({ fromCycle: z.string().regex(/^\d{4}-\d{2}$/), amountMinor: minor.nonnegative() }).optional(), budgetAlert: z.boolean().optional(), updatedAt: z.number() });
const categoryGroup = z.looseObject({ id, name: z.string().min(1), budgetMinor: minor.nonnegative().optional(), budgetNext: z.looseObject({ fromCycle: z.string().regex(/^\d{4}-\d{2}$/), amountMinor: minor.nonnegative() }).optional(), budgetAlert: z.boolean().optional(), updatedAt: z.number() });
const preferences = z.looseObject({
  startDayOfMonth: z.number().int().min(1).max(31).optional(),
  dueReminderDays: z.number().int().min(-1).max(31).optional(),
  monthlyExpenseBudgetMinor: minor.nonnegative().optional(),
  householdCuotaCapMinor: minor.nonnegative().optional(),
  householdFreshStartOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  householdFreshStartForgive: z.boolean().optional(),
  householdSplitRule: z.array(z.looseObject({ profileId: id, capMinor: minor.nonnegative().optional(), contributionDay: z.number().int().min(1).max(31).optional() })).optional(),
  fieldUpdatedAt: z.record(z.string(), z.number()).optional(),
  combinedCurrencyView: z.boolean().optional(),
  preferredCurrency: z.string().optional(),
  firstSteps: z.enum(["pending", "later", "done"]).optional(),
  updatedAt: z.number()
});
const account = z.looseObject({ id, name: z.string(), holderProfileIds: z.array(id).optional(), kind: z.enum(["bank", "wallet", "cash"]), currency: z.string(), openingBalanceMinor: minor, openingAsOf: iso, updatedAt: z.number() });
const openingOverdue = z.looseObject({ dueOn: iso, minorByCurrency: z.record(z.string(), minor.nonnegative()) }).optional();
const creditCard = z.looseObject({
  id,
  openingOverdue,
  negotiatingSince: iso.optional(),
  name: z.string(),
  currency: z.string(),
  currencies: z.array(z.string()).min(1).optional(),
  creditLineCurrency: z.string().optional(),
  creditLimitMinor: minor,
  creditLimitsMinor: z.record(z.string(), minor.nonnegative()).optional(),
  openingDebtMinorByCurrency: z.record(z.string(), minor.nonnegative()).optional(),
  openingDebtSince: z.record(z.string(), iso).optional(),
  // Un día fuera del mes rompía el calendario de la tarjeta entero (D15).
  closingDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
  pastCycles: z.array(z.looseObject({
    until: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    closingDay: z.number().int().min(1).max(31),
    dueDay: z.number().int().min(1).max(31)
  })).optional(),
  statements: z.array(z.looseObject({
    id: z.string().min(1),
    closeOn: iso,
    dueOn: iso.optional(),
    totalMinorByCurrency: z.record(z.string(), z.number().int().nonnegative()),
    minimumMinorByCurrency: z.record(z.string(), z.number().int().nonnegative()).optional()
  })).optional(),
  annualRatePercent: z.number().nonnegative().optional(),
  minimumPaymentPercent: z.number().positive().max(100).optional(),
  minimumPaymentDivisor: z.number().int().positive().max(120).optional(),
  /* Cuotas que ya venían con la tarjeta. Opcional: un documento anterior a
     esto sigue siendo válido y `SCHEMA_VERSION` se queda en 3. */
  openingInstallments: z.array(z.looseObject({
    id,
    label: z.string(),
    currency: z.string(),
    amountMinor: minor.nonnegative(),
    count: z.number().int().positive().max(120),
    startMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  })).optional(),
  updatedAt: z.number()
});
const loan = z.looseObject({
  id,
  openingOverdue,
  name: z.string(),
  currency: z.string(),
  openingBalanceMinor: minor.nonnegative(),
  openingAsOf: iso,
  annualRatePercent: z.number().nonnegative().optional(),
  installmentMinor: minor.nonnegative(),
  dueDay: z.number().int().min(1).max(31),
  lenderKind: z.enum(["bank", "person"]).optional(),
  firstDueOn: iso.optional(),
  variable: z.literal(true).optional(),
  scheduleBaseMinor: minor.nonnegative().optional(),
  installmentsOn: z.array(z.looseObject({ month: z.string().regex(/^\d{4}-\d{2}$/), amountMinor: minor.positive(), open: z.literal(true).optional(), paidBy: z.string().optional() })).max(1200).optional(),
  schedule: z.array(z.looseObject({ date: iso, amountMinor: minor.positive().optional(), open: z.literal(true).optional(), paidBy: z.string().optional() })).max(361).optional(),
  checkpoints: z.array(z.looseObject({ id, date: iso, at: z.number(), balanceMinor: minor.nonnegative(), overdue: openingOverdue, aheadMinor: minor.nonnegative().optional() })).optional(),
  termMonths: z.number().int().positive().optional(),
  agreement: z.looseObject({
    stages: z.array(z.looseObject({
      id,
      at: z.number(),
      on: iso,
      form: z.enum(["cuotas", "pago-unico", "roto"]),
      owedMinor: minor.nonnegative(),
      dues: z.array(z.looseObject({ date: iso, amountMinor: minor.positive() })).min(1).max(361),
      ratePercent: z.number().nonnegative().optional()
    })).min(1),
    certificateOn: iso.optional()
  }).optional(),
  updatedAt: z.number()
});
const paymentInstrument = z.looseObject({
  id,
  name: z.string().min(1),
  kind: z.enum(["wallet", "transfer", "card", "cash", "other"]),
  accountId: id.optional(),
  issuerName: z.string().optional(),
  legacyMedium: z.enum(["transfer", "debit-card", "yape", "plin", "cash", "other"]).optional(),
  updatedAt: z.number()
});
const recurringRule = z.looseObject({
  id,
  label: z.string().min(1),
  type: z.enum(["income", "expense"]),
  amountMinor: posMinor,
  cadence: z.enum(["weekly", "monthly", "yearly"]),
  dueDay: z.number().int().min(1).max(31).optional(),
  paymentMethod: z.enum(["debit", "credit"]).optional(),
  cardCurrency: z.string().optional(),
  paymentMedium: z.enum(["transfer", "debit-card", "yape", "plin", "cash", "other"]).optional(),
  startDate: iso,
  endDate: iso.optional(),
  autoPost: z.boolean().optional(),
  amountVaries: z.boolean().optional(),
  fixedPayment: z.boolean().optional(),
  updatedAt: z.number()
});

/* La meta se describía como `versioned` a secas —id y `updatedAt`— y nada más.
   Una meta sin moneda ni objetivo cruzaba la frontera y apagaba la aplicación
   entera. Aquí sí se EXIGE en vez de rellenar: una fila sin nombre, sin moneda
   y sin objetivo no es una meta a la que le falte un dato, es que no hay meta;
   rellenarla inventaría el objetivo de alguien. Va a cuarentena, que es el
   camino que el importador ya tiene y que además se lo dice. */
const savingsGoal = z.looseObject({
  id,
  name: z.string().min(1),
  currency: z.string(),
  targetAmountMinor: minor.nonnegative(),
  targetMode: z.enum(["fixed", "monthsOfExpenses"]),
  monthsOfExpenses: z.number().positive().optional(),
  targetDate: iso.optional(),
  funding: z.enum(["earmark", "backed"]),
  backingAccountId: id.optional(),
  monthlyPayments: z.looseObject({ personalMinor: minor.nonnegative().optional(), houseMinor: minor.nonnegative().optional(), loanMinor: minor.nonnegative().optional() }).optional(),
  usedMinor: minor.nonnegative().optional(),
  usedAt: iso.optional(),
  updatedAt: z.number()
});

const junta = z.looseObject({
  id,
  name: z.string().min(1),
  currency: z.string(),
  quotaMinor: minor.positive(),
  dates: z.array(iso).min(1).max(121),
  turnOn: iso.optional(),
  turnPaid: z.enum(["aparte"]).optional(),
  openingAsOf: iso,
  openingPaid: z.array(z.looseObject({ date: iso, amountMinor: minor.positive() })).optional(),
  openingPot: z.looseObject({ on: iso, amountMinor: minor.nonnegative(), deducts: z.array(z.looseObject({ date: iso, amountMinor: minor.nonnegative() })).optional() }).optional(),
  closedOn: iso.optional(),
  updatedAt: z.number()
});

const householdAgreement = z.looseObject({
  id,
  profileId: id,
  capMinor: minor.nonnegative().optional(),
  capByCycle: z.record(z.string(), minor.nonnegative()).optional(),
  depositSkippedFor: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  sharePercent: z.number().min(0).max(100).optional(),
  shareUntil: z.record(z.string(), z.number().min(0).max(100)).optional(),
  contributionDay: z.number().int().min(1).max(31).optional(),
  joinedOn: iso.optional(),
  joinedAt: z.number().optional(),
  saldoCredit: z.record(z.string(), z.looseObject({ cycle: z.string().regex(/^\d{4}-\d{2}$/), amountMinor: minor.nonnegative() })).optional(),
  updatedAt: z.number()
});

const householdPlanLine = z.looseObject({
  id,
  cycle: z.string().regex(/^\d{4}-\d{2}$/),
  ruleId: id.optional(),
  label: z.string(),
  categoryId: id.optional(),
  plannedMinor: minor,
  included: z.boolean(),
  channel: z.enum(["comun", "tarjeta"]).optional(),
  onlyThisCycle: z.boolean().optional(),
  onwardMinor: minor.optional(),
  updatedAt: z.number(),
  deletedAt: z.number().optional()
});

export const documentSchema = z.looseObject({
  profileId: id,
  movements: z.array(movementSchema),
  accounts: z.array(account),
  creditCards: z.array(creditCard),
  loans: z.array(loan).optional().default([]),
  paymentInstruments: z.array(paymentInstrument).optional().default([]),
  savingsGoals: z.array(savingsGoal),
  savingsAllocations: z.array(z.looseObject({ id, goalId: id, accountId: id.optional(), amountMinor: minor, date: iso, updatedAt: z.number() })),
  incomeSources: z.array(incomeSource),
  categories: z.array(category),
  categoryGroups: z.array(categoryGroup),
  recurringRules: z.array(recurringRule),
  /* Opcional con default: un documento guardado antes de que el plan existiera
     tiene que seguir importando y sincronizando. Es también lo que permite NO
     subir `SCHEMA_VERSION`, y no subirla importa: `mergeDocuments` deja de
     mergear entre versiones distintas, así que un salto de versión pararía el
     sync con el teléfono del otro en silencio hasta que ambos actualicen. */
  householdPlan: z.array(householdPlanLine).optional().default([]),
  householdAgreements: z.array(householdAgreement).optional().default([]),
  categoryRules: z.array(z.looseObject({ id, match: z.string().min(1), type: z.enum(["income", "expense"]), categoryId: id, updatedAt: z.number() })).optional().default([]),
  assets: z.array(z.looseObject({ id, name: z.string(), kind: z.enum(["inversion", "inmueble", "vehiculo", "otro"]), currency: z.string().min(3), valuations: z.array(z.looseObject({ date: iso, valueMinor: minor })), updatedAt: z.number() })).optional().default([]),
  movementComments: z.array(z.looseObject({ id, movementId: id, authorProfileId: id, text: z.string().trim().min(1).max(MOVEMENT_COMMENT_MAX), createdAt: z.number(), editedAt: z.number().optional(), updatedAt: z.number(), deletedAt: z.number().optional() })).optional().default([]),
  juntas: z.array(junta).optional().default([]),
  refundNotices: z.array(z.looseObject({ id, fromProfileId: id, toProfileId: id, label: z.string(), amountMinor: minor, currency: z.string().min(3), date: iso, createdAt: z.number(), answer: z.enum(["aceptado", "rechazado"]).optional(), answeredAt: z.number().optional(), closedAt: z.number().optional(), updatedAt: z.number(), deletedAt: z.number().optional() })).optional().default([]),
  preferences,
  meta: z.looseObject({ updatedAt: z.number(), schemaVersion: z.literal(SCHEMA_VERSION) })
});

export const backupEnvelopeSchema = z.looseObject({
  schema: z.literal("flowtracker.local-backup"),
  schemaVersion: z.literal(SCHEMA_VERSION),
  data: documentSchema
});

// Parse an untrusted backup file payload. Returns the validated document or a first-error
// message (mirrors the previous readBackupFile contract, now schema-driven).
export function parseBackup(raw: unknown): { ok: true; data: ProfileDocument } | { ok: false; error: string } {
  const res = backupEnvelopeSchema.safeParse(raw);
  if (res.success) return { ok: true, data: res.data.data as unknown as ProfileDocument };
  const first = res.error.issues[0];
  const path = first?.path.join(".");
  return { ok: false, error: `Respaldo no compatible: ${first?.message ?? "estructura inválida"}${path ? ` (${path})` : ""}.` };
}

// Structural guard for a raw document (import / sync payload). True if the shape is valid.
export function isValidDocumentShape(raw: unknown): raw is ProfileDocument {
  return documentSchema.safeParse(raw).success;
}
