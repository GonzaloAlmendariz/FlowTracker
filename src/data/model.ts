// FlowTracker v3 domain model (ADR-0003). One unified ledger: a single `Movement`
// with a discriminated `kind` (income | expense | transfer). Double-entry is correct
// UNDERNEATH (a transfer touches two ledgers); the UI shows one simple movement on
// top. Money is integer minor units (see money.ts) and inherits currency from the
// account or card currency lane it touches — a Movement has no free-standing currency.
//
// Every syncable record carries `id` + `updatedAt` (ms) + soft-delete `deletedAt`
// tombstone: the substrate for LWW sync (ADR-0002). Colors/icons are SEMANTIC KEYS
// (colorRole/iconKey) resolved to identity tokens at render time, plus an optional
// literal `emoji?` glyph — a rebrand never rewrites stored data.

import { toMinor, type Minor } from "./money";
import { addDays, addMonths } from "./dates";
import { seedCategories, seedCategoryGroups, seedHouseholdCategories, seedHouseholdCategoryGroups } from "./categorySeeds";
import { recortar } from "../lib/letras";

export const SCHEMA_VERSION = 3 as const;

// ---- shared vocabularies -------------------------------------------------------

export type MovementKind = "income" | "expense" | "transfer";
export type ExpenseBehavior = "fixed" | "flexible";
export type PaymentMethod = "debit" | "credit"; // accounting split: draws from account vs raises card debt
// The INSTRUMENT used, INDEPENDENT of the funding account. e.g. an expense funded by
// the BCP soles account but paid via Yape → accountId = BCP, paymentMedium = "yape".
/** LEGACY (pre-instrument) medium key. Retained so old documents keep importing; new
 *  movements carry `instrumentId` instead. See PaymentInstrument. */
export type PaymentMedium = "transfer" | "debit-card" | "yape" | "plin" | "cash" | "other";

// How an instrument moves money. A WALLET (Yape, Llave) is an app that may hold its own
// balance or draw from its bank account; a TRANSFER rail (Plin, interbancaria) always
// moves money straight out of the account you use it from. Neither is a bank, and
// neither is an account: they are the INSTRUMENT, not the store of value.
export type InstrumentKind = "wallet" | "transfer" | "card" | "cash" | "other";
export type IncomeKind = "sueldo" | "grati" | "cts" | "utilidades" | "bono" | "otro";

export type AccountKind = "bank" | "wallet" | "cash";
// Liquidity restricts what counts toward "available real": CTS is intangible,
// detracciones are frozen, so they inform net worth but not spendable cash.
// `caja` is the household cash box: not money anybody holds, but the anchor a shared
// expense is charged against when a member advanced it. It lives in `liquidity` and not
// in `kind` on purpose — `kind` is a closed zod enum (schema.ts) and a new value there
// would make every older build reject documents it cannot read; `liquidity` is not in
// the schema at all, so this costs no migration.
export type Liquidity = "sueldo" | "cts" | "detracciones" | "ahorro" | "wallet" | "efectivo" | "caja";

export type GoalFunding = "earmark" | "backed";
export type GoalTargetMode = "fixed" | "monthsOfExpenses";

export type RecurringType = "income" | "expense";
export type Cadence = "monthly" | "weekly" | "yearly";

export type ProfileKind = "personal" | "shared";

// Semantic color role → resolved to a data-viz token by the presentation layer.
export type ColorRole =
  | "income" | "housing" | "food" | "transport" | "health" | "leisure"
  | "education" | "services" | "savings" | "debt" | "other" | "custom";

// Semantic icon key → resolved to a concrete icon (src/lib/icons) at render.
export type IconKey =
  | "income" | "housing" | "food" | "transport" | "health" | "leisure"
  | "education" | "services" | "savings" | "card" | "bank" | "wallet"
  | "cash" | "goal" | "other" | "custom";

// Common shape of every syncable record (used by merge/prune generically).
export interface Versioned {
  id: string;
  updatedAt: number;
  deletedAt?: number;
  /** Cuándo se editó cada campo, para que dos personas que tocan campos
   *  distintos del mismo registro no se pisen (`sync/camposMarcados.ts`). Lo
   *  pone el store al guardar; nadie más lo escribe a mano. */
  fieldUpdatedAt?: Record<string, number>;
  /** Los `createdAt` de las copias que se juntaron en este registro, si dos
   *  aparatos lo anotaron por su cuenta con el mismo id. Dice a cuáles alcanza
   *  un borrado (`src/sync/camposMarcados.ts`). */
  bornAt?: number[];
}

// ---- ledger references ---------------------------------------------------------

export type LedgerRefKind = "account" | "card" | "savings" | "loan" | "junta";

// A transfer leg points at one ledger. `profileId` is set only for cross-profile
// (shared) legs; omitted means "this profile".
export interface LedgerRef {
  kind: LedgerRefKind;
  id: string;
  profileId?: string;
  currency?: string; // required to disambiguate a multi-currency card lane
}

// ---- movement (unified ledger) -------------------------------------------------

/** Un plan de cuotas en curso al abrir la tarjeta.
 *
 *  Se declara por lo que FALTA, no por lo contratado: «me quedan 3 de 612.35
 *  y la primera la pago el 1 de noviembre». Quien ya pagó dos de seis anota
 *  cuatro, sin tener que reconstruir un historial que no llevaba. */
export interface OpeningInstallmentPlan {
  id: string;
  label: string;
  currency: string;
  /** Lo que se paga en CADA cuota. */
  amountMinor: Minor;
  /** Cuántas cuotas faltan, incluida la primera que aún no se cobra. */
  count: number;
  /** Declarado como gasto de la casa: estas cuotas las paga la casa, aunque la
   *  tarjeta sea de una persona.
   *
   *  La lavadora de Gonzalo llegó por esta puerta y no por la del gasto nuevo:
   *  cuando empezó a registrar, la compra ya estaba hecha y la declaró como
   *  cuotas de apertura. Una cuota de apertura es DEUDA pura —sin categoría y
   *  sin vínculo con ningún libro— así que no había forma de decir que era de
   *  la casa.
   *
   *  Declararlo NO escribe nada en el libro privado: la deuda ya está en la
   *  tarjeta y volver a anotarla la contaría dos veces. Lo que se escribe está
   *  en el libro COMPARTIDO, y esta marca guarda su `linkId` para no poder
   *  declararlo dos veces. */
  forHousehold?: { profileId: string; categoryLabel: string; linkId: string; declaredAt: number };
  /** Se declaró al actualizar los saldos: forma parte de la deuda de ESE punto
   *  de partida, no de la inicial, y desaparece si se quita. */
  checkpointId?: string;
  /** Mes del ESTADO DE CUENTA que cobra la primera cuota pendiente (YYYY-MM).
   *  Es el mes del CIERRE, no el del pago: con cierre el 4 y pago el 1, una
   *  cuota que se paga el 1 de noviembre la cobra el estado de octubre. */
  startMonth: string;
}

export interface Installments {
  count: number;
  startMonth: string; // YYYY-MM
  interestMinor?: Minor;
}

// One bank line split across several categories (splits sum to the movement amount).
export interface CategorySplit {
  categoryId: string;
  amountMinor: Minor;
}

// Shared-profile split of a movement across participants (by profileId).
export interface Split {
  mode: "even" | "custom";
  shares?: Record<string, number>; // profileId → weight (custom mode)
}

/** The medium a house expense was paid with, as the shared book can honestly hold it. */
export interface PaidWith {
  ownerProfileId: string;
  label: string; // «Visa», «Yape», «BCP» — what its owner calls it
  kind: "card" | "account" | "wallet" | "cash";
  /** The instrument/card id in its OWNER's book. Unresolvable from here by design. */
  ref?: string;
}

interface MovementBase extends Versioned {
  amountMinor: Minor; // integer > 0; the sign is implied by `kind`/leg
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM — enables the hour heatmap
  note?: string;
  /** Cuándo la persona lo dio por revisado (ms). Opcional y sin migración: el
   *  esquema del movimiento es `looseObject`, así que un libro viejo sin el
   *  campo sigue validando y lee «sin revisar». Marca la lectura, no el hecho:
   *  no cambia ni un saldo ni un total. */
  reviewedAt?: number;
  /** Se registró con el formulario corto (monto, categoría, guardar). Si le falta
   *  un dato, queda en Inicio › Por revisar hasta que la persona lo da por revisado
   *  (`reviewedAt`). Opcional y sin migración, por la misma razón que
   *  `reviewedAt`. Lo registrado antes de que existiera no lo trae, así que
   *  la bandeja no se llena de golpe con todo el historial. */
  quickCapture?: boolean;
  /** Etiquetas libres que cruzan categorías («viaje cusco», «boda»). En
   *  minúsculas, sin «#», sin repetir; ver `normalizeTags`. Opcional: el esquema
   *  del movimiento es `looseObject` y un libro viejo sigue validando. */
  tags?: string[];
  paidBy?: string; // shared profile: profileId of who paid
  /** Shared profile: WHICH instrument paid, and whose it was.
   *
   *  Authorised by ADR-0005 Enmienda 1 (2026-09-19), which lifted the clause forbidding
   *  a shared event from naming somebody's card — and only that clause. The balance
   *  stays private: this says «la Visa de Gonzalo», never how much is owed on it.
   *
   *  It carries a LABEL, not just a reference, because the shared book cannot resolve
   *  an id that lives in another person's document — on her phone, his card is not a
   *  row she can look up. The `ref` is kept for the day both books are present and
   *  something wants to reconcile them; the label is what the house can always say.
   *
   *  Optional on purpose: a house expense may still record only who advanced it. */
  paidWith?: PaidWith;
  /** PRIVATE book: this leg is money put up for a house, and what kind of house
   *  expense it was.
   *
   *  Descriptive, never aggregated. Gonzalo, 2026-09-19: «desde el personal debe verse
   *  como un gasto para la casa, el tipo de gasto de la casa, y de qué cuenta o tarjeta
   *  salió». With a card that already reads well; paying with debit, Yape or cash
   *  leaves a TRANSFER to the house's cash box, which says the money left and from
   *  where, but not what it was for.
   *
   *  It carries the category's NAME and not its id for the same reason `paidWith` does:
   *  each profile owns its categories, so the house's id resolves to nothing here.
   *
   *  The leg's SHAPE is deliberately untouched. A debit advance stays a transfer
   *  because `personalMargin` counts it as money that went to the house — the answer
   *  to «cuánto de mi sueldo se fue a la casa». Turning it into an ordinary expense
   *  would fold it into his own consumption and lose that reading. */
  /** El emoji de la categoría de la casa viaja con la etiqueta, y por la misma
   *  razón: en el libro privado esa categoría no existe. Sin él la fila salía
   *  con un disco gris vacío donde toda otra fila lleva su emoji, porque el
   *  gasto de la casa no resuelve a ninguna categoría propia a propósito. Es
   *  opcional: los gastos ya registrados no lo traen y caen al icono de la
   *  casa. */
  forHousehold?: { profileId: string; categoryLabel: string; categoryEmoji?: string };
  split?: Split; // shared profile: how it splits
  /** The opaque identifier ADR-0005 asks for: every leg of ONE fact carries the same
   *  `linkId`, across documents and across kinds. Ids cannot serve for this, because two
   *  legs of an advance live in the same document and must stay distinct. */
  linkId?: string;
  /** Los gastos cuyo lugar ocupa: los que se fusionaron en este, o el que pasó a la
   *  casa y se paga con esta pierna. Con esto, si en otro aparato se cambió uno de
   *  ellos a la vez, cada gasto cuenta una sola vez (`sync/reparar.ts`). */
  insteadOf?: string[];
  /** El pago ya estaba descontado en los saldos guardados ese mismo día. */
  inBalance?: boolean;
  /** Entre dos cuentas propias con saldos guardados a distinta hora: desde cuál de
   *  esos saldos (`Checkpoint.at`) ya estaba incluido. Ausente: en todos los del día. */
  inBalanceFrom?: number;
  createdAt: number;
}

