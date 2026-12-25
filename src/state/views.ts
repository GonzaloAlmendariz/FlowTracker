// Domain view-models (Phase C): derive the Cuentas / Crédito / Ahorros / Análisis
// sections from the pure selectors, per currency, formatted for display. All numbers
// are computed here from the store document — nothing is stored.

import { memoByDoc } from "../data/memo";
import { colorVar, iconComponentFor, subcategoryColor } from "../visual-kit/categoryVisual";
import type { AccountKind, ColorRole, CreditCard, LedgerRef, Liquidity, OpeningInstallmentPlan, ProfileDocument } from "../data/model";
import { juntaTotals } from "../data/juntas";
import { formatMoney, type Minor } from "../data/money";
import { compareISO, daysBetween, todayISO } from "../data/dates";
import { dayMonthLabel, withDate } from "../data/format";
import { cardCloseOf, cardDueForClose, cardLastClose, overdueStatement, cardOpeningDate, cardOpeningDebtForCurrency,
  accountBalance,
  assetsByCurrency,
  balancesByCurrency,
  goalReserved,
  loanBalance,
  movementsBeforeOpening,
  availableCredit,
  availableReal,
  cardCurrencies,
  cardDebt,
  cardDebtInLineCurrency,
  cardDebtTrend,
  cardLineCurrency,
  creditCostReading,
  statementMinimumParts,
  type MinimumSource,
  closedPaymentsAhead,
  currentStatementBalance,
  futureInstallmentBalance,
  installmentOutlook,
  type BilledQuota,
  type InstallmentQuota,
  netWorthByCurrency,
  nextDueDate,
  nextStatementAccruing,
  overcommittedSavings,
  goalProgress,
  goalUsedOn,
  utilization
} from "../data/selectors";

const live = <T extends { deletedAt?: number; archived?: boolean }>(r: T): boolean => r.deletedAt == null && !r.archived;

export type IconComponent = ReturnType<typeof iconComponentFor>;

export interface CurrencyAmount {
  currency: string;
  minor: Minor;
  label: string;
}
const asCurrencyAmounts = (totals: Record<string, Minor>): CurrencyAmount[] =>
  Object.entries(totals).map(([currency, minor]) => ({ currency, minor, label: formatMoney(minor, currency) }));

// ---- Cuentas -------------------------------------------------------------------

const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = { bank: "Banco", wallet: "Billetera", cash: "Efectivo" };
const LIQUIDITY_LABEL: Record<Liquidity, string> = {
  sueldo: "Sueldo",
  cts: "CTS (intangible)",
  detracciones: "Detracciones",
  ahorro: "Ahorro",
  wallet: "Billetera",
  caja: "Adelantos de la casa",
  efectivo: "Efectivo"
};

export interface AccountView {
  id: string;
  name: string;
  bankName?: string;
  holderProfileIds?: string[];
  kind: AccountKind;
  kindLabel: string;
  liquidityLabel?: string;
  emoji?: string;
  icon: IconComponent;
  colorRole: ColorRole;
  color: string;
  currency: string;
  balanceMinor: Minor;
  availableMinor: Minor;
  balanceLabel: string;
  availableLabel: string;
  openingAsOf: string;
  /** Movimientos anteriores al ancla, invisibles en todo saldo fechado. */
  strandedBeforeOpening: number;
}

const computeAccountViews = (doc: ProfileDocument, today = todayISO()): AccountView[] =>
  doc.accounts.filter(live).map((a) => {
    /* A HOY, como `availableReal` justo debajo. Sin la fecha, un movimiento
       fechado adelante —un sueldo que entra el 25— ya sumaba al saldo de
       hoy: la app decía S/ 3,015.20 cuando había S/ 115.20. El saldo de hoy
       es lo que hay hoy; lo que llega el 25 lo proyecta la recurrente. */
    const balanceMinor = accountBalance(doc, a.id, today);
    const availableMinor = availableReal(doc, a.id, today);
    return {
      id: a.id,
      name: a.name,
      bankName: a.bankName,
      holderProfileIds: a.holderProfileIds,
      kind: a.kind,
      // Un tipo que esta versión no conoce (datos viejos o importados) no tumba la pantalla.
      kindLabel: ACCOUNT_KIND_LABEL[a.kind] ?? "Cuenta",
      liquidityLabel: a.liquidity ? LIQUIDITY_LABEL[a.liquidity] : undefined,
      emoji: a.emoji,
      icon: iconComponentFor(a.iconKey),
      colorRole: a.colorRole,
      color: colorVar(a.colorRole),
      currency: a.currency,
      balanceMinor,
      availableMinor,
      balanceLabel: formatMoney(balanceMinor, a.currency),
      availableLabel: formatMoney(availableMinor, a.currency),
      openingAsOf: a.openingAsOf,
      /* Cuántos movimientos quedan FUERA de todo saldo fechado por estar
         antes del ancla de la cuenta. Ver `movementsBeforeOpening`. */
      strandedBeforeOpening: movementsBeforeOpening(doc, a.id)
    };
  });

export interface AccountLiquidityView {
  currency: string;
  accounts: number;
  balanceMinor: Minor;
  availableMinor: Minor;
  committedMinor: Minor;
  availablePercent: number;
  balanceLabel: string;
  availableLabel: string;
  committedLabel: string;
}

