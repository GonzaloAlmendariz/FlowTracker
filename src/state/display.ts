// View-model layer (Phase B): maps the v3 store document to the simple display
// shapes the existing screens render, so the UI runs on the new unified ledger
// without every screen re-learning the model. Transfers are excluded from these
// income/expense views (Phase C surfaces them in Crédito/Cuentas/Ahorros). Amounts
// are shown in major units (display only); the store keeps integer-minor truth.

import { memoLibro } from "../data/memo";
import { HOUSE_SPEND_CATEGORY_ID } from "../data/houseSpending";
import { categoryColor, colorVar, iconComponentFor, subcategoryColor } from "../visual-kit/categoryVisual";
import type { Cadence, Category, CategoryGroup, CategorySplit, CreditCard, IncomeKind, IncomeSource, Installments, LedgerRef, Movement, PaymentMedium, Profile, ProfileDocument, Registry, Split, TransferMovement } from "../data/model";
import { monthLabelShort } from "../data/format";
import { normalizeTags } from "../data/model";
import { houseOf } from "../data/ownership";
import { cardCloseOf, cardCurrencies, dailyTrend, instrumentOf, isDebtMove, ledgerCurrency, movementCurrency, totals as totalsSelector } from "../data/selectors";
import { addMonths, datesInRange, financialMonthKeyOf, financialMonthToDate, todayISO } from "../data/dates";
import { errorDeMonto, formatMoney, parseMoneyToMinor, toMajor, type Minor, NO_FIGURE } from "../data/money";
import type { MovementInput } from "../data/validate";

const CUR = "PEN";

export type IconComponent = ReturnType<typeof iconComponentFor>;

// Payment media (the instrument used), independent of the funding account.
// Payment media are the rails that move money OUT of an account (Yape/Plin/transfer/
// debit card). Cash is not a medium — paying cash uses the Efectivo account directly.
export const MEDIUM_OPTIONS: { value: PaymentMedium; label: string; emoji: string }[] = [
  { value: "transfer", label: "Transferencia", emoji: "🏦" },
  { value: "debit-card", label: "Tarjeta de débito", emoji: "💳" },
  { value: "yape", label: "Yape", emoji: "📲" },
  { value: "plin", label: "Plin", emoji: "📲" },
  { value: "other", label: "Otro", emoji: "•" }
];
const MEDIUM_LABEL = new Map(MEDIUM_OPTIONS.map((o) => [o.value, o.label]));
/* Un medio que no reconocemos NO se imprime.
 *
 * Devolvía la clave tal cual, así que un documento con un valor fuera del
 * enum —uno viejo, un respaldo editado a mano, un sync de otra versión—
 * enseñaba «debit» en la lista de gastos, en inglés y en jerga del modelo.
 * Se vio en el libro de la casa del gate, cuyos movimientos traen
 * `paymentMedium: "debit"`, que el esquema ni siquiera admite. Si no
 * sabemos cómo se llama, la fila se calla: la cuenta ya está al lado. */
export const mediumLabel = (m?: PaymentMedium): string | undefined => {
  if (!m) return undefined;
  if (m === "cash") return "Efectivo";
  return MEDIUM_LABEL.get(m);
};

// Income kinds. grati/CTS/utilidades/bono are extraordinary (1–2×/year), so they
// should be flagged apart from the regular monthly salary.
export const INCOME_KIND_OPTIONS: { value: IncomeKind; label: string; extraordinary: boolean }[] = [
  { value: "sueldo", label: "Sueldo", extraordinary: false },
  { value: "grati", label: "Gratificación", extraordinary: true },
  { value: "cts", label: "CTS", extraordinary: true },
  { value: "utilidades", label: "Utilidades", extraordinary: true },
  { value: "bono", label: "Bono", extraordinary: true },
  { value: "otro", label: "Otro", extraordinary: false }
];
export const isExtraordinaryKind = (k?: IncomeKind): boolean => INCOME_KIND_OPTIONS.find((o) => o.value === k)?.extraordinary ?? false;

// Label for a spending-by-medium key (from selectors.spendingByMedium).
export const mediumKeyLabel = (key: string, resolvedLabel?: string): string => {
  if (key === "credit") return "Crédito (tarjeta)";
  if (key === "debit") return "Débito (cuenta)";
  // A configured instrument brings its own name (including one the user invented).
  if (resolvedLabel) return resolvedLabel;
  if (key === "cash") return "Efectivo";
  // Igual que arriba: una clave desconocida no se enseña como si fuera su nombre.
  return mediumLabel(key as PaymentMedium) ?? "Otro medio";
};

export interface DisplayCategory {
  id: string;
  name: string;
  groupId?: string;
  color: string;
  icon: IconComponent;
  emoji?: string;
  budget?: number; // major units
  isIncome: boolean; // true for income sources (shown when registering income)
}

export interface DisplayCategoryGroup {
  id: string;
  name: string;
  color: string;
  emoji?: string;
}

export interface DisplayTx {
  id: string;
  description: string;
  amount: number; // major, positive
  currency: string;
  /** `household` is money this person put up for a house, paid with debit, a wallet
   *  or cash. It is a leg that must be SEEN — he asked for it — and must not be added
   *  to his spending: it is not his consumption, it is what left towards the house,
   *  and `personalMargin` counts it separately.
   *
   *  A third value rather than a flag on `expense`, on purpose: every existing
   *  `type === "expense"` filter — including the two that total his month — excludes
   *  it by itself, with nobody having to remember. */
  type: "income" | "expense" | "household" | "transfer";
  /** Sólo en `transfer`, que únicamente pide Movimientos › Todos
   *  (`displayTransactions(doc, { transfers: true })`): adónde fue el dinero y,
   *  si es entre dos cuentas tuyas, lo que hace falta para corregirla. */
  transferTo?: string;
  transferEdit?: { fromId: string; toId: string; amountToMinor?: Minor; currencyTo: string };
  /** Un pago con intereses o comisiones registrados en el mismo acto: se eliminan juntos. */
  withCharge?: boolean;
  behavior?: "fixed" | "flexible";
  categoryId: string; // expense category id, or income source id
  /** Su nombre aunque esté archivada: las listas sólo conocen las vigentes (U2). */
  categoryName?: string;
  date: string;
  note?: string;
  time?: string;
  paymentMethod?: "debit" | "credit";
  accountId?: string;
  cardId?: string;
  medium?: PaymentMedium;
  paymentLabel?: string; // funding account (debit) / card (credit) / income destination
  /** En el libro de la casa: quién puso la plata. La lista le pone nombre. */
  paidBy?: string;
  mediumLabel?: string; // the instrument, when set (Yape, Plin, Transferencia…)
  incomeKind?: IncomeKind;
  extraordinary?: boolean;
  refund?: boolean;
  refundOf?: string;
  /** En un reembolso: cómo se llama el gasto que devuelve. */
  refundOfLabel?: string;
  /** En un reembolso: quién devolvió el dinero. */
  refundBy?: string;
  refundNoticeId?: string;
  /** En un gasto: cuánto se ha devuelto de él. */
  refundedMinor?: Minor;
  recurringRuleId?: string;
  recurringCadence?: Cadence;
  reimbursable?: boolean;
  owedBy?: string;
  /** A medias: la parte de la otra persona. */
  owedMinor?: Minor;
  /** Una línea de banco dividida entre varias categorías: los selectores de
   *  análisis la reparten, así que la fila tiene que decir en cuánto. */
  splits?: Array<{ categoryId: string; amountMinor: Minor }>;
  instrumentId?: string;
  instrumentLabel?: string;
  /** The kind of house expense this leg paid for, as the house calls it. */
  householdLabel?: string;
  /** El emoji de la categoría de la casa. La fila no resuelve ninguna categoría
   *  propia a propósito, así que sin esto salía un disco gris vacío. */
  householdEmoji?: string;
  /** Pierna de un gasto de la casa que adelantó esta persona: se edita entera en su ventana (`editHouseholdAdvance`). */
  houseAdvance?: boolean;
  installmentCount?: number;
  tags?: string[];
  /** Major units, for the edit form. Absent on cuotas sin intereses. */
  installmentInterestAmount?: number;
}

