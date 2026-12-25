import { describe, expect, it } from "vitest";
import { summaryCurrencyOf } from "../selectors";
import type { ProfileDocument, RecurringRule } from "../model";

const now = 1_789_900_000_000;

const doc = (accounts: ProfileDocument["accounts"]): ProfileDocument => ({
  profileId: "p", movements: [], accounts, creditCards: [], loans: [], paymentInstruments: [],
  savingsGoals: [], savingsAllocations: [], incomeSources: [], categories: [], categoryGroups: [],
  recurringRules: [], householdPlan: [], householdAgreements: [], categoryRules: [], assets: [], movementComments: [], refundNotices: [], juntas: [], preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: now },
  meta: { updatedAt: now, schemaVersion: 3 }
});

const account = (id: string, currency: string) => ({
  id, name: id, kind: "bank" as const, currency, openingBalanceMinor: 0, openingAsOf: "2026-01-01",
  colorRole: "savings" as const, iconKey: "bank" as const, holderProfileIds: [], updatedAt: now
});

const rule = (id: string, accountId?: string): RecurringRule => ({
  id, label: id, type: "expense", amountMinor: 10_000, cadence: "monthly",
  startDate: "2026-09-01", accountId, updatedAt: now
});

describe("la moneda del resumen de recurrentes", () => {
  /* El caso que dejaba la pantalla en blanco, y que no es raro: es el estado de
   * cualquiera que ya declaró una cuenta y todavía no creó ninguna regla. */
  it("no se cae con cuentas y sin reglas", () => {
    expect(summaryCurrencyOf(doc([account("a", "USD")]), [])).toBe("PEN");
  });

  it("tampoco se cae si ninguna regla declara cuenta", () => {
    expect(summaryCurrencyOf(doc([account("a", "USD")]), [rule("r1"), rule("r2")])).toBe("PEN");
  });

  it("ni cuando la regla apunta a una cuenta que ya no existe", () => {
    expect(summaryCurrencyOf(doc([account("a", "USD")]), [rule("r1", "borrada")])).toBe("PEN");
  });

  it("toma la moneda de la primera regla que sí declara cuenta", () => {
    const d = doc([account("a", "USD"), account("b", "PEN")]);
    expect(summaryCurrencyOf(d, [rule("r1"), rule("r2", "a"), rule("r3", "b")])).toBe("USD");
  });
});
