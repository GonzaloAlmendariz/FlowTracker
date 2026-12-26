// Reglas puras del almacén: preguntas sobre un documento (¿esta cuenta está en
// uso?, ¿quién depende de esta categoría?, ¿cómo se devuelve lo reservado de una
// meta?) que no tocan estado ni persistencia. Viven aparte de `store.ts` para
// que se puedan probar y leer sin cargar la clase del almacén.

import type { Category, CategoryGroup, Movement, PaidWith, ProfileDocument, RecurringRule, Registry, SavingsGoal } from "../data/model";
import { addDays, compareISO } from "../data/dates";
import { HOUSE_GROUP_ID } from "../data/groupPlan";
import { recurringOccurrenceDates } from "../data/recurrenceSchedule";
import { categoryLimitOn, duesFloor, isUndatedRule, partialPayments, recurrenceMatches } from "../data/selectors";
import { validateDocumentIntegrity, validateProfileAccountHolders } from "../data/validate";


/** Las cuentas, tarjetas, categorías y fuentes que un movimiento ya usa: al
 *  editarlo siguen valiendo aunque estén archivadas (U1). */
export function idsQueUsa(movement: Movement): Set<string> {
  const ids = new Set<string>();
  const m = movement as unknown as Record<string, unknown>;
  for (const key of ["accountId", "cardId", "categoryId", "sourceId"]) if (typeof m[key] === "string") ids.add(m[key] as string);
  if (movement.kind === "transfer") { ids.add(movement.from.id); ids.add(movement.to.id); }
  if (movement.kind === "expense") for (const split of movement.splits ?? []) ids.add(split.categoryId);
  return ids;
}

/* Una devolución lleva la categoría del gasto que devuelve (`validateMovement`
 * lo exige). Al reclasificar el gasto, sus devoluciones van con él, en el mismo
 * acto. Antes el gasto con «Me lo devolvió» no se podía reclasificar desde su
 * fila («invalidaría un reembolso»), y desde la selección de varios sí, pero
 * dejaba la devolución en la categoría vieja: un documento que la revisión de
 * integridad rechaza al restaurar o sincronizar. */
export function devolucionesConSuGasto(movements: Movement[], cambiados: ReadonlySet<string>, stamp: number): Movement[] {
  const categoria = new Map<string, string>();
  for (const m of movements) if (cambiados.has(m.id) && m.kind === "expense") categoria.set(m.id, m.categoryId);
  if (!categoria.size) return movements;
  return movements.map((m) => {
    const nueva = m.deletedAt == null && m.kind === "expense" && m.refundOf ? categoria.get(m.refundOf) : undefined;
    return nueva && m.kind === "expense" && m.categoryId !== nueva ? { ...m, categoryId: nueva, updatedAt: stamp } : m;
  });
}

/* Sin descripción, un gasto se llama como su categoría. Los guardados antes
 * llevan ese nombre escrito como nota: al cambiar de categoría se retira, para
 * que no quede un «Comida» que ya es Taxi. Una nota de verdad no se toca. */
export function sinNombreViejo<T extends { note?: string }>(movement: T, nombreAnterior: string | undefined): T {
  const nota = movement.note?.trim();
  if (!nota || !nombreAnterior || nota.localeCompare(nombreAnterior.trim(), "es", { sensitivity: "base" }) !== 0) return movement;
  return { ...movement, note: undefined };
}

export function tombstone<T extends { id: string; updatedAt: number; deletedAt?: number }>(list: T[], id: string): T[] {
  const t = Date.now();
  return list.map((r) => (r.id === id ? { ...r, deletedAt: t, updatedAt: t } : r));
}

/** The medium a payer used, as the shared book can honestly hold it: a label and a
 *  kind, never a balance. Returns undefined when the payer's book is not on this
 *  device, because then there is no name to state. */
export function mediumOf(
  instrument: { method: "debit"; accountId: string; instrumentId?: string } | { method: "credit"; cardId: string; cardCurrency?: string },
  ownerProfileId: string,
  payerBase: ProfileDocument | null | undefined
): PaidWith | undefined {
  if (!payerBase) return undefined;
  if (instrument.method === "credit") {
    const card = payerBase.creditCards.find((candidate) => candidate.id === instrument.cardId && candidate.deletedAt == null);
    return card ? { ownerProfileId, label: card.name, kind: "card", ref: card.id } : undefined;
  }
  const declared = instrument.instrumentId
    ? payerBase.paymentInstruments.find((candidate) => candidate.id === instrument.instrumentId && candidate.deletedAt == null)
    : undefined;
  if (declared) return { ownerProfileId, label: declared.name, kind: declared.kind === "cash" ? "cash" : "wallet", ref: declared.id };
  const account = payerBase.accounts.find((candidate) => candidate.id === instrument.accountId && candidate.deletedAt == null);
  return account ? { ownerProfileId, label: account.name, kind: "account", ref: account.id } : undefined;
}