export const accountLiquidityViews = (doc: ProfileDocument, today = todayISO()): AccountLiquidityView[] => {
  const accounts = accountViews(doc, today);
  return [...new Set(accounts.map((account) => account.currency))].map((currency) => {
    const currencyAccounts = accounts.filter((account) => account.currency === currency);
    const balanceMinor = currencyAccounts.reduce((sum, account) => sum + account.balanceMinor, 0);
    const availableMinor = currencyAccounts.reduce((sum, account) => sum + account.availableMinor, 0);
    const committedMinor = balanceMinor - availableMinor;
    const availablePercent = balanceMinor > 0 ? Math.round((availableMinor / balanceMinor) * 100) : 0;
    return {
      currency,
      accounts: currencyAccounts.length,
      balanceMinor,
      availableMinor,
      committedMinor,
      availablePercent,
      balanceLabel: formatMoney(balanceMinor, currency),
      availableLabel: formatMoney(availableMinor, currency),
      committedLabel: formatMoney(committedMinor, currency)
    };
  });
};

export type AccountActivityKind = "income" | "expense" | "transfer";
export type AccountActivityDirection = "in" | "out";

export interface AccountActivityLegView {
  accountId: string;
  accountName: string;
  direction: AccountActivityDirection;
  amountMinor: Minor;
  currency: string;
  amountLabel: string;
}

export interface AccountActivityView {
  id: string;
  kind: AccountActivityKind;
  /** Un reembolso es un gasto que resta: a la cuenta le entra dinero. */
  refund?: boolean;
  date: string;
  time?: string;
  title: string;
  detail: string;
  accountIds: string[];
  legs: AccountActivityLegView[];
  /** El dibujo y el color de su subcategoría o fuente; una transferencia no lleva. */
  emoji?: string;
  color?: string;
}

/**
 * One row per ledger fact for Cuentas. Transfers stay single-row movements while
 * exposing both account legs, so the UI can explain the debit and credit without
 * presenting the transfer as new income or spending.
 */
export const accountActivityViews = (doc: ProfileDocument): AccountActivityView[] => {
  const accounts = new Map(doc.accounts.filter((account) => account.deletedAt == null).map((account) => [account.id, account]));
  const cards = new Map(doc.creditCards.filter((card) => card.deletedAt == null).map((card) => [card.id, card]));
  const goals = new Map(doc.savingsGoals.filter((goal) => goal.deletedAt == null).map((goal) => [goal.id, goal]));
  const sources = new Map(doc.incomeSources.filter((source) => source.deletedAt == null).map((source) => [source.id, source]));
  const categories = new Map(doc.categories.filter((category) => category.deletedAt == null).map((category) => [category.id, category]));

  const ledgerName = (ref: LedgerRef): string => {
    /* La que no figura en este libro ni siquiera archivada vive en el otro: la
       caja de la casa, o la cuenta personal de quien depositó. */
    if (ref.kind === "account") return accounts.get(ref.id)?.name ?? (doc.accounts.some((account) => account.id === ref.id) ? "Cuenta archivada" : "Cuenta de otro perfil");
    if (ref.kind === "card") return cards.get(ref.id)?.name ?? "Tarjeta archivada";
    if (ref.kind === "loan") return (doc.loans ?? []).find((loan) => loan.id === ref.id)?.name ?? "Préstamo retirado";
    if (ref.kind === "junta") return doc.juntas?.find((junta) => junta.id === ref.id)?.name ?? "Junta retirada";
    return goals.get(ref.id)?.name ?? "Ahorro archivado";
  };

  const accountLeg = (accountId: string, direction: AccountActivityDirection, amountMinor: Minor): AccountActivityLegView | null => {
    const account = accounts.get(accountId);
    if (!account) return null;
    return {
      accountId,
      accountName: account.name,
      direction,
      amountMinor,
      currency: account.currency,
      amountLabel: formatMoney(amountMinor, account.currency)
    };
  };

  return doc.movements
    .filter((movement) => movement.deletedAt == null)
    .flatMap((movement): AccountActivityView[] => {
      if (movement.kind === "income") {
        const leg = accountLeg(movement.accountId, "in", movement.amountMinor);
        if (!leg) return [];
        const own = sources.get(movement.sourceId);
        const source = own?.name ?? "Ingreso";
        return [{
          id: movement.id,
          kind: "income",
          date: movement.date,
          time: movement.time,
          title: movement.note?.trim() || source,
          detail: source,
          accountIds: [leg.accountId],
          legs: [leg],
          emoji: own?.emoji,
          color: own && colorVar(own.colorRole ?? "income")
        }];
      }

      if (movement.kind === "expense") {
        if (movement.paymentMethod !== "debit" || !movement.accountId) return [];
        const leg = accountLeg(movement.accountId, movement.refundOf ? "in" : "out", movement.amountMinor);
        if (!leg) return [];
        const own = categories.get(movement.categoryId);
        const category = own?.name ?? "Gasto";
        return [{
          id: movement.id,
          kind: "expense",
          refund: Boolean(movement.refundOf),
          date: movement.date,
          time: movement.time,
          title: movement.note?.trim() || category,
          detail: category,
          accountIds: [leg.accountId],
          legs: [leg],
          emoji: own?.emoji,
          color: own && subcategoryColor(own, doc.categoryGroups ?? [])
        }];
      }

      const legs = [
        movement.from.kind === "account" ? accountLeg(movement.from.id, "out", movement.amountMinor) : null,
        movement.to.kind === "account" ? accountLeg(movement.to.id, "in", movement.amountToMinor ?? movement.amountMinor) : null
      ].filter((leg): leg is AccountActivityLegView => leg != null);
      if (!legs.length) return [];
      const fromName = ledgerName(movement.from);
      const toName = ledgerName(movement.to);
      return [{
        id: movement.id,
        kind: "transfer",
        date: movement.date,
        time: movement.time,
        title: movement.note?.trim() || "Transferencia",
        detail: `${fromName} → ${toName}`,
        accountIds: legs.map((leg) => leg.accountId),
        legs
      }];
    })
    .sort((a, b) => `${b.date}T${b.time ?? "23:59"}`.localeCompare(`${a.date}T${a.time ?? "23:59"}`));
};