export interface IncomeMovement extends MovementBase {
  kind: "income";
  accountId: string;
  sourceId: string;
  categoryId?: string;
  paymentMedium?: PaymentMedium; // LEGACY; superseded by instrumentId
  instrumentId?: string; // how it arrived (transfer, Yape, cash…), independent of accountId
  incomeKind?: IncomeKind;
  extraordinary?: boolean; // grati/CTS/utilidades — de-seasonalizes the average
  grossAmountMinor?: Minor; // independents: gross before withholding (metadata)
  withholdingMinor?: Minor; // 4ta (8%) / 1ra (5%) retention (metadata)
  /** El ingreso previsto que este cobro confirma («llegó el sueldo»). Sin el
   *  vínculo la proyección no podía saber que el sueldo ya entró y lo volvía a
   *  sumar en su fecha. Opcional y aditivo: `SCHEMA_VERSION` no cambia. */
  recurringRuleId?: string;
}

export interface ExpenseMovement extends MovementBase {
  kind: "expense";
  paymentMethod: PaymentMethod;
  accountId?: string; // required when paymentMethod === "debit" — the FUNDING account
  cardId?: string; // required when paymentMethod === "credit"
  cardCurrency?: string; // required for new purchases on a multi-currency card
  paymentMedium?: PaymentMedium; // LEGACY; superseded by instrumentId
  instrumentId?: string; // the INSTRUMENT (Yape/Plin/débito/efectivo…), independent of accountId
  categoryId: string;
  behavior: ExpenseBehavior;
  recurringRuleId?: string;
  /** Casa: cuándo entró a este libro un gasto que venía del personal. `createdAt`
   *  conserva la hora del original, y el depósito siguiente necesita ésta. */
  inHouseSince?: number;
  installments?: Installments;
  /** LIBRO COMPARTIDO: la casa reparte este gasto en N ciclos.
   *
   *  No es el plan de cuotas de una tarjeta y no puede serlo: el libro de la
   *  casa no puede leer el libro privado de nadie —en el teléfono de Rocco el
   *  estado de cuenta de Gonzalo no existe— y ADR-0009 prohíbe que una pierna
   *  compartida nombre un instrumento ajeno. Es un hecho de la casa: «la
   *  lavadora la pagamos en doce», declarado al registrarla.
   *
   *  El LIBRO no se toca: el gasto sigue siendo uno solo, por su monto
   *  entero y con su fecha, y la identidad «Σ posiciones = común + caja»
   *  sigue cerrando. Lo que se reparte es la lectura del CICLO, igual que
   *  `cardCharges` reparte un consumo entre estados de cuenta sin partir el
   *  movimiento. Textual, 2026-09-22: «claro que se lleva las cuotas, eso es
   *  lo que también forma parte del presupuesto inicial del ciclo en perfil
   *  compartido». */
  householdSpread?: { count: number; startCycle: string };
  /** Desde qué ciclo la parte de quien pagó las cuotas va dentro de su depósito y
   *  la casa le devuelve la cuota ENTERA (Gonzalo, 2026-12-23). Es una lista de
   *  cambios y no una marca: apagarlo no reescribe los ciclos ya cerrados. */
  quotaInDeposit?: { from: string; on: boolean }[];
  splits?: CategorySplit[];
  refundOf?: string; // nets against the original expense id; NOT income
  /** En un reembolso: QUIÉN devolvió el dinero. Un nombre libre, como `owedBy`. */
  refundBy?: string;
  /** En un reembolso: el aviso que se le envió a quien lo devolvió. */
  refundNoticeId?: string;
  reimbursable?: boolean; // "por cobrar" — a receivable, not net spend until repaid
  /** Por cobrar: A QUIÉN se le cobra. Un nombre libre —no es un perfil—, porque
   *  quien te debe el taxi no tiene por qué usar la app. */
  owedBy?: string;
  /** Por cobrar: CUÁNTO de este gasto le toca a esa persona («A medias»). Sin él,
   *  se cobra entero, que es lo que significaba «Por cobrar» antes. */
  owedMinor?: Minor;
  /** PRIVATE book only: this expense was advanced for the named shared profile. It is
   *  the payer's own outflow, but not their own consumption, so the personal analysis
   *  can net it out without guessing. Never written into a shared document. */
  advanceFor?: string;
  /** Sólo en la casa: gastos con los que se parecía y alguien dijo que son otros.
   *  Viaja con el libro, así que la pregunta se contesta una vez entre los dos. */
  distinctFrom?: string[];
  /** El otro descuento de un pozo: el id de la transferencia con la que entró.
   *  Se registra y se elimina junto con ella. Opcional y sin migración. */
  juntaFeeOf?: string;
  /** Los intereses y comisiones que se registraron con un pago de tarjeta o de
   *  préstamo: el id de ese pago. Se eliminan con él. Opcional y sin migración. */
  chargeOf?: string;
}

export interface TransferMovement extends MovementBase {
  kind: "transfer";
  from: LedgerRef;
  to: LedgerRef;
  amountToMinor?: Minor; // cross-currency: amount received on the `to` side (manual)
  goalId?: string; // funding a backed goal
  /** Pago de tarjeta que pasa de lo que se debía: qué hace el banco con lo de
   *  más. Sin el campo se aplica la regla de la SBS (quita cuotas del final si
   *  pasa de dos); `next` cuando la persona le pidió al banco dejarlo a favor
   *  de los próximos estados. En un pago de préstamo que pasa de dos cuotas,
   *  `next` adelanta cuotas en vez de bajar el capital. Opcional y sin migración. */
  excessTo?: "next";
  /** Sólo en un abono a la casa: el ciclo (`YYYY-MM`) al que corresponde, cuando
   *  no es el de su fecha. Quien deposita el 24 lo del ciclo que abre el 25 está
   *  poniendo su parte del que viene, no el doble de la que ya puso. */
  houseCycle?: string;
  /** Sólo en una devolución de la casa: el `linkId` del gasto que se devuelve.
   *  Sin él la devolución cubre primero las cuotas pendientes. Opcional y sin
   *  migración: el esquema del movimiento es `looseObject`. */
  returnOf?: string;
  /** Sólo en la casa: aportes iguales de la misma persona que alguien dijo que son
   *  otros. Opcional y sin migración. */
  distinctFrom?: string[];
  /** Sólo en la casa: el ciclo cerrado cuyo saldo se pasó a Ahorro. Es dinero
   *  guardado, no un gasto del ciclo de su fecha. Opcional y sin migración. */
  saldoOf?: string;
  /** Pago de préstamo que bajó la cuota: de cuánto a cuánto, y hasta qué fecha regía
   *  la anterior. Si el pago se elimina, la cuota vuelve. Opcional y sin migración. */
  loweredInstallment?: { fromMinor: Minor; toMinor: Minor; until?: string };
  /** Pago de una junta: la fecha de la cuota que cubre. Opcional y sin migración. */
  juntaDue?: string;
  /** Pozo de una junta: las cuotas que se descontaron de él y cuánto de cada una. */
  juntaDeducts?: JuntaDeduct[];
}

export type Movement = IncomeMovement | ExpenseMovement | TransferMovement;
type MovementDraft =
  | Omit<IncomeMovement, "createdAt" | "updatedAt">
  | Omit<ExpenseMovement, "createdAt" | "updatedAt">
  | Omit<TransferMovement, "createdAt" | "updatedAt">;

// ---- entities ------------------------------------------------------------------

/* Retomar desde hoy (Gonzalo, 2026-12-12): «estuve meses sin llenar y si ahora
 * quiero llenar tengo que hacer trucos matemáticos».
 *
 * Un punto de partida es lo que la persona declara que HAY en un momento: el
 * saldo que muestra su banco, la deuda que muestra su tarjeta. Desde ese
 * momento la cuenta cuenta desde ahí; lo de antes queda en el libro, en los
 * análisis y en su mes, pero ya no mueve el saldo de hoy, porque el saldo de
 * hoy lo dijo el banco.
 *
 * No es un movimiento, a propósito: un «gasto de ajuste» de S/ 2 340 inflaba el
 * mes en que se anotaba con plata que nadie gastó ese día. La diferencia entre
 * lo que la app calculaba y lo declarado se DERIVA (`accountCheckpointViews`):
 * si después se registra un gasto olvidado de octubre, la diferencia se achica
 * sola y el saldo de hoy no se mueve.
 *
 * Vive en la propia cuenta (o tarjeta) y viaja con ella al sincronizar. No
 * sube `SCHEMA_VERSION`: el esquema de cuenta y tarjeta es `looseObject`. */