export interface TrendPoint {
  month: string; // short label
  detail?: string; // unabridged period label for exact tables and prose
  income: number;
  expense: number;
}

export type TrendHorizon = "month" | "semester" | "year";

export interface TrendWindow {
  points: TrendPoint[];
  startDate: string;
  endDate: string;
  grain: "day" | "month";
}

/** Lo que otra persona aún debe de este gasto; devuelto entero, ya no se cobra. */
export const estaPorCobrar = (tx: Pick<DisplayTx, "reimbursable" | "owedMinor" | "refundedMinor" | "amount">): boolean =>
  Boolean(tx.reimbursable) && (tx.refundedMinor ?? 0) < (tx.owedMinor ?? Math.round(tx.amount * 100));

const liveVisible = <T extends { deletedAt?: number; archived?: boolean }>(r: T): boolean => r.deletedAt == null && !r.archived;

const toDisplayCategory = (c: Category, groups: readonly CategoryGroup[]): DisplayCategory => ({
  id: c.id,
  name: c.name,
  groupId: c.groupId,
  color: subcategoryColor(c, groups),
  icon: iconComponentFor(c.iconKey),
  emoji: c.emoji,
  budget: c.budgetMinor != null ? toMajor(c.budgetMinor, CUR) : undefined,
  isIncome: false
});

const sourceToDisplayCategory = (s: IncomeSource): DisplayCategory => ({
  id: s.id,
  name: s.name,
  color: colorVar(s.colorRole ?? "income"),
  icon: iconComponentFor(s.iconKey ?? "income"),
  emoji: s.emoji,
  isIncome: true
});

const toDisplayCategoryGroup = (group: CategoryGroup): DisplayCategoryGroup => ({
  id: group.id,
  name: group.name,
  color: categoryColor(group),
  emoji: group.emoji
});

// Income sources first, then expense categories (both as DisplayCategory).
/* `editando`: las categorías (o la fuente) que ya usa el movimiento que se
   corrige. Entran aunque estén archivadas, marcadas, igual que su cuenta (U1).
   Sin ellas, corregir el monto de un ingreso con la fuente archivada lo pasaba
   en silencio a la primera fuente de la lista, y un gasto con la categoría
   archivada no se podía guardar sin cambiarla. */
export const displayCategories = (doc: ProfileDocument, editando: readonly string[] = []): DisplayCategory[] => {
  const entra = <T extends { id: string; deletedAt?: number; archived?: boolean }>(r: T) => liveVisible(r) || (r.deletedAt == null && editando.includes(r.id));
  const marcada = <T extends { archived?: boolean }>(r: T, vista: DisplayCategory): DisplayCategory => r.archived ? { ...vista, name: `${vista.name} (archivada)` } : vista;
  return [
    ...doc.incomeSources.filter(entra).map((s) => marcada(s, sourceToDisplayCategory(s))),
    ...doc.categories
      .filter(entra)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map((c) => marcada(c, toDisplayCategory(c, doc.categoryGroups)))
  ];
};

/** Las categorías que un movimiento ya usa: la suya y las de su reparto. */
export const categoriasQueUsa = (tx: Pick<DisplayTx, "categoryId" | "splits"> | null | undefined): string[] =>
  tx ? [tx.categoryId, ...(tx.splits ?? []).map((split) => split.categoryId)].filter(Boolean) : [];

/* La descripción que la persona escribió, o nada. Sin descripción, el gasto se
   llama como su categoría, pero ese nombre no es una nota: guardarlo como nota
   dejaba «Comida» escrito para siempre en un gasto que después pasaba a Taxi. */
export const notaPropia = (note: string | undefined, categoryName: string | undefined): string => {
  const propia = note?.trim() ?? "";
  return categoryName && propia.localeCompare(categoryName.trim(), "es", { sensitivity: "base" }) === 0 ? "" : propia;
};

/** Para LEER lo ya registrado: también las retiradas. Un gasto de una categoría
 *  archivada salía como «Otros» o «Categoría» en Análisis. */
/** Lo que pones para la casa es azul de vivienda, pero más hondo: con el mismo
 *  tono, «Vivienda» y «Para la casa» eran un solo tramo en la barra. */
export const HOUSE_SPEND_COLOR = "var(--cat-casa, var(--color-data-housing))";

export const displayCategoriesForReading = (doc: ProfileDocument): DisplayCategory[] => [
  ...doc.incomeSources.map(sourceToDisplayCategory),
  ...doc.categories.map((category) => category.id === HOUSE_SPEND_CATEGORY_ID ? { ...toDisplayCategory(category, doc.categoryGroups), color: HOUSE_SPEND_COLOR } : toDisplayCategory(category, doc.categoryGroups))
];

export const displayCategoryGroups = (doc: ProfileDocument): DisplayCategoryGroup[] => doc.categoryGroups
  .filter(liveVisible)
  .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
  .map(toDisplayCategoryGroup);

/* Del más nuevo al más viejo, también DENTRO del día. Sólo se miraba la fecha,
 * y el mismo día quedaba en el orden en que cada libro lo guardó: tras unir dos
 * aparatos, el café de la mañana salía encima de la cena. Manda la hora anotada;
 * sin ella, la de registro si se anotó ese mismo día; al final, lo registrado
 * último va primero. */
/** Su lugar en el orden. Va colgado del movimiento, que es inmutable: al guardar uno, los demás no se vuelven a leer. */
const ordenDe = new WeakMap<Movement, string>();
const ordenNuevo = (m: Movement): string => {
  if (m.time) return `${m.date}T${m.time}`;
  // Lima va siempre cinco horas detrás de UTC; con miles de filas, un formateador por fila pesa.
  const noted = Number.isFinite(m.createdAt) ? new Date(m.createdAt - 5 * 3_600_000).toISOString().slice(0, 16) : "";
  return noted.startsWith(m.date) ? noted : `${m.date}T`;
};
const newestFirst = (movements: readonly Movement[]): Movement[] => movements
  .filter((m) => m.deletedAt == null)
  .map((m) => {
    let key = ordenDe.get(m);
    if (key == null) { key = ordenNuevo(m); ordenDe.set(m, key); }
    return { m, key };
  })
  .sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : (b.m.createdAt || 0) - (a.m.createdAt || 0)))
  .map(({ m }) => m);

