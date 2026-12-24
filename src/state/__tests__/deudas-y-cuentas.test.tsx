/* Deudas y Cuentas (2026-12-23): lo vencido aparte, las cuotas por mes de pago,
 * el patrimonio con sus partes y conciliar sin contar dos veces. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { installmentOutlook, netWorthByCurrency } from "../../data/selectors";
import { cardViews, commitmentsView, netWorthParts } from "../views";
import { debtParts, notYetDueMinor } from "../debtParts";
import { CardPayForm } from "../../components/CardPayForm";
import { conClave, isInOpeningDebt, reconcileCard } from "../../components/CardReconcile";
import { LoansView } from "../../components/Loans";
import { InstrumentsView } from "../../components/Instruments";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-22T15:00:00Z")); });
afterEach(() => vi.useRealTimers());

const doc = (s: FlowStore) => s.getSnapshot().document;
/* Cierra el 15, paga el 5. Una compra de agosto (vencida el 5 oct.) y otra del
   20 de setiembre (estado del 15 oct., vence el 5 nov.). */
const preparado = () => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 500_000, openingAsOf: "2026-01-01" } as never);
  s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", currencies: ["PEN"], creditLimitMinor: 900_000, closingDay: 15, dueDay: 5, openingAsOf: "2026-01-01" });
  const compra = (amountMinor: number, date: string, extra = {}) => s.addMovement({ kind: "expense", amountMinor, date, paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "other", behavior: "flexible", ...extra });
  compra(10_000, "2026-08-20");
  compra(25_000, "2026-09-20");
  return { s, compra };
};

describe("lo vencido va aparte de lo que aún no vence", () => {
  it("cada parte lleva su fecha y juntas suman la deuda", () => {
    const { s } = preparado();
    const card = cardViews(doc(s))[0]!;
    const lane = card.currencyLanes[0]!;
    const parts = debtParts(card, lane);
    expect(parts.slice(0, 2).map((part) => [part.key, part.amountMinor, part.date])).toEqual([["vencido", 10_000, "2026-10-05"], ["mes", 25_000, "2026-11-05"]]);
    expect(parts.reduce((sum, part) => sum + part.amountMinor, 0)).toBe(lane.debtMinor);
    expect(notYetDueMinor(lane)).toBe(25_000);
  });
  it("pagar propone lo vencido y ofrece el mes completo", () => {
    const { s } = preparado();
    const html = renderToStaticMarkup(<CardPayForm doc={doc(s)} card={cardViews(doc(s))[0]!} initialCurrency="PEN" onCurrency={() => {}} onPaid={() => {}} />);
    expect(html).toContain("Pagar lo vencido");
    expect(html).toMatch(/value="100\.00"/);
    expect(html).toContain("350.00");
  });
  it("sin nada vencido no hay parte ni opción de vencido", () => {
    const { s } = preparado();
    s.payCard({ kind: "transfer", amountMinor: 10_000, date: "2026-10-01", from: { kind: "account", id: "bcp" }, to: { kind: "card", id: "visa", currency: "PEN" } });
    const card = cardViews(doc(s))[0]!;
    expect(debtParts(card, card.currencyLanes[0]!).map((part) => part.key)).toEqual(["mes", "proximo", "luego"]);
  });
});

describe("las cuotas se fechan por el mes en que se pagan", () => {
  it("el primer mes del gráfico es el de la próxima cuota, con el mismo total", () => {
    const { s, compra } = preparado();
    compra(60_000, "2026-10-18", { installments: { count: 3, startMonth: "2026-11" } });
    const outlook = installmentOutlook(doc(s), "2026-10", 12, "2026-10-22");
    const view = commitmentsView(doc(s), 12, "2026-10-22");
    expect(view.byMonth.map((entry) => entry.month)).toEqual(["2026-12", "2027-01", "2027-02"]);
    expect(view.plans[0]!.nextPaidOn!.slice(0, 7)).toBe(view.byMonth[0]!.month);
    const total = (list: { amountMinor: number }[]) => list.reduce((sum, entry) => sum + entry.amountMinor, 0);
    expect(total(outlook.byPaymentMonth)).toBe(total(outlook.byMonth));
  });
});