export const netWorthView = (doc: ProfileDocument, today = todayISO()): CurrencyAmount[] => asCurrencyAmounts(netWorthByCurrency(doc, today));

export interface NetWorthPart { key: "cuentas" | "ahorro" | "bienes" | "tarjetas" | "prestamos" | "junta-favor" | "junta-deuda"; label: string; minor: Minor }

/** Lo que compone el patrimonio neto de una moneda; suman `netWorthByCurrency`.
 *  Lo que se debe va en negativo y una parte en cero no sale. */
export const netWorthParts = (doc: ProfileDocument, currency: string, today = todayISO()): NetWorthPart[] => {
  const juntas = juntaTotals(doc, currency, today);
  const parts: NetWorthPart[] = [
    { key: "cuentas", label: "En cuentas", minor: balancesByCurrency(doc, today)[currency] ?? 0 },
    { key: "ahorro", label: "Ahorro apartado", minor: doc.savingsGoals.filter((goal) => live(goal) && goal.funding === "backed" && goal.currency === currency).reduce((sum, goal) => sum + goalReserved(doc, goal.id, today), 0) },
    { key: "bienes", label: "Inversiones y bienes", minor: assetsByCurrency(doc, today)[currency] ?? 0 },
    { key: "junta-favor", label: "Juntas a favor", minor: juntas.favorMinor },
    { key: "tarjetas", label: "Tarjetas", minor: -doc.creditCards.filter(live).reduce((sum, card) => sum + cardDebt(doc, card.id, today, currency), 0) },
    { key: "prestamos", label: "Préstamos", minor: -(doc.loans ?? []).filter((loan) => live(loan) && loan.currency === currency).reduce((sum, loan) => sum + loanBalance(doc, loan.id, today), 0) },
    { key: "junta-deuda", label: "Juntas por pagar", minor: -juntas.owedMinor }
  ];
  return parts.filter((part) => part.minor !== 0);
};

// ---- Crédito -------------------------------------------------------------------

export interface CardView {
  id: string;
  name: string;
  issuerName?: string;
  /** La abreviatura del distintivo, si la definió. */
  shortLabel?: string;
  emoji?: string;
  icon: IconComponent;
  colorRole: ColorRole;
  color: string;
  currency: string;
  debtMinor: Minor;
  currentMinor: Minor;
  nextMinor: Minor;
  futureMinor: Minor;
  availableMinor: Minor | null;
  limitMinor: Minor;
  lineCurrency: string;
  lineDebtMinor: Minor | null;
  utilization: number | null; // 0..1+; null when the shared line needs a missing FX rate
  utilizationPercent: number | null;
  estimatedSharedLine: boolean;
  fxAsOf?: string;
  closingDay: number;
  pastCycles?: CreditCard["pastCycles"];
  /** La fecha de la deuda de apertura: decide en qué estado de cuenta cae. */
  openingAsOf: string;
  /** Cuándo se paga cada casilla. No es el mismo mes: pueden distar uno. */
  dueOfCurrent: string;
  dueOfNext: string;
  /** Hay un estado vencido sin pagarse (en alguna moneda). */
  overdue: boolean;
  /** La primera fecha que se incumplió, en cualquier moneda: no siempre `dueOfCurrent` — tras el cierre siguiente, el
   *  vencido es un estado anterior (hueco 3). */
  overdueOn?: string;
  /** Estados seguidos sin pagar, en la moneda que más debe. */
  overdueStatements: number;
  /** Lo vencido está en negociación con el banco y no se resta de lo disponible. */
  negotiating: boolean;
  /** Compras en cuotas que ya venían con la tarjeta. */
  openingInstallments: OpeningInstallmentPlan[];
  dueDay: number;
  dueDate?: string;
  debtTrend: Minor[];
  debtLabel: string;
  currentLabel: string;
  nextLabel: string;
  futureLabel: string;
  availableLabel: string;
  limitLabel: string;
  currencyLanes: CardCurrencyView[];
}

export interface CardCurrencyView {
  currency: string;
  debtMinor: Minor;
  /** La deuda con la que se abrió la tarjeta, en ESTA moneda. Se expone para
   *  poder corregirla: sólo se podía escribir al crear la tarjeta, y un saldo
   *  de arranque es justo lo que uno afina un par de veces. */
  openingMinor: Minor;
  /** Desde cuándo se debe esa deuda inicial. */
  openingDate: string;
  currentMinor: Minor;
  /** La parte de `currentMinor` que ya venció sin pagarse (`overdueStatement`). */
  overdueMinor: Minor;
  /** Esa parte está en negociación: va aparte de lo que toca pagar. */
  overdueAside?: boolean;
  /** Desde cuándo está vencida ESTA moneda; ausente si va al día. */
  overdueOn?: string;
  /** Lo cerrado que todavía no vence, cada estado en su fecha de pago. */
  closedAhead?: { date: string; amountMinor: number }[];
  nextMinor: Minor;
  futureMinor: Minor;
  debtTrend: Minor[];
  debtLabel: string;
  currentLabel: string;
  nextLabel: string;
  futureLabel: string;
}

