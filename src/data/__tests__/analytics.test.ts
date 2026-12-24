/* Análisis › Resumen: las cifras deben sumar, y el análisis debe existir desde el
   primer ciclo. Todos los datos son inventados. */
import { describe, expect, it } from "vitest";
import { analysisSummary, categoryInsight, categoryProjections, readTrend, splitChange } from "../analytics";
import { addDays, compareISO } from "../dates";
import type { ProfileDocument } from "../model";
import { account, emptyDoc, expense, income } from "./helpers";

const buy = (date: string, amountMinor: number, categoryId = "food", over: Parameters<typeof expense>[0] | object = {}) =>
  expense({ date, amountMinor, categoryId, accountId: "bank", note: `${categoryId} ${date}`, ...over });
const fixed = (date: string, amountMinor: number, note: string) => buy(date, amountMinor, "home", { behavior: "fixed", note });
const salary = (date: string, amountMinor = 400_000) => income({ date, amountMinor, accountId: "bank", sourceId: "job" });
const book = (...movements: ProfileDocument["movements"]) => emptyDoc({ accounts: [account("bank")], movements });
const daily = (from: string, to: string, make: (date: string, index: number) => ProfileDocument["movements"][number]) => {
  const rows: ProfileDocument["movements"] = [];
  for (let date = from, index = 0; compareISO(date, to) <= 0; date = addDays(date, 1), index += 1) rows.push(make(date, index));
  return rows;
};
const total = (rows: readonly { deltaMinor: number }[]) => rows.reduce((sum, row) => sum + row.deltaMinor, 0);
const analyse = (doc: ProfileDocument, monthKey: string, today: string) => analysisSummary(doc, monthKey, "PEN", today);

/** De enero a junio de 2026: delivery sube cada ciclo, el resto se repite. */
const history = () => book(
  ...[1, 2, 3, 4, 5, 6].flatMap((month) => {
    const key = `2026-${String(month).padStart(2, "0")}`;
    const until = month === 6 ? 15 : 28;
    return [
      salary(`${key}-01`), fixed(`${key}-02`, 100_000, "Alquiler"),
      ...Array.from({ length: 9 }, (_, index) => 2 + index * 3).filter((day) => day <= until).map((day) => buy(`${key}-${String(day).padStart(2, "0")}`, 5_000)),
      ...[5, 12, 19].filter((day) => day <= until).map((day) => buy(`${key}-${String(day).padStart(2, "0")}`, 2_000 + month * 1_000, "delivery"))
    ];
  })
);

describe("el primer ciclo", () => {
  const doc = book(salary("2026-06-01"), fixed("2026-06-02", 100_000, "Alquiler"), ...daily("2026-06-01", "2026-06-20", (date, index) => buy(date, index < 13 ? 2_000 : 3_000, index % 2 ? "food" : "transport")));
  const summary = analyse(doc, "2026-06", "2026-06-20");

  it("proyecta el cierre con su propio ritmo, y las partes suman", () => {
    expect(summary.reference).toEqual([]);
    const { projection } = summary;
    expect(projection).toBeDefined();
    expect(projection!.spentMinor + projection!.fixedPendingMinor + projection!.variableRestMinor).toBe(projection!.projectedMinor);
    // 47 000 variables en 20 días: 2 350 por día, y faltan 10. El alquiler no se repite.
    expect(projection!.variableRestMinor).toBe(23_500);
    expect(projection!.lowMinor).toBeLessThanOrEqual(projection!.projectedMinor);
    expect(projection!.highMinor).toBeGreaterThanOrEqual(projection!.projectedMinor);
  });
  it("compara la última semana con la anterior", () => {
    expect(summary.change?.basis).toBe("week");
    expect(summary.change?.deltaMinor).toBe(7_000);
    expect(total(summary.change!.rows)).toBe(7_000);
  });
  it("trae tramos, compras mayores y el balance del ciclo", () => {
    expect(summary.trendBasis).not.toBe("cycle");
    expect(summary.buckets.length).toBeGreaterThan(1);
    expect(summary.largest).toHaveLength(4);
    expect(summary.balances).toHaveLength(1);
    expect(summary.balances[0]).toMatchObject({ projected: true, incomeMinor: 400_000 });
  });
});

