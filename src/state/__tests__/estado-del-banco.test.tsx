/* Anotar lo que dice el estado de cuenta del banco (dic. 2026). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { bankMinimumLeft, cardDebt, cardDebtBreakdown, convertDocumentTo, currentStatementBalance, knownCashForecast, nextDueDate, nextStatementAccruing, overdueStatement, statementTotalAt } from "../../data/selectors";
import { validateDocumentIntegrity } from "../../data/validate";
import { documentSchema } from "../../data/schema";
import { cardViews } from "../views";
import { cardDuesInCycle } from "../cardDues";
import { reminderMessage } from "../../lib/dueReminder";
import { CardStatementForm } from "../../components/CardStatementForm";
import { PartialPaymentNotice, BankStatementSection } from "../../components/BankStatement";
import { feesCategoryId } from "../../components/CardStatementForm";
import { CardPayForm } from "../../components/CardPayForm";
import { ref } from "../../data/__tests__/helpers";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-20T15:00:00Z")); });
afterEach(() => vi.useRealTimers());

const doc = (s: FlowStore) => s.getSnapshot().document;
/* Cierra el 10, paga el 5. S/ 1,000 comprados en noviembre: estado del 10 dic,
   que se paga el 5 de enero. */
const preparado = (closingDay = 10, dueDay = 5) => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 1_000_000, openingAsOf: "2026-01-01" } as never);
  s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", currencies: ["PEN", "USD"], creditLimitMinor: 900_000, closingDay, dueDay, openingAsOf: "2026-01-01" });
  s.addMovement({ kind: "expense", amountMinor: 100_000, date: "2026-11-20", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "other", behavior: "flexible" });
  return s;
};
const pagar = (s: FlowStore, amountMinor: number, date: string) => s.payCard({ kind: "transfer", amountMinor, date, from: ref("account", "bcp"), to: { kind: "card", id: "visa", currency: "PEN" } });
const anotar = (s: FlowStore, over = {}) => s.saveCardStatement("visa", { closeOn: "2026-12-10", totalMinorByCurrency: { PEN: 104_530 }, minimumMinorByCurrency: { PEN: 9_000 }, differenceCategoryId: "fees", ...over });

describe("la diferencia con el banco", () => {
  it("se guarda como gasto del cierre y la deuda queda en lo que dice el papel", () => {
    const s = preparado();
    expect(statementTotalAt(doc(s), "visa", "2026-12-10")).toBe(100_000);
    expect(anotar(s)).toBe(true);
    expect([cardDebt(doc(s), "visa"), currentStatementBalance(doc(s), "visa")]).toEqual([104_530, 104_530]);
    const extra = doc(s).movements.find((m) => m.date === "2026-12-10")!;
    expect(extra).toMatchObject({ amountMinor: 4_530, categoryId: "fees", cardId: "visa" });
    expect(validateDocumentIntegrity(doc(s)).errors).toEqual([]);
    expect(documentSchema.safeParse(doc(s)).success).toBe(true);
  });
  it("corregir el mismo cierre reemplaza el gasto, y quitarlo lo borra", () => {
    const s = preparado();
    anotar(s); anotar(s, { totalMinorByCurrency: { PEN: 102_000 } });
    expect(cardDebt(doc(s), "visa")).toBe(102_000);
    expect(doc(s).creditCards[0]!.statements).toHaveLength(1);
    expect(s.removeCardStatement("visa", "2026-12-10")).toBe(true);
    expect(cardDebt(doc(s), "visa")).toBe(100_000);
    expect(doc(s).creditCards[0]!.statements).toBeUndefined();
  });
  it("si el banco cobra menos, o se elige no registrarla, nada cambia", () => {
    const s = preparado();
    anotar(s, { totalMinorByCurrency: { PEN: 80_000 } });
    expect(cardDebt(doc(s), "visa")).toBe(100_000);
    anotar(s, { differenceCategoryId: undefined });
    expect(cardDebt(doc(s), "visa")).toBe(100_000);
  });
  it("un pago hecho después del cierre no cuenta como diferencia", () => {
    const s = preparado();
    pagar(s, 50_000, "2026-12-15");
    anotar(s);
    expect(cardDebt(doc(s), "visa")).toBe(54_530);
  });
  it("tras un punto de partida posterior al cierre no se inventa una diferencia", () => {
    const s = preparado();
    s.retakeFrom({ date: "2026-12-12", cards: [{ id: "visa", debtMinorByCurrency: { PEN: 90_000 } }] });
    anotar(s);
    expect(cardDebt(doc(s), "visa")).toBe(90_000);
    expect(doc(s).creditCards[0]!.statements).toHaveLength(1);
  });
  it("con saldo a favor en la app, la diferencia lo incluye", () => {
    const s = preparado();
    pagar(s, 100_000, "2026-12-01");
    const compra = doc(s).movements.find((m) => m.kind === "expense")!;
    s.addMovement({ kind: "expense", amountMinor: 5_000, date: "2026-12-05", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "other", behavior: "flexible", refundOf: compra.id });
    expect(statementTotalAt(doc(s), "visa", "2026-12-10")).toBe(-5_000);
    anotar(s, { totalMinorByCurrency: { PEN: 0 }, minimumMinorByCurrency: undefined });
    expect(cardDebt(doc(s), "visa")).toBe(-5_000);
    anotar(s, { totalMinorByCurrency: { PEN: 3_000 }, minimumMinorByCurrency: undefined });
    expect(statementTotalAt(doc(s), "visa", "2026-12-10")).toBe(3_000);
  });
  it("una devolución posterior al cierre también baja lo vencido", () => {
    const s = preparado(1, 29); // la compra del 20 nov cierra el 1 dic y vence el 29
    const compra = doc(s).movements.find((m) => m.kind === "expense")!;
    s.addMovement({ kind: "expense", amountMinor: 100_000, date: "2026-12-15", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "other", behavior: "flexible", refundOf: compra.id });
    expect(cardDebt(doc(s), "visa")).toBe(0);
    expect(overdueStatement(doc(s), "visa", "2027-01-05")).toBeNull();
  });
  it("rechaza lo que no puede ser", () => {
    const s = preparado();
    expect(anotar(s, { minimumMinorByCurrency: { PEN: 200_000 } })).toBe(false);
    expect(anotar(s, { dueOn: "2026-12-09" })).toBe(false);
    expect(anotar(s, { closeOn: "2027-01-10" })).toBe(false);
  });
});