const computeCardViews = (doc: ProfileDocument, today = todayISO()): CardView[] =>
  doc.creditCards.filter(live).map((c) => {
    const late = new Map(cardCurrencies(c).map((currency) => [currency, overdueStatement(doc, c.id, today, currency)] as const));
    const lates = [...late.values()].filter((entry) => entry != null);
    const currencyLanes = cardCurrencies(c).map((currency): CardCurrencyView => {
      const debtMinor = cardDebt(doc, c.id, undefined, currency);
      const currentMinor = currentStatementBalance(doc, c.id, today, currency);
      const nextMinor = nextStatementAccruing(doc, c.id, today, currency);
      const futureMinor = futureInstallmentBalance(doc, c.id, today, currency);
      return {
        currency,
        debtMinor,
        openingMinor: cardOpeningDebtForCurrency(c, currency),
        openingDate: cardOpeningDate(c, currency),
        currentMinor,
        overdueMinor: late.get(currency)?.amountMinor ?? 0,
        overdueOn: late.get(currency)?.dueOn,
        overdueAside: late.get(currency)?.aside,
        closedAhead: closedPaymentsAhead(doc, c, today, currency),
        nextMinor,
        futureMinor,
        debtTrend: cardDebtTrend(doc, c.id, 6, today, currency).map((v) => v.minor),
        debtLabel: formatMoney(debtMinor, currency),
        currentLabel: formatMoney(currentMinor, currency),
        nextLabel: formatMoney(nextMinor, currency),
        futureLabel: formatMoney(futureMinor, currency)
      };
    });
    const primary = currencyLanes.find((lane) => lane.currency === c.currency) ?? currencyLanes[0];
    const lineCurrency = cardLineCurrency(c);
    const lineDebtMinor = cardDebtInLineCurrency(doc, c.id);
    const availableMinor = availableCredit(doc, c.id);
    const debtMinor = primary?.debtMinor ?? 0;
    const util = utilization(doc, c.id);
    const estimatedSharedLine = currencyLanes.some((lane) => lane.currency !== lineCurrency && lane.debtMinor !== 0);
    return {
      id: c.id,
      name: c.name,
      issuerName: c.issuerName,
      shortLabel: c.shortLabel,
      emoji: c.emoji,
      icon: iconComponentFor(c.iconKey),
      colorRole: c.colorRole,
      color: colorVar(c.colorRole),
      currency: c.currency,
      debtMinor,
      currentMinor: primary?.currentMinor ?? 0,
      nextMinor: primary?.nextMinor ?? 0,
      futureMinor: primary?.futureMinor ?? 0,
      availableMinor,
      limitMinor: c.creditLimitMinor,
      lineCurrency,
      lineDebtMinor,
      utilization: util,
      utilizationPercent: util == null ? null : Math.round(util * 100),
      estimatedSharedLine,
      fxAsOf: estimatedSharedLine ? doc.preferences.manualFxRate?.asOf : undefined,
      closingDay: c.closingDay,
      pastCycles: c.pastCycles,
      dueDay: c.dueDay,
      // La fecha de la deuda de apertura decide en qué estado de cuenta cae.
      openingAsOf: c.openingAsOf,
      /* Cada casilla se paga en una fecha DISTINTA, y hasta ahora ninguna lo
         decía: «pago de este mes» y «pago del próximo» pueden estar separados
         por un mes entero. Con la Visa Clásica (cierra 21, paga 15) eso hacía
         que dos deudas con dos días de diferencia se leyeran igual. */
      dueOfCurrent: cardDueForClose(c, cardLastClose(c, today)),
      dueOfNext: cardDueForClose(c, cardCloseOf(c, today)),
      overdue: lates.length > 0,
      overdueOn: lates.map((entry) => entry.dueOn).sort()[0],
      overdueStatements: Math.max(0, ...lates.map((entry) => entry.statements)),
      negotiating: lates.some((entry) => entry.aside),
      openingInstallments: c.openingInstallments ?? [],
      /* Sin nada que pagar en el estado cerrado, el próximo pago es el del que
         está abierto: «1 ene.» con S/ 0 por pagar anunciaba un pago que no hay. */
      dueDate: cardCurrencies(c).flatMap((lane) => closedPaymentsAhead(doc, c, today, lane)).map((payment) => payment.date).sort()[0] ?? (cardCurrencies(c).some((lane) => currentStatementBalance(doc, c.id, today, lane) > 0) || !cardCurrencies(c).some((lane) => nextStatementAccruing(doc, c.id, today, lane) > 0)
        ? nextDueDate(doc, c.id, today) : cardDueForClose(c, cardCloseOf(c, today))),
      debtTrend: primary?.debtTrend ?? [],
      debtLabel: currencyLanes.map((lane) => lane.debtLabel).join(" · "),
      currentLabel: currencyLanes.map((lane) => lane.currentLabel).join(" · "),
      nextLabel: currencyLanes.map((lane) => lane.nextLabel).join(" · "),
      futureLabel: currencyLanes.map((lane) => lane.futureLabel).join(" · "),
      availableLabel: c.creditLimitMinor <= 0 ? "Sin línea registrada" : availableMinor == null ? "Sin tipo de cambio" : formatMoney(availableMinor, lineCurrency),
      limitLabel: formatMoney(c.creditLimitMinor, lineCurrency),
      currencyLanes
    };
  });