/** Cómo se llama un movimiento de dinero que no es gasto ni ingreso. */
const transferName = (m: TransferMovement, toName: string): string =>
  m.note?.trim() || (m.to.kind === "card" || m.to.kind === "loan" || m.to.kind === "junta" ? `Pago de ${toName}` : m.goalId ? "Ahorro" : "Transferencia");

export const displayTransactions = memoLibro((doc: ProfileDocument, { transfers = false }: { transfers?: boolean } = {}): DisplayTx[] => {
  const catName = new Map(doc.categories.map((c) => [c.id, c.name]));
  const srcName = new Map(doc.incomeSources.map((s) => [s.id, s.name]));
  const accName = new Map(doc.accounts.map((a) => [a.id, a.name]));
  const cardName = new Map(doc.creditCards.map((c) => [c.id, c.name]));
  const recurringRule = new Map(doc.recurringRules.filter((rule) => rule.deletedAt == null).map((rule) => [rule.id, rule]));
  const nameOf = (ref: LedgerRef): string => (ref.kind === "account" ? accName.get(ref.id) : ref.kind === "card" ? cardName.get(ref.id)
    : ref.kind === "loan" ? (doc.loans ?? []).find((loan) => loan.id === ref.id)?.name
    : ref.kind === "junta" ? doc.juntas?.find((junta) => junta.id === ref.id)?.name : doc.savingsGoals.find((goal) => goal.id === ref.id)?.name) ?? "Otra cuenta";
  const refundedOf = new Map<string, Minor>();
  for (const m of doc.movements) if (m.deletedAt == null && m.kind === "expense" && m.refundOf) refundedOf.set(m.refundOf, (refundedOf.get(m.refundOf) ?? 0) + m.amountMinor);
  const refundedName = new Map(refundedOf.size ? doc.movements.flatMap((m) => m.kind === "expense" && refundedOf.has(m.id) ? [[m.id, m.note?.trim() || catName.get(m.categoryId)] as const] : []) : []);
  /* Los gastos de la casa se devuelven con una transferencia que nombra su `linkId`. */
  const houseReturned = new Map<string, Minor>();
  for (const m of doc.movements) if (m.deletedAt == null && m.kind === "transfer" && m.returnOf) houseReturned.set(m.returnOf, (houseReturned.get(m.returnOf) ?? 0) + (m.amountToMinor ?? m.amountMinor));
  const houseExpense = new Map(houseReturned.size ? doc.movements.flatMap((m) => m.linkId && houseReturned.has(m.linkId) && m.kind !== "income" && m.forHousehold ? [[m.linkId, { name: m.note?.trim() || m.forHousehold.categoryLabel, label: m.forHousehold.categoryLabel, emoji: m.forHousehold.categoryEmoji }] as const] : []) : []);
  const charged = new Set(doc.movements.flatMap((m) => m.deletedAt == null && m.kind === "expense" && m.chargeOf ? [m.chargeOf] : []));
  const out: DisplayTx[] = [];
  for (const m of newestFirst(doc.movements)) {
    if (m.kind === "transfer") {
      // Only the legs that ARE a house expense somebody paid. An ordinary transfer
      // between his own accounts is plumbing and stays out of the list, as before.
      /* Y el ABONO a la casa: sale de tu cuenta hacia el libro compartido y se
         cuenta como gasto tuyo (2026-09-26), así que tiene que verse aquí. */
      const abono = !m.forHousehold && m.from.kind === "account" && m.from.profileId == null
        && m.to.profileId != null && m.to.profileId !== doc.profileId
        /* En el libro de la CASA la otra punta es una persona: devolverle lo que
           adelantó no es otro gasto. Salía como «Abono a la casa» y se sumaba
           encima del gasto que ya estaba en la lista. */
        && m.to.id !== m.to.profileId;
      /* Y lo que la casa te DEVOLVIÓ: entra a tu cuenta y baja lo que pusiste.
         No estaba en ninguna lista, así que Movimientos decía un gasto mayor
         que Análisis y la plata aparecía en la cuenta sin explicación. En el
         libro de la casa la otra punta es una persona (`id` = su perfil) y eso
         es un aporte: no entra aquí. */
      const devuelto = !m.forHousehold && m.to.kind === "account" && (m.to.profileId == null || m.to.profileId === doc.profileId)
        && m.from.profileId != null && m.from.profileId !== doc.profileId && m.from.id !== m.from.profileId;
      if (devuelto) {
        const movementCur = ledgerCurrency(doc, m.to) ?? CUR;
        const gasto = m.returnOf ? houseExpense.get(m.returnOf) : undefined;
        out.push({
          id: m.id, description: m.note ?? "La casa te devolvió", amount: toMajor(m.amountToMinor ?? m.amountMinor, movementCur), currency: movementCur,
          type: "household", refund: true, refundOfLabel: gasto?.name, refundBy: "La casa", categoryId: "", date: m.date, note: m.note, accountId: m.to.id,
          paymentLabel: accName.get(m.to.id), householdLabel: gasto?.label ?? "La casa", householdEmoji: gasto ? gasto.emoji : "🏦", tags: m.tags?.length ? m.tags : undefined
        });
        continue;
      }
      if (transfers && !m.forHousehold && !abono && m.from.profileId == null && m.to.profileId == null && !isDebtMove(m)) {
        const movementCur = ledgerCurrency(doc, m.from) ?? CUR;
        const toName = nameOf(m.to);
        const vivas = m.from.kind === "account" && m.to.kind === "account" && !m.goalId && !m.linkId;
        out.push({
          id: m.id, description: transferName(m, toName), amount: toMajor(m.amountMinor, movementCur), currency: movementCur,
          type: "transfer", categoryId: "", date: m.date, note: m.note, time: m.time, paymentLabel: nameOf(m.from), transferTo: toName, tags: m.tags?.length ? m.tags : undefined,
          transferEdit: vivas ? { fromId: m.from.id, toId: m.to.id, amountToMinor: m.amountToMinor, currencyTo: ledgerCurrency(doc, m.to) ?? CUR } : undefined,
          ...(charged.has(m.id) ? { withCharge: true } : {})
        });
        continue;
      }
      if (!m.forHousehold && !abono) continue;
      if (abono || !m.forHousehold) {
        const movementCur = ledgerCurrency(doc, m.from) ?? CUR;
        out.push({
          id: m.id, description: m.note ?? "Aporte a la casa", amount: toMajor(m.amountMinor, movementCur), currency: movementCur,
          type: "household", behavior: "fixed", categoryId: "", date: m.date, note: m.note, accountId: m.from.id,
          paymentLabel: accName.get(m.from.id), householdLabel: "Aporte", householdEmoji: "🏦", tags: m.tags?.length ? m.tags : undefined
        });
        continue;
      }
      const movementCur = ledgerCurrency(doc, m.from) ?? CUR;
      out.push({
        id: m.id,
        description: m.note ?? m.forHousehold.categoryLabel,
        amount: toMajor(m.amountMinor, movementCur),
        currency: movementCur,
        type: "household",
        categoryId: "",
        date: m.date,
        note: m.note,
        time: m.time,
        accountId: m.from.kind === "account" ? m.from.id : undefined,
        paymentLabel: m.from.kind === "account" ? accName.get(m.from.id) : undefined,
        householdLabel: m.forHousehold.categoryLabel,
        householdEmoji: m.forHousehold.categoryEmoji,
        refundedMinor: m.linkId ? houseReturned.get(m.linkId) : undefined,
        tags: m.tags?.length ? m.tags : undefined,
        houseAdvance: Boolean(m.linkId)
      });
      continue;
    }
    if (m.kind === "income") {
      const movementCur = movementCurrency(doc, m) ?? CUR;
      out.push({ id: m.id, description: m.note ?? srcName.get(m.sourceId) ?? "Ingreso", amount: toMajor(m.amountMinor, movementCur), currency: movementCur, type: "income", categoryId: m.sourceId, categoryName: srcName.get(m.sourceId), date: m.date, note: m.note, time: m.time, accountId: m.accountId, medium: m.paymentMedium, paymentLabel: accName.get(m.accountId), mediumLabel: instrumentOf(doc, m)?.name ?? mediumLabel(m.paymentMedium), instrumentId: instrumentOf(doc, m)?.id ?? m.instrumentId, instrumentLabel: instrumentOf(doc, m)?.name, incomeKind: m.incomeKind, extraordinary: m.extraordinary, tags: m.tags?.length ? m.tags : undefined });
    } else {
      const movementCur = movementCurrency(doc, m) ?? CUR;
      /* En la casa, lo que pagó alguien de su bolsillo sale de la caja —un
         ancla que siempre vale 0— y «Caja de la casa» no decía nada: se dice
         con QUÉ pagó (su Visa, su Plin) y la lista pone QUIÉN. */
      const paymentLabel = m.paidWith?.label ?? (m.paymentMethod === "credit" ? cardName.get(m.cardId ?? "") ?? "Tarjeta" : accName.get(m.accountId ?? "") ?? "Cuenta");
      const paymentMedium = m.paymentMethod === "debit" ? m.paymentMedium : undefined;
      out.push({ id: m.id, description: m.note ?? catName.get(m.categoryId) ?? "Gasto", amount: toMajor(m.amountMinor, movementCur), currency: movementCur, type: "expense", behavior: m.behavior, categoryId: m.categoryId, categoryName: catName.get(m.categoryId), date: m.date, note: m.note, time: m.time, paymentMethod: m.paymentMethod, accountId: m.accountId, cardId: m.cardId, medium: paymentMedium, paymentLabel, mediumLabel: instrumentOf(doc, m)?.name ?? mediumLabel(paymentMedium), instrumentId: instrumentOf(doc, m)?.id ?? m.instrumentId, instrumentLabel: instrumentOf(doc, m)?.name, refund: Boolean(m.refundOf), refundOf: m.refundOf, refundOfLabel: m.refundOf ? refundedName.get(m.refundOf) : undefined, refundBy: m.refundBy, refundNoticeId: m.refundNoticeId, refundedMinor: refundedOf.get(m.id) ?? (m.linkId ? houseReturned.get(m.linkId) : undefined), reimbursable: m.reimbursable, owedBy: m.owedBy, owedMinor: m.owedMinor, splits: m.splits?.length ? m.splits.map((x) => ({ categoryId: x.categoryId, amountMinor: x.amountMinor })) : undefined, recurringRuleId: m.recurringRuleId, recurringCadence: m.recurringRuleId ? recurringRule.get(m.recurringRuleId)?.cadence : undefined, installmentCount: m.installments?.count, installmentInterestAmount: m.installments?.interestMinor != null ? toMajor(m.installments.interestMinor, movementCur) : undefined,
        /* Un adelanto con TARJETA es un gasto de este libro, no una transferencia,
         * así que no lleva `type: "household"` — y sin esta etiqueta la fila
         * mostraba la categoría de respaldo «Para la casa» donde el dato dice
         * «Antonia». El tipo de gasto de la casa se pierde justo en la mitad de
         * los casos (medido el 2026-09-19): el punto 10 pedía verlo siempre. */
        householdLabel: m.forHousehold?.categoryLabel, householdEmoji: m.forHousehold?.categoryEmoji, tags: m.tags?.length ? m.tags : undefined, paidBy: m.paidBy,
        // En cuotas no: el plan vive en la tarjeta y se borra y se vuelve a registrar.
        houseAdvance: Boolean(m.advanceFor && m.linkId && !m.installments) || undefined });
    }
  }
  return out;
});

