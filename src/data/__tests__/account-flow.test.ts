import { describe, expect, it } from "vitest";
import { accountFlow } from "../accountFlow";
import { accountBalance, monthlyCashLowPoints, cashTrajectory } from "../selectors";
import { categoryReading } from "../readings";
import { account, card, emptyDoc, expense, goal, income, transfer } from "./helpers";
import type { LedgerRef } from "../model";

const range = { startDate: "2026-07-01", endDate: "2026-07-31" };
const casa = { kind: "account", id: "comun", profileId: "casa" } as LedgerRef;
const own = (id: string, kind: LedgerRef["kind"] = "account"): LedgerRef => ({ kind, id });
const doc = emptyDoc({
  accounts: [account("sueldo", "PEN", 100_000), account("usd", "USD", 5_000)],
  creditCards: [card("visa")],
  savingsGoals: [goal("viaje")],
  movements: [
    income({ amountMinor: 500_000, accountId: "sueldo", sourceId: "s" }),
    expense({ amountMinor: 20_000, accountId: "sueldo", date: "2026-07-03" }),
    expense({ amountMinor: 3_000, accountId: "sueldo", date: "2026-07-04", refundOf: "x" }),
    expense({ amountMinor: 9_000, paymentMethod: "credit", cardId: "visa", date: "2026-07-04" }),
    transfer({ amountMinor: 60_000, date: "2026-07-05", from: own("sueldo"), to: own("visa", "card") }),
    transfer({ amountMinor: 37_000, amountToMinor: 10_000, date: "2026-07-06", from: own("sueldo"), to: own("usd") }),
    transfer({ amountMinor: 80_000, date: "2026-07-07", from: own("sueldo"), to: casa }),
    transfer({ amountMinor: 5_000, date: "2026-07-08", from: casa, to: own("sueldo") }),
    expense({ amountMinor: 1_000, accountId: "sueldo", date: "2026-07-30" })
  ]
});

describe("lo que entró y salió de una cuenta", () => {
  it("explica su saldo: inicial + entró − salió = saldo de hoy", () => {
    for (const id of ["sueldo", "usd"]) {
      const flow = accountFlow(doc, id, range, "2026-07-20");
      expect(accountBalance(doc, id, "2026-06-30") + flow.inMinor - flow.outMinor, id).toBe(accountBalance(doc, id, "2026-07-20"));
    }
  });

  it("una cuenta en dólares cuenta lo suyo, en su moneda", () => {
    expect(accountFlow(doc, "usd", range, "2026-07-20")).toEqual({ inMinor: 10_000, outMinor: 0, transferInMinor: 10_000, transferOutMinor: 0 });
  });

  it("lo que cambió de lugar va aparte; lo de la casa no, porque es gasto tuyo", () => {
    const flow = accountFlow(doc, "sueldo", range, "2026-07-20");
    expect(flow).toEqual({ inMinor: 508_000, outMinor: 197_000, transferInMinor: 0, transferOutMinor: 97_000 });
  });
});

describe("con cuánto empezó el ciclo", () => {
  const [punto] = monthlyCashLowPoints(doc, "2026-07", 1, "PEN", "2026-07-20");
  it("es la víspera, igual en «Saldo mínimo» y en el gráfico del saldo", () => {
    // El sueldo cae el día 1: antes «empezaste con» ya lo traía dentro.
    expect(punto.openingMinor).toBe(100_000);
    expect(punto.openingMinor).toBe(cashTrajectory(doc, "2026-07", "PEN", "2026-07-20").openingBalanceMinor);
  });
  it("un ciclo que aún no empieza no tiene mínimo", () => {
    expect(monthlyCashLowPoints(doc, "2026-08", 1, "PEN", "2026-07-20")[0].observed).toBe(false);
  });
});

describe("la cuota de un gasto repartido se compara con la del ciclo pasado", () => {
  const spread = emptyDoc({
    accounts: [account("a")],
    movements: [{ ...expense({ amountMinor: 90_000, accountId: "a", date: "2026-06-10" }), householdSpread: { count: 3, startCycle: "2026-06" } }]
  });
  const lee = (month: string, today: string) => categoryReading(spread, month, "expense", "PEN", today);
  it("primer ciclo sin comparación, los siguientes iguales, y al terminar baja", () => {
    expect([lee("2026-06", "2026-06-20").totalMinor, lee("2026-06", "2026-06-20").previousToDateMinor]).toEqual([30_000, 0]);
    expect([lee("2026-07", "2026-07-20").totalMinor, lee("2026-07", "2026-07-20").previousToDateMinor]).toEqual([30_000, 30_000]);
    expect([lee("2026-09", "2026-09-20").totalMinor, lee("2026-09", "2026-09-20").previousToDateMinor]).toEqual([0, 30_000]);
  });
});