export interface AccountCheckpoint {
  id: string;
  /** El día del punto de partida (YYYY-MM-DD). Nunca futuro. */
  date: string;
  /** Cuándo se declaró (ms). Del mismo día, lo registrado ANTES ya está dentro
   *  del saldo declarado; lo registrado después se suma o resta. */
  at: number;
  balanceMinor: Minor;
  /** Cuándo la persona dio por cerrado lo «sin registrar» de este punto de
   *  partida («dejarlo así»): Por revisar deja de pedirle que lo reparta. No
   *  cambia la diferencia, que sigue derivándose. */
  gapSettledAt?: number;
  /** Corrige el saldo al del banco y nada más: en la casa no es «empezar de
   *  cero», así que lo pendiente entre sus personas sigue igual. Los guardados
   *  antes de este campo no lo llevan y conservan su efecto. */
  adjust?: true;
}

/** Deuda que ya estaba vencida al registrarla: desde qué fecha de pago y cuánto.
 *  Es parte de la deuda declarada, no se suma a ella. */
export interface OpeningOverdue { dueOn: string; minorByCurrency: Record<string, Minor> }

export interface CardCheckpoint {
  id: string;
  date: string;
  at: number;
  /** Deuda total ese día, por moneda: lo que dice el banco, con las cuotas
   *  por facturar incluidas. */
  debtMinorByCurrency: Record<string, Minor>;
  /** De esa deuda, lo que ya facturó el estado cerrado y falta pagar («pago de
   *  este mes»). El resto se reparte entre el estado abierto y las cuotas que
   *  la app ya conoce. */
  statementMinorByCurrency?: Record<string, Minor>;
  overdue?: OpeningOverdue;
  /** Ver `AccountCheckpoint.gapSettledAt`. */
  gapSettledAt?: number;
  /** Ver `AccountCheckpoint.adjust`. */
  adjust?: true;
}

/** El saldo de un préstamo según el banco. Mismo sentido que en una cuenta: lo
 *  anterior ya está dentro. */
export interface LoanCheckpoint {
  id: string;
  date: string;
  at: number;
  balanceMinor: Minor;
  /** De ese saldo, lo que seguía vencido ese día. */
  overdue?: OpeningOverdue;
  /** Lo ya pagado de las cuotas que vienen: no se vuelve a pedir. */
  aheadMinor?: Minor;
}

export interface Account extends Versioned {
  name: string;
  bankName?: string;
  /** Shared profile only: local profile ids of the people who hold this account. */
  holderProfileIds?: string[];
  kind: AccountKind;
  liquidity?: Liquidity;
  currency: string; // ISO 4217
  openingBalanceMinor: Minor; // may be negative (overdraft)
  openingAsOf: string; // YYYY-MM-DD
  colorRole: ColorRole;
  iconKey: IconKey;
  emoji?: string;
  archived?: boolean;
  /** Puntos de partida declarados después de abrir la cuenta. Ver `AccountCheckpoint`. */
  checkpoints?: AccountCheckpoint[];
}

/** Los días de cierre y pago que valieron ANTES. El banco los cambia, y sin
 *  esto el día nuevo movía de estado las compras de meses ya pagados. */
export interface PastCardCycle {
  /** Último mes de estado de cuenta (YYYY-MM) en que valieron. */
  until: string;
  closingDay: number;
  dueDay: number;
}

/** Lo que dice el estado de cuenta del banco, anotado por la persona (dic. 2026).
 *
 *  La app no puede saber los intereses, comisiones ni el pago mínimo: los pone
 *  el banco. Con esto deja de suponerlos. Uno por mes de cierre. */
export interface CardStatementRecord {
  id: string;
  /** El cierre, según los días de la tarjeta. Se busca por su mes. */
  closeOn: string;
  at: number;
  /** Último día de pago impreso, si no es el de siempre (feriados). */
  dueOn?: string;
  totalMinorByCurrency: Record<string, Minor>;
  minimumMinorByCurrency?: Record<string, Minor>;
  /** Los gastos que creó la diferencia con lo que calculaba la app. */
  differenceIds?: string[];
}

export interface CreditCard extends Versioned {
  name: string;
  issuerName?: string;
  /** La abreviatura del distintivo (hasta tres letras), la que se lee sobre el
   *  color de la tarjeta en Próximos pagos. Sin ella, las iniciales del banco.
   *  Gonzalo, 2026-09-22: «el editor de tarjeta permite definir una
   *  abreviación de hasta tres letras». */
  shortLabel?: string;
  currency: string; // default consumption lane; legacy cards use this as their only currency
  currencies?: string[]; // currencies in which consumption, debt, and payment are recorded
  creditLineCurrency?: string; // contractual currency of the one shared credit line; defaults to `currency`
  creditLimitMinor: Minor; // one shared line, denominated in `creditLineCurrency ?? currency`
  creditLimitsMinor?: Record<string, Minor>; // deprecated v3.0 shape; retained only for import compatibility
  closingDay: number; // statement close day (1..31)
  dueDay: number; // payment due day (1..31)
  /** Días anteriores, si el banco los cambió. Opcional y sin migración. */
  pastCycles?: PastCardCycle[];
  /** Estados de cuenta anotados. Opcional y sin migración. */
  statements?: CardStatementRecord[];
  openingDebtMinor: Minor; // >= 0
  openingDebtMinorByCurrency?: Record<string, Minor>;
  openingAsOf: string;
  /** Desde cuándo se debe lo de una moneda que se habilitó después de registrar
   *  la tarjeta. Opcional y sin migración; sin él, vale `openingAsOf`. */
  openingDebtSince?: Record<string, string>;
  openingOverdue?: OpeningOverdue;
  /** Desde cuándo se negocia con el banco la deuda vencida (ADR-0016). Lo vencido va aparte y no
   *  se resta de lo disponible. Opcional y sin migración; ver `OverdueStatement.aside`. */
  negotiatingSince?: string;
  /** Compras en cuotas que YA venían con la tarjeta cuando se empezó a
   *  registrarla. Son parte de la deuda de apertura, pero no vencen de golpe:
   *  sin declararlas, una lavadora en 3×612.35 se leía como 1 837.05 a pagar
   *  el 1 de noviembre, que es exactamente lo que el banco NO va a cobrar.
   *  No se registran como gasto porque no son gasto de un mes que se haya
   *  llevado en la app: son la forma que tiene la deuda con la que se empieza. */
  openingInstallments?: OpeningInstallmentPlan[];
  /** Contractual TEA (tasa efectiva anual) as a percent, e.g. 89.9. Optional: every
   *  cost reading degrades to "not stated" without it, never to a guessed rate. */
  annualRatePercent?: number;
  /** Minimum payment as a percent of the statement balance, e.g. 5. */
  minimumPaymentPercent?: number;
  /** Entre cuánto divide el banco la deuda para el pago mínimo. Sin él, 36. */
  minimumPaymentDivisor?: number;
  /** Puntos de partida declarados después de abrir la tarjeta. Ver `CardCheckpoint`. */
  checkpoints?: CardCheckpoint[];
  colorRole: ColorRole;
  iconKey: IconKey;
  emoji?: string;
  archived?: boolean;
}

// Non-card debt (ADR-0008): vehicle, mortgage, personal loan, money owed to a
// relative. Amortizing, not revolving — a fixed installment and a declining balance,
// with no credit line and no statement cycle. The balance is DERIVED from the opening
// anchor, accrued interest and the payments actually recorded (see selectors).
// A payment instrument the user configures — never a hardcoded list. This is what
// lets "Yape → mi cuenta BCP" and "Plin → mi cuenta Interbank" be FACTS about this
// user's setup instead of assumptions baked into the app. `accountId` is the relation
// that makes an instrument's spending traceable to the money that funded it.
export interface PaymentInstrument extends Versioned {
  name: string;
  kind: InstrumentKind;
  /** The account whose money this instrument moves. Optional: an instrument can be
   *  declared before deciding which account funds it. */
  accountId?: string;
  /** Who operates it (BCP, Interbank…) — informative when no account is linked. */
  issuerName?: string;
  /** Legacy medium this instrument replaces, so old movements resolve to it. */
  legacyMedium?: PaymentMedium;
  colorRole: ColorRole;
  iconKey: IconKey;
  emoji?: string;
  archived?: boolean;
}

/** Un acuerdo con el banco (o con quien compró la deuda) por una deuda vencida.
 *
 *  Es un `Loan` con cronograma propio: las fechas y los montos son los del papel,
 *  no una cuota repetida. Cada etapa reemplaza a la anterior desde su fecha: el
 *  primer acuerdo, su incumplimiento y el acuerdo nuevo que venga después. */
export interface AgreementDue { date: string; amountMinor: Minor; initial?: boolean }
export interface AgreementStage {
  id: string;
  /** Cuándo se registró: ordena los pagos hechos el mismo día. */
  at: number;
  on: string;
  /** `roto`: se incumplió y se debe el saldo que dijo el banco. */
  form: "cuotas" | "pago-unico" | "roto";
  /** Saldo según el banco en `on`. */
  owedMinor: Minor;
  dues: AgreementDue[];
  /** TEA del papel. Informativa: las cuotas ya traen el interés. */
  ratePercent?: number;
}
export interface DebtAgreement {
  stages: AgreementStage[];
  /** Cuándo entregó el banco la constancia de que no se debe nada. */
  certificateOn?: string;
}

/** Un día de pago de un préstamo sin cuota mensual. Sin monto, es todo el saldo. */
/** `paidBy`: el pago que definió el monto. Si ese pago se borra, `open` lo devuelve a por definir. */
export interface LoanDue { date: string; amountMinor?: Minor; /** El monto está por definir. */ open?: true; paidBy?: string }

export interface Loan extends Versioned {
  name: string;
  lenderName?: string;
  /** Quién prestó. Con una persona las fechas son flexibles y nada vence. Sin
   *  valor, es un banco: así se registraban todos. */
  lenderKind?: "bank" | "person";
  currency: string;
  openingBalanceMinor: Minor; // outstanding at openingAsOf; >= 0
  /** Lo que de ese saldo ya estaba vencido, y desde qué cuota. */
  openingOverdue?: OpeningOverdue;
  openingAsOf: string;
  annualRatePercent?: number; // TEA; without it no interest accrues
  installmentMinor: Minor; // agreed monthly payment
  /** Cuotas anteriores a un pago anticipado que bajó el monto: cada una rige los
   *  vencimientos hasta `until`. Opcional y sin migración. */
  pastInstallments?: { until: string; installmentMinor: Minor }[];
  dueDay: number; // 1..31
  /** La primera cuota que se paga: antes de esa fecha no vence ninguna. */
  firstDueOn?: string;
  /** La cuota cambia de un mes a otro: `installmentMinor` es la estimada y
   *  `installmentsOn`, las que ya se conocen, por mes de vencimiento (AAAA-MM). */
  variable?: true;
  installmentsOn?: { month: string; amountMinor: Minor; open?: true; paidBy?: string }[];
  /** Presente si no se paga con una cuota mensual: un solo pago o los días que
   *  eligió la persona. Vacío, sin fecha todavía. `installmentMinor` va en cero. */
  schedule?: LoanDue[];
  /** El saldo al programar esos días: lo pagado antes no cubre ninguno. Sin él, el inicial. */
  scheduleBaseMinor?: Minor;
  /** Saldos del banco declarados después de abrirlo. Ver `LoanCheckpoint`. */
  checkpoints?: LoanCheckpoint[];
  termMonths?: number; // omitted for open-ended debt
  /** Presente si es un acuerdo por deuda vencida; entonces el saldo y las fechas
   *  salen de sus etapas y no de `openingBalanceMinor` ni de `dueDay`. */
  agreement?: DebtAgreement;
  /** Con `deletedAt`: se eliminó sin pagos, no se retiró pagado. Si otro aparato ya
   *  le había registrado uno, vuelve al sincronizar. Ver `prestamosConPago`. */
  deletedUnpaid?: true;
  colorRole: ColorRole;
  iconKey: IconKey;
  emoji?: string;
  archived?: boolean;
}

