/* Un pago de tarjeta que adelanta cuotas las quita del final. Anotado para después,
 * la proyección las quitaba de las próximas, y el saldo previsto saltaba el día en
 * que llegaba el pago sin que nadie tocara el libro. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryAdapter } from "../repository";
import { addDays } from "../dates";
import { cardPaymentsAhead, previewPrepaidPlans } from "../selectors";
import type { Movement } from "../model";
import { account, card, emptyDoc, expense, ref, transfer } from "./helpers";
import { FlowStore } from "../../state/store";

const mediodia = (iso: string) => new Date(`${iso}T17:00:00Z`);
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(mediodia("2026-12-02")); });
afterEach(() => { vi.useRealTimers(); });

const libro = (compraMinor: number, cuotas: number) => {
  const store = new FlowStore(new MemoryAdapter());
  const doc = () => store.getSnapshot().document;
  store.upsertAccount({ ...doc().accounts.find((a) => a.id === "acc-bank")!, openingAsOf: "2026-09-01", openingBalanceMinor: 500_000 });
  store.upsertCard({ id: "visa", name: "Visa", creditLimitMinor: 900_000, currency: "PEN", closingDay: 20, dueDay: 10, openingDebtMinor: 0, openingAsOf: "2026-09-01" } as never);
  const compra = (amountMinor: number, date: string, installments?: { count: number; startMonth: string }) =>
    expect(store.addMovement({ kind: "expense", note: "Televisor", amountMinor, date, paymentMethod: "credit", cardId: "visa", categoryId: "food", behavior: "flexible", installments } as never)).toBe(true);
  const pago = (amountMinor: number, date: string) =>
    expect(store.payCard({ kind: "transfer", amountMinor, date, from: { kind: "account", id: "acc-bank" }, to: { kind: "card", id: "visa", currency: "PEN" } } as never)).toBe(true);
  compra(compraMinor, "2026-12-01", { count: cuotas, startMonth: "2026-12" });
  const ahead = (desde: string) => cardPaymentsAhead(doc(), doc().creditCards.find((c) => c.id === "visa")!, desde, "PEN")
    .filter((payment) => payment.date > "2027-01-12").map(({ date, amountMinor }) => [date, amountMinor]).sort();
  return { store, doc, compra, pago, ahead };
};

describe("un pago adelantado de tarjeta", () => {
  it("anotado para después quita las últimas cuotas, igual que el día en que llega", () => {
    const { pago, ahead } = libro(100_000, 10);
    pago(10_000, "2027-01-05");
    pago(50_000, "2027-01-12");

    const quedan = [["2027-02-10", 10_000], ["2027-03-10", 10_000], ["2027-04-10", 10_000], ["2027-05-10", 10_000]];
    expect(ahead("2027-01-12")).toEqual(quedan);
    expect(ahead("2027-01-10")).toEqual(quedan);
    expect(ahead("2026-12-22")).toEqual(quedan);
  });

  it("de dos cuotas o menos sigue bajando lo próximo", () => {
    const { pago, ahead } = libro(100_000, 10);
    pago(10_000, "2027-01-05");
    pago(20_000, "2027-01-12");
    expect(ahead("2027-01-10")).toEqual(ahead("2027-01-12"));
    expect(ahead("2027-01-10")[0]).toEqual(["2027-04-10", 10_000]);
  });

  it("se puede previsualizar cuando un ajuste de deuda ya resume la última cuota", () => {
    const { store, doc, compra } = libro(20_000, 2);
    vi.setSystemTime(mediodia("2027-01-10"));
    expect(store.retakeFrom({ date: "2027-01-10", cards: [{ id: "visa", debtMinorByCurrency: { PEN: 10_000 } }] })).toBe(true);
    vi.setSystemTime(mediodia("2027-01-11"));
    compra(5_000, "2027-01-15");
    expect(previewPrepaidPlans(doc(), "visa", "PEN", 10_000, "2027-01-11")).toEqual([]);
  });
});

/* Sin tocar el libro, lo que falta pagar en cada fecha es lo mismo hoy que mañana. */
it("los pagos por venir de una tarjeta no cambian de un día a otro", () => {
  const hoy = "2026-12-05";
  let semilla = 7;
  const entre = (a: number, b: number) => { semilla = (semilla * 1_103_515_245 + 12_345) % 2_147_483_648; return a + Math.floor((semilla / 2_147_483_648) * (b - a + 1)); };
  for (let libroN = 0; libroN < 200; libroN += 1) {
    const visa = card("visa", { closingDay: entre(1, 28), dueDay: entre(1, 28), creditLimitMinor: 9_000_000 });
    const compras = Array.from({ length: entre(1, 3) }, (_, i): Movement => {
      const date = addDays(hoy, -entre(0, 60));
      return expense({ id: `c${i}`, amountMinor: entre(1, 12) * 5_000, date, paymentMethod: "credit", cardId: "visa", installments: { count: entre(2, 10), startMonth: date.slice(0, 7) } });
    });
    const pagos = Array.from({ length: entre(1, 3) }, (): Movement => transfer({ amountMinor: entre(1, 12) * 2_500, date: addDays(hoy, entre(-30, 50)), from: ref("account", "bcp"), to: ref("card", "visa") }));
    const doc = emptyDoc({ accounts: [account("bcp", "PEN", 1_000_000)], creditCards: [visa], movements: [...compras, ...pagos] });
    let ayer: [string, number][] = [];
    for (let dia = 0; dia < 45; dia += 1) {
      const fecha = addDays(hoy, dia);
      vi.setSystemTime(mediodia(fecha));
      // Copia: las cuentas se guardan por documento y por día.
      const ahora = cardPaymentsAhead({ ...doc }, visa, fecha, "PEN").filter((p) => p.date > fecha).map((p): [string, number] => [p.date, p.amountMinor]).sort();
      if (dia) expect(ahora, `libro ${libroN}, ${fecha}`).toEqual(ayer.filter(([date]) => date > fecha));
      ayer = ahora;
    }
  }
});
