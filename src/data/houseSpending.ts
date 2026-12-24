/* Lo que pusiste para la casa, leído como gasto tuyo (Gonzalo, 2026-09-26).
 *
 * El libro personal escribe lo de la casa de dos maneras, a propósito
 * (ADR-0009): con tarjeta es un gasto que sube la deuda; con débito, Yape o
 * Plin es una transferencia hacia la casa, porque la plata salió hoy. Y el
 * abono es otra transferencia. Correcto para los saldos, pero al LEERLO se
 * contradecía: la comida con tarjeta contaba como gasto tuyo y el gas con Plin
 * no; «Ingresos frente a gastos» decía S/ 81.59 cuando pusiste S/ 141.59.
 *
 * Él lo decidió así: lo que pones para la casa es gasto tuyo, en una sola
 * línea «Para la casa», lo pagues como lo pagues. Esta lectura traduce el
 * documento UNA vez, como `convertDocumentTo` con la moneda, para que las
 * lecturas de Inicio y Análisis no tengan que saber de la casa:
 *
 *   - transferencia de tu cuenta hacia la casa (adelanto o abono) → gasto de
 *     débito «Para la casa» desde esa misma cuenta;
 *   - transferencia de la casa hacia tu cuenta («La casa me devolvió») → un
 *     reembolso de ese gasto;
 *   - gasto con tarjeta para la casa → deja de quedar fuera de tus categorías.
 *
 * Los saldos no cambian: un gasto de débito y una transferencia saliente
 * restan lo mismo de la misma cuenta. El libro no se toca; los movimientos de
 * la lista siguen siendo lo que son. */
import type { Category, CategoryGroup, ExpenseMovement, IncomeSource, Movement, ProfileDocument } from "./model";
import { addMonths, financialMonthRange, monthKeyOf } from "./dates";
import { splitMinor } from "./money";

export const HOUSE_SPEND_CATEGORY_ID = "para-la-casa";
const HOUSE_SPEND_GROUP_ID = "pg-casa";

const foreign = (doc: ProfileDocument, profileId?: string) => profileId != null && profileId !== doc.profileId;

const cache = new WeakMap<ProfileDocument, ProfileDocument>();

export const householdAsSpending = (doc: ProfileDocument): ProfileDocument => {
  const hit = cache.get(doc);
  if (hit) return hit;
  let touched = false;
  const movements: Movement[] = doc.movements.map((m) => {
    if (m.deletedAt != null) return m;
    if (m.kind === "expense" && m.advanceFor != null) {
      touched = true;
      const { advanceFor: _advanceFor, ...rest } = m;
      return rest as ExpenseMovement;
    }
    if (m.kind !== "transfer") return m;
    const base = { id: m.id, date: m.date, note: m.note, time: m.time, createdAt: m.createdAt, updatedAt: m.updatedAt, amountMinor: m.amountMinor,
      paymentMethod: "debit" as const, categoryId: HOUSE_SPEND_CATEGORY_ID, tags: m.tags };
    // De tu cuenta hacia la casa: el adelanto con débito/Yape/Plin, o el abono.
    if (m.from.kind === "account" && !foreign(doc, m.from.profileId) && foreign(doc, m.to.profileId)) {
      touched = true;
      return { ...base, kind: "expense", accountId: m.from.id, behavior: m.forHousehold ? "flexible" : "fixed" } as ExpenseMovement;
    }
    // De la casa hacia tu cuenta: lo que la casa te devolvió baja lo que pusiste.
    if (m.to.kind === "account" && !foreign(doc, m.to.profileId) && foreign(doc, m.from.profileId)) {
      touched = true;
      return { ...base, kind: "expense", accountId: m.to.id, behavior: "flexible", refundOf: `casa:${m.id}` } as ExpenseMovement;
    }
    return m;
  });
  if (!touched) { cache.set(doc, doc); return doc; }

  const at = doc.meta?.updatedAt ?? 0;
  const categories: Category[] = doc.categories.some((c) => c.id === HOUSE_SPEND_CATEGORY_ID) ? doc.categories
    : [...doc.categories, { id: HOUSE_SPEND_CATEGORY_ID, name: "Para la casa", groupId: HOUSE_SPEND_GROUP_ID, colorRole: "other", iconKey: "housing", emoji: "🏠", updatedAt: at } as Category];
  const categoryGroups: CategoryGroup[] = (doc.categoryGroups ?? []).some((g) => g.id === HOUSE_SPEND_GROUP_ID) ? doc.categoryGroups
    : [...(doc.categoryGroups ?? []), { id: HOUSE_SPEND_GROUP_ID, name: "Casa", colorRole: "housing", emoji: "🏠", sortOrder: -1, updatedAt: at } as CategoryGroup];
  const out = { ...doc, movements, categories, categoryGroups };
  cache.set(doc, out);
  return out;
};