export interface SavingsGoal extends Versioned {
  name: string;
  currency: string;
  targetAmountMinor: Minor; // used when targetMode === "fixed"
  targetMode: GoalTargetMode;
  monthsOfExpenses?: number; // used when targetMode === "monthsOfExpenses"
  targetDate?: string;
  funding: GoalFunding; // earmark (reserve, no cash move) | backed (real account)
  backingAccountId?: string;
  shared?: boolean;
  ownerProfileId?: string;
  participantProfileIds?: string[];
  colorRole: ColorRole;
  iconKey: IconKey;
  emoji?: string;
  archived?: boolean;
  /** Lo que se paga en un mes, por línea incluida, el día en que se fijó el monto
   *  de un ahorro de emergencia. El objetivo va aparte, ya calculado, en
   *  `targetAmountMinor`: así no cambia solo al terminar un préstamo. */
  monthlyPayments?: { personalMinor?: Minor; houseMinor?: Minor; loanMinor?: Minor };
  /** Lo retirado para comprar aquello para lo que era. */
  usedMinor?: Minor;
  /** El día en que se usó completo. Sólo vale con el saldo en cero (`goalUsedOn`). */
  usedAt?: string;
}

// Earmark goals only: reserves/releases part of a real account balance. Moves no money.
export interface SavingsAllocation extends Versioned {
  goalId: string;
  accountId?: string; // explicit provenance; legacy rows fall back to the goal's backing account
  amountMinor: Minor; // +reserve / −release
  date: string;
}

export interface IncomeSource extends Versioned {
  name: string;
  /** Optional public taxonomy parent. Existing flat sources remain top-level income categories. */
  parentId?: string;
  colorRole?: ColorRole;
  iconKey?: IconKey;
  emoji?: string;
  archived?: boolean;
}

export interface Category extends Versioned {
  name: string;
  groupId?: string;
  colorRole: ColorRole;
  iconKey: IconKey;
  emoji?: string;
  /** Denominated in the PROFILE'S BASE CURRENCY: a budget has no currency of its own.
   *  Ya no se pone aquí: el límite es del grupo, y éste sólo suma en `groupLimitOn`. */
  budgetMinor?: Minor;
  /** Un límite que empieza en un ciclo futuro (AAAA-MM); hasta entonces vale `budgetMinor`. Cero lo quita. */
  budgetNext?: { fromCycle: string; amountMinor: Minor };
  /** Avisar cuando lo gastado llega al 80 % del límite. */
  budgetAlert?: boolean;
  sortOrder?: number;
  archived?: boolean;
}

export interface CategoryGroup extends Versioned {
  name: string;
  colorRole: ColorRole;
  emoji?: string;
  /** El límite del grupo, el mismo monto que se asigna en Plan. Se lee con `groupLimitOn`. */
  budgetMinor?: Minor;
  /** Un límite que empieza en un ciclo futuro, como en `Category`. */
  budgetNext?: { fromCycle: string; amountMinor: Minor };
  /** Avisar cuando lo gastado llega al 80 % del límite. */
  budgetAlert?: boolean;
  sortOrder?: number;
  archived?: boolean;
}

// The "expectation", separate from the "fact". With `dueDay` = fixed with a date;
// without = fixed without a date (still a monthly commitment, no calendar slot).
export interface RecurringRule extends Versioned {
  label: string;
  type: RecurringType;
  amountMinor: Minor;
  cadence: Cadence;
  dueDay?: number;
  categoryId?: string; // expense
  sourceId?: string; // income
  paymentMethod?: PaymentMethod;
  paymentMedium?: PaymentMedium;
  accountId?: string;
  cardId?: string;
  cardCurrency?: string;
  behavior?: ExpenseBehavior;
  time?: string;
  /** Auto-create due ledger facts. Older planning-only rules leave this unset. */
  autoPost?: boolean;
  startDate: string;
  endDate?: string;
  /** Fechas de vencimiento que alguien dio por cerradas SIN registrar gasto:
   *  «este mes no tocaba», o se pagó por fuera y no se quiere anotar. Una
   *  regla no postea nada sola, así que cada fecha espera una confirmación —el
   *  gasto registrado o esta marca— y mientras no la tenga se avisa como
   *  atrasada. Opcional y aditivo: `SCHEMA_VERSION` no cambia. */
  skippedDates?: string[];
  /** Fechas pagadas EN PARTES: el pago atado a ellas no las cierra hasta
   *  completar el monto. Pagar S/ 750 de un alquiler de S/ 1,500 lo daba por
   *  pagado y la otra mitad desaparecía de lo pendiente. Opcional y aditivo. */
  partialDates?: string[];
  /** El monto es una estimación, no una cifra exacta: la luz y el agua «tienen
   *  una fecha pero no vienen igual». La partida se muestra con «~» y la cifra
   *  real la pone el recibo. Opcional y aditivo. */
  amountVaries?: boolean;
  /** Sólo en la casa: cómo se reparte esta partida si no sigue el acuerdo
   *  general (Gonzalo, 2026-12-12). Vale para todos los ciclos. */
  householdSplit?: Split;
  /** Es un gasto FIJO aunque todavía no tenga día declarado: «vete agregándolo
   *  y luego les pongo la fecha de pago» (2026-09-26). Sin esto, una partida
   *  sin día se lee como presupuesto que se va gastando. */
  fixedPayment?: boolean;
}

/** Una inversión o un bien que vale plata sin ser una cuenta: un fondo mutuo,
 *  acciones, un depa, el auto. Su valor NO se deriva de movimientos —nadie
 *  registra cada subida del fondo—: se ANOTA de vez en cuando, con fecha, y el
 *  valor a una fecha es la última anotación hasta ese día. Entra al patrimonio
 *  neto; nunca al saldo disponible ni a la proyección de caja, porque no se
 *  gasta con él. La app no aconseja qué comprar ni vender. */
export type AssetKind = "inversion" | "inmueble" | "vehiculo" | "otro";
export interface AssetValuation { date: string; valueMinor: Minor }
export interface Asset extends Versioned {
  name: string;
  kind: AssetKind;
  currency: string;
  /** Ordenadas por fecha; una por día (anotar otra vez el mismo día la reemplaza). */
  valuations: AssetValuation[];
  archived?: boolean;
}

/** «Si la descripción dice TAMBO, es Comida»: una regla de autocategorización.
 *  Sólo propone: el diálogo la aplica mientras nadie haya elegido categoría a
 *  mano, y lo dice. `categoryId` es la categoría de un gasto o la fuente de un
 *  ingreso, según `type`. */
export interface CategoryRule extends Versioned {
  match: string;
  type: RecurringType;
  categoryId: string;
}

export interface Profile {
  id: string;
  name: string;
  kind: ProfileKind;
  linkedProfileIds?: string[];
  /** La foto del espacio, como `data:` URL ya recortada y reducida.
   *
   *  Vive en el REGISTRO, que es local y no viaja: cada aparato pone la suya.
   *  Se guarda pequeña a propósito —el registro se reescribe en cada cambio de
   *  perfil y `localStorage` no es un disco— y por eso la carga la recorta a
   *  un cuadrado antes de guardarla. Sin foto queda la inicial, que es el
   *  comportamiento de siempre. */
  avatar?: string;
  /** Una persona de la casa cuyo libro NO vive en este aparato.
   *
   *  El libro compartido nombra a la gente con identificadores de perfil, así
   *  que para poder decir «esto lo pagó Gonzalo» hace falta un perfil de
   *  Gonzalo también en el teléfono de Rocco. Lo que NO hace falta —y era la
   *  queja: «cada uno en su propio teléfono»— es que ese perfil se ofrezca
   *  como un libro que puedas abrir. Lo crea la invitación, no una persona, y
   *  los conmutadores de espacio lo saltan. */
  remote?: boolean;
  /** Sólo en una casa a la que entraste por invitación, cuando el libro te
   *  nombraba con otro identificador antes de que entraras: perfil de este
   *  aparato → identificador en el libro. El sync lo aplica en la frontera;
   *  lo guardado aquí usa siempre los identificadores de este aparato. */
  personMap?: Record<string, string>;
  /** Una casa de otra persona, a la que entraste por invitación: su correo.
   *  Es lo que distingue «esta casa no es mía y el servidor dejó de dármela»
   *  de «esta casa es mía y todavía no subió». */
  sharedFrom?: string;
  /** Ya no formas parte de esa casa (saliste, te quitaron o la borraron). Lo
   *  anotado se puede mirar, pero no se escribe, no se sube y no cuenta en tu
   *  libro. Volver a entrar lo quita. */
  detachedAt?: number;
  currency: string; // base/display currency
  locale: string;
  createdAt: number;
  updatedAt: number;
}

// Manual FX only (ADR-0003): user-typed, dated, labeled "estimada". Never automatic.
export interface ManualFxRate {
  base: string; // e.g. "PEN"
  rates: Record<string, number>; // currency → units of base per 1 unit of that currency
  asOf: string; // YYYY-MM-DD
}