/* Lo que cada integrante deposita en la cuenta común, como entrada del libro de
 * la casa. Es una transferencia con la otra punta en el libro de alguien, así
 * que `displayTransactions` la deja fuera y Movimientos › Ingresos salía vacío
 * con S/ 1,700 depositados. Va aparte y no allí: los análisis de la casa ya
 * cuentan los aportes por su cuenta y sumarlos ahí los duplicaría. */
export const houseDepositTransactions = (doc: ProfileDocument, members: readonly { id: string; name: string }[]): DisplayTx[] => {
  const names = new Map(members.map((member) => [member.id, member.name]));
  const accounts = new Map(doc.accounts.map((account) => [account.id, account]));
  const out: DisplayTx[] = [];
  for (const m of newestFirst(doc.movements)) {
    if (m.kind !== "transfer" || m.to.kind !== "account" || !m.from.profileId || !names.has(m.from.profileId)) continue;
    const account = accounts.get(m.to.id);
    // Lo que cae en la caja es un adelanto: ya está en la lista como gasto.
    if (!account || account.liquidity === "caja") continue;
    out.push({ id: m.id, description: m.note?.trim() || `Depósito de ${names.get(m.from.profileId)}`, amount: toMajor(m.amountToMinor ?? m.amountMinor, account.currency), currency: account.currency,
      type: "income", categoryId: "", categoryName: "Aporte", householdEmoji: "🏦", date: m.date, note: m.note, accountId: account.id, paymentLabel: account.name, tags: m.tags?.length ? m.tags : undefined, paidBy: m.from.profileId });
  }
  return out;
};


