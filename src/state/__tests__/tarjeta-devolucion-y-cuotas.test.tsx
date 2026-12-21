/* Registrar una devolución y corregir las cuotas de una compra (dic. 2026). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { cardDebt, cardHistory, installmentOutlook } from "../../data/selectors";
import { commitmentsView } from "../views";
import { CardInstallmentsForm, CardRefundForm, cardPurchases, quotaInterest, refundableMinor } from "../../components/CardPurchaseForms";
import type { ExpenseMovement } from "../../data/model";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-20T15:00:00Z")); });
afterEach(() => vi.useRealTimers());

const doc = (s: FlowStore) => s.getSnapshot().document;
const preparado = () => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", currencies: ["PEN", "USD"], creditLimitMinor: 900_000, closingDay: 10, dueDay: 5, openingAsOf: "2025-01-01" });
  const compra = (note: string, amountMinor: number, date: string, over = {}) => s.addMovement({ kind: "expense", amountMinor, date, paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "other", behavior: "flexible", note, ...over });
  compra("Zapatos", 20_000, "2026-12-01"); compra("Laptop", 300_000, "2026-11-20", { installments: { count: 3, startMonth: "2026-12" } }); compra("Mesa", 5_000, "2025-06-01");
  return s;
};
const buscar = (s: FlowStore, note: string) => doc(s).movements.find((m) => m.note === note) as ExpenseMovement;

describe("la cuota que dice el banco", () => {
  it("lo que pasa de la compra es interés, y el redondeo no", () => {
    expect(quotaInterest(100_000, 12, 9_500)).toEqual({ interestMinor: 14_000 });
    expect(quotaInterest(10_000, 3, 3_333)).toEqual({ interestMinor: 0 });
    expect(quotaInterest(10_000, 3, 3_334)).toEqual({ interestMinor: 0 });
    expect(quotaInterest(10_000, 3, 3_000)).toEqual({ shortMinor: 1_000 });
  });
  it("corregir la compra cambia el plan sin perder nada más de ella", () => {
    const s = preparado();
    const { id, createdAt: _c, updatedAt: _u, ...rest } = buscar(s, "Laptop");
    expect(s.editMovement(id, { ...rest, installments: { count: 6, startMonth: "2027-01", interestMinor: 30_000 } }, { eligioMesDeCuotas: true })).toBe(true);
    expect(cardDebt(doc(s), "visa")).toBe(20_000 + 330_000 + 5_000);
    expect(installmentOutlook(doc(s), "2026-12", 12, "2026-12-20").plans[0]).toMatchObject({ count: 6, perInstallmentMinor: 55_000, paidCount: 0, nextPaidOn: "2027-02-05" });
    s.editMovement(id, { ...rest, installments: undefined });
    expect(buscar(s, "Laptop").installments).toBeUndefined();
  });
  it("Deudas › Cuotas sólo ofrece corregir las compras propias", () => {
    const s = preparado();
    expect(commitmentsView(doc(s)).plans.find((plan) => plan.label === "Laptop")!.editableOnCard).toBe("visa");
    const casa = { ...doc(s), movements: doc(s).movements.map((m) => m.note === "Laptop" ? { ...m, linkId: "lnk1" } : m) };
    expect(commitmentsView(casa).plans.find((plan) => plan.label === "Laptop")!.editableOnCard).toBeUndefined();
  });
  it("el formulario dice los intereses antes de guardar y cuándo se paga la primera", () => {
    const s = preparado();
    const html = renderToStaticMarkup(<CardInstallmentsForm doc={doc(s)} cardId="visa" movementId={buscar(s, "Laptop").id} onDone={() => {}} />);
    for (const text of ["Laptop", "Cada cuota · PEN", "La primera se paga", "Sin intereses", "Guardar cuotas"]) expect(html).toContain(text);
  });
});

describe("la devolución a la tarjeta", () => {
  it("ofrece las compras del último año, y lo ya devuelto no se vuelve a devolver", () => {
    const s = preparado();
    expect(cardPurchases(doc(s), "visa").map((m) => m.note)).toEqual(["Zapatos", "Laptop"]);
    const zapatos = buscar(s, "Zapatos");
    s.addMovement({ kind: "expense", amountMinor: 15_000, date: "2026-12-18", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "other", behavior: "flexible", refundOf: zapatos.id, note: "Devolución de Zapatos" });
    expect(refundableMinor(doc(s), zapatos)).toBe(5_000);
    expect(cardDebt(doc(s), "visa")).toBe(310_000);
    expect(cardHistory(doc(s), "visa").find((entry) => entry.type === "refund")!.label).toBe("Devolución de Zapatos");
  });
  it("con una compra en cuotas avisa que el banco puede repartirlo distinto", () => {
    const s = preparado();
    s.removeMovement(buscar(s, "Zapatos").id);
    const html = renderToStaticMarkup(<CardRefundForm doc={doc(s)} cardId="visa" onDone={() => {}} />);
    for (const text of ["Tu banco puede repartirlo de otra forma", "Registrar devolución"]) expect(html).toContain(text);
  });
  it("sin compras lo dice en vez de mostrar un formulario vacío", () => {
    const s = new FlowStore(new MemoryAdapter());
    s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", creditLimitMinor: 1, closingDay: 10, dueDay: 5 });
    expect(renderToStaticMarkup(<CardRefundForm doc={doc(s)} cardId="visa" onDone={() => {}} />)).toContain("No hay compras tuyas");
  });
});