/* Las fechas clave de todas las tarjetas, en una sola línea de tiempo.
 *
 * Con una tarjeta, «Cierra 20 · Paga 05-oct.» basta. Con dos que cierran y
 * vencen en días distintos, ese formato obliga a hacer la cuenta mental cada
 * vez y a acordarse de qué número era de cuál. Gonzalo, 2026-09-20: «ahora que
 * tengo dos tarjetas con diferentes fechas de facturación y pago no me quiero
 * confundir».
 *
 * Aquí las fechas se calculan una vez, se dicen como FECHA y no como número de
 * día, y se ordenan entre sí: lo que importa no es el ciclo de cada tarjeta por
 * separado, es cuál es la próxima fecha que te toca a ti.
 */
export type CreditDateKind = "cierre" | "pago";

export interface CreditKeyDate {
  cardId: string;
  cardName: string;
  colorRole: ColorRole;
  kind: CreditDateKind;
  date: string;
  dateLabel: string;
  /** Días desde hoy: negativo si ya pasó, 0 si es hoy. */
  inDays: number;
  /** Lo que se factura ese día, o lo que hay que pagar. Sin cifra cuando no la hay. */
  amountLabel?: string;
  amountMinor?: Minor;
}

export interface CreditCalendarView {
  dates: CreditKeyDate[];
  /** La próxima obligación real: un pago, no un cierre. */
  nextDue?: CreditKeyDate;
}

export const creditCalendarView = (doc: ProfileDocument, today = todayISO()): CreditCalendarView => {
  const dates: CreditKeyDate[] = [];
  for (const card of doc.creditCards.filter(live)) {
    const cierre = cardCloseOf(card, today);
    const pago = nextDueDate(doc, card.id, today);
    const lane = card.currency;
    const comun = { cardId: card.id, cardName: card.name, colorRole: card.colorRole };
    /* El cierre lleva lo que va acumulado hacia ese estado; el pago, lo que el
       estado ya cerrado exige. Son dos cifras distintas y confundirlas es
       justo el error que esta pantalla existe para evitar. */
    const haciaElCierre = nextStatementAccruing(doc, card.id, today, lane);
    const porPagar = currentStatementBalance(doc, card.id, today, lane);
    dates.push({ ...comun, kind: "cierre", date: cierre, dateLabel: dayMonthLabel(cierre),
      inDays: daysBetween(today, cierre),
      ...(haciaElCierre > 0 ? { amountMinor: haciaElCierre, amountLabel: formatMoney(haciaElCierre, lane) } : {}) });
    if (pago) {
      dates.push({ ...comun, kind: "pago", date: pago, dateLabel: dayMonthLabel(pago),
        inDays: daysBetween(today, pago),
        ...(porPagar > 0 ? { amountMinor: porPagar, amountLabel: formatMoney(porPagar, lane) } : {}) });
    }
  }
  dates.sort((a, b) => compareISO(a.date, b.date) || a.cardName.localeCompare(b.cardName, "es-PE"));
  return { dates, nextDue: dates.find((entry) => entry.kind === "pago" && entry.inDays >= 0) };
};

// ---- Crédito › Compromisos -----------------------------------------------------

export interface InstallmentPlanView {
  movementId: string;
  cardName: string;
  label: string;
  currency: string;
  progressLabel: string; // "3 de 6 cuotas pagadas"
  paidCount: number;
  count: number;
  percent: number; // 0..100 de cuotas pagadas, adelantadas o devueltas
  /** Las que vienen en un estado sin cubrir, y si se pagó una parte de él. */
  billedQuotas: BilledQuota[];
  /** Cuotas cuyo estado ya cerró, pagadas o no. */
  closedCount: number;
  prepaidCount: number;
  refundedCount: number;
  /** «5 adelantadas», «11 devueltas»: por qué el plan termina antes. */
  removedLabel?: string;
  perInstallmentLabel: string;
  remainingMinor: Minor;
  remainingLabel: string;
  financedLabel: string;
  interestLabel?: string;
  /** True for a "cuotas sin intereses" plan: the quotas add up to the purchase price. */
  interestFree: boolean;
  /** Cuando estas cuotas ya venían con la tarjeta: el plan y la tarjeta, para
   *  poder declararlas de la casa. Una compra registrada aquí no lo necesita:
   *  ésa ya se declara al registrarla. */
  openingPlan?: { cardId: string; planId: string };
  /** La tarjeta, cuando es una compra propia registrada aquí: se puede corregir. */
  editableOnCard?: string;
  /** La categoría de la compra registrada aquí: su color y su ícono. */
  categoryId?: string;
  /** Declarado gasto de la casa: el tipo de gasto, como lo llama la casa. */
  householdLabel?: string;
  /** El vínculo con el gasto en el libro de la casa, para leer tu parte. */
  householdLink?: { profileId: string; linkId: string };
  perInstallmentMinor?: Minor;
  nextDueLabel?: string;
  /** Cuándo se PAGA esa cuota, en ISO. La pantalla lo formatea con el mismo
   *  `dateLabel` que las demás fechas de Crédito, para que la misma fecha no
   *  se lea «1 nov.» en un panel y «01-nov.» en el de al lado. */
  nextPaidOn?: string;
}