// Selected-month anchored analytical window. Unlike the legacy trend selector,
// this preserves zero-value days/months so the chart does not visually compress
// time and every Mes / Semestre / Año summary describes the range on screen.
export const displayTrendWindow = (doc: ProfileDocument, anchorMonth: string, horizon: TrendHorizon, today = todayISO(), currency = CUR): TrendWindow => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const anchorPeriod = financialMonthToDate(anchorMonth, startDay, today);

  if (horizon === "month") {
    const cells = new Map(
      dailyTrend(doc, anchorMonth)
        .filter((point) => point.currency === currency)
        .map((point) => [point.date, point] as const)
    );
    const visibleDates = datesInRange(anchorPeriod.startDate, anchorPeriod.visibleEndDate);
    return {
      points: visibleDates.map((date, index) => {
        const point = cells.get(date);
        const day = Number(date.slice(8, 10));
        const datedLabel = `${day} ${monthLabelShort(date.slice(0, 7))}`;
        const showMonth = startDay !== 1 && (index === 0 || day === 1 || index === visibleDates.length - 1);
        return {
          month: startDay === 1 ? String(day) : showMonth ? datedLabel : String(day),
          detail: startDay === 1 ? undefined : datedLabel,
          income: toMajor(point?.incomeMinor ?? 0, currency),
          expense: toMajor(point?.expenseMinor ?? 0, currency)
        };
      }),
      startDate: anchorPeriod.startDate,
      endDate: anchorPeriod.visibleEndDate,
      grain: "day"
    };
  }

  const count = horizon === "semester" ? 6 : 12;
  const monthKeys = Array.from({ length: count }, (_, index) =>
    addMonths(`${anchorMonth}-01`, index - (count - 1)).slice(0, 7)
  );
  const firstPeriod = financialMonthToDate(monthKeys[0], startDay, today);
  return {
    points: monthKeys.map((key) => {
      const monthTotals = totalsSelector(doc, key);
      const short = monthLabelShort(key);
      return {
        month: horizon === "year" ? `${short} ${key.slice(2, 4)}` : short,
        income: toMajor(monthTotals.incomeMinor[currency] ?? 0, currency),
        expense: toMajor(monthTotals.expenseAccrualMinor[currency] ?? 0, currency)
      };
    }),
    startDate: firstPeriod.startDate,
    endDate: anchorPeriod.visibleEndDate,
    grain: "month"
  };
};

// ---- formatters (es-PE / PEN) --------------------------------------------------

/* Estos dos se usan con `.format(n)` directo en diecinueve sitios, sin pasar
   por `formatMoney`, y por eso seguían imprimiendo «S/ NaN» con un importe que
   no es un número. Se exponen envueltos: misma llamada en los diecinueve
   sitios, mismo guión que el resto cuando no hay cifra que afirmar. */
const guardado = (fmt: Intl.NumberFormat): { format: (value: number) => string } => ({
  format: (value: number) => (Number.isFinite(value) ? fmt.format(value) : NO_FIGURE)
});

