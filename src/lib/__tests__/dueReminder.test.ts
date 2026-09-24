import { describe, expect, it } from "vitest";
import { reminderItems, reminderMessage } from "../dueReminder";
import type { UpcomingDue } from "../../data/selectors";

const due = (label: string, dueOn: string, daysAway: number, overdue = false): UpcomingDue =>
  ({ ruleId: label, label, dueOn, amountMinor: 12000, daysAway, overdue, missedCount: overdue ? 1 : 0 });
const money = (minor: number) => `S/ ${(minor / 100).toFixed(2)}`;
const date = (iso: string) => iso.slice(8);

describe("aviso de pagos fijos al abrir la app", () => {
  it("dice lo que vence mañana en una frase", () => {
    const items = reminderItems([due("Luz", "2026-09-26", 1)], [], "2026-09-25", 3);
    expect(reminderMessage(items, "2026-09-25", money, date)).toBe("Mañana vence Luz: S/ 120.00.");
  });
  it("respeta la anticipación pedida", () => {
    expect(reminderItems([due("Luz", "2026-09-30", 5)], [], "2026-09-25", 3)).toEqual([]);
    expect(reminderItems([due("Luz", "2026-09-30", 5)], [], "2026-09-25", 7)).toHaveLength(1);
  });
  it("«No avisar» no avisa ni de lo atrasado", () => {
    expect(reminderItems([due("Luz", "2026-09-20", -5, true)], [], "2026-09-25", -1)).toEqual([]);
  });
  it("lo atrasado va primero, y el abono a la casa entra por su fecha", () => {
    const items = reminderItems([due("Internet", "2026-09-26", 1), due("Luz", "2026-09-20", -5, true)],
      [{ date: "2026-09-25", label: "Abono a la casa", amountMinor: -50000 }], "2026-09-25", 3);
    expect(items.map((item) => item.label)).toEqual(["Luz", "Abono a la casa", "Internet"]);
    expect(reminderMessage(items, "2026-09-25", money, date))
      .toBe("Tienes 3 pagos fijos cerca: Luz quedó sin registrar (vencía el 20), Abono a la casa hoy (S/ 500.00) y Internet mañana (S/ 120.00).");
  });
  it("sin nada cerca, no hay aviso", () => {
    expect(reminderMessage([], "2026-09-25", money, date)).toBeNull();
  });
});