/** Una línea del plan de un ciclo de la casa.
 *
 *  El catálogo de fijos son las `RecurringRule` del libro compartido: dicen qué
 *  se repite. Lo que NO decían es qué toca ESTE ciclo — la comida de Antonia
 *  dura mes y medio o dos, y el acuerdo de la casa es «al abrir el ciclo
 *  seleccionamos qué entra y qué no».
 *
 *  Una fila por línea y no un registro por ciclo, a propósito: el merge es LWW
 *  por registro, así que con un solo objeto por ciclo Rocco marcando Antonia y
 *  Gonzalo ajustando el alquiler a la vez perderían un edit EN SILENCIO.
 *
 *  `label` se congela al seleccionar: renombrar la regla después no reescribe
 *  lo que se pactó. Y `included` es explícito porque la ausencia no distingue
 *  «este ciclo no toca» de «todavía no lo hemos mirado», que es justo la
 *  distinción que la comida de Antonia obliga a hacer. */
export interface HouseholdPlanLine extends Versioned {
  /** Clave de mes FINANCIERO del libro de la casa, no del calendario. */
  cycle: string;
  /** De qué fijo salió. Ausente = línea suelta, sólo de este ciclo. */
  ruleId?: string;
  label: string;
  categoryId?: string;
  plannedMinor: Minor;
  included: boolean;
  /** Por dónde se espera pagarlo. Descriptivo: no mueve un sol por su cuenta. */
  channel?: "comun" | "tarjeta";
  /** Partida suelta con reparto propio, distinto del acuerdo general. */
  split?: Split;
  /** `true`: el monto es sólo de este ciclo. `false`: vale desde él en adelante.
   *  Ausente: la guardó una versión anterior, y vale en adelante. */
  onlyThisCycle?: boolean;
  /** Con `onlyThisCycle`, el monto que ya valía desde este ciclo en adelante. */
  onwardMinor?: Minor;
}

export interface Preferences {
  motion: boolean;
  compact: boolean;
  theme?: "light" | "dark"; // interface theme; defaults to light
  startDayOfMonth: number; // 1..31; short months clamp to their final real day
  /** Con cuántos días de anticipación avisar de un pago fijo o del abono a la
   *  casa al abrir la app: 0 el mismo día, 1/3/7 días antes, -1 no avisar.
   *  Sin valor: 3. Opcional y sin migración. */
  dueReminderDays?: number;
  manualFxRate?: ManualFxRate;
  /** Read every figure converted into the base currency instead of one lane at a time.
   *  Requires manualFxRate; without it the app falls back to a single currency. */
  combinedCurrencyView?: boolean;
  /** Which currency to read when NOT combining. Defaults to the first one held. */
  preferredCurrency?: string;
  /** Los primeros pasos de una cuenta nueva: decir cuánta plata hay hoy.
   *  "pending" lo pone SÓLO el primer perfil de un aparato vacío; "later" es
   *  "Ahora no" y "done" es respondido. Un documento sin este campo es de
   *  alguien que ya usaba la app: nunca se le pregunta. Opcional y sin
   *  migración. Ver `data/firstSteps.ts`. */
  firstSteps?: "pending" | "later" | "done";
  /** Optional monthly expense ceiling in the profile base currency (PEN today). */
  monthlyExpenseBudgetMinor?: Minor;
  /** Shared profile only: how the month's house spending divides by default. A member
   *  with `capMinor` pays the LESSER of their even share and that cap — it is a ceiling
   *  («aporto hasta X», protection for a month somebody cannot give more), not a quota,
   *  so a cheap month never charges them the cap. Whoever has no cap covers the rest.
   *  A per-movement `split` still wins: the rule is the default, not the only way. */
  /* El acuerdo de la casa: cuánto pone cada quien y QUÉ DÍA llega.
   *  `capMinor` es un techo, no una cuota: quien lo tiene aporta lo menor entre
   *  su parte pareja y su tope, y los demás cubren el resto.
   *  `contributionDay` es el día del mes en que ese abono se espera. Sin él nada
   *  puede decir que no llegó, que es justo lo que una casa necesita saber. */
  /** @deprecated Se conserva SÓLO para leer documentos escritos antes de que el
   *  acuerdo fuera un array sincronizable. `householdAgreementsOf()` prefiere
   *  `householdAgreements` y cae aquí si aún no existe; nada nuevo lo escribe.
   *  Vivía aquí y `preferences` se fusiona como UN objeto entero por
   *  `updatedAt`: dos personas tocando el acuerdo a la vez —que es justo lo que
   *  hacen, porque el acuerdo es ENTRE ellas— perdían una edición en silencio. */
  householdSplitRule?: { profileId: string; capMinor?: Minor; contributionDay?: number; sharePercent?: number }[];
  /** Cuánto de cuotas acepta asumir la casa por ciclo. Un techo que se dibuja,
   *  no una regla que bloquee: «tenemos que saber cuánta deuda estamos
   *  dispuestos a asumir cada mes» (2026-09-26). Sin él, sólo se ven las cuotas. */
  householdCuotaCapMinor?: Minor;
  /** Sólo la casa: el día desde el que se empieza de cero (Gonzalo,
   *  2026-12-12, «cortar cuentas desde el 30»). Lo anterior queda como
   *  historial y deja de contar en la posición entre miembros: nadie le debe
   *  nada a nadie al abrir. La identidad de ADR-0009 pasa a ser
   *  Σ posiciones = (común + caja hoy) − (común + caja la víspera del corte):
   *  lo que había en la cuenta ese día es reserva de la casa, no de alguien. */
  householdFreshStartOn?: string;
  /** Sólo con corte: las compras de antes de ese día ya no se descuentan del
   *  próximo depósito. Ausente, se siguen descontando. */
  householdFreshStartForgive?: boolean;
  /** Marca de tiempo POR CLAVE.
   *
   *  `preferences` se fusionaba como un objeto entero por `updatedAt`: si dos
   *  personas —o dos aparatos— tocaban campos distintos antes de sincronizar,
   *  la edición más vieja desaparecía sin conflicto y sin aviso, aunque no
   *  hubiera colisión real. Con la marca por clave cada campo se resuelve
   *  solo.
   *
   *  Opcional y sin migración: una clave sin marca cae a `updatedAt`, que es
   *  exactamente el comportamiento anterior. Por eso `SCHEMA_VERSION` se queda
   *  en 3. */
  fieldUpdatedAt?: Record<string, number>;
  updatedAt: number;
}

// ---- profile document ----------------------------------------------------------

/** El acuerdo de la casa con UNA FILA POR PERSONA, para que la fusión por id lo
 *  resuelva como resuelve todo lo demás: si Gonzalo cambia el día en que abre el
 *  ciclo y Rocco su tope, las dos ediciones llegan. Antes vivía dentro de
 *  `preferences`, que se fusiona entera y se comía una de las dos.
 *
 *  `capMinor` es un TECHO, no una cuota: quien lo tiene pone lo menor entre su
 *  parte pareja y su tope, y los demás cubren el resto. `contributionDay` es el
 *  día en que se espera ese abono; sin él nada puede decir que no llegó. */
export interface HouseholdAgreement extends Versioned {
  profileId: string;
  /** Qué parte del ciclo pone esta persona, de 0 a 100 (Gonzalo, 2026-12-12:
   *  «yo pago como el 60 %»). Quien no lo declara se reparte en partes iguales
   *  lo que falte para 100. El tope sigue siendo un techo encima de esto. */
  sharePercent?: number;
  capMinor?: Minor;
  /** Un tope distinto en un ciclo suelto (Gonzalo, 2026-12-22: «solo por este
   *  mes»), por clave de ciclo. Manda sobre `capMinor` sólo en ese ciclo; en el
   *  siguiente vuelve el acuerdo de siempre sin que nadie tenga que acordarse. */
  capByCycle?: Record<string, Minor>;
  /** El porcentaje que valía HASTA ese ciclo, incluido, antes de cada cambio.
   *  `sharePercent` es siempre el último acordado. */
  shareUntil?: Record<string, number>;
  contributionDay?: number;
  /** Lo que baja un depósito suyo por el saldo de un ciclo cerrado, por la clave
   *  de ese ciclo. `cycle` es el ciclo del depósito que baja. */
  saldoCredit?: Record<string, { cycle: string; amountMinor: Minor }>;
  /** El día y la hora en que se unió a una casa que ya llevaba registros: lo
   *  anterior no se reparte con esta persona. Ausente, participa desde el inicio. */
  joinedOn?: string;
  joinedAt?: number;
  /** El último ciclo cerrado cuyo depósito esta persona dijo que no se hizo. */
  depositSkippedFor?: string;
}

/** Un comentario sobre un gasto de la casa (Gonzalo, 2026-12-12: «Comentarios
 *  en gastos de casa»). Las dudas como «¿esto qué fue?» se resuelven en el
 *  mismo movimiento en vez de en el chat.
 *
 *  Un registro APARTE y no un arreglo dentro del movimiento, a propósito: la
 *  fusión es último-en-escribir-gana POR REGISTRO, así que con los comentarios
 *  dentro del gasto, dos personas comentando antes de sincronizar perderían
 *  uno en silencio. Así cada comentario se funde solo.
 *
 *  `authorProfileId` es el perfil PERSONAL de quien escribe, el mismo
 *  identificador que `paidBy`, y cruza entre aparatos por `personMap` como
 *  todo lo que nombra a una persona. Sólo su autor lo edita o lo borra. */
/** Lo que cabe en un comentario: una aclaración, no una carta. */
export const MOVEMENT_COMMENT_MAX = 500;

export interface MovementComment extends Versioned {
  movementId: string;
  authorProfileId: string;
  text: string;
  createdAt: number;
  /** Cuándo su autor lo corrigió por última vez. Ausente = nunca. */
  editedAt?: number;
}

/** Una devolución que alguien recibió de otra persona de la casa y le avisó.
 *  Sólo el libro de la casa los lleva. Nunca nombra una cuenta (ADR-0014). */
export interface RefundNotice extends Versioned {
  /** Quien recibió el dinero y envía el aviso. */
  fromProfileId: string;
  /** Quien lo devolvió y tiene que aceptarlo. */
  toProfileId: string;
  /** Cómo se llama el gasto devuelto. */
  label: string;
  amountMinor: Minor;
  currency: string;
  date: string;
  createdAt: number;
  answer?: "aceptado" | "rechazado";
  answeredAt?: number;
  /** Quien lo envió ya vio que se rechazó. */
  closedAt?: number;
}

/** Lo que se descontó de una cuota, que puede ser solo el resto de una pagada en parte. */
export interface JuntaDeduct { date: string; amountMinor: Minor }

/** Una junta o pandero (ADR-0017). El saldo no se guarda: sale de las
 *  transferencias hacia ella (cuotas) y desde ella (pozo). Ver `data/juntas.ts`. */