export const currency = guardado(new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }));
export const compactCurrency = guardado(new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN", notation: "compact", maximumFractionDigits: 1 }));
/* Día sin cero: con `2-digit` es-PE escribe «05-nov.», con guion, mientras el
   calendario de Crédito y los titulares dicen «5 nov.». Una sola forma. */
export const dateLabel = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short" });

// ---- form → store input --------------------------------------------------------

export interface LedgerOption {
  id: string;
  name: string;
  emoji?: string;
  currency: string;
  /** Sólo aparece al editar un movimiento que ya la usaba (U1). */
  archived?: boolean;
}
// Instrument options come from the DOCUMENT, so a user-defined "Llave" appears in
// every picker without a code change.
export const instrumentOptions = (doc: ProfileDocument): { value: string; label: string; emoji?: string; accountId?: string }[] =>
  (doc.paymentInstruments ?? [])
    .filter((instrument) => instrument.deletedAt == null && !instrument.archived)
    /* La cuenta que el medio declara viaja CON la opción. Cuentas › Medios
       existe para que «Yape sale de mi cuenta BCP» sea un dato, y ese dato
       no llegaba al diálogo de registro: el medio se elegía aparte de la
       cuenta y el rótulo hasta decía que eran independientes. La pregunta
       de dominio se resuelve aquí; el diálogo sólo la usa. */
    .map((instrument) => ({ value: instrument.id, label: instrument.name, emoji: instrument.emoji, accountId: instrument.accountId }));

/* U1: al EDITAR, la cuenta o tarjeta del movimiento entra aunque esté
   archivada o retirada, marcada. Sin ella el diálogo no la encontraba, caía a
   la primera de la lista y guardar sin tocar nada movía el gasto de cuenta. */
export const accountOptions = (doc: ProfileDocument, editando: { accountId?: string; transferEdit?: { fromId: string; toId: string } } = {}): LedgerOption[] =>
  doc.accounts
    /* La caja de la casa es interna y siempre queda en cero: un gasto guardado
       ahí no salía de ninguna cuenta ni se le descontaba a nadie. */
    .filter((a) => (liveVisible(a) && a.liquidity !== "caja") || a.id === editando.accountId || a.id === editando.transferEdit?.fromId || a.id === editando.transferEdit?.toId)
    .map((a) => {
      const name = a.bankName ? `${a.name} · ${a.bankName}` : a.name;
      return liveVisible(a)
        ? { id: a.id, name, emoji: a.emoji, currency: a.currency }
        : { id: a.id, name: `${name} (archivada)`, emoji: a.emoji, currency: a.currency, archived: true };
    });
export const cardOptions = (doc: ProfileDocument, editando: { cardId?: string } = {}): LedgerOption[] =>
  doc.creditCards
    .filter((c) => liveVisible(c) || c.id === editando.cardId)
    .flatMap((c) => cardCurrencies(c).map((currency) => liveVisible(c)
      ? { id: c.id, name: c.name, emoji: c.emoji, currency }
      : { id: c.id, name: `${c.name} (retirada)`, emoji: c.emoji, currency, archived: true }));
export interface MovementForm {
  description: string;
  amount: string; // raw user string
  /** `household` is money this person put up for a house, paid with debit, a wallet
   *  or cash. It is a leg that must be SEEN — he asked for it — and must not be added
   *  to his spending: it is not his consumption, it is what left towards the house,
   *  and `personalMargin` counts it separately.
   *
   *  A third value rather than a flag on `expense`, on purpose: every existing
   *  `type === "expense"` filter — including the two that total his month — excludes
   *  it by itself, with nobody having to remember. */
  type: "income" | "expense" | "household";
  behavior: "fixed" | "flexible";
  categoryId: string; // expense category id, or income source id
  /** Su nombre aunque esté archivada: las listas sólo conocen las vigentes (U2). */
  categoryName?: string;
  date: string;
  time?: string;
  paymentMethod: "debit" | "credit"; // expenses only
  accountId: string; // income destination, or expense debit account
  cardId: string; // expense credit card
  cardCurrency?: string; // currency lane inside a multi-currency card
  medium?: PaymentMedium; // LEGACY medium key
  instrumentId?: string; // configured instrument, independent of the account
  incomeKind?: IncomeKind; // income only
  extraordinary?: boolean; // income only (grati/CTS/…)
  refundOf?: string;
  /** Expenses only: money you fronted for someone else and expect back. */
  reimbursable?: boolean;
  /** Who pays it back (free text). Only with `reimbursable`. */
  owedBy?: string;
  /** A medias: la parte de la otra persona, en la moneda del gasto. */
  owedMinor?: Minor;
  /** La devolución ya llegó: la cuenta donde entró. Se guarda en el mismo acto. */
  returnedTo?: string;
  /** El contacto a quien se le avisa esa devolución. */
  returnNoticeTo?: string;
  /** Vouchers ya guardados que se quitan con este guardado. */
  removedVouchers?: readonly string[];
  recurrence: "none" | Cadence;
  recurringRuleId?: string;
  /** Credit expenses only. 0/1 means a single charge; ≥2 splits it into quotas. */
  /** The kind of house expense this leg paid for, as the house calls it. */
  householdLabel?: string;
  installmentCount?: number;
  /** Raw user string. Empty means CUOTAS SIN INTERESES — the common promo here — not
   *  a missing value: the quotas then add up exactly to the purchase amount. */
  installmentInterest?: string;
  /** Shared profile only: which member put the money in. Empty means nobody said, and
   *  the house ledger then reports it apart instead of splitting it by assumption. */
  paidBy?: string;
  /** Shared profile only: "even" divides among every member. "custom" uses the amounts
   *  typed per member, which must add up to the expense — see `splitAmounts`. */
  splitMode?: "even" | "custom";
  /** Raw user strings by profile id, in the profile's currency. Only read when
   *  `splitMode` is "custom". */
  splitAmounts?: Record<string, string>;
  /** Una línea dividida entre CATEGORÍAS: en qué se gastó, no quién lo paga.
   *  Con menos de dos filas con monto no hay reparto y el gasto va entero a su
   *  categoría. */
  categorySplits?: Array<{ categoryId: string; amount: string }>;
  /** El saldo guardado ese día en la cuenta ya lo incluye. Ausente: no se preguntó. */
  inBalance?: boolean;
  /** Lo que se escribió en «Etiquetas», crudo: comas o «#» las separan. */
  tags?: string;
  /** Personal profile only: this expense is the house's, paid with your own money. It
   *  routes to `store.addHouseholdAdvance` instead of becoming an ordinary movement. */
  forHousehold?: boolean;
  /** Name the payer's medium in the shared book. Opt-in per ADR-0005 Enmienda 1. */
  shareMedium?: boolean;
  /** Guardado desde el formulario corto: el gasto cae en Por revisar. Sólo se
   *  emite cuando es verdad; una edición nunca borra la marca. */
  quickCapture?: boolean;
}

// A shared expense carries who advanced the money and how it divides. The weights are
// stored in the SAME minor unit as the money: dividing a weight expressed in soles
// loses cents (1869:500 over 2369 pays out 1869.04 / 499.96), and a house ledger that
// loses cents stops adding up between two people.
/* El reparto de UNA línea entre varias categorías. Es otra cosa que el reparto
 * de la casa entre personas —`buildSplit`, justo debajo— y por eso vive
 * aparte: aquí se divide en QUÉ se gastó, allí en QUIÉN lo paga.
 *
 * El modelo lo soportaba desde ADR-0003, los selectores de análisis lo
 * repartían y la fila ya lo dice desde `f20867c`, pero NADIE podía crear uno:
 * llegaban sólo por la demo y por el importador de extractos. Una función con
 * datos, con lectura y sin puerta de entrada. */
/* Un reparto a medias se dice, no se descarta. Antes una fila sin categoría o
 * sin monto se ignoraba y, si quedaba una sola, el gasto entero iba a su
 * categoría sin avisar: lo repartido a mano se perdía. Y la última parte no
 * hace falta calcularla: la única fila sin monto se lleva lo que resta. */
export const buildCategorySplits = (form: Pick<MovementForm, "categorySplits">, amountMinor: Minor, currency: string): CategorySplit[] | { error: string } | undefined => {
  const rows = (form.categorySplits ?? []).filter((row) => row.categoryId || row.amount.trim());
  const sinMonto = rows.filter((row) => !row.amount.trim());
  // Abierto y sin llenar (una fila con la categoría del gasto, ningún monto): no hay reparto.
  if (rows.length < 2 && sinMonto.length === rows.length) return undefined;
  if (rows.length < 2) return { error: "El reparto necesita al menos dos subcategorías." };
  if (rows.some((row) => !row.categoryId)) return { error: "Elige la subcategoría de cada parte del reparto." };
  if (sinMonto.length > 1) return { error: "Escribe el monto de cada subcategoría del reparto." };
  const splits: CategorySplit[] = [];
  const escrito = rows.reduce((sum, row) => sum + (row.amount.trim() ? parseMoneyToMinor(row.amount, currency) ?? 0 : 0), 0);
  let declared = 0;
  for (const row of rows) {
    const minor = row.amount.trim() ? parseMoneyToMinor(row.amount, currency) : amountMinor - escrito;
    if (minor == null || (minor <= 0 && row.amount.trim())) return { error: "Revisa los montos del reparto entre subcategorías." };
    if (minor <= 0) return { error: "Las demás partes ya suman el total. Una subcategoría del reparto queda en 0." };
    splits.push({ categoryId: row.categoryId, amountMinor: minor });
    declared += minor;
  }
  if (new Set(splits.map((split) => split.categoryId)).size !== splits.length) {
    return { error: "Una subcategoría no puede aparecer dos veces en el reparto." };
  }
  if (declared !== amountMinor) {
    return { error: "El reparto entre subcategorías debe sumar el total del gasto." };
  }
  return splits;
};

/** El reparto por montos de un gasto de la casa, como se guarda. Ausente si no hay montos. */
export const customSplit = (amounts: Record<string, string> | undefined, currency: string): Split | undefined => {
  const shares: Record<string, Minor> = {};
  for (const [profileId, raw] of Object.entries(amounts ?? {})) {
    const minor = raw?.trim() ? parseMoneyToMinor(raw, currency) : null;
    if (minor != null && minor > 0) shares[profileId] = minor;
  }
  return Object.keys(shares).length ? { mode: "custom", shares } : undefined;
};

const buildSplit = (form: MovementForm, amountMinor: Minor, currency: string): Split | { error: string } | undefined => {
  if (!form.paidBy) return undefined;
  if (form.splitMode !== "custom") return { mode: "even" };
  const shares: Record<string, number> = {};
  let declared = 0;
  for (const [profileId, raw] of Object.entries(form.splitAmounts ?? {})) {
    if (!raw?.trim()) continue;
    const minor = parseMoneyToMinor(raw, currency);
    if (minor == null || minor < 0) return { error: "Revisa los montos del reparto." };
    if (minor === 0) continue;
    shares[profileId] = minor;
    declared += minor;
  }
  if (declared !== amountMinor) {
    return { error: "Los montos del reparto deben sumar el total del gasto." };
  }
  return { mode: "custom", shares };
};

/* El plan de cuotas que declaró la persona, con el mes en que empieza a
 * facturarse. Vive aparte porque lo necesitan DOS escritores: el gasto
 * ordinario y el adelanto de la casa. La lavadora de la casa se paga en doce
 * igual que cualquier otra compra, y sin esto el adelanto la guardaba como un
 * solo cargo. */
export const installmentPlanOf = (
  form: Pick<MovementForm, "installmentCount" | "installmentInterest" | "date">,
  card: CreditCard | undefined,
  currency: string
): Installments | { error: string } | undefined => {
  if (form.installmentCount == null || form.installmentCount < 2) return undefined;
  // An empty interest field means "cuotas sin intereses": the quotas add up to the
  // purchase amount and nothing extra is owed.
  const raw = form.installmentInterest?.trim();
  const interestMinor = raw ? parseMoneyToMinor(raw, currency) : 0;
  if (interestMinor == null || interestMinor < 0) return { error: "Ingresa un interés válido. Vacío equivale a sin intereses." };
  return {
    count: form.installmentCount,
    // The plan starts billing in the statement that first charges this purchase.
    startMonth: (card ? cardCloseOf(card, form.date) : form.date).slice(0, 7),
    interestMinor: interestMinor > 0 ? interestMinor : undefined
  };
};

// Build a store MovementInput from the dialog form. Expenses can be debit (from an
// account) or credit (raising a card's debt); income lands in the chosen account.
/** `editingId`: el movimiento que se corrige, si no es uno nuevo. */
export const buildMovementInput = (form: MovementForm, doc: ProfileDocument, editingId?: string): MovementInput | { error: string } => {
  const selectedCurrency = form.type === "expense" && form.paymentMethod === "credit"
    ? form.cardCurrency ?? doc.creditCards.find((card) => card.id === form.cardId)?.currency
    : doc.accounts.find((account) => account.id === form.accountId)?.currency;
  const montoMalo = errorDeMonto(form.amount, selectedCurrency ?? CUR);
  if (montoMalo) return { error: montoMalo };
  const amountMinor = parseMoneyToMinor(form.amount, selectedCurrency ?? CUR)!;
  const note = form.description.trim() || undefined;
  const time = form.time || undefined;
  const parsedTags = normalizeTags(form.tags);
  const tags = parsedTags.length ? parsedTags : undefined;
  const medium = form.medium || undefined;
  if (form.type === "income") {
    if (!form.accountId) return { error: "Elige la cuenta de destino." };
    return { kind: "income", amountMinor, date: form.date, time, note, accountId: form.accountId, sourceId: form.categoryId, paymentMedium: medium, instrumentId: form.instrumentId || undefined, incomeKind: form.incomeKind, extraordinary: form.extraordinary || undefined, tags, ...("inBalance" in form ? { inBalance: form.inBalance || undefined } : {}) };
  }
  if (form.paymentMethod === "credit") {
    if (!form.cardId) return { error: "Elige la tarjeta de crédito." };
    const card = doc.creditCards.find((candidate) => candidate.id === form.cardId);
    const planned = installmentPlanOf(form, card, selectedCurrency ?? CUR);
    if (planned && "error" in planned) return planned;
    /* El mes en que empezó a cobrarse un plan de cuotas es del banco: este
     * formulario no lo pregunta y lo calculaba con el día de cierre de HOY.
     * Corregir la nota de una compra la corría de estado de cuenta. Sólo se
     * recalcula si cambia la compra: otra fecha u otra tarjeta. El store no lo
     * decide, porque otra pantalla sí deja elegir ese mes. */
    const before = editingId ? doc.movements.find((candidate) => candidate.id === editingId) : undefined;
    const samePurchase = before?.kind === "expense" && before.installments && before.date === form.date && before.cardId === form.cardId;
    const installments = planned && samePurchase ? { ...planned, startMonth: before.installments!.startMonth } : planned;
    const creditSplit = buildSplit(form, amountMinor, selectedCurrency ?? CUR);
    if (creditSplit && "error" in creditSplit) return creditSplit;
    const creditCategories = buildCategorySplits(form, amountMinor, selectedCurrency ?? CUR);
    if (creditCategories && "error" in creditCategories) return creditCategories;
    return { kind: "expense", amountMinor, date: form.date, time, note, paymentMethod: "credit", cardId: form.cardId, cardCurrency: form.cardCurrency, categoryId: form.categoryId, behavior: form.behavior, installments, splits: creditCategories, reimbursable: form.reimbursable || undefined, owedBy: form.reimbursable ? form.owedBy?.trim() || undefined : undefined, owedMinor: form.reimbursable ? form.owedMinor : undefined, refundOf: form.refundOf, recurringRuleId: form.recurringRuleId, paidBy: form.paidBy || undefined, split: creditSplit, tags, ...(form.quickCapture ? { quickCapture: true } : {}) };
  }
  if (!form.accountId) return { error: "Elige la cuenta de débito." };
  const debitSplit = buildSplit(form, amountMinor, selectedCurrency ?? CUR);
  if (debitSplit && "error" in debitSplit) return debitSplit;
  const debitCategories = buildCategorySplits(form, amountMinor, selectedCurrency ?? CUR);
  if (debitCategories && "error" in debitCategories) return debitCategories;
  return { kind: "expense", amountMinor, date: form.date, time, note, paymentMethod: "debit", accountId: form.accountId, categoryId: form.categoryId, behavior: form.behavior, paymentMedium: medium, instrumentId: form.instrumentId || undefined, splits: debitCategories, reimbursable: form.reimbursable || undefined, owedBy: form.reimbursable ? form.owedBy?.trim() || undefined : undefined, owedMinor: form.reimbursable ? form.owedMinor : undefined, refundOf: form.refundOf, recurringRuleId: form.recurringRuleId, paidBy: form.paidBy || undefined, split: debitSplit, tags, ...("inBalance" in form ? { inBalance: form.inBalance || undefined } : {}), ...(form.quickCapture ? { quickCapture: true } : {}) };
};

/* Cómo se llama la cifra que la casa reparte en un ciclo.
 *
 * El objetivo es `max(planeado, gastado)`: cuando no hay plan —que es el
 * estado de hoy, porque planear el ciclo todavía no existe— o cuando el ciclo
 * se pasó, quien fija la cifra es el GASTO, y titularla «Presupuesto del
 * ciclo» nombra un plan que no la gobierna. Planear el gasto de la casa es
 * justo lo que Gonzalo pidió y no tiene; que la pantalla diga que ya hay un
 * presupuesto lo tapa.
 *
 * Es una función pura porque la sonda de navegador no puede sembrar los tres
 * estados: el gate del hogar resiembra `localStorage` en cada carga y toda
 * mutación se borra sola. La decisión se prueba aquí y la pantalla sólo la
 * muestra. */
export interface CycleFigureNaming {
  title: string;
  note?: string;
}
export const cycleFigureNaming = (
  plannedMinor: number,
  actualMinor: number,
  formatMoney: (minor: number) => string,
  /** Lo que la casa tiene ahorrado. Sin él la nota AFIRMA que el exceso sale
   *  de la reserva, que es justamente lo que no se sabe: con un plan de
   *  S/ 120 y un ciclo de S/ 1,834 la reserva no cubre nada y la pantalla lo
   *  daba por resuelto. */
  fundMinor?: number
): CycleFigureNaming => {
  if (plannedMinor > 0 && plannedMinor >= actualMinor) return { title: "Presupuesto del ciclo mensual" };
  /* El plan sigue gobernando la cifra aunque el ciclo se haya pasado: el
     exceso sale de la reserva y no se le vuelve a pedir a nadie. Antes esta
     rama rebautizaba la cifra «Gasto del ciclo», porque el objetivo pasaba a
     ser el real. */
  if (plannedMinor > 0) {
    const exceso = actualMinor - plannedMinor;
    if (fundMinor != null && fundMinor < exceso) {
      return { title: "Presupuesto del ciclo mensual", note: `exceso de ${formatMoney(exceso)}, con una reserva de ${formatMoney(Math.max(0, fundMinor))}` };
    }
    return { title: "Presupuesto del ciclo mensual", note: `exceso de ${formatMoney(exceso)}, cubierto con la reserva` };
  }
  if (actualMinor > 0) return { title: "Gasto del ciclo mensual", note: "sin presupuesto, se reparte el gasto registrado" };
  return { title: "Gasto del ciclo mensual" };
};

export interface OwnHousehold { id: string; name: string; members: { id: string; name: string }[] }

// The household this person belongs to, seen from their OWN profile. An advance is
// recorded here and not in the shared book: you know your own Yape, your own card and
// your own account — the house does not, and under ADR-0005 L46 must not.
export const householdOf = (registry: Registry): OwnHousehold | undefined => {
  const active = registry.profiles.find((profile) => profile.id === registry.activeProfileId);
  if (active?.kind !== "personal") return undefined;
  const shared = houseOf(registry, active.id);
  if (!shared) return undefined;
  return {
    id: shared.id,
    name: shared.name.trim() || "la casa",
    members: (shared.linkedProfileIds ?? [])
      .map((id) => registry.profiles.find((profile) => profile.id === id))
      .filter((profile): profile is Profile => Boolean(profile))
      .map((profile) => ({ id: profile.id, name: profile.name.trim() || "Perfil" }))
  };
};

/* U2: la categoría con que se dibuja una fila. Las listas sólo conocen las
   vigentes; una archivada caía a `categories.at(-1)!` y la fila mostraba el
   nombre y el color de OTRA categoría. Ahora conserva su nombre, con aspecto
   neutro. */
export const categoriaDeLaFila = (categories: DisplayCategory[], tx: Pick<DisplayTx, "categoryId" | "categoryName" | "type">): DisplayCategory =>
  categories.find((item) => item.id === tx.categoryId) ?? {
    id: tx.categoryId,
    name: tx.categoryName ?? "Sin categoría",
    color: colorVar("other" as Category["colorRole"]),
    icon: iconComponentFor("other" as Category["iconKey"]),
    isIncome: tx.type === "income"
  };

/* U4: quién aporta a la casa tiene que ser de ESTA casa. El diálogo lo elegía
   al montarse y no lo reiniciaba: al reabrirlo en otra casa, o después de que
   alguien saliera, el aporte iba a nombre de quien ya no estaba. */
/** El tipo con el que nace un ingreso nuevo (2026-10-03). Antes todos nacían
 *  «Sueldo», y «Ingles Luciana ×4» quedó como sueldo sin que nadie lo
 *  eligiera. Sueldo sólo si la fuente es la de un ingreso FIJO declarado;
 *  cualquier otra cosa nace «Otro», y él lo cambia si quiere. */
export const tipoDeIngresoInicial = (sourceId: string, fixedSourceIds: ReadonlySet<string>): IncomeKind =>
  fixedSourceIds.has(sourceId) ? "sueldo" : "otro";

/** Las fuentes de los ingresos fijos vivos: las que nacen «Sueldo». */
export const fuentesDeIngresoFijo = (doc: ProfileDocument): Set<string> =>
  new Set(doc.recurringRules.filter((rule) => rule.deletedAt == null && rule.type === "income" && rule.sourceId).map((rule) => rule.sourceId!));

export const aportanteValido = (members: { id: string }[] | undefined, elegido: string): string =>
  members?.some((member) => member.id === elegido) ? elegido : members?.[0]?.id ?? "";

/* U8.6: al cambiar el día en que abre el ciclo, el mes visible pasa al ciclo
   de hoy con el día nuevo (lo que ya hacía Ajustes). Venga de donde venga el
   cambio: la casa lo escribe desde dos pantallas y también llega por sync. */
export const mesTrasCambioDeDia = (monthKey: string, diaAnterior: number, diaNuevo: number, hoy: string): string =>
  diaAnterior === diaNuevo ? monthKey : financialMonthKeyOf(hoy, diaNuevo);

/** El ciclo nuevo y el anterior si, entre `antes` y `hoy`, empezó otro ciclo y la
 *  persona miraba el que estaba en curso. */
export const cambioDeCiclo = (monthKey: string, antes: string, hoy: string, startDay: number): { nuevo: string; anterior: string } | null => {
  const [anterior, nuevo] = [financialMonthKeyOf(antes, startDay), financialMonthKeyOf(hoy, startDay)];
  return anterior === nuevo || monthKey !== anterior ? null : { nuevo, anterior };
};

/* U8.8: cada fila del reparto entre categorías lleva un id estable. Con
   `key={index}`, al quitar una fila del medio React reusaba la de al lado: el
   foco y el estado del selector (lista abierta, búsqueda) saltaban de fila. */
let siguienteFila = 0;
export interface FilaDeReparto { key: string; categoryId: string; amount: string }
export const filaDeReparto = (categoryId: string, amount: string): FilaDeReparto => ({ key: `reparto-${siguienteFila++}`, categoryId, amount });

/* Lo que falta por repartir, en vivo: el error más común del reparto es que no
   sume el total, y sin esto sólo se descubre al guardar. Con una sola parte sin
   monto, dice que se lleva el resto (lo mismo que hace `buildCategorySplits`). */
export const restoDelReparto = (rows: readonly { categoryId: string; amount: string }[], amount: string, currency: string, nameOf: (categoryId: string) => string | undefined): string => {
  if (rows.length === 0) return "";
  const total = parseMoneyToMinor(amount, currency) ?? 0;
  const resto = total - rows.reduce((sum, row) => sum + (row.amount.trim() ? parseMoneyToMinor(row.amount, currency) ?? 0 : 0), 0);
  if (resto === 0) return "Coincide con el total";
  if (resto < 0) return `Excedido en ${formatMoney(-resto, currency)}`;
  const vacias = rows.filter((row) => row.categoryId && !row.amount.trim());
  const nombre = vacias.length === 1 && rows.length > 1 ? nameOf(vacias[0]!.categoryId) : undefined;
  return nombre ? `Resto en ${nombre}: ${formatMoney(resto, currency)}` : `Por asignar: ${formatMoney(resto, currency)}`;
};

/* U8.9: si el diálogo tiene algo escrito que cerrar perdería. Un movimiento
   nuevo, con descripción o monto; una edición, si cambió alguno de los dos.
   Al editar, el diálogo mira el formulario entero (categoría, fecha, cuenta…). */
export const hayAlgoEscrito = (inicial: { description?: string; amount?: number } | null | undefined, actual: { description: string; amount: string }): boolean => {
  if (!inicial) return actual.description.trim() !== "" || actual.amount.trim() !== "";
  return actual.description.trim() !== (inicial.description ?? "").trim() || actual.amount.trim() !== (inicial.amount != null ? String(inicial.amount) : "");
};

/** ¿Este movimiento suma en la cifra de esta categoría? También por su parte de
 *  un gasto dividido y, en tu libro, por lo que pusiste para la casa, que se
 *  lee en una sola línea (data/houseSpending). Así la lista que abre una
 *  categoría es la que explica su cifra. */
export const countsInCategory = (tx: DisplayTx, categoryId: string, kind: "income" | "expense", shared = false): boolean => {
  if (kind === "income") return tx.type === "income" && tx.categoryId === categoryId;
  if (tx.type === "income") return false;
  if (!shared && (tx.type === "household" || tx.householdLabel)) return categoryId === HOUSE_SPEND_CATEGORY_ID;
  return tx.splits?.length ? tx.splits.some((part) => part.categoryId === categoryId) : tx.categoryId === categoryId;
};
