import { describe, expect, it } from "vitest";
import { cardDebt } from "../../data/selectors";
import { demoDocument } from "../../data/model";
import { debtCalendar } from "../debtCalendar";

describe("en qué meses se paga la deuda de las tarjetas", () => {
  const today = "2026-12-11";
  const doc = demoDocument("meses", Date.parse(`${today}T12:00:00Z`), today);
  const total = doc.creditCards.reduce((sum, card) => sum + Math.max(0, cardDebt(doc, card.id, today, "PEN")), 0);

  it("los meses suman la deuda, y lo vencido cuenta en el mes de hoy", () => {
    const calendar = debtCalendar({ doc, currency: "PEN" }, today);
    expect(calendar.totalMinor).toBe(total);
    expect(calendar.months.reduce((sum, month) => sum + month.totalMinor, 0) + calendar.laterMinor).toBe(total);
    expect(calendar.months[0]!.month).toBe("2026-12");
    expect(calendar.months[0]!.totalMinor).toBeGreaterThan(0);
  });
  it("lo que no cabe queda dicho aparte", () => {
    const calendar = debtCalendar({ doc, currency: "PEN" }, today, 2);
    expect(calendar.months).toHaveLength(2);
    expect(calendar.laterMinor).toBeGreaterThan(0);
  });
});
