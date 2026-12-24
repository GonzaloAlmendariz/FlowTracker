import { describe, expect, it } from "vitest";
import { parseBankAmount, parseBankCsv, parseBankDate, reconcile } from "../reconcile";

describe("reconcile: leer el CSV del banco", () => {
  it("entiende montos y fechas peruanas", () => {
    expect(parseBankAmount("S/ 1,234.50")).toBe(123450);
    expect(parseBankAmount("-45.90")).toBe(-4590);
    expect(parseBankAmount("(45.90)")).toBe(-4590);
    expect(parseBankAmount("1.234,50")).toBe(123450);
    expect(parseBankAmount("abc")).toBeNull();
    expect(parseBankDate("05/12/2026")).toBe("2026-12-05");
    expect(parseBankDate("5-12-26")).toBe("2026-12-05");
    expect(parseBankDate("2026-12-05")).toBe("2026-12-05");
  });
  it("encuentra la cabecera aunque no esté arriba, con ; y columnas Cargo/Abono", () => {
    const csv = [
      "Movimientos de la tarjeta",
      "Periodo;Diciembre 2026",
      "Fecha de operación;Descripción;Cargo;Abono",
      "03/12/2026;NETFLIX.COM;47.90;",
      "05/12/2026;PAGO TARJETA;;283.33",
      "linea rota;;;"
    ].join("\n");
    const r = parseBankCsv(csv);
    expect(r.rows).toEqual([
      { date: "2026-12-03", description: "NETFLIX.COM", amountMinor: 4790 },
      { date: "2026-12-05", description: "PAGO TARJETA", amountMinor: -28333 }
    ]);
    expect(r.skipped).toBe(1);
  });
  it("separa soles y dólares, y lee fechas con el mes en letras", () => {
    const r = parseBankCsv("Fecha,Descripción,Moneda,Monto\n5 feb 2026,Hosting,US$,12.00\n06/02/2026,Mercado,S/,45.00");
    expect(r.rows).toEqual([
      { date: "2026-02-05", description: "Hosting", amountMinor: 1200, currency: "USD" },
      { date: "2026-02-06", description: "Mercado", amountMinor: 4500, currency: "PEN" }
    ]);
  });
  it("omite una fecha que no existe", () => {
    const r = parseBankCsv("Fecha,Descripción,Monto\n31/02/2026,Mercado,45.00\n28/02/2026,Taxi,9.00");
    expect(r.rows.map((row) => row.date)).toEqual(["2026-02-28"]);
    expect(r.skipped).toBe(1);
  });
  it("dice por qué no pudo leer", () => {
    expect(parseBankCsv("a,b,c\n1,2,3").error).toMatch(/cabecera/);
  });
});

describe("reconcile: cruzar con el libro", () => {
  it("empareja por monto y fecha cercana, uno a uno", () => {
    const bank = [
      { date: "2026-12-03", description: "NETFLIX", amountMinor: 4790 },
      { date: "2026-12-04", description: "TAXI", amountMinor: 1200 },
      { date: "2026-12-06", description: "TAXI", amountMinor: 1200 }
    ];
    const ledger = [
      { id: "a", date: "2026-12-02", description: "Streaming", amountMinor: 4790 },
      { id: "b", date: "2026-12-06", description: "Taxi", amountMinor: 1200 },
      { id: "c", date: "2026-12-05", description: "Café", amountMinor: 900 },
      { id: "d", date: "2026-11-01", description: "Fuera del período", amountMinor: 500 }
    ];
    const r = reconcile(bank, ledger);
    expect(r.matched.map((m) => m.ledger.id).sort()).toEqual(["a", "b"]);
    expect(r.onlyInBank).toHaveLength(1);
    expect(r.onlyInApp.map((l) => l.id)).toEqual(["c"]);
  });
});

it("con cargos y abonos por moneda, los abonos bajan la deuda y no se pierden", () => {
  const { rows, skipped } = parseBankCsv("Fecha;Descripción;Cargo S/;Abono S/;Cargo US$;Abono US$\n02/12/2026;Tienda;120.00;;;\n03/12/2026;Pago;;80.00;;\n04/12/2026;Servicio;;;15.00;\n05/12/2026;Devolución;;;;-5.00");
  expect(skipped).toBe(0);
  expect(rows.map((row) => [row.currency, row.amountMinor])).toEqual([["PEN", 12_000], ["PEN", -8_000], ["USD", 1_500], ["USD", -500]]);
});