/** The one personal category a card advance can always anchor on. Named for what the
 *  row is — money this person put up for the house — so their own book reads true even
 *  though `isOwnSpend` keeps it out of their category totals. */
export const HOUSEHOLD_ADVANCE_CATEGORY_ID = "para-la-casa";
/* Su propio macrogrupo, y no un cajón suelto: lo que sale de tu bolsillo hacia
 * la casa es una clase de gasto distinta de las tuyas, y ponerla bajo «Sin
 * categoría» la escondía justo donde más importa mirarla. Se crean los dos a la
 * vez porque un grupo sin categoría es el mismo defecto que se acaba de
 * arreglar en el libro de la casa. */
export const HOUSEHOLD_ADVANCE_GROUP_ID = "pg-casa";
export const householdAdvanceGroup = (at: number): CategoryGroup => ({
  id: HOUSEHOLD_ADVANCE_GROUP_ID,
  name: "Casa",
  colorRole: "housing",
  emoji: "🏠",
  sortOrder: -1,
  updatedAt: at
});
export const householdAdvanceCategory = (at: number): Category => ({
  id: HOUSEHOLD_ADVANCE_CATEGORY_ID,
  name: "Para la casa",
  groupId: HOUSEHOLD_ADVANCE_GROUP_ID,
  colorRole: "other",
  iconKey: "housing",
  emoji: "🏠",
  updatedAt: at
});

/** Agrega una fila de id fijo, o repone la que se retiró: agregarla otra vez dejaba
 *  dos con el mismo id, y al sincronizar podía quedar la retirada. */
export const conFilaFija = <T extends { id: string; deletedAt?: number; updatedAt: number }>(filas: readonly T[], nueva: T): T[] => {
  const retirada = filas.find((fila) => fila.id === nueva.id);
  if (!retirada) return [...filas, nueva];
  const { deletedAt: _borrada, ...viva } = retirada;
  return [...filas.filter((fila) => fila.id !== nueva.id), { ...viva, updatedAt: nueva.updatedAt } as T];
};

export function normalizeGoalOwnership(goal: SavingsGoal, profileId: string): SavingsGoal {
  if (!goal.shared) {
    return { ...goal, shared: undefined, ownerProfileId: undefined, participantProfileIds: undefined };
  }
  const participantProfileIds = [...new Set([profileId, ...(goal.participantProfileIds ?? [])].filter(Boolean))];
  return { ...goal, shared: true, ownerProfileId: profileId, participantProfileIds };
}

export function goalBackingIntegrityError(goal: SavingsGoal, doc: ProfileDocument): string | undefined {
  if (!goal.backingAccountId) return undefined;
  const backingAccount = doc.accounts.find((account) => account.id === goal.backingAccountId && account.deletedAt == null && !account.archived);
  if (!backingAccount) return "La cuenta del ahorro no existe o está archivada.";
  if (backingAccount.currency !== goal.currency) return "El ahorro y su cuenta deben usar la misma moneda.";
  return undefined;
}

export function goalReturnPlan(doc: ProfileDocument, goalId: string, reservedMinor: number, fallbackAccountId?: string): Array<{ accountId: string; amountMinor: number }> {
  /* Vuelve en la moneda del ahorro: una cuenta en otra moneda no lo recibe tal cual. */
  const currency = doc.savingsGoals.find((goal) => goal.id === goalId)?.currency;
  const liveAccountIds = new Set(doc.accounts.filter((account) => account.deletedAt == null && !account.archived && account.currency === currency).map((account) => account.id));
  /* Neto por cuenta: lo aportado menos lo que ya volvió. Los movimientos van del
     más nuevo al más viejo, así que cortar en cero a cada paso olvidaba el
     retiro que se lee antes que su aporte. */
  const byAccount = new Map<string, number>();
  for (const movement of doc.movements) {
    if (movement.deletedAt != null || movement.kind !== "transfer") continue;
    if (movement.to.kind === "savings" && movement.to.id === goalId && movement.from.kind === "account" && liveAccountIds.has(movement.from.id)) {
      byAccount.set(movement.from.id, (byAccount.get(movement.from.id) ?? 0) + (movement.amountToMinor ?? movement.amountMinor));
    }
    if (movement.from.kind === "savings" && movement.from.id === goalId && movement.to.kind === "account" && liveAccountIds.has(movement.to.id)) {
      byAccount.set(movement.to.id, (byAccount.get(movement.to.id) ?? 0) - movement.amountMinor);
    }
  }

  let remaining = reservedMinor;
  const plan: Array<{ accountId: string; amountMinor: number }> = [];
  for (const [accountId, tracedMinor] of byAccount) {
    if (remaining <= 0 || tracedMinor <= 0) continue;
    const amountMinor = Math.min(tracedMinor, remaining);
    plan.push({ accountId, amountMinor });
    remaining -= amountMinor;
  }
  if (remaining > 0 && fallbackAccountId && liveAccountIds.has(fallbackAccountId)) {
    const fallback = plan.find((item) => item.accountId === fallbackAccountId);
    if (fallback) fallback.amountMinor += remaining;
    else plan.push({ accountId: fallbackAccountId, amountMinor: remaining });
    remaining = 0;
  }
  return remaining === 0 ? plan : [];
}