export interface Junta extends Versioned {
  name: string;
  currency: string;
  quotaMinor: Minor;
  /** Las fechas de las cuotas, ordenadas y sin repetir. El pozo son todas. */
  dates: string[];
  /** La fecha de tu turno, una de `dates`. Sin ella, por definir. */
  turnOn?: string;
  /** La cuota de tu turno se paga aparte. Sin el campo, se descuenta del pozo. */
  turnPaid?: "aparte";
  /** Lo que ya había pasado cuando se registró. No toca el saldo de las cuentas. */
  openingAsOf: string;
  openingPaid?: { date: string; amountMinor: Minor }[];
  openingPot?: { on: string; amountMinor: Minor; deducts?: JuntaDeduct[] };
  /** Se cerró sin recibir el pozo: lo no recuperado quedó como gasto. */
  closedOn?: string;
  colorRole: ColorRole;
  iconKey: IconKey;
  emoji?: string;
}

export interface ProfileDocument {
  profileId: string;
  movements: Movement[];
  accounts: Account[];
  creditCards: CreditCard[];
  loans: Loan[];
  paymentInstruments: PaymentInstrument[];
  savingsGoals: SavingsGoal[];
  savingsAllocations: SavingsAllocation[];
  incomeSources: IncomeSource[];
  categories: Category[];
  categoryGroups: CategoryGroup[];
  recurringRules: RecurringRule[];
  householdPlan: HouseholdPlanLine[];
  /** Obligatorio en el tipo y rellenado por `backfillDocument`, como `loans`: la
   *  fusión y la poda recorren `SYNC_ARRAYS` suponiendo que cada clave ES un
   *  array, y una clave opcional las rompe con «local is not iterable».
   *  `SCHEMA_VERSION` se queda en 3 —el esquema lo acepta ausente con
   *  `.default([])`—: subirla pararía el sync en silencio, porque
   *  `mergeDocuments` devuelve `local` cuando las versiones difieren. */
  householdAgreements: HouseholdAgreement[];
  /** Obligatorio en el tipo y rellenado por `backfillDocument`, por la misma
   *  razón que `householdAgreements`. */
  categoryRules: CategoryRule[];
  /** Obligatorio en el tipo y rellenado por `backfillDocument`, igual que los dos de arriba. */
  assets: Asset[];
  /** Sólo el libro de la casa los escribe. Obligatorio y rellenado por
   *  `backfillDocument`, como los de arriba. */
  movementComments: MovementComment[];
  /** Sólo el libro de la casa los escribe. Rellenado por `backfillDocument`. */
  refundNotices: RefundNotice[];
  /** Sólo el libro personal las escribe. Rellenado por `backfillDocument`. */
  juntas: Junta[];
  preferences: Preferences;
  meta: { updatedAt: number; schemaVersion: typeof SCHEMA_VERSION };
}

// The syncable array fields, in one place, so merge/prune iterate generically and
// type-safely. Non-array fields (preferences, meta, profileId) are handled apart.
export const SYNC_ARRAYS = [
  "movements",
  "accounts",
  "creditCards",
  "loans",
  "paymentInstruments",
  "savingsGoals",
  "savingsAllocations",
  "incomeSources",
  "categories",
  "categoryGroups",
  "recurringRules",
  // Añadirlo aquí basta: `mergeDocuments` y `pruneTombstones` iteran sobre esta
  // lista, no sobre campos sueltos.
  "householdPlan",
  "householdAgreements",
  "categoryRules",
  "assets",
  "movementComments",
  "refundNotices",
  "juntas"
] as const;
export type SyncArrayKey = (typeof SYNC_ARRAYS)[number];

export interface Registry {
  schemaVersion: typeof SCHEMA_VERSION;
  activeProfileId: string;
  profiles: Profile[];
  /** El perfil personal de quien usa este aparato (ver `data/ownership.ts`).
   *  Sin él, el primero creado. Los perfiles personales de las otras personas
   *  de su casa no se ofrecen para abrir. */
  ownerProfileId?: string;
  /** Los perfiles vacíos que se eliminaron. La lista de perfiles se funde sumando,
   *  así que sin esto otro aparato los devolvía. */
  removedProfileIds?: string[];
}

// ---- storage keys --------------------------------------------------------------

/** Un acto que vive en dos libros, mientras se escribe (`Repository.enUnActo`). */
export const ACTO_KEY = "flowtracker.v3.acto";
export const REGISTRY_KEY = "flowtracker.v3.registry";
export const profileKey = (id: string): string => `flowtracker.v3.profile.${id}`;

// v4 keeps its own keys and never reads the v3 ones. The product owner chose to start
// clean (2026-09-18), so there is no migration: an install with no v4 state creates v4
// state. The v3 keys stay on disk, untouched and unread — deleting them is his call, not
// this code's. See docs/scope-lock-v4-workspaces-2026-09-18.md.
export const DIRECTORY_KEY_V4 = "flowtracker.v4.directory";

// One replica per workspace: cursor, checkpoint and the encrypted outbox. Keyed by
// workspace so two houses never share a cursor.
export const replicaKeyV4 = (workspaceId: string): string => `flowtracker.v4.replica.${workspaceId}`;

// The workspace content key, SEALED to this device. Safe in localStorage precisely
// because it is sealed: opening it needs the agreement private key, which lives
// non-extractable in IndexedDB and never leaves it.
export const workspaceKeysKeyV4 = (workspaceId: string): string => `flowtracker.v4.keys.${workspaceId}`;

// Prior-schema keys — READ ONLY, for the best-effort importer (migrate.ts).
export const V1_KEYS = {
  transactions: "flow-catcher.transactions",
  categories: "flow-catcher.categories.v1",
  motion: "flow-catcher.motion",
  density: "flow-catcher.density"
} as const;
export const V2_KEYS = {
  registry: "flowtracker.v2.registry",
  profilePrefix: "flowtracker.v2.profile."
} as const;

// ---- seeds (semantic keys + emoji; PE presets) ---------------------------------

export const defaultPreferences = (now: number): Preferences => ({
  motion: true,
  compact: false,
  startDayOfMonth: 1,
  updatedAt: now
});

/* Las categorías y los grupos de fábrica viven en `categorySeeds.ts`. */

export const seedIncomeSources = (now: number): IncomeSource[] => [
  { id: "src-salary", name: "Sueldo", colorRole: "income", iconKey: "income", emoji: "💼", updatedAt: now },
  { id: "src-freelance", name: "Freelance", colorRole: "income", iconKey: "income", emoji: "🧑‍💻", updatedAt: now }
];

// Seed instruments. These are STARTING POINTS the user renames, relinks or deletes —
// not a fixed catalogue. Which bank operates which wallet is a fact about the user's
// own setup (Yape → su cuenta BCP, Plin → su cuenta Interbank), so the app ships them
// unlinked and lets the user declare the relation instead of guessing it.
export const seedPaymentInstruments = (now: number): PaymentInstrument[] => [
  { id: "inst-transfer", name: "Transferencia", kind: "transfer", legacyMedium: "transfer", colorRole: "other", iconKey: "bank", emoji: "🏦", updatedAt: now },
  { id: "inst-debit-card", name: "Tarjeta de débito", kind: "card", legacyMedium: "debit-card", colorRole: "transport", iconKey: "card", emoji: "💳", updatedAt: now },
  { id: "inst-yape", name: "Yape", kind: "wallet", legacyMedium: "yape", colorRole: "health", iconKey: "wallet", emoji: "📲", updatedAt: now },
  { id: "inst-plin", name: "Plin", kind: "transfer", legacyMedium: "plin", colorRole: "leisure", iconKey: "wallet", emoji: "📲", updatedAt: now },
  { id: "inst-cash", name: "Efectivo", kind: "cash", legacyMedium: "cash", colorRole: "food", iconKey: "cash", emoji: "💵", updatedAt: now },
  { id: "inst-other", name: "Otro", kind: "other", legacyMedium: "other", colorRole: "other", iconKey: "other", emoji: "📦", updatedAt: now }
];

// Only real money stores are accounts. Yape/Plin are payment MEDIA (they hold no
// balance of their own — the money is in the funding bank account), so they live in
// MEDIUM_OPTIONS, never here.
/* La cuenta sembrada NO inventa un banco ni un nombre que alguien vaya a
   usar de verdad. Se llamaba «Cuenta sueldo» en «BCP», y a Gonzalo le pasó
   lo predecible: creó su cuenta real con ese mismo nombre, quedaron dos
   iguales en el selector y su sueldo terminó registrado en la sembrada. Un
   nombre que se lee como marcador de posición no compite con el suyo. */