describe("el pago mínimo", () => {
  // Cierra el 20 y paga el 15: estado del 20 nov, vencido el 15 dic, sin cierre nuevo todavía el 18.
  it("pagado, lo que queda no está vencido y pasa al próximo estado", () => {
    const s = preparado(20, 15);
    pagar(s, 9_000, "2026-12-14");
    const hoy = "2026-12-18";
    expect(overdueStatement(doc(s), "visa", hoy)).toMatchObject({ amountMinor: 91_000, partlyPaid: true });
    s.saveCardStatement("visa", { closeOn: "2026-11-20", totalMinorByCurrency: { PEN: 100_000 }, minimumMinorByCurrency: { PEN: 9_000 } });
    expect(bankMinimumLeft(doc(s), "visa", "2026-11-20", hoy)).toBe(0);
    expect(overdueStatement(doc(s), "visa", hoy)).toBeNull();
    expect([currentStatementBalance(doc(s), "visa", hoy), nextStatementAccruing(doc(s), "visa", hoy)]).toEqual([0, 91_000]);
    const next = cardDebtBreakdown(doc(s), "visa", hoy)!.parts.find((part) => part.key === "next")!;
    expect(next.lines).toEqual([expect.objectContaining({ label: "Saldo que financia el banco", amountMinor: 91_000 })]);
    expect(cardDuesInCycle(cardViews(doc(s), hoy), { startDate: "2026-12-01", endDate: "2027-01-31" }, hoy)).toEqual([expect.objectContaining({ date: "2027-01-15", amountMinor: 91_000, overdue: false })]);
    expect(knownCashForecast(doc(s), hoy, 40).events.filter((event) => event.kind === "cardDue").map((event) => [event.date, event.amountMinor])).toEqual([["2027-01-15", 91_000]]);
    // Al cerrar el siguiente, sigue siendo lo mismo: por pagar, no vencido.
    expect(currentStatementBalance(doc(s), "visa", "2026-12-21")).toBe(91_000);
    expect(overdueStatement(doc(s), "visa", "2026-12-21")).toBeNull();
    expect(overdueStatement(doc(s), "visa", "2027-01-16")).toMatchObject({ dueOn: "2027-01-15", amountMinor: 91_000 });
  });
  it("ajustar la deuda después no hace olvidar que el mínimo se pagó", () => {
    const s = preparado(20, 15);
    pagar(s, 9_000, "2026-12-14");
    s.saveCardStatement("visa", { closeOn: "2026-11-20", totalMinorByCurrency: { PEN: 100_000 }, minimumMinorByCurrency: { PEN: 9_000 } });
    s.retakeFrom({ date: "2026-12-15", cards: [{ id: "visa", debtMinorByCurrency: { PEN: 91_000 }, statementMinorByCurrency: { PEN: 91_000 } }] });
    expect(bankMinimumLeft(doc(s), "visa", "2026-11-20", "2026-12-18")).toBe(0);
    expect(overdueStatement(doc(s), "visa", "2026-12-18")).toBeNull();
  });
  it("sin llegar al mínimo sigue vencido, y el aviso dice cuánto falta", () => {
    const s = preparado(20, 15);
    pagar(s, 5_000, "2026-12-14");
    s.saveCardStatement("visa", { closeOn: "2026-11-20", totalMinorByCurrency: { PEN: 100_000 }, minimumMinorByCurrency: { PEN: 9_000 } });
    const late = overdueStatement(doc(s), "visa", "2026-12-18")!;
    expect(late).toEqual({ dueOn: "2026-12-15", lastDueOn: "2026-12-15", statements: 1, amountMinor: 95_000, partlyPaid: true });
    expect(reminderMessage([{ label: "Visa", ...late, overdue: true, kind: "tarjeta" }], "2026-12-18", (minor) => `S/ ${minor / 100}`, (iso) => iso)).toBe("La Visa venció el 2026-12-15 con un pendiente de S/ 950.");
  });
  it("aparece en Pagar tarjeta con lo que falta de él", () => {
    const s = preparado();
    anotar(s); pagar(s, 4_000, "2026-12-18");
    const html = renderToStaticMarkup(<CardPayForm doc={doc(s)} card={cardViews(doc(s))[0]!} initialCurrency="PEN" onCurrency={() => {}} onPaid={() => {}} />);
    expect(html).toContain("Según tu estado de cuenta");
    expect(html).toContain("50.00");
  });
});