export interface InstallmentMonthView {
  month: string;
  monthLabel: string;
  currency: string;
  amountMinor: Minor;
  amountLabel: string;
  planCount: number;
}

export interface CommitmentsView {
  committed: CurrencyAmount[]; // cuotas sin pagar, facturadas o no
  interest: CurrencyAmount[]; // agreed interest still to be billed
  nextMonth: CurrencyAmount[]; // what the next month's quotas add up to
  plans: InstallmentPlanView[];
  byMonth: InstallmentMonthView[];
  /** Cada cuota pendiente, por el mes en que se paga. */
  schedule: InstallmentQuota[];
  months: string[]; // the plotted horizon, in order
}

const commitmentMonthLabel = new Intl.DateTimeFormat("es-PE", { month: "short", year: "2-digit" });
/* El punto NO se quita. Era la tercera forma de abreviar un mes en la misma
   app —«sep» de date-fns, «set.» de es-PE y «set» de aquí— para el mismo mes
   y a veces en la misma pantalla. Se conserva la del país, con su punto. */
const monthLabelOf = (monthKey: string): string =>
  withDate(commitmentMonthLabel, `${monthKey}-01`);

export const removedQuotasLabel = (plan: { prepaidCount: number; refundedCount: number }): string | undefined =>
  [
    plan.prepaidCount > 0 ? `${plan.prepaidCount} ${plan.prepaidCount === 1 ? "adelantada" : "adelantadas"}` : "",
    plan.refundedCount > 0 ? `${plan.refundedCount} ${plan.refundedCount === 1 ? "devuelta" : "devueltas"}` : ""
  ].filter(Boolean).join(" y ") || undefined;

export const commitmentsView = (doc: ProfileDocument, horizonMonths = 12, today = todayISO()): CommitmentsView => {
  const fromMonth = today.slice(0, 7);
  const outlook = installmentOutlook(doc, fromMonth, horizonMonths, today);
  const months = [...new Set(outlook.byPaymentMonth.map((entry) => entry.month))].sort();
  const nextMonthKey = months[0];
  const nextMonthTotals: Record<string, Minor> = {};
  for (const entry of outlook.byPaymentMonth) {
    if (entry.month === nextMonthKey) nextMonthTotals[entry.currency] = (nextMonthTotals[entry.currency] ?? 0) + entry.amountMinor;
  }

  const owedByCurrency: Record<string, Minor> = { ...outlook.committedMinorByCurrency };
  for (const [currency, minor] of Object.entries(outlook.billedMinorByCurrency)) owedByCurrency[currency] = (owedByCurrency[currency] ?? 0) + minor;

  return {
    committed: asCurrencyAmounts(owedByCurrency),
    interest: asCurrencyAmounts(outlook.interestMinorByCurrency),
    nextMonth: asCurrencyAmounts(nextMonthTotals),
    months,
    schedule: outlook.schedule,
    byMonth: outlook.byPaymentMonth.map((entry) => ({
      month: entry.month,
      monthLabel: monthLabelOf(entry.month),
      currency: entry.currency,
      amountMinor: entry.amountMinor,
      amountLabel: formatMoney(entry.amountMinor, entry.currency),
      planCount: entry.planCount
    })),
    plans: outlook.plans.map((plan) => {
      const settledCount = plan.paidCount - plan.billedQuotas.length;
      const owedMinor = plan.remainingMinor + plan.billedMinor;
      return {
      movementId: plan.movementId,
      cardName: plan.cardName,
      label: plan.label,
      currency: plan.currency,
      progressLabel: `${settledCount} de ${plan.count} ${plan.count === 1 ? "cuota pagada" : "cuotas pagadas"}`,
      paidCount: settledCount,
      count: plan.count,
      percent: plan.count > 0 ? Math.round(((settledCount + plan.prepaidCount + plan.refundedCount) / plan.count) * 100) : 0,
      billedQuotas: plan.billedQuotas,
      closedCount: plan.paidCount,
      prepaidCount: plan.prepaidCount,
      refundedCount: plan.refundedCount,
      removedLabel: removedQuotasLabel(plan),
      perInstallmentLabel: formatMoney(plan.perInstallmentMinor, plan.currency),
      remainingMinor: owedMinor,
      remainingLabel: formatMoney(owedMinor, plan.currency),
      financedLabel: formatMoney(plan.financedMinor, plan.currency),
      interestLabel: plan.interestMinor > 0 ? formatMoney(plan.interestMinor, plan.currency) : undefined,
      interestFree: plan.interestMinor === 0,
      nextDueLabel: plan.nextDueMonth ? monthLabelOf(plan.nextDueMonth) : undefined,
      ...planDeApertura(doc, plan.movementId),
      ...(() => { const own = doc.movements.find((m) => m.id === plan.movementId); return own?.kind === "expense" ? { categoryId: own.categoryId } : {}; })(),
      editableOnCard: doc.movements.some((m) => m.id === plan.movementId && m.kind === "expense" && !m.linkId && !m.advanceFor) ? plan.cardId : undefined,
      nextPaidOn: plan.nextPaidOn
      };
    })
  };
};

