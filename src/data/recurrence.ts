export { recurringOccurrenceDates } from "./recurrenceSchedule";
import { recurringOccurrenceDates } from "./recurrenceSchedule";
import type { ExpenseMovement, ProfileDocument } from "./model";
import { validateMovement, type ExpenseInput } from "./validate";

export interface MaterializedRecurrences {
  document: ProfileDocument;
  created: number;
}

/**
 * Materialize only explicitly auto-posted expense rules. The `(ruleId, date)`
 * pair is the occurrence identity; tombstoned movements also consume that pair,
 * so deleting one occurrence acts as a durable skip and reloads cannot recreate it.
 */
export function materializeDueRecurringExpenses(
  document: ProfileDocument,
  throughDate: string,
  timestamp: number
): MaterializedRecurrences {
  let working = document;
  let created = 0;

  for (const rule of document.recurringRules) {
    if (rule.deletedAt != null || rule.type !== "expense" || rule.autoPost !== true) continue;
    if (!rule.categoryId || !rule.paymentMethod) continue;

    for (const date of recurringOccurrenceDates(rule, throughDate)) {
      const exists = working.movements.some((movement) =>
        movement.kind === "expense" && movement.recurringRuleId === rule.id && movement.date === date
      );
      if (exists) continue;

      const input: ExpenseInput = {
        kind: "expense",
        amountMinor: rule.amountMinor,
        date,
        time: rule.time,
        note: rule.label,
        paymentMethod: rule.paymentMethod,
        accountId: rule.paymentMethod === "debit" ? rule.accountId : undefined,
        cardId: rule.paymentMethod === "credit" ? rule.cardId : undefined,
        cardCurrency: rule.paymentMethod === "credit" ? rule.cardCurrency : undefined,
        paymentMedium: rule.paymentMethod === "debit" ? rule.paymentMedium : undefined,
        categoryId: rule.categoryId,
        behavior: "fixed",
        recurringRuleId: rule.id
      };
      const validation = validateMovement(input, working);
      if (!validation.ok) continue;

      const movement: ExpenseMovement = {
        ...input,
        id: `occ-${rule.id}-${date}`,
        createdAt: timestamp,
        updatedAt: timestamp
      };
      working = { ...working, movements: [movement, ...working.movements] };
      created += 1;
    }
  }

  return { document: working, created };
}
