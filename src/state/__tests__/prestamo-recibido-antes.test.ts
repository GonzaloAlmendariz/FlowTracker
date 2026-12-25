/* 2026-12-25 · Un préstamo de antes no aumenta ninguna cuenta, y el dinero que un
 * saldo ya traía no se cuenta otra vez. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, loanBalance, netWorthByCurrency } from "../../data/selectors";
import { validateDocumentIntegrity } from "../../data/validate";
import { addDays, todayISO } from "../../data/dates";

const HOY = todayISO();
const AYER = addDays(HOY, -1);
const preparado = () => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 80_000, openingAsOf: HOY });
  return s;
};
const doc = (s: FlowStore) => s.getSnapshot().document;
const prestamo = { id: "p", name: "Préstamo de Rocco", lenderName: "Rocco", lenderKind: "person" as const, currency: "PEN", openingBalanceMinor: 20_000, openingAsOf: HOY, schedule: [] };

describe("préstamo recibido antes", () => {
  it("no aumenta la cuenta, y corregirlo quita lo que se sumó", () => {
    const s = preparado();
    expect(s.upsertLoan(prestamo, { accountId: "bcp", amountMinor: 20_000, date: HOY })).toBe(true);
    expect(accountBalance(doc(s), "bcp")).toBe(100_000);
    expect(doc(s).movements[0]!.note).toBe("Préstamo de Rocco");
    expect(s.upsertLoan(prestamo, null)).toBe(true);
    expect(accountBalance(doc(s), "bcp")).toBe(80_000);
    expect(loanBalance(doc(s), "p")).toBe(20_000);
    expect(validateDocumentIntegrity(doc(s)).errors).toEqual([]);
  });
  it("un dinero anterior al saldo de la cuenta no se suma dos veces", () => {
    const s = preparado();
    s.upsertLoan({ ...prestamo, openingAsOf: AYER }, { accountId: "bcp", amountMinor: 20_000, date: AYER });
    expect(accountBalance(doc(s), "bcp")).toBe(80_000);
  });
  it("un pago anterior al saldo de la cuenta no se descuenta dos veces", () => {
    const s = preparado();
    s.upsertLoan({ ...prestamo, openingAsOf: AYER }, null);
    s.payLoan({ kind: "transfer", amountMinor: 5_000, date: AYER, from: { kind: "account", id: "bcp" }, to: { kind: "loan", id: "p" } });
    expect(accountBalance(doc(s), "bcp")).toBe(80_000);
  });
});

it("deuda en dólares: ingreso en soles, cambio a dólares y pago", () => {
  const s = preparado();
  s.upsertAccount({ id: "usd", name: "Cuenta en dólares", currency: "USD", openingBalanceMinor: 0, openingAsOf: HOY });
  expect(s.upsertLoan({ ...prestamo, currency: "USD", openingBalanceMinor: 10_000 }, null)).toBe(true);
  expect(s.addMovement({ kind: "transfer", amountMinor: 37_500, amountToMinor: 10_000, date: HOY, from: { kind: "account", id: "bcp" }, to: { kind: "account", id: "usd" } })).toBeTruthy();
  const antes = netWorthByCurrency(doc(s)).USD;
  expect(s.payLoan({ kind: "transfer", amountMinor: 10_000, date: HOY, from: { kind: "account", id: "usd" }, to: { kind: "loan", id: "p" } })).toBe(true);
  expect(loanBalance(doc(s), "p")).toBe(0);
  expect(accountBalance(doc(s), "usd")).toBe(0);
  expect(netWorthByCurrency(doc(s)).USD).toBe(antes);
  expect(validateDocumentIntegrity(doc(s)).errors).toEqual([]);
});