/* Un plan que YA venía con la tarjeta se identifica por su `movementId`:
 * `cardCharges` lo emite como «apertura:<id del plan>» y no hay movimiento
 * detrás, porque no lo hay — es deuda que la tarjeta ya traía. De ahí salen la
 * tarjeta, el plan y, si se declaró, el tipo de gasto de la casa. */
const planDeApertura = (doc: ProfileDocument, movementId: string): { openingPlan?: { cardId: string; planId: string }; householdLabel?: string; householdLink?: { profileId: string; linkId: string }; perInstallmentMinor?: Minor } => {
  if (!movementId.startsWith("apertura:")) return {};
  const planId = movementId.slice("apertura:".length);
  for (const card of doc.creditCards.filter(live)) {
    const plan = (card.openingInstallments ?? []).find((candidate) => candidate.id === planId);
    if (plan) return {
      openingPlan: { cardId: card.id, planId }, householdLabel: plan.forHousehold?.categoryLabel, perInstallmentMinor: plan.amountMinor,
      householdLink: plan.forHousehold ? { profileId: plan.forHousehold.profileId, linkId: plan.forHousehold.linkId } : undefined
    };
  }
  return {};
};

// ---- Crédito › costo de financiamiento -----------------------------------------

export interface CreditCostView {
  cardId: string;
  cardName: string;
  currency: string;
  revolvingMinor: Minor;
  revolvingLabel: string;
  /** False when the card has no TEA on file: the reading stops at the balance. */
  rateStated: boolean;
  rateLabel?: string;
  /** La misma tasa sin la mensual: en una fila no caben las dos. */
  rateShortLabel?: string;
  monthlyInterestLabel?: string;
  minimumLabel?: string;
  minimumSource?: MinimumSource;
  payoffMonths?: number;
  payoffLabel?: string;
  payoffInterestLabel?: string;
  payoffInterestMinor?: number;
  /** De qué se compone el mínimo, sólo si es estimado; vacío si no se sabe. */
  minimumParts: Array<{ key: "capital" | "cuotas" | "atraso" | "interes"; label: string; minor: number; amountLabel: string }>;
  amortizes?: boolean;
}

export const payoffDurationLabel = (months: number): string => {
  if (months < 12) return `${months} ${months === 1 ? "mes" : "meses"}`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const yearPart = `${years} ${years === 1 ? "año" : "años"}`;
  return rest === 0 ? yearPart : `${yearPart} y ${rest} ${rest === 1 ? "mes" : "meses"}`;
};

export const creditCostViews = (doc: ProfileDocument, today = todayISO()): CreditCostView[] => {
  const out: CreditCostView[] = [];
  for (const card of doc.creditCards.filter(live)) {
    for (const currency of cardCurrencies(card)) {
      const reading = creditCostReading(doc, card.id, currency, today);
      if (!reading || reading.revolvingMinor <= 0) continue;
      const payoff = reading.payoff;
      const parts = statementMinimumParts(doc, card.id, today, currency);
      out.push({
        cardId: card.id,
        cardName: card.name,
        currency,
        revolvingMinor: reading.revolvingMinor,
        revolvingLabel: formatMoney(reading.revolvingMinor, currency),
        rateStated: reading.annualRatePercent != null,
        rateLabel: reading.annualRatePercent != null
          ? `${reading.annualRatePercent}% anual (TEA), ${reading.monthlyRatePercent!.toFixed(2)}% mensual`
          : undefined,
        rateShortLabel: reading.annualRatePercent != null ? `${reading.annualRatePercent}% anual` : undefined,
        monthlyInterestLabel: reading.monthlyInterestMinor != null ? formatMoney(reading.monthlyInterestMinor, currency) : undefined,
        minimumLabel: reading.minimumPaymentMinor != null ? formatMoney(reading.minimumPaymentMinor, currency) : undefined,
        minimumSource: reading.minimumSource,
        payoffMonths: payoff?.amortizes ? payoff.months : undefined,
        payoffLabel: payoff ? (payoff.amortizes ? payoffDurationLabel(payoff.months) : "No se amortiza") : undefined,
        payoffInterestLabel: payoff?.amortizes ? formatMoney(payoff.totalInterestMinor, currency) : undefined,
        payoffInterestMinor: payoff?.amortizes ? payoff.totalInterestMinor : undefined,
        minimumParts: !parts ? [] : ([
          { key: "capital", label: "Parte de la deuda", minor: parts.capitalMinor },
          { key: "cuotas", label: "Cuotas del mes", minor: parts.quotasMinor },
          { key: "atraso", label: "Mínimo atrasado", minor: parts.arrearsMinor },
          { key: "interes", label: "Intereses", minor: parts.interestMinor }
        ] as const).filter((part) => part.minor > 0).map((part) => ({ ...part, amountLabel: formatMoney(part.minor, currency) })),
        amortizes: payoff?.amortizes
      });
    }
  }
  return out.sort((a, b) => b.revolvingMinor - a.revolvingMinor);
};

// ---- Ahorros -------------------------------------------------------------------

