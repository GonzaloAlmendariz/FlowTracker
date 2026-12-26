/* Corregir la cuota de un préstamo que ya tiene pagos (T-127). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryAdapter } from "../../data/repository";
import { loanReading } from "../../data/selectors";
import { FlowStore } from "../store";

const en = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00-05:00`));
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const abrir = (pagos: number[]) => {
  en("2027-01-02");
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 500_000, openingAsOf: "2027-01-01" });
  s.upsertLoan({ id: "p", name: "Banco", currency: "PEN", openingBalanceMinor: 120_000, openingAsOf: "2027-01-01", installmentMinor: 20_000, dueDay: 10 });
  pagos.forEach((amountMinor, index) => {
    const date = `2027-0${index + 1}-10`;
    en(date);
    expect(s.payLoan({ kind: "transfer", amountMinor, date, from: { kind: "account", id: "bcp" }, to: { kind: "loan", id: "p" } })).toBe(true);
  });
  en("2027-03-20");
  const lee = () => loanReading(s.getSnapshot().document, "p")!;
  const cuota = (installmentMinor: number) => expect(s.upsertLoan({ id: "p", name: "Banco", currency: "PEN", installmentMinor })).toBe(true);
  return { s, lee, cuota };
};

describe("corregir la cuota de un préstamo con pagos", () => {
  it.each([25_000, 15_000])("la cuota nueva (%i) vale desde la próxima y no deja nada vencido", (nueva) => {
    const { s, lee, cuota } = abrir([20_000, 20_000, 20_000]);
    cuota(nueva);
    expect(lee()).toMatchObject({ overdue: null, nextDueDate: "2027-04-10", nextDueMinor: nueva, installmentMinor: nueva });
    expect(s.undo()).toBe(true);
    expect(lee()).toMatchObject({ nextDueMinor: 20_000, installmentMinor: 20_000 });
  });

  it("si los pagos ya calzan con la nueva, era un error al escribirla", () => {
    const { lee, cuota } = abrir([25_000, 25_000, 25_000]);
    cuota(25_000);
    expect(lee()).toMatchObject({ overdue: null, nextDueDate: "2027-04-10", nextDueMinor: 25_000 });
  });

  it("lo que ya estaba vencido sigue vencido con su monto", () => {
    const { lee, cuota } = abrir([20_000, 20_000]);
    cuota(25_000);
    expect(lee().overdue).toMatchObject({ dueOn: "2027-03-10", installments: 1, amountMinor: 20_000 });
  });

  it("volver a corregirla no cambia las anteriores", () => {
    const { lee, cuota } = abrir([20_000, 20_000, 20_000]);
    cuota(25_000);
    cuota(23_000);
    expect(lee()).toMatchObject({ overdue: null, nextDueMinor: 23_000 });
  });
});