/** Otro aparato lo eliminó con su formulario abierto aquí: guardarlo no lo
 *  devolvía y la app decía que sí (R-07). */
export const yaEliminado = (lista: readonly { id: string; deletedAt?: number }[], id: string | undefined): boolean =>
  id != null && lista.some((r) => r.id === id && r.deletedAt != null);

export function prepareDocument(document: ProfileDocument, profileId: string, registry: Registry): { document: ProfileDocument; error?: string } {
  const profile = registry.profiles.find((candidate) => candidate.id === profileId);
  const sharedMembers = profile?.kind === "shared" ? [...new Set(profile.linkedProfileIds ?? [])] : [];
  const normalized: ProfileDocument = {
    ...document,
    profileId,
    accounts: document.accounts.map((account) => ({
      ...account,
      holderProfileIds: profile?.kind === "shared"
        ? [...new Set(account.holderProfileIds?.length ? account.holderProfileIds : sharedMembers)]
        : undefined
    })),
    savingsGoals: document.savingsGoals.map((goal) => normalizeGoalOwnership(goal, profileId))
  };
  const validation = validateDocumentIntegrity(normalized);
  if (!validation.ok) return { document: normalized, error: validation.errors[0] };
  const holderValidation = validateProfileAccountHolders(normalized, registry);
  if (!holderValidation.ok) return { document: normalized, error: holderValidation.errors[0] };
  return { document: normalized };
}

export function accountInUse(doc: ProfileDocument, accountId: string): boolean {
  return doc.movements.some((m) => {
    if (m.deletedAt != null) return false;
    if (m.kind === "income") return m.accountId === accountId;
    if (m.kind === "expense") return m.accountId === accountId;
    return (m.from.kind === "account" && m.from.id === accountId) || (m.to.kind === "account" && m.to.id === accountId);
  });
}

/* Quién sigue usando una cuenta, tarjeta o categoría, además de los
 * movimientos: los gastos e ingresos fijos, las metas y las reglas
 * automáticas. Retirar algo que ellos usan dejaba el documento inválido
 * (`validateDocumentIntegrity` lo rechaza) y con eso la sincronización y la
 * restauración quedaban bloqueadas. Devuelve la frase que lo explica, o nada. */
export function dependientesVivos(doc: ProfileDocument, que: { account?: string; card?: string; category?: string }): string | undefined {
  const reglas = doc.recurringRules.filter((r) => r.deletedAt == null && (
    (que.account != null && r.accountId === que.account)
    || (que.card != null && r.paymentMethod === "credit" && r.cardId === que.card)
    || (que.category != null && r.type !== "income" && r.categoryId === que.category)
  ));
  const metas = que.account == null ? [] : doc.savingsGoals.filter((g) => g.deletedAt == null && !g.archived && g.backingAccountId === que.account);
  const automaticas = que.category == null ? [] : (doc.categoryRules ?? []).filter((r) => r.deletedAt == null && r.categoryId === que.category);
  const partes = [
    ...reglas.map((r) => `el fijo "${r.label}"`),
    ...metas.map((g) => `el ahorro "${g.name}"`),
    ...automaticas.map((r) => `la regla automática "${r.match}"`)
  ];
  if (!partes.length) return undefined;
  const lista = partes.length > 3 ? `${partes.slice(0, 3).join(", ")} y ${partes.length - 3} más` : partes.join(", ");
  return `En uso por ${lista}. Cámbialos o retíralos primero.`;
}

