import { describe, expect, it } from "vitest";
import { decodeBankFile, parseBankAmount, parseBankCsv, parseBankDate, reconcile } from "../reconcile";

describe("reconcile: leer el CSV del banco", () => {
  it("entiende montos y fechas peruanas", () => {
    expect(parseBankAmount("S/ 1,234.50")).toBe(123450);
    expect(parseBankAmount("-45.90")).toBe(-4590);
    expect(parseBankAmount("(45.90)")).toBe(-4590);
    expect(parseBankAmount("1.234,50")).toBe(123450);
    expect(parseBankAmount("abc")).toBeNull();
    expect(["S/. 1,234.50", "-S/. 45.90", "S/. 45.90-", "\u221245.90", "45.9000"].map(parseBankAmount)).toEqual([123_450, -4_590, -4_590, -4_590, 4_590]);
    // Sin decimales, los miles son miles: antes «1,500» se leía S/ 1.50.
    expect(["1,500", "1.500", "S/ 12,000"].map(parseBankAmount)).toEqual([150_000, 150_000, 1_200_000]);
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
    // De las dos, queda sola la que no tiene una compra de su día.
    expect(r.onlyInBank[0]!.date).toBe("2026-12-04");
  });
  it("dos compras del mismo monto en la semana encuentran cada una la suya", () => {
    const pago = (date: string) => ({ date, description: "Taxi", amountMinor: 1200 });
    const r = reconcile([pago("2026-12-10"), pago("2026-12-12")], [{ id: "antes", ...pago("2026-12-08") }, { id: "despues", ...pago("2026-12-11") }]);
    expect(r.matched.map((m) => [m.bank.date, m.ledger.id])).toEqual([["2026-12-10", "antes"], ["2026-12-12", "despues"]]);
    expect([r.onlyInBank, r.onlyInApp]).toEqual([[], []]);
  });
});

it("con cargos y abonos por moneda, los abonos bajan la deuda y no se pierden", () => {
  const { rows, skipped } = parseBankCsv("Fecha;Descripción;Cargo S/;Abono S/;Cargo US$;Abono US$\n02/12/2026;Tienda;120.00;;;\n03/12/2026;Pago;;80.00;;\n04/12/2026;Servicio;;;15.00;\n05/12/2026;Devolución;;;;-5.00");
  expect(skipped).toBe(0);
  expect(rows.map((row) => [row.currency, row.amountMinor])).toEqual([["PEN", 12_000], ["PEN", -8_000], ["USD", 1_500], ["USD", -500]]);
});

it("lee un archivo que no está en UTF-8, como los guarda Excel", () => {
  const texto = "Fecha;Descripción;Monto\n05/12/2026;Café;10.00";
  const bytes = (valores: number[]) => new Uint8Array(valores).buffer;
  const latin = bytes([...texto].map((letra) => letra.charCodeAt(0)));
  const utf16 = bytes([0xff, 0xfe, ...[...texto].flatMap((letra) => [letra.charCodeAt(0) & 0xff, letra.charCodeAt(0) >> 8])]);
  for (const archivo of [latin, utf16, new TextEncoder().encode(texto).buffer as ArrayBuffer]) expect(parseBankCsv(decodeBankFile(archivo)).rows).toEqual([{ date: "2026-12-05", description: "Café", amountMinor: 1_000 }]);
});

it("lee la fecha con hora y el monto con signo más, y prefiere la fecha del consumo", () => {
  const { rows, skipped } = parseBankCsv("Fecha de proceso,Fecha de consumo,Descripción,Monto\n10/12/2026 00:00,05/12/2026 10:33:20 a. m.,Café,+10.00");
  expect(skipped).toBe(0);
  expect(rows).toEqual([{ date: "2026-12-05", description: "Café", amountMinor: 1_000 }]);
});
