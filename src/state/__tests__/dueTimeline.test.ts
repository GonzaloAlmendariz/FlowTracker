import { describe, expect, it } from "vitest";
import { dueTimeline, type TimelineDue } from "../dueTimeline";

const cycle = { startDate: "2026-12-01", endDate: "2026-12-31" };
const due = (cardId: string, date: string, overdue = false): TimelineDue => ({ cardId, date, overdue, label: cardId, color: "red" });

describe("la línea de «A pagar»", () => {
  it("junta las tarjetas del mismo día y nombra una sola vez la que debe en dos monedas", () => {
    const [mark, ...rest] = dueTimeline([due("VS", "2026-12-20"), due("VS", "2026-12-20"), due("MP", "2026-12-20")], cycle, 900);
    expect(rest).toEqual([]);
    expect(mark.label).toBe("20");
    expect(mark.cards.map((card) => card.label)).toEqual(["VS", "MP"]);
    expect(mark.hidden).toBe(0);
  });

  it("separa fechas vecinas donde caben y las junta donde no", () => {
    const dues = [due("A", "2026-12-20"), due("B", "2026-12-23")];
    expect(dueTimeline(dues, cycle, 900).map((mark) => mark.label)).toEqual(["20", "23"]);
    expect(dueTimeline(dues, cycle, 280).map((mark) => mark.label)).toEqual(["20–23"]);
  });

  it("lo vencido de ciclos anteriores va como «Antes», y como «Hasta el N» si se junta", () => {
    expect(dueTimeline([due("A", "2026-11-12", true), due("B", "2026-11-20", true)], cycle, 300)[0]).toMatchObject({ label: "Antes", overdue: true });
    expect(dueTimeline([due("A", "2026-11-12", true), due("B", "2026-12-02", true)], cycle, 300).map((mark) => mark.label)).toEqual(["Hasta el 2"]);
  });

  it("con más de tres tarjetas dice cuántas faltan", () => {
    const [mark] = dueTimeline(["A", "B", "C", "D"].map((id) => due(id, "2026-12-15")), cycle, 300);
    expect(mark.cards).toHaveLength(2);
    expect(mark.hidden).toBe(2);
  });

  it("nunca se pisan ni se salen, con cualquier fecha y ancho", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 400; round += 1) {
      const width = 200 + Math.floor(random() * 900);
      const dues = Array.from({ length: 1 + Math.floor(random() * 9) }, (_, i) => {
        const day = Math.floor(random() * 40) - 9;
        const date = day < 1 ? `2026-11-${30 + day}` : `2026-12-${String(Math.min(31, day)).padStart(2, "0")}`;
        return due(`c${i}`, date, day < 11);
      });
      const marks = dueTimeline(dues, cycle, width);
      expect(marks.reduce((sum, mark) => sum + mark.cards.length + mark.hidden, 0)).toBe(dues.length);
      marks.forEach((mark, i) => {
        expect(mark.center - mark.width / 2).toBeGreaterThanOrEqual(-0.01);
        expect(mark.center + mark.width / 2).toBeLessThanOrEqual(width + 0.01);
        if (i) expect(mark.center - mark.width / 2).toBeGreaterThan(marks[i - 1].center + marks[i - 1].width / 2);
      });
    }
  });
});