describe("el patrimonio dice de qué se compone", () => {
  it("sus partes suman el patrimonio de la moneda y lo que se debe resta", () => {
    const { s } = preparado();
    s.addAsset({ name: "Fondo", kind: "inversion", currency: "PEN", valueMinor: 200_000, date: "2026-10-01" });
    s.upsertLoan({ name: "Préstamo", currency: "PEN", openingBalanceMinor: 100_000, openingAsOf: "2026-10-01", installmentMinor: 10_000, dueDay: 10 } as never);
    const parts = netWorthParts(doc(s), "PEN", "2026-10-22");
    expect(parts.map((part) => part.key)).toEqual(["cuentas", "bienes", "tarjetas", "prestamos"]);
    expect(parts.find((part) => part.key === "tarjetas")!.minor).toBe(-35_000);
    expect(parts.reduce((sum, part) => sum + part.minor, 0)).toBe(netWorthByCurrency(doc(s), "2026-10-22").PEN);
  });
});

describe("conciliar", () => {
  const fila = (amountMinor: number, date: string) => ({ date, description: "LAPTOP", amountMinor });
  it("lo anterior a la deuda inicial ya está contado", () => {
    const { s } = preparado();
    expect(isInOpeningDebt(doc(s), "visa", "2025-12-31", "PEN")).toBe(true);
    /* El mismo día, sólo si la tarjeta empezó con deuda. */
    expect(isInOpeningDebt(doc(s), "visa", "2026-01-01", "PEN")).toBe(false);
    s.upsertCard({ id: "amex", name: "Amex", currency: "PEN", currencies: ["PEN"], creditLimitMinor: 900_000, closingDay: 15, dueDay: 5, openingAsOf: "2026-01-01", openingDebtMinor: 5_000 });
    expect(isInOpeningDebt(doc(s), "amex", "2026-01-01", "PEN")).toBe(true);
  });
  it("una compra en cuotas coincide por su precio entero y no se ofrece de nuevo", () => {
    const { s, compra } = preparado();
    compra(60_000, "2026-10-18", { installments: { count: 3, startMonth: "2026-11" } });
    const entera = reconcileCard(doc(s), "visa", "PEN", [fila(60_000, "2026-10-18")]);
    expect([entera.matchedCount, entera.onlyInBank]).toEqual([1, []]);
    expect(entera.onlyInApp).toEqual([]);
    const cuota = reconcileCard(doc(s), "visa", "PEN", [fila(20_000, "2026-12-15"), fila(7_700, "2026-12-15")]);
    expect(cuota.onlyInBank.map((item) => Boolean(item.plan))).toEqual([true, false]);
  });
  /* Al registrar una fila, las de abajo perdían la subcategoría ya elegida. */
  it("cada fila que falta conserva su clave cuando se registra otra", () => {
    const { s } = preparado();
    const rows = [fila(1_100, "2026-10-01"), fila(2_200, "2026-10-02"), fila(2_200, "2026-10-02"), fila(3_300, "2026-10-03")];
    const keys = (from: number) => conClave(reconcileCard(doc(s), "visa", "PEN", rows.slice(from)).onlyInBank).map((item) => item.key);
    expect(new Set(keys(0)).size).toBe(4);
    expect(keys(1)).toEqual(keys(0).slice(1));
  });
});

describe("un préstamo se lee y se paga sin abrir otra hoja", () => {
  it("muestra saldo, próxima cuota y pagar en la página", () => {
    const { s } = preparado();
    s.upsertLoan({ name: "Préstamo auto", currency: "PEN", openingBalanceMinor: 100_000, openingAsOf: "2026-10-12", installmentMinor: 10_000, dueDay: 10 } as never);
    const html = renderToStaticMarkup(<LoansView doc={doc(s)} />);
    expect(html).toContain("Cuota mensual");
    expect(html).toContain("Registrar pago");
    expect(html.match(/loan-list/g)).toHaveLength(1);
  });
});

describe("los medios se agrupan por la cuenta de la que salen", () => {
  it("primero los que no lo dicen", () => {
    const { s } = preparado();
    s.upsertInstrument({ name: "Yape de prueba", kind: "wallet", accountId: "bcp" } as never);
    s.upsertInstrument({ name: "Llave de prueba", kind: "transfer" } as never);
    const html = renderToStaticMarkup(<InstrumentsView doc={doc(s)} />);
    expect(html.indexOf("Llave de prueba")).toBeLessThan(html.indexOf("Yape de prueba"));
    expect(html).toContain("Sin cuenta asociada");
  });
});
