import { describe, expect, it } from "vitest";
import { closedExpenseMonths } from "../selectors";
import { account, emptyDoc, expense } from "./helpers";

/* El mes en curso no puede promediarse a sí mismo.
 *
 * Con un solo gasto registrado y el mes todavía abierto, el «promedio
 * mensual» es ese gasto, y una cobertura calculada contra él anuncia que el
 * saldo dura años. Medido en el libro de prueba de la demo: S/ 6.70 de gasto daban
 * «tu saldo cubre 92.9 meses», mientras el panel de liquidez de la MISMA
 * pantalla decía «Cobertura actual · Sin base». */
const doc = (fechas: string[]) => emptyDoc({
  accounts: [account("a1", "PEN", 100000)],
  movements: fechas.map((date, i) => expense({ id: `e${i}`, amountMinor: 1000, date, accountId: "a1", categoryId: "c1" }))
});

describe("closedExpenseMonths", () => {
  it("no cuenta el mes en curso, aunque tenga gasto", () => {
    expect(closedExpenseMonths(doc(["2026-09-10"]), "PEN", "2026-09-21")).toEqual([]);
  });

  it("cuenta un mes ya cerrado con gasto", () => {
    expect(closedExpenseMonths(doc(["2026-07-10", "2026-09-10"]), "PEN", "2026-09-21")).toEqual(["2026-07"]);
  });

  it("el último día del mes todavía es mes en curso: cierra cuando ya pasó", () => {
    expect(closedExpenseMonths(doc(["2026-08-10"]), "PEN", "2026-08-31")).toEqual([]);
    expect(closedExpenseMonths(doc(["2026-08-10"]), "PEN", "2026-09-01")).toEqual(["2026-08"]);
  });

  it("un mes cerrado SIN gasto no sirve de base", () => {
    expect(closedExpenseMonths(doc([]), "PEN", "2026-09-21")).toEqual([]);
  });

  it("no mezcla monedas: un gasto en otra moneda no da base en PEN", () => {
    const mixto = emptyDoc({
      accounts: [account("usd", "USD", 100000)],
      movements: [expense({ id: "e1", amountMinor: 1000, date: "2026-07-10", accountId: "usd", categoryId: "c1" })]
    });
    expect(closedExpenseMonths(mixto, "PEN", "2026-09-21")).toEqual([]);
    expect(closedExpenseMonths(mixto, "USD", "2026-09-21")).toEqual(["2026-07"]);
  });
});
