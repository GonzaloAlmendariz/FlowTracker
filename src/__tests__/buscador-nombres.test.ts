import { describe, expect, it } from "vitest";
import { account, card, emptyDoc, expense } from "../data/__tests__/helpers";
import { parecido } from "../lib/parecido";
import { conNombre } from "../state/conNombre";

describe("nombres parecidos", () => {
  it("no cuenta las palabras de enlace y acepta el plural", () => {
    expect(parecido("límite de gasto", "Presupuesto", "limite gasto")).toBeGreaterThan(0);
    expect(parecido("mis ahorros", "Ahorro")).toBeGreaterThan(0);
    expect(parecido("de la", "Cuenta de la casa")).toBe(0);
  });

  it("pide todas las palabras y pone primero lo que empieza así", () => {
    expect(parecido("visa dólares", "Visa")).toBe(0);
    expect(parecido("sueldo", "Sueldo")).toBeGreaterThan(parecido("sueldo", "Cuenta sueldo"));
  });

  it("con errores, perdona una letra solo en palabras largas", () => {
    expect(parecido("trajeta", "Tarjetas")).toBe(0);
    expect(parecido("trajeta", "Tarjetas", "", true)).toBeGreaterThan(0);
    expect(parecido("trajeta", "Tarjetas", "", true)).toBeGreaterThan(parecido("trajeta", "Deudas", "tarjetas", true));
    expect(parecido("prestmo", "Préstamos", "", true)).toBeGreaterThan(0);
    expect(parecido("caja", "Casa", "", true)).toBe(0);
  });
});

describe("lo que tiene nombre en el perfil", () => {
  const regla = (over: object) => ({ id: "r", label: "Luz", type: "expense", amountMinor: 8_000, cadence: "monthly", dueDay: 28, categoryId: "c", accountId: "bcp", paymentMethod: "debit", startDate: "2026-12-01", updatedAt: 1, ...over }) as never;
  const doc = emptyDoc({
    accounts: [{ ...account("bcp"), name: "Cuenta sueldo", bankName: "Interbank" }, { ...account("vieja"), archived: true }, { ...account("caja"), liquidity: "caja" } as never],
    creditCards: [{ ...card("visa"), name: "Visa" }],
    recurringRules: [regla({}), regla({ id: "fin", label: "Curso", endDate: "2026-12-05" })],
    movements: [expense({ amountMinor: 8_000, date: "2026-12-01", accountId: "bcp" } as never)]
  });
  const items = conNombre(doc, false, "2026-12-22");
  const de = (id: string) => items.find((item) => item.id === id);

  it("da su dato principal y dónde se abre", () => {
    expect(de("bcp")).toMatchObject({ kind: "cuenta", claves: "Interbank", detalle: "Saldo", route: "cuentas" });
    expect(de("visa")).toMatchObject({ kind: "tarjeta", detalle: "Sin pagos pendientes", route: "tarjetas" });
    expect(de("r")).toMatchObject({ kind: "fijo", detalle: "Gasto fijo, 28 dic.", route: "plan", tab: "fijos" });
    expect(conNombre(doc, true, "2026-12-22").find((item) => item.id === "r")?.tab).toBe("ciclo");
  });

  it("deja fuera lo archivado, lo terminado y la caja interna de la casa", () => {
    expect(["vieja", "caja", "fin"].map(de)).toEqual([undefined, undefined, undefined]);
  });
});
