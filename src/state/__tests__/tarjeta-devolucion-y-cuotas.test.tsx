/* Registrar una devolución y corregir las cuotas de una compra (dic. 2026). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { byCategory, cardDebt, cardHistory, installmentOutlook } from "../../data/selectors";
import { commitmentsView } from "../views";
import { CardInstallmentsForm, CardRefundForm, cardPurchases, planAfterRefund, quotaInterest } from "../../components/CardPurchaseForms";
import { refundableMinor } from "../../components/PurchasePicker";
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
    expect(s.editMovement(id, { ...rest, installments: { count: 6, startMonth: "2027-01", interestMinor: 30_000 } })).toBe(true);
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
    for (const text of ["Laptop", "Monto de cada cuota", "Primera cuota", "Sin intereses", "Guardar cuotas"]) expect(html).toContain(text);
  });
  it("si sólo hay gastos fijos, dice por qué no salen", () => {
    const s = new FlowStore(new MemoryAdapter());
    s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", creditLimitMinor: 900_000, closingDay: 10, dueDay: 5, openingAsOf: "2025-01-01" });
    s.addMovement({ kind: "expense", amountMinor: 14_900, date: "2026-12-01", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "other", behavior: "fixed", note: "Gimnasio" });
    const d = doc(s);
    const conFijo = { ...d, movements: d.movements.map((m) => ({ ...m, recurringRuleId: "regla" })) } as typeof d;
    expect(renderToStaticMarkup(<CardInstallmentsForm doc={conFijo} cardId="visa" onDone={() => {}} />)).toContain("Los gastos fijos no se incluyen");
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
  it("una compra repartida entre categorías se devuelve con el mismo reparto", () => {
    const s = preparado();
    s.addMovement({ kind: "expense", amountMinor: 10_000, date: "2026-12-05", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "food", behavior: "flexible", note: "Súper", splits: [{ categoryId: "food", amountMinor: 7_001 }, { categoryId: "care", amountMinor: 2_999 }] });
    const compra = buscar(s, "Súper");
    expect(s.refundCardPurchase(compra.id, { amountMinor: 3_333, date: "2026-12-10", note: "Parte" })).toBe(true);
    const parte = buscar(s, "Parte");
    expect(parte.splits!.reduce((sum, split) => sum + split.amountMinor, 0)).toBe(3_333);
    expect(s.refundCardPurchase(compra.id, { amountMinor: 6_667, date: "2026-12-11", note: "Resto" })).toBe(true);
    const neto = byCategory(doc(s), "2026-12");
    expect(neto.filter((row) => row.categoryId === "food" || row.categoryId === "care").every((row) => row.amountMinor === 0)).toBe(true);
    expect(s.refundCardPurchase(compra.id, { amountMinor: 1, date: "2026-12-12" })).toBe(false);
  });
  it("se puede devolver aunque la categoría de la compra ya esté archivada", () => {
    const s = preparado();
    const otros = doc(s).categories.find((category) => category.id === "other")!;
    expect(s.upsertCategory({ ...otros, archived: true })).toBe(true);
    expect(s.refundCardPurchase(buscar(s, "Zapatos").id, { amountMinor: 20_000, date: "2026-12-10" })).toBe(true);
    expect(cardDebt(doc(s), "visa")).toBe(300_000 + 5_000);
  });
  it("lo de otra persona o ya borrado no se devuelve", () => {
    const s = preparado();
    expect(s.refundCardPurchase("no-existe", { amountMinor: 1, date: "2026-12-10" })).toBe(false);
  });
  it("con una compra en cuotas avisa que el banco puede repartirlo distinto", () => {
    const s = preparado();
    s.removeMovement(buscar(s, "Zapatos").id);
    const html = renderToStaticMarkup(<CardRefundForm doc={doc(s)} cardId="visa" onDone={() => {}} />);
    for (const text of ["El banco puede aplicarlo de otra forma", "Registrar devolución"]) expect(html).toContain(text);
  });
  it("con varias compras no elige ninguna por su cuenta", () => {
    const s = preparado();
    const html = renderToStaticMarkup(<CardRefundForm doc={doc(s)} cardId="visa" onDone={() => {}} />);
    for (const text of ["Elige la compra", "Diciembre 2026", "Zapatos", "Laptop"]) expect(html).toContain(text);
    expect(html).not.toContain("Registrar devolución");
  });
  it("las cuotas que dice que se van son las que se van al guardar", () => {
    const s = preparado();
    const laptop = buscar(s, "Laptop");
    const antes = planAfterRefund(doc(s), laptop, 100_000)!;
    expect(planAfterRefund(doc(s), laptop, 50_000)!.removed).toBe(0);
    expect(antes.removed).toBe(1);
    expect(s.refundCardPurchase(laptop.id, { amountMinor: 100_000, date: "2026-12-20" })).toBe(true);
    expect(installmentOutlook(doc(s), "2026-12", 12, "2026-12-20").plans[0]!.refundedCount).toBe(antes.removed);
  });
  it("sin compras lo dice en vez de mostrar un formulario vacío", () => {
    const s = new FlowStore(new MemoryAdapter());
    s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", creditLimitMinor: 1, closingDay: 10, dueDay: 5 });
    expect(renderToStaticMarkup(<CardRefundForm doc={doc(s)} cardId="visa" onDone={() => {}} />)).toContain("No hay compras con esta tarjeta");
  });
});