describe("empezar a mitad de ciclo", () => {
  it("mide el ritmo desde el primer registro, no desde el día 1", () => {
    const summary = analyse(book(...daily("2026-06-16", "2026-06-20", (date) => buy(date, 1_000))), "2026-06", "2026-06-20");
    expect(summary.projection?.variableRestMinor).toBe(10_000);
  });
  it("no proyecta con uno o dos días", () => {
    const summary = analyse(book(buy("2026-06-19", 1_000), buy("2026-06-20", 1_000)), "2026-06", "2026-06-20");
    expect(summary.projection).toBeUndefined();
    expect(summary.spentMinor).toBe(2_000);
  });
  it("un ciclo empezado a la mitad no sirve de referencia", () => {
    const summary = analyse(book(...daily("2026-05-16", "2026-06-20", (date) => buy(date, 1_000))), "2026-06", "2026-06-20");
    expect(summary.reference).toEqual([]);
  });
  it("un ciclo con tres semanas sin registros tampoco", () => {
    const summary = analyse(book(buy("2026-05-01", 1_000), buy("2026-05-28", 1_000), ...daily("2026-06-01", "2026-06-20", (date) => buy(date, 1_000))), "2026-06", "2026-06-20");
    expect(summary.reference).toEqual([]);
  });
});

describe("con varios ciclos", () => {
  const doc = history();
  const summary = analyse(doc, "2026-06", "2026-06-15");

  it("usa los ciclos cerrados como referencia", () => {
    expect(summary.reference).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"]);
    expect(summary.average?.cycles).toBe(3);
    expect(summary.trendBasis).toBe("cycle");
    expect(summary.buckets).toHaveLength(6);
    expect(summary.balances).toHaveLength(6);
  });
  it("compara con el ciclo anterior al mismo día y no contra el ciclo entero", () => {
    expect(summary.change).toMatchObject({ basis: "cycle", previousKey: "2026-05", before: { startDate: "2026-05-01", endDate: "2026-05-15" } });
    // Dos pedidos en cada lado: 8 000 contra 7 000.
    expect(summary.change!.rows).toMatchObject([{ id: "delivery", deltaMinor: 2_000, quantityMinor: 0, priceMinor: 2_000 }]);
  });
  it("reconoce un alza sostenida sin contar el ciclo en curso", () => {
    expect(summary.series.find((row) => row.id === "delivery")?.reading).toEqual({ kind: "up", run: 4 });
    expect(summary.series.find((row) => row.id === "food")?.reading).toEqual({ kind: "stable" });
  });
  it("las proyecciones por categoría suman la del total", () => {
    const parts = ["food", "delivery", "home"].map((id) => categoryInsight(doc, id, "2026-06", "PEN", "2026-06-15").projectedMinor ?? 0);
    expect(Math.abs(parts.reduce((a, b) => a + b, 0) - summary.projection!.projectedMinor)).toBeLessThanOrEqual(parts.length);
  });
  it("si el sueldo llega a fin de ciclo usa el ingreso promedio, y lo dice", () => {
    const unpaid = { ...doc, movements: doc.movements.filter((movement) => !(movement.kind === "income" && movement.date === "2026-06-01")) };
    expect(analyse(unpaid, "2026-06", "2026-06-15").balances.at(-1)).toMatchObject({ usualIncome: true, incomeMinor: 400_000 });
    expect(summary.balances.at(-1)?.usualIncome).toBeUndefined();
  });
  it("un ciclo cerrado no proyecta nada", () => {
    const past = analyse(doc, "2026-04", "2026-06-15");
    expect(past.moment).toBe("past");
    expect(past.projection?.projectedMinor).toBe(past.spentMinor);
    expect(past.balances.at(-1)?.projected).toBe(false);
  });
  it("un ciclo futuro no inventa cifras", () => {
    const future = analyse(doc, "2026-08", "2026-06-15");
    expect(future.moment).toBe("future");
    expect(future.projection).toBeUndefined();
  });
});