export interface GoalView {
  id: string;
  name: string;
  emoji?: string;
  icon: IconComponent;
  color: string;
  currency: string;
  funding: "earmark" | "backed";
  backingAccountId?: string;
  shared?: boolean;
  targetDate?: string;
  reservedMinor: Minor;
  targetMinor: Minor;
  percent: number;
  reservedLabel: string;
  targetLabel: string;
  monthlyNeededMinor?: Minor; // to reach the target by targetDate
  monthlyNeededLabel?: string; // to reach the target by targetDate
  /** Lo que falta para el objetivo, que es lo que se dice cuando la fecha pasó. */
  remainingMinor?: Minor;
  remainingLabel?: string;
  /* Una meta atada al gasto no tiene un número pactado: su cifra SE MUEVE con
     lo que gastes. La fila tiene que poder decirlo, o el objetivo parecería
     una cantidad acordada que cambió sola. */
  monthsOfExpenses?: number;
  /** El día en que se usó completo; con él pasa a la lista «Usados». */
  usedOn?: string;
  /** Lo retirado para la compra. */
  usedMinor: Minor;
  /* La fecha YA PASÓ y la meta sigue sin completarse. Sin esto, la pantalla
     decía «necesitas S/ 2,500.00/mes para el 15 jul. 2026» estando a 22 de
     setiembre: `monthsUntil` recorta a un mes cualquier fecha vencida, así
     que un plazo perdido se leía como un plazo de treinta días. */
  overdue?: boolean;
}

const monthsUntil = (targetDate: string, today: string): number => {
  const [ty, tm] = today.split("-").map(Number);
  const [gy, gm] = targetDate.split("-").map(Number);
  return Math.max(1, (gy - ty) * 12 + (gm - tm));
};

export const goalViews = (doc: ProfileDocument, today = todayISO()): GoalView[] =>
  doc.savingsGoals.filter(live).map((g) => {
    const p = goalProgress(doc, g.id);
    const reservedMinor = p?.reservedMinor ?? 0;
    const targetMinor = p?.targetMinor ?? 0;
    const remaining = Math.max(0, targetMinor - reservedMinor);
    const overdue = Boolean(g.targetDate && remaining > 0 && compareISO(g.targetDate, today) < 0);
    /* Con la fecha vencida no hay cuota mensual que proponer: lo que queda no
       se reparte en un plazo que ya terminó. La fila dice cuánto falta y
       desde cuándo, y quien decida una fecha nueva la pone. */
    const monthlyNeededMinor = g.targetDate && remaining > 0 && !overdue ? Math.round(remaining / monthsUntil(g.targetDate, today)) : undefined;
    const monthlyNeededLabel = monthlyNeededMinor == null ? undefined : formatMoney(monthlyNeededMinor, g.currency);
    return {
      id: g.id,
      name: g.name,
      emoji: g.emoji,
      icon: iconComponentFor(g.iconKey),
      color: colorVar(g.colorRole),
      currency: g.currency,
      funding: g.funding,
      backingAccountId: g.backingAccountId,
      shared: g.shared,
      targetDate: g.targetDate,
      reservedMinor,
      targetMinor,
      percent: p?.percent ?? 0,
      reservedLabel: formatMoney(reservedMinor, g.currency),
      targetLabel: formatMoney(targetMinor, g.currency),
      monthlyNeededMinor,
      monthlyNeededLabel,
      monthsOfExpenses: g.targetMode === "monthsOfExpenses" || g.monthlyPayments ? g.monthsOfExpenses : undefined,
      usedOn: goalUsedOn(doc, g),
      usedMinor: g.usedMinor ?? 0,
      overdue,
      remainingMinor: remaining,
      remainingLabel: formatMoney(remaining, g.currency)
    };
  });

export interface GoalCurrencySummary {
  currency: string;
  goals: number;
  reservedMinor: Minor;
  targetMinor: Minor;
  monthlyGoals: number;
  monthlyNeededMinor: Minor;
  percent: number;
}

/** Monetary goal totals stay in currency lanes; callers must never add these rows. */
export const goalCurrencySummaries = (goals: GoalView[]): GoalCurrencySummary[] => {
  const summaries = new Map<string, Omit<GoalCurrencySummary, "percent">>();
  for (const goal of goals) {
    const current = summaries.get(goal.currency) ?? {
      currency: goal.currency,
      goals: 0,
      reservedMinor: 0,
      targetMinor: 0,
      monthlyGoals: 0,
      monthlyNeededMinor: 0
    };
    current.goals += 1;
    current.reservedMinor += goal.reservedMinor;
    current.targetMinor += goal.targetMinor;
    if (goal.monthlyNeededMinor != null) {
      current.monthlyGoals += 1;
      current.monthlyNeededMinor += goal.monthlyNeededMinor;
    }
    summaries.set(goal.currency, current);
  }
  return [...summaries.values()].map((summary) => ({
    ...summary,
    percent: summary.targetMinor > 0 ? Math.round((summary.reservedMinor / summary.targetMinor) * 100) : 0
  }));
};

export interface OvercommitView {
  accountId: string;
  accountName: string;
  earmarkedLabel: string;
  realLabel: string;
}
export const overcommitViews = (doc: ProfileDocument): OvercommitView[] =>
  overcommittedSavings(doc).map((o) => {
    const acc = doc.accounts.find((a) => a.id === o.accountId);
    const currency = acc?.currency ?? "PEN";
    return {
      accountId: o.accountId,
      accountName: acc?.name ?? o.accountId,
      earmarkedLabel: formatMoney(o.earmarkedMinor, currency),
      realLabel: formatMoney(o.realBalanceMinor, currency)
    };
  });

/** Una vez por versión del documento (ver `data/memo`). */
export const accountViews = memoByDoc(computeAccountViews);
export const cardViews = memoByDoc(computeCardViews);