export function categoryInUse(doc: ProfileDocument, categoryId: string): boolean {
  return doc.movements.some((m) => {
    if (m.deletedAt != null) return false;
    if (m.kind === "income") return m.categoryId === categoryId;
    if (m.kind === "expense") return m.categoryId === categoryId || (m.splits?.some((s) => s.categoryId === categoryId) ?? false);
    return false;
  });
}

/* Fusionar una categoría en otra (plan 2027, fase 7): sus gastos, sus partes
 * de un reparto, sus fijos y sus reglas automáticas pasan a `intoId`; su
 * presupuesto se suma al de destino, y la de origen queda retirada. Todo en
 * UN documento nuevo, así que un solo «Deshacer» lo revierte y la
 * sincronización lo lleva como cambios con su `updatedAt` (LWW por registro).
 * Un reparto que ya tenía las dos categorías junta sus montos en una parte. */
export function mergeCategoryDoc(doc: ProfileDocument, fromId: string, intoId: string, stamp = Date.now()): { doc: ProfileDocument; moved: number } {
  let moved = 0;
  const movements = doc.movements.map((m): Movement => {
    if (m.deletedAt != null || m.kind !== "expense") return m;
    const touchesMain = m.categoryId === fromId;
    const touchesSplit = m.splits?.some((s) => s.categoryId === fromId) ?? false;
    if (!touchesMain && !touchesSplit) return m;
    moved += 1;
    let splits = m.splits;
    if (splits?.length) {
      const merged = new Map<string, number>();
      for (const s of splits) {
        const key = s.categoryId === fromId ? intoId : s.categoryId;
        merged.set(key, (merged.get(key) ?? 0) + s.amountMinor);
      }
      splits = [...merged].map(([categoryId, amountMinor]) => ({ categoryId, amountMinor }));
      if (splits.length < 2) splits = undefined;
    }
    /* Un reparto que queda en una sola parte es un gasto de esa subcategoría, no
       de la que tenía el gasto antes de repartirse. */
    const categoryId = touchesMain || (touchesSplit && !splits) ? intoId : m.categoryId;
    return { ...m, categoryId, splits, updatedAt: stamp };
  });
  const recurringRules = doc.recurringRules.map((r) => r.deletedAt == null && r.type !== "income" && r.categoryId === fromId ? { ...r, categoryId: intoId, updatedAt: stamp } : r);
  const categoryRules = doc.categoryRules?.map((r) => r.deletedAt == null && r.categoryId === fromId ? { ...r, categoryId: intoId, updatedAt: stamp } : r);
  const from = doc.categories.find((c) => c.id === fromId);
  const categories = doc.categories.map((c) => {
    if (c.id === fromId) return { ...c, deletedAt: stamp, updatedAt: stamp };
    if (c.id === intoId && (from?.budgetMinor || from?.budgetNext)) {
      const fromCycle = [c.budgetNext?.fromCycle, from.budgetNext?.fromCycle].filter((key): key is string => Boolean(key)).sort().at(-1);
      return {
        ...c,
        budgetMinor: (c.budgetMinor ?? 0) + (from.budgetMinor ?? 0),
        ...(fromCycle ? { budgetNext: { fromCycle, amountMinor: categoryLimitOn(c, fromCycle) + categoryLimitOn(from, fromCycle) } } : {}),
        updatedAt: stamp
      };
    }
    return c;
  });
  return { doc: { ...doc, movements, recurringRules, ...(categoryRules ? { categoryRules } : {}), categories }, moved };
}

/** Lo que hace que un pago «calce» con su fijo. Cambiarlo cambia la vara. */
const MATCHING_FIELDS = ["amountMinor", "categoryId", "sourceId", "amountVaries", "dueDay", "cadence", "startDate"] as const;

/* Editar un fijo sin reabrir lo que ya se pagó.
 *
 * Un pago anotado a mano se reconoce por su categoría y su monto. Al subir el
 * alquiler de S/ 1,500 a S/ 1,600, los pagos de 1,500 dejaban de calzar y los
 * dos últimos meses volvían como «atrasados», con su botón de registrar otra
 * vez y restados de lo disponible. Antes de cambiar la vara, los pagos que la
 * cumplían quedan atados a su fijo. */