const HOUSE_DEPOSIT_SOURCE_ID = "aportes-casa";
const depositCache = new WeakMap<ProfileDocument, ProfileDocument>();

/** Lo mismo, visto desde la casa: lo que cada quien pone entra a su libro como
 *  transferencia y Análisis decía «Ingresos S/ 0» con los depósitos registrados.
 *  Para leer, cada aporte es un ingreso de la cuenta que lo recibe; los saldos no
 *  cambian. Lo que la casa le devuelve a alguien baja lo que se puso, igual que baja
 *  «Para la casa» en su libro: sin restarlo, el margen sumaba esa parte dos veces, en
 *  el gasto que pagó y en el depósito de quien se la repuso. */
export const depositsAsIncome = (doc: ProfileDocument): ProfileDocument => {
  const hit = depositCache.get(doc);
  if (hit) return hit;
  const isDeposit = (m: Movement) => m.kind === "transfer" && m.deletedAt == null && foreign(doc, m.from.profileId) && m.to.kind === "account" && !foreign(doc, m.to.profileId);
  const isReturn = (m: Movement) => m.kind === "transfer" && m.deletedAt == null && m.from.kind === "account" && !foreign(doc, m.from.profileId) && foreign(doc, m.to.profileId);
  const out: ProfileDocument = !doc.movements.some((m) => isDeposit(m) || isReturn(m)) ? doc : {
    ...doc,
    incomeSources: [...doc.incomeSources, { id: HOUSE_DEPOSIT_SOURCE_ID, name: "Aportes", updatedAt: doc.meta?.updatedAt ?? 0 } as IncomeSource],
    movements: doc.movements.map((m): Movement => m.kind === "transfer" && isDeposit(m)
      ? { kind: "income", id: m.id, amountMinor: m.amountToMinor ?? m.amountMinor, date: m.date, time: m.time, note: m.note, accountId: m.to.id, sourceId: HOUSE_DEPOSIT_SOURCE_ID, ...(m.linkId ? { linkId: m.linkId } : {}), createdAt: m.createdAt, updatedAt: m.updatedAt }
      : m.kind === "transfer" && isReturn(m)
        ? { kind: "income", id: m.id, amountMinor: -m.amountMinor, date: m.date, time: m.time, note: m.note, accountId: m.from.id, sourceId: HOUSE_DEPOSIT_SOURCE_ID, createdAt: m.createdAt, updatedAt: m.updatedAt }
        : m)
  };
  depositCache.set(doc, out);
  return out;
};

/** Las cuotas que arma `spreadAsQuotas`, con la fecha en que se registró la compra.
 *  Una cuota no dice que su ciclo se anotó; la compra sí, en su propia fecha. */
export const spreadQuotas = new WeakMap<Movement, string>();
const spreadCache = new WeakMap<ProfileDocument, ProfileDocument>();

/** El libro de la casa con cada compra repartida leída por su cuota en cada ciclo,
 *  como ya la leen Resumen y «Gasto por subcategoría». Solo para lecturas del gasto:
 *  los saldos y las listas que se corrigen usan el movimiento entero. Lo que puso
 *  quien la pagó (`depositsAsIncome`) se reparte igual: entero en el primer ciclo, una
 *  refrigeradora en 10 cuotas dejaba 9 décimos como margen de ese ciclo. */
export const spreadAsQuotas = (doc: ProfileDocument): ProfileDocument => {
  const hit = spreadCache.get(doc);
  if (hit) return hit;
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const isSpread = (m: Movement): m is ExpenseMovement => m.kind === "expense" && m.deletedAt == null && (m.householdSpread?.count ?? 0) >= 2;
  const spreads = new Map(doc.movements.filter(isSpread).filter((m) => m.linkId).map((m) => [m.linkId, m.householdSpread!]));
  const inQuotas = <T extends Movement>(m: T, spread: { count: number; startCycle: string }, over: Partial<T>): T[] =>
    splitMinor(m.amountMinor, spread.count).map((amountMinor, index) => {
      const quota: T = { ...m, ...over, id: `${m.id}:${index + 1}`, amountMinor,
        date: financialMonthRange(monthKeyOf(addMonths(`${spread.startCycle}-01`, index)), startDay).startDate };
      spreadQuotas.set(quota, m.date);
      return quota;
    });
  const out: ProfileDocument = !doc.movements.some(isSpread) ? doc : {
    ...doc,
    movements: doc.movements.flatMap((m): Movement[] => {
      if (isSpread(m)) {
        const { householdSpread, splits: _splits, installments: _installments, ...rest } = m;
        return inQuotas<ExpenseMovement>(rest, householdSpread!, { behavior: "fixed" });
      }
      const paid = m.kind === "income" && m.sourceId === HOUSE_DEPOSIT_SOURCE_ID && m.deletedAt == null ? spreads.get(m.linkId) : undefined;
      return paid ? inQuotas(m, paid, {}) : [m];
    })
  };
  spreadCache.set(doc, out);
  return out;
};