export const seedAccounts = (now: number, today: string): Account[] => [
  { id: "acc-bank", name: "Mi cuenta", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: today, colorRole: "income", iconKey: "bank", emoji: "🏦", updatedAt: now },
  { id: "acc-cash", name: "Efectivo", kind: "cash", liquidity: "efectivo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: today, colorRole: "other", iconKey: "cash", emoji: "💵", updatedAt: now }
];

// A complete, empty-but-usable document (fresh start; no prior data).
// A house is not a person with roommates, and it must not be furnished like one.
// It earns no salary, so it has no income sources: what arrives is a contribution from a
// member, which is a transfer and never income (recording one as income silently zeroes
// everybody's share — see `houseIncomeNotice`). It pays with nothing personal either:
// under ADR-0009 a member's Yape, Plin or card lives in THEIR book and the house never
// names it, so seeding those instruments here would invite exactly the entry the model
// forbids. What it does need is somewhere to put the things a house spends on.
export const seedHouseholdDocument = (profileId: string, now: number, today: string): ProfileDocument => ({
  ...seedDocument(profileId, now, today),
  accounts: [],
  incomeSources: [],
  paymentInstruments: [],
  categories: seedHouseholdCategories(now),
  // Declarados, no heredados: el spread traía los tres macrogrupos personales y
  // dos de ellos —Estilo de vida, Finanzas— se quedaban vacíos para siempre.
  categoryGroups: seedHouseholdCategoryGroups(now)
});

export const seedDocument = (profileId: string, now: number, today: string): ProfileDocument => ({
  profileId,
  movements: [],
  accounts: seedAccounts(now, today),
  creditCards: [],
  loans: [],
  paymentInstruments: seedPaymentInstruments(now),
  savingsGoals: [],
  savingsAllocations: [],
  incomeSources: seedIncomeSources(now),
  categories: seedCategories(now),
  categoryGroups: seedCategoryGroups(now),
  recurringRules: [],
  householdPlan: [],
  householdAgreements: [],
  categoryRules: [],
  assets: [],
  movementComments: [],
  refundNotices: [],
  juntas: [],
  preferences: defaultPreferences(now),
  meta: { updatedAt: now, schemaVersion: SCHEMA_VERSION }
});

// A deliberately rich, fictional scenario for product review. It is kept separate
// from the empty seed so a person can always start with a clean local ledger.
export const demoDocument = (profileId: string, now: number, today: string): ProfileDocument => {
  const date = (daysFromToday: number) => addDays(today, daysFromToday);
  const month = (monthsFromToday: number) => addMonths(today, monthsFromToday);
  const currentDay = Number(today.slice(8, 10));
  const currentMonthDate = (day: number) => `${today.slice(0, 7)}-${String(Math.min(day, currentDay)).padStart(2, "0")}`;
  const pen = (value: number) => toMinor(value, "PEN");
  const usd = (value: number) => toMinor(value, "USD");
  const stamp = (iso: string) => Date.parse(`${iso}T12:00:00`) || now;
  const record = <T extends object>(iso: string, value: T): T & { updatedAt: number } => ({ ...value, updatedAt: stamp(iso) });
  const movement = (iso: string, value: MovementDraft): Movement => ({
    ...value,
    createdAt: stamp(iso),
    updatedAt: stamp(iso)
  });

  const accounts: Account[] = [
    record(date(-150), { id: "acc-bank", name: "Cuenta sueldo", bankName: "BCP", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: pen(4_850), openingAsOf: date(-150), colorRole: "income", iconKey: "bank", emoji: "🏦" }),
    record(date(-150), { id: "acc-interbank", name: "Ahorros Meta", bankName: "Interbank", kind: "bank", liquidity: "ahorro", currency: "PEN", openingBalanceMinor: pen(3_400), openingAsOf: date(-150), colorRole: "savings", iconKey: "bank", emoji: "🌿" }),
    record(date(-150), { id: "acc-wallet", name: "Saldo digital", bankName: "Yape", kind: "wallet", liquidity: "wallet", currency: "PEN", openingBalanceMinor: pen(180), openingAsOf: date(-150), colorRole: "services", iconKey: "wallet", emoji: "📱" }),
    record(date(-150), { id: "acc-cash", name: "Efectivo", kind: "cash", liquidity: "efectivo", currency: "PEN", openingBalanceMinor: pen(220), openingAsOf: date(-150), colorRole: "other", iconKey: "cash", emoji: "💵" }),
    record(date(-150), { id: "acc-usd", name: "Ahorros dólares", bankName: "BCP", kind: "bank", liquidity: "ahorro", currency: "USD", openingBalanceMinor: usd(980), openingAsOf: date(-150), colorRole: "income", iconKey: "bank", emoji: "💲" })
  ];

  const creditCards: CreditCard[] = [
    record(date(-150), { id: "card-visa", name: "Visa Signature", issuerName: "BCP", currency: "PEN", creditLimitMinor: pen(12_000), closingDay: 15, dueDay: 5, openingDebtMinor: pen(640), openingAsOf: date(-150), colorRole: "debt", iconKey: "card", emoji: "💳" }),
    record(date(-150), { id: "card-amex", name: "American Express", issuerName: "Interbank", currency: "PEN", creditLimitMinor: pen(8_000), closingDay: 22, dueDay: 12, openingDebtMinor: 0, openingAsOf: date(-150), colorRole: "leisure", iconKey: "card", emoji: "🪪" })
  ];

  // The demo declares the relation explicitly: Yape moves money from the BCP account,
  // Plin from the same one. Nothing about this is hardcoded in the app — it is data.
  const paymentInstruments: PaymentInstrument[] = [
    record(date(-150), { id: "inst-transfer", name: "Transferencia", kind: "transfer", accountId: "acc-bank", issuerName: "BCP", legacyMedium: "transfer", colorRole: "other", iconKey: "bank", emoji: "🏦" }),
    record(date(-150), { id: "inst-debit-card", name: "Tarjeta de débito", kind: "card", accountId: "acc-bank", issuerName: "BCP", legacyMedium: "debit-card", colorRole: "transport", iconKey: "card", emoji: "💳" }),
    record(date(-150), { id: "inst-yape", name: "Yape", kind: "wallet", accountId: "acc-wallet", issuerName: "BCP", legacyMedium: "yape", colorRole: "health", iconKey: "wallet", emoji: "📲" }),
    record(date(-150), { id: "inst-plin", name: "Plin", kind: "transfer", accountId: "acc-bank", issuerName: "Interbank", legacyMedium: "plin", colorRole: "leisure", iconKey: "wallet", emoji: "📲" }),
    record(date(-150), { id: "inst-cash", name: "Efectivo", kind: "cash", accountId: "acc-cash", legacyMedium: "cash", colorRole: "food", iconKey: "cash", emoji: "💵" }),
    record(date(-150), { id: "inst-other", name: "Otro", kind: "other", legacyMedium: "other", colorRole: "other", iconKey: "other", emoji: "📦" })
  ];

  const loans: Loan[] = [
    record(date(-150), { id: "loan-auto", name: "Préstamo vehicular", lenderName: "BCP", currency: "PEN", openingBalanceMinor: pen(18_000), openingAsOf: date(-150), annualRatePercent: 14.5, installmentMinor: pen(720), dueDay: 10, termMonths: 36, colorRole: "transport", iconKey: "transport", emoji: "🚗" })
  ];

  const categoryGroups: CategoryGroup[] = [
    record(date(-150), { id: "g-essentials", name: "Esenciales", colorRole: "housing", emoji: "🏠", budgetMinor: pen(3_500), sortOrder: 0 }),
    record(date(-150), { id: "g-lifestyle", name: "Estilo de vida", colorRole: "leisure", emoji: "✨", budgetMinor: pen(1_250), sortOrder: 1 }),
    record(date(-150), { id: "g-finance", name: "Finanzas", colorRole: "savings", emoji: "📊", budgetMinor: pen(900), sortOrder: 2 }),
    record(date(-150), { id: "g-work", name: "Trabajo", colorRole: "education", emoji: "💼", budgetMinor: pen(650), sortOrder: 3 }),
    record(date(-150), { id: "g-other", name: "Otros", colorRole: "other", emoji: "📦", budgetMinor: pen(200), sortOrder: 4 })
  ];

  const categories: Category[] = [
    record(date(-150), { id: "housing", name: "Vivienda", groupId: "g-essentials", colorRole: "housing", iconKey: "housing", emoji: "🏠", budgetMinor: pen(1_950), sortOrder: 0 }),
    record(date(-150), { id: "food", name: "Alimentación", groupId: "g-essentials", colorRole: "food", iconKey: "food", emoji: "🍽️", budgetMinor: pen(900), sortOrder: 1 }),
    record(date(-150), { id: "utilities", name: "Recibos", groupId: "g-essentials", colorRole: "services", iconKey: "services", emoji: "🧾", budgetMinor: pen(410), sortOrder: 2 }),
    record(date(-150), { id: "transport", name: "Transporte", groupId: "g-essentials", colorRole: "transport", iconKey: "transport", emoji: "🚌", budgetMinor: pen(480), sortOrder: 3 }),
    record(date(-150), { id: "health", name: "Salud", groupId: "g-essentials", colorRole: "health", iconKey: "health", emoji: "❤️", budgetMinor: pen(300), sortOrder: 4 }),
    record(date(-150), { id: "leisure", name: "Tiempo libre", groupId: "g-lifestyle", colorRole: "leisure", iconKey: "leisure", emoji: "🎉", budgetMinor: pen(520), sortOrder: 5 }),
    record(date(-150), { id: "education", name: "Educación", groupId: "g-work", colorRole: "education", iconKey: "education", emoji: "📚", budgetMinor: pen(380), sortOrder: 6 }),
    record(date(-150), { id: "work", name: "Herramientas de trabajo", groupId: "g-work", colorRole: "services", iconKey: "other", emoji: "🧑‍💻", budgetMinor: pen(270), sortOrder: 7 }),
    record(date(-150), { id: "gifts", name: "Regalos", groupId: "g-lifestyle", colorRole: "other", iconKey: "other", emoji: "🎁", budgetMinor: pen(160), sortOrder: 8 }),
    record(date(-150), { id: "other", name: "Imprevistos", groupId: "g-other", colorRole: "other", iconKey: "other", emoji: "⚡", budgetMinor: pen(240), sortOrder: 9 })
  ];

  const incomeSources: IncomeSource[] = [
    record(date(-150), { id: "src-salary", name: "Sueldo", colorRole: "income", iconKey: "income", emoji: "💼" }),
    record(date(-150), { id: "src-freelance", name: "Consultoría freelance", colorRole: "education", iconKey: "income", emoji: "🧑‍💻" }),
    record(date(-150), { id: "src-bonus", name: "Bono anual", colorRole: "savings", iconKey: "income", emoji: "✨" }),
    record(date(-150), { id: "src-rent", name: "Alquiler recibido", colorRole: "housing", iconKey: "income", emoji: "🔑" })
  ];

  const savingsGoals: SavingsGoal[] = [
    record(date(-150), { id: "goal-emergency", name: "Fondo de emergencia", currency: "PEN", targetAmountMinor: 0, targetMode: "monthsOfExpenses", monthsOfExpenses: 4, targetDate: date(365), funding: "earmark", backingAccountId: "acc-interbank", colorRole: "savings", iconKey: "goal", emoji: "🛟" }),
    record(date(-150), { id: "goal-trip", name: "Viaje a Cusco", currency: "PEN", targetAmountMinor: pen(6_500), targetMode: "fixed", targetDate: date(210), funding: "backed", backingAccountId: "acc-interbank", shared: true, ownerProfileId: profileId, participantProfileIds: [profileId], colorRole: "leisure", iconKey: "goal", emoji: "🏔️" }),
    record(date(-150), { id: "goal-laptop", name: "Renovar laptop", currency: "PEN", targetAmountMinor: pen(5_800), targetMode: "fixed", targetDate: date(150), funding: "earmark", backingAccountId: "acc-bank", colorRole: "education", iconKey: "goal", emoji: "💻" })
  ];

  const recurringRules: RecurringRule[] = [
    record(date(-150), { id: "rule-salary", label: "Sueldo mensual", type: "income", amountMinor: pen(6_800), cadence: "monthly", dueDay: 28, sourceId: "src-salary", accountId: "acc-bank", startDate: date(-150) }),
    record(date(-150), { id: "rule-rent", label: "Alquiler departamento", type: "expense", amountMinor: pen(1_650), cadence: "monthly", dueDay: 3, categoryId: "housing", paymentMethod: "debit", accountId: "acc-bank", behavior: "fixed", startDate: date(-150) }),
    record(date(-150), { id: "rule-internet", label: "Internet hogar", type: "expense", amountMinor: pen(99.9), cadence: "monthly", dueDay: 9, categoryId: "utilities", paymentMethod: "debit", accountId: "acc-bank", behavior: "fixed", startDate: date(-150) }),
    record(date(-150), { id: "rule-gym", label: "Membresía gimnasio", type: "expense", amountMinor: pen(149), cadence: "monthly", dueDay: 12, categoryId: "health", paymentMethod: "credit", cardId: "card-visa", behavior: "fixed", startDate: date(-150) }),
    record(date(-150), { id: "rule-streaming", label: "Streaming", type: "expense", amountMinor: pen(47.9), cadence: "monthly", dueDay: 18, categoryId: "leisure", paymentMethod: "credit", cardId: "card-amex", behavior: "fixed", startDate: date(-150) }),
    record(date(-150), { id: "rule-course", label: "Diplomado UX", type: "expense", amountMinor: pen(420), cadence: "monthly", dueDay: 25, categoryId: "education", paymentMethod: "debit", accountId: "acc-bank", behavior: "fixed", startDate: date(-90), endDate: date(120) })
  ];

  const movements: Movement[] = [
    movement(date(-135), { kind: "income", id: "mov-salary-5", amountMinor: pen(6_800), date: date(-135), time: "09:02", note: "Planilla mensual", accountId: "acc-bank", sourceId: "src-salary", categoryId: "other", paymentMedium: "transfer", incomeKind: "sueldo" }),
    movement(date(-108), { kind: "income", id: "mov-salary-4", amountMinor: pen(6_800), date: date(-108), time: "09:01", note: "Planilla mensual", accountId: "acc-bank", sourceId: "src-salary", paymentMedium: "transfer", incomeKind: "sueldo" }),
    movement(date(-80), { kind: "income", id: "mov-freelance", amountMinor: pen(2_760), date: date(-80), time: "16:45", note: "Proyecto de investigación", accountId: "acc-bank", sourceId: "src-freelance", paymentMedium: "yape", incomeKind: "otro", grossAmountMinor: pen(3_000), withholdingMinor: pen(240) }),
    movement(date(-52), { kind: "income", id: "mov-bonus", amountMinor: pen(1_200), date: date(-52), time: "10:20", note: "Bono por desempeño", accountId: "acc-bank", sourceId: "src-bonus", paymentMedium: "transfer", incomeKind: "bono", extraordinary: true }),
    movement(currentMonthDate(1), { kind: "income", id: "mov-salary-current", amountMinor: pen(6_800), date: currentMonthDate(1), time: "09:00", note: "Planilla mensual", accountId: "acc-bank", sourceId: "src-salary", paymentMedium: "transfer", incomeKind: "sueldo" }),
    movement(currentMonthDate(2), { kind: "income", id: "mov-rent", amountMinor: pen(900), date: currentMonthDate(2), time: "12:15", note: "Alquiler de cochera", accountId: "acc-bank", sourceId: "src-rent", paymentMedium: "transfer", incomeKind: "otro" }),
    movement(date(-120), { kind: "expense", id: "mov-rent-4", amountMinor: pen(1_650), date: date(-120), time: "08:40", note: "Alquiler departamento", paymentMethod: "debit", accountId: "acc-bank", paymentMedium: "transfer", categoryId: "housing", behavior: "fixed", recurringRuleId: "rule-rent" }),
    movement(date(-92), { kind: "expense", id: "mov-rent-3", amountMinor: pen(1_650), date: date(-92), time: "08:35", note: "Alquiler departamento", paymentMethod: "debit", accountId: "acc-bank", paymentMedium: "transfer", categoryId: "housing", behavior: "fixed", recurringRuleId: "rule-rent" }),
    movement(date(-64), { kind: "expense", id: "mov-rent-2", amountMinor: pen(1_650), date: date(-64), time: "08:50", note: "Alquiler departamento", paymentMethod: "debit", accountId: "acc-bank", paymentMedium: "transfer", categoryId: "housing", behavior: "fixed", recurringRuleId: "rule-rent" }),
    movement(date(-36), { kind: "expense", id: "mov-rent-current", amountMinor: pen(1_650), date: date(-36), time: "08:31", note: "Alquiler departamento", paymentMethod: "debit", accountId: "acc-bank", paymentMedium: "transfer", categoryId: "housing", behavior: "fixed", recurringRuleId: "rule-rent" }),
    movement(date(-17), { kind: "expense", id: "mov-market", amountMinor: pen(284.6), date: date(-17), time: "19:08", note: "Mercado semanal", paidBy: profileId, split: { mode: "even" }, paymentMethod: "debit", accountId: "acc-bank", paymentMedium: "debit-card", categoryId: "food", behavior: "flexible", splits: [{ categoryId: "food", amountMinor: pen(235.6) }, { categoryId: "utilities", amountMinor: pen(49) }] }),
    movement(date(-15), { kind: "expense", id: "mov-yape", amountMinor: pen(18), date: date(-15), time: "07:54", note: "Café camino al trabajo", paymentMethod: "debit", accountId: "acc-bank", paymentMedium: "yape", categoryId: "food", behavior: "flexible" }),
    movement(date(-14), { kind: "expense", id: "mov-gym", amountMinor: pen(149), date: date(-14), time: "06:30", note: "Membresía mensual", paymentMethod: "credit", cardId: "card-visa", categoryId: "health", behavior: "fixed", recurringRuleId: "rule-gym" }),
    movement(date(-12), { kind: "expense", id: "mov-laptop", amountMinor: pen(1_350), date: date(-12), time: "18:42", note: "Monitor para home office", paymentMethod: "credit", cardId: "card-visa", categoryId: "work", behavior: "flexible", installments: { count: 6, startMonth: month(-1).slice(0, 7), interestMinor: pen(110) } }),
    movement(date(-10), { kind: "expense", id: "mov-taxi", amountMinor: pen(32.5), date: date(-10), time: "22:10", note: "Taxi de regreso", paymentMethod: "debit", accountId: "acc-bank", paymentMedium: "plin", categoryId: "transport", behavior: "flexible", reimbursable: true }),
    movement(date(-9), { kind: "expense", id: "mov-course", amountMinor: pen(420), date: date(-9), time: "14:05", note: "Cuota del diplomado", paymentMethod: "debit", accountId: "acc-bank", paymentMedium: "transfer", categoryId: "education", behavior: "fixed", recurringRuleId: "rule-course" }),
    movement(date(-8), { kind: "expense", id: "mov-streaming", amountMinor: pen(47.9), date: date(-8), time: "01:10", note: "Streaming mensual", paymentMethod: "credit", cardId: "card-amex", categoryId: "leisure", behavior: "fixed", recurringRuleId: "rule-streaming" }),
    movement(date(-7), { kind: "expense", id: "mov-gift", amountMinor: pen(85), date: date(-7), time: "13:15", note: "Regalo de cumpleaños", paymentMethod: "debit", accountId: "acc-cash", paymentMedium: "cash", categoryId: "gifts", behavior: "flexible" }),
    movement(date(-6), { kind: "expense", id: "mov-refund", amountMinor: pen(35), date: date(-6), time: "15:20", note: "Devolución de delivery", paymentMethod: "debit", accountId: "acc-bank", paymentMedium: "other", categoryId: "food", behavior: "flexible", refundOf: "mov-market" }),
    movement(date(-20), { kind: "transfer", id: "mov-wallet-topup", amountMinor: pen(150), date: date(-20), time: "11:00", note: "Recarga de saldo digital", from: { kind: "account", id: "acc-bank" }, to: { kind: "account", id: "acc-wallet" } }),
    movement(date(-16), { kind: "transfer", id: "mov-usd", amountMinor: pen(740), amountToMinor: usd(200), date: date(-16), time: "10:35", note: "Compra de dólares", from: { kind: "account", id: "acc-bank" }, to: { kind: "account", id: "acc-usd" } }),
    movement(date(-11), { kind: "transfer", id: "mov-card-payment", amountMinor: pen(600), date: date(-11), time: "11:25", note: "Adelanto de tarjeta", from: { kind: "account", id: "acc-bank" }, to: { kind: "card", id: "card-visa" } }),
    movement(date(-5), { kind: "transfer", id: "mov-trip-fund", amountMinor: pen(900), date: date(-5), time: "17:30", note: "Aporte al viaje", from: { kind: "account", id: "acc-interbank" }, to: { kind: "savings", id: "goal-trip" }, goalId: "goal-trip" })
  ];

  const savingsAllocations: SavingsAllocation[] = [
    record(date(-13), { id: "alloc-emergency", goalId: "goal-emergency", amountMinor: pen(1_800), date: date(-13) }),
    record(date(-4), { id: "alloc-laptop", goalId: "goal-laptop", amountMinor: pen(1_200), date: date(-4) })
  ];

  return {
    profileId,
    movements,
    accounts,
    creditCards,
    loans,
    paymentInstruments,
    savingsGoals,
    savingsAllocations,
    incomeSources,
    categories,
    categoryGroups,
    recurringRules,
    householdPlan: [],
    householdAgreements: [],
    categoryRules: [],
    assets: [],
    movementComments: [],
    refundNotices: [],
    juntas: [],
    preferences: {
      ...defaultPreferences(now),
      startDayOfMonth: 1,
      monthlyExpenseBudgetMinor: pen(6_500),
      combinedCurrencyView: true,
      manualFxRate: { base: "PEN", rates: { USD: 3.7 }, asOf: date(-1) }
    },
    meta: { updatedAt: now, schemaVersion: SCHEMA_VERSION }
  };
};

/** Etiquetas desde lo que alguien escribe: separadas por comas o «#»,
 *  minúsculas, sin espacios de sobra, sin repetir, hasta 8 de 24 letras. */
export const normalizeTags = (raw: string | readonly string[] | undefined): string[] => {
  const parts = typeof raw === "string" ? raw.split(/[,#]/) : [...(raw ?? [])];
  const out: string[] = [];
  for (const part of parts) {
    const tag = recortar(part.toLocaleLowerCase("es-PE").replace(/\s+/g, " ").trim(), 24);
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length === 8) break;
  }
  return out;
};