export function editRecurringRule(doc: ProfileDocument, id: string, patch: Partial<RecurringRule>, t: number, today: string): ProfileDocument {
  const before = doc.recurringRules.find((rule) => rule.id === id);
  if (!before) return doc;
  const after: RecurringRule = { ...before, ...patch, id, updatedAt: t };
  const changes = MATCHING_FIELDS.some((field) => before[field] !== after[field]);
  const tied = new Set<string>();
  if (changes && before.deletedAt == null && !isUndatedRule(before)) {
    const floor = duesFloor(today, before.type);
    const dates = recurringOccurrenceDates(before, addDays(today, 31)).filter((date) => compareISO(date, floor) >= 0);
    /* Sólo los que calzan por concepto: uno que coincide apenas en monto y fecha
       puede ser otra cosa, y atarlo lo volvería un error permanente. */
    for (const match of recurrenceMatches(doc, before, dates).values()) if ("movementId" in match && match.rank === 2) tied.add(match.movementId);
  }
  /* Lo que se terminó de pagar en partes con el monto viejo sigue pagado. */
  if (before.partialDates?.length && before.amountMinor !== after.amountMinor) {
    const parts = partialPayments(doc, before);
    const complete = before.partialDates.filter((date) => parts.get(date)?.leftMinor === 0);
    if (complete.length) after.skippedDates = [...new Set([...(after.skippedDates ?? []), ...complete])].sort();
  }
  return {
    ...doc,
    recurringRules: doc.recurringRules.map((rule) => (rule.id === id ? after : rule)),
    movements: tied.size === 0 ? doc.movements : doc.movements.map((m) => (tied.has(m.id) && m.kind !== "transfer" ? { ...m, recurringRuleId: id, updatedAt: t } : m))
  };
}

/** Los fijos después de retirar un pago que pasa a otro libro. El pago de un fijo
 *  que se pasa a la casa ya está hecho: sin esto, su fecha volvía como atrasada y
 *  se restaba otra vez de lo disponible. Queda como omitida, igual que a mano. */
export function sinReabrirElFijo(doc: ProfileDocument, movementId: string, t: number): RecurringRule[] {
  const paid = doc.movements.find((m) => m.id === movementId);
  const rule = paid?.kind === "expense" ? doc.recurringRules.find((r) => r.id === paid.recurringRuleId && r.deletedAt == null) : undefined;
  if (!paid || !rule || isUndatedRule(rule)) return doc.recurringRules;
  const dates = recurringOccurrenceDates(rule, addDays(paid.date, 45)).filter((date) => compareISO(date, duesFloor(paid.date, rule.type)) >= 0);
  const settled = [...recurrenceMatches(doc, rule, dates)].find(([, match]) => "movementId" in match && match.movementId === movementId)?.[0];
  if (!settled) return doc.recurringRules;
  return doc.recurringRules.map((r) => (r.id === rule.id ? { ...r, skippedDates: [...new Set([...(r.skippedDates ?? []), settled])].sort(), updatedAt: t } : r));
}

/** «Empezar de cero» en el reparto: los montos de grupos y categorías vuelven a
 *  nada en UN solo cambio, para que «Deshacer» los devuelva todos. La casa no
 *  entra: no es parte del reparto. */
export function clearPlanAmounts(doc: ProfileDocument, t: number): ProfileDocument {
  const clear = <T extends { budgetMinor?: number; budgetNext?: unknown; updatedAt: number; deletedAt?: number; archived?: boolean }>(item: T, own: boolean): T =>
    own && item.deletedAt == null && !item.archived && (item.budgetMinor != null || item.budgetNext != null) ? { ...item, budgetMinor: undefined, ...(item.budgetNext != null ? { budgetNext: undefined } : {}), updatedAt: t } : item;
  return {
    ...doc,
    categoryGroups: doc.categoryGroups.map((group) => clear(group, group.id !== HOUSE_GROUP_ID)),
    categories: doc.categories.map((category) => clear(category, category.groupId !== HOUSE_GROUP_ID))
  };
}

/** Un medio de pago con movimientos no se retira: dejaría sin nombre lo ya registrado. */
export const instrumentInUse = (doc: ProfileDocument, id: string): boolean =>
  doc.movements.some((m) => m.deletedAt == null && m.kind !== "transfer" && m.instrumentId === id);

/** Un perfil sin nada registrado: solo así se puede eliminar. Las categorías y las
 *  cuentas en cero que trae de fábrica no cuentan. */
export const isBlankProfile = (doc: ProfileDocument): boolean =>
  [doc.movements, doc.creditCards, doc.loans, doc.recurringRules, doc.juntas, doc.savingsGoals, doc.savingsAllocations, doc.assets, doc.householdPlan]
    .every((rows) => !(rows ?? []).some((row: { deletedAt?: number }) => row.deletedAt == null))
  && doc.accounts.every((account) => account.deletedAt != null || (account.openingBalanceMinor === 0 && !account.checkpoints?.length));