describe("la fecha y el pago de más", () => {
  it("el último día impreso manda sobre el de siempre", () => {
    const s = preparado();
    anotar(s, { dueOn: "2027-01-07" });
    expect(nextDueDate(doc(s), "visa")).toBe("2027-01-07");
    expect(overdueStatement(doc(s), "visa", "2027-01-06")).toBeNull();
    expect(overdueStatement(doc(s), "visa", "2027-01-08")?.dueOn).toBe("2027-01-07");
    expect(nextDueDate(doc(s), "visa", "2027-01-08")).toBe("2027-02-05");
  });
  it("pagar más de lo que se debe puede registrar los intereses en el mismo acto", () => {
    const s = preparado();
    s.payCard({ kind: "transfer", amountMinor: 103_000, date: "2026-12-18", from: ref("account", "bcp"), to: { kind: "card", id: "visa", currency: "PEN" } }, { amountMinor: 3_000, categoryId: "fees" });
    expect(cardDebt(doc(s), "visa")).toBe(0);
    s.undo();
    expect(cardDebt(doc(s), "visa")).toBe(100_000);
  });
  it("convertir a una moneda conserva lo anotado", () => {
    const s = preparado();
    s.saveCardStatement("visa", { closeOn: "2026-12-10", totalMinorByCurrency: { PEN: 104_530, USD: 1_000 }, minimumMinorByCurrency: { PEN: 9_000 }, differenceCategoryId: "fees" });
    const conTipo = { ...doc(s), preferences: { ...doc(s).preferences, manualFxRate: { base: "PEN", rates: { USD: 4 }, asOf: "2026-12-10" } } };
    expect(convertDocumentTo(conTipo, "PEN")!.creditCards[0]!.statements![0]).toMatchObject({ totalMinorByCurrency: { PEN: 108_530 }, minimumMinorByCurrency: { PEN: 9_000 } });
  });
  it("el formulario pide los tres datos del papel, por moneda", () => {
    const html = renderToStaticMarkup(<CardStatementForm doc={doc(preparado())} card={cardViews(doc(preparado()))[0]!} onDone={() => {}} />);
    for (const text of ["Pago total en soles", "Pago mínimo en dólares", "Último día de pago", "La app calcula", "Guardar estado"]) expect(html).toContain(text);
    expect(html).not.toContain("type=\"checkbox\"");
  });
});

describe("lo que se lee después", () => {
  const aviso = (s: FlowStore, today: string) => renderToStaticMarkup(<PartialPaymentNotice doc={doc(s)} card={cardViews(doc(s), today)[0]!} today={today} onNote={() => {}} />);
  it("el aviso de pago parcial pide el estado, y con el mínimo anotado dice cuánto falta", () => {
    const s = preparado(20, 15);
    pagar(s, 5_000, "2026-12-14");
    expect(aviso(s, "2026-12-18")).toContain("Registrar estado del banco");
    expect(aviso(s, "2026-12-18")).not.toContain("dic..");
    s.saveCardStatement("visa", { closeOn: "2026-11-20", totalMinorByCurrency: { PEN: 100_000 } });
    expect(aviso(s, "2026-12-18")).toContain("Registrar pago mínimo");
    s.saveCardStatement("visa", { closeOn: "2026-11-20", totalMinorByCurrency: { PEN: 100_000 }, minimumMinorByCurrency: { PEN: 9_000 } });
    expect(aviso(s, "2026-12-18")).toContain("40.00");
    expect(aviso(s, "2026-12-18")).not.toContain("<button");
    pagar(s, 4_000, "2026-12-15");
    expect(aviso(s, "2026-12-18")).toBe("");
  });
  it("lo anotado muestra lo pagado, el mínimo y la diferencia registrada", () => {
    const s = preparado();
    anotar(s); pagar(s, 9_000, "2026-12-18");
    const html = renderToStaticMarkup(<BankStatementSection doc={doc(s)} card={cardViews(doc(s))[0]!} today="2026-12-20" />);
    for (const text of ["Mínimo cubierto", "Pagaste", "Vence en 16 días", "Diferencia registrada", "Intereses y comisiones"]) expect(html).toContain(text);
  });
  it("sin categoría de comisiones propone Otros, no la primera de la lista", () => {
    const base = doc(preparado());
    expect(feesCategoryId({ ...base, categories: base.categories.filter((category) => category.id !== "fees") })).toBe("other");
  });
});