describe("gastos fuera de lo habitual", () => {
  const base = daily("2026-06-01", "2026-06-10", (date) => buy(date, 2_000));
  it("señala una compra muy por encima de su categoría, y no la proyecta", () => {
    const summary = analyse(book(...base, buy("2026-06-10", 30_000, "food", { id: "big" })), "2026-06", "2026-06-10");
    expect(summary.unusual).toMatchObject([{ kind: "amount", id: "big", usualMinor: 2_000 }]);
    expect(summary.projection?.variableRestMinor).toBe(40_000);
  });
  it("señala el alza de un cobro fijo", () => {
    const summary = analyse(book(...base, fixed("2026-05-05", 5_000, "Internet"), fixed("2026-06-05", 6_000, "Internet")), "2026-06", "2026-06-10");
    expect(summary.unusual).toMatchObject([{ kind: "rise", amountMinor: 6_000, usualMinor: 5_000, previousDate: "2026-05-05" }]);
  });
  it("señala un cobro repetido el mismo día, salvo que sea costumbre", () => {
    const twice = (date: string) => [buy(date, 4_000, "transport", { note: "Grifo" }), buy(date, 4_000, "transport", { note: "Grifo" })];
    expect(analyse(book(...base, ...twice("2026-06-08")), "2026-06", "2026-06-10").unusual).toMatchObject([{ kind: "repeat", times: 2, usualMinor: 4_000 }]);
    expect(analyse(book(...base, ...twice("2026-06-08"), ...twice("2026-06-09")), "2026-06", "2026-06-10").unusual).toEqual([]);
  });
});

describe("piezas", () => {
  it("separa cantidad y monto sin perder un céntimo", () => {
    for (const [now, before] of [[{ minor: 1_001, count: 4 }, { minor: 333, count: 1 }], [{ minor: 700, count: 3 }, { minor: 1_000, count: 7 }], [{ minor: 500, count: 1 }, { minor: 0, count: 0 }]] as const) {
      const { quantityMinor, priceMinor } = splitChange(now, before);
      expect(quantityMinor + priceMinor).toBe(now.minor - before.minor);
    }
  });
  it("no fuerza una tendencia con pocos tramos", () => {
    expect(readTrend([1, 2])).toEqual({ kind: "short" });
    expect(readTrend([100, 90, 80, 70])).toEqual({ kind: "down", run: 3 });
    expect(readTrend([100, 104, 98, 101])).toEqual({ kind: "stable" });
    expect(readTrend([100, 90, 100, 150])).toEqual({ kind: "above", percent: 55 });
  });
  it("un libro vacío no falla", () => {
    expect(analyse(emptyDoc(), "2026-06", "2026-06-10")).toMatchObject({ spentMinor: 0, unusual: [], largest: [] });
  });
});

describe("un gasto ya registrado con una fecha que todavía no llega", () => {
  const before = book(salary("2026-06-01"), ...daily("2026-06-01", "2026-06-20", (date) => buy(date, 2_000)));
  const after = { ...before, movements: [...before.movements, fixed("2026-06-28", 100_000, "Alquiler")] };
  const [sin, con] = [analyse(before, "2026-06", "2026-06-20").projection!, analyse(after, "2026-06", "2026-06-20").projection!];

  it("se suma entero a lo previsto y sube el día que le toca, no antes", () => {
    expect(con.spentMinor).toBe(sin.spentMinor);
    expect(con.projectedMinor - sin.projectedMinor).toBe(100_000);
    expect(con.path.find((day) => day.fixed.length)).toMatchObject({ date: "2026-06-28", fixed: [{ label: "Alquiler", amountMinor: 100_000 }] });
    expect(con.path.at(-1)!.projectedMinor).toBe(con.projectedMinor);
  });
  it("también en lo previsto de su categoría", () => {
    expect(categoryProjections(after, "2026-06", "PEN", "2026-06-20").get("home")).toBe(100_000);
    expect(categoryInsight(after, "home", "2026-06", "PEN", "2026-06-20").projectedMinor).toBe(100_000);
  });
});
