/* Corregir los días de una tarjeta y pagar dólares con soles (dic. 2026). */
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { accountBalance, cardCloseOf, cardDebt, cardDueForClose, cardLastClose, currentStatementBalance, installmentOutlook, nextDueDate, nextStatementAccruing, overdueStatement } from "../../data/selectors";
import { validateDocumentIntegrity } from "../../data/validate";
import { cardViews } from "../views";
import { CardPayForm } from "../../components/CardPayForm";
import { CardCrossPay } from "../../components/CardCrossPay";
import { CardDaysForm } from "../../components/CardDaysForm";
import { FinancialCalendar } from "../../components/OverviewCalendar";
import { account, card, emptyDoc, expense, ref } from "../../data/__tests__/helpers";

const doc = (s: FlowStore) => s.getSnapshot().document;
const preparado = (movimientos: Parameters<FlowStore["addMovement"]>[0][] = []) => {
  const s = new FlowStore(new MemoryAdapter());
  s.upsertAccount({ id: "bcp", name: "BCP", currency: "PEN", openingBalanceMinor: 1_000_000, openingAsOf: "2026-01-01" } as never);
  s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", currencies: ["PEN", "USD"], creditLimitMinor: 900_000, closingDay: 15, dueDay: 5, openingAsOf: "2026-01-01" });
  for (const m of movimientos) expect(s.addMovement(m)).toBe(true);
  return s;
};
const compra = (s: FlowStore, amountMinor: number, date: string, over = {}) => ({ kind: "expense" as const, amountMinor, date, paymentMethod: "credit" as const, cardId: "visa", categoryId: doc(s).categories[0]!.id, behavior: "flexible" as const, ...over });

describe("cambiar los días", () => {
  it("desde un estado en adelante, lo de antes no se mueve ni se marca vencido", () => {
    const s = preparado();
    for (const m of [compra(s, 10_000, "2026-08-18"), compra(s, 20_000, "2026-09-18")]) s.addMovement(m);
    s.addMovement({ kind: "transfer", amountMinor: 10_000, date: "2026-10-04", from: ref("account", "bcp"), to: ref("card", "visa") });
    const antes = [currentStatementBalance(doc(s), "visa", "2026-10-10"), nextStatementAccruing(doc(s), "visa", "2026-10-10")];
    expect(s.setCardCycle("visa", { closingDay: 20, dueDay: 8, fromMonth: "2026-11" })).toBe(true);
    expect([currentStatementBalance(doc(s), "visa", "2026-10-10"), nextStatementAccruing(doc(s), "visa", "2026-10-10")]).toEqual(antes);
    expect(overdueStatement(doc(s), "visa", "2026-10-10")).toBeNull();
    const visa = doc(s).creditCards[0]!;
    expect(cardLastClose(visa, "2026-10-31")).toBe("2026-10-15");
    expect(cardDueForClose(visa, "2026-10-15")).toBe("2026-11-05");
    expect(cardCloseOf(visa, "2026-10-16")).toBe("2026-11-20");
    expect(nextDueDate(doc(s), "visa", "2026-10-20")).toBe("2026-11-05");
    expect(nextDueDate(doc(s), "visa", "2026-11-06")).toBe("2026-12-08");
    expect(validateDocumentIntegrity(doc(s)).errors).toEqual([]);
  });
  it("si estaban mal escritos, corrige todo y también el primer mes de las cuotas", () => {
    const s = preparado();
    s.addMovement(compra(s, 60_000, "2026-09-18", { installments: { count: 6, startMonth: "2026-10" } }));
    s.addMovement(compra(s, 60_000, "2026-09-18", { installments: { count: 6, startMonth: "2027-01" } }));
    s.setCardCycle("visa", { closingDay: 20, dueDay: 8 });
    expect(doc(s).creditCards[0]!.pastCycles).toBeUndefined();
    const meses = doc(s).movements.map((m) => m.kind === "expense" ? m.installments?.startMonth : "").sort();
    expect(meses).toEqual(["2026-09", "2027-01"]); // la elegida a mano no se toca
    expect(installmentOutlook(doc(s), "2026-09", 24, "2026-09-19").byMonth[0]).toMatchObject({ month: "2026-09", amountMinor: 10_000 });
  });
  it("dos cambios seguidos conservan cada tramo", () => {
    const s = preparado();
    s.setCardCycle("visa", { closingDay: 20, dueDay: 8, fromMonth: "2026-06" });
    s.setCardCycle("visa", { closingDay: 31, dueDay: 25, fromMonth: "2026-10" });
    const visa = doc(s).creditCards[0]!;
    expect(["2026-05-01", "2026-06-01", "2026-09-01", "2026-10-01", "2026-11-01"].map((date) => cardCloseOf(visa, date))).toEqual(["2026-05-15", "2026-06-20", "2026-09-20", "2026-10-31", "2026-11-30"]);
  });
  it("si el estado nuevo se paga antes que el anterior, la próxima fecha es la más cercana", () => {
    const s = preparado([]);
    s.addMovement(compra(s, 10_000, "2026-10-10")); // cierra el 20 oct y se paga el 15 nov
    s.setCardCycle("visa", { closingDay: 20, dueDay: 15 });
    s.addMovement(compra(s, 5_000, "2026-11-03")); // con los días nuevos cierra el 5 nov y se paga el 10
    s.setCardCycle("visa", { closingDay: 5, dueDay: 10, fromMonth: "2026-11" });
    expect(nextDueDate(doc(s), "visa", "2026-11-01")).toBe("2026-11-10");
    expect(nextDueDate(doc(s), "visa", "2026-11-11")).toBe("2026-11-15");
    // El 12 nov sólo venció lo del estado nuevo.
    expect(overdueStatement(doc(s), "visa", "2026-11-12")).toMatchObject({ dueOn: "2026-11-10", amountMinor: 5_000 });
    expect(overdueStatement(doc(s), "visa", "2026-11-16")).toMatchObject({ amountMinor: 15_000 });
  });
  it("el calendario marca el pago del estado que toca, no el día nuevo", () => {
    const visa = card("visa", { closingDay: 20, dueDay: 8, pastCycles: [{ until: "2026-10", closingDay: 15, dueDay: 5 }] });
    const html = renderToStaticMarkup(<FinancialCalendar expanded monthKey="2026-11" doc={emptyDoc({ creditCards: [visa] })} />);
    const marcas = [...html.matchAll(/ov-cal-num">(\d+)<\/span><\/span><span class="ov-cal-event[^>]*>(Pago|Cierre)/g)].map((match) => `${match[2]} ${match[1]}`);
    expect(marcas).toEqual(["Pago 5", "Cierre 20"]);
  });
  it("no acepta un día que no existe", () => {
    const s = preparado();
    expect(s.setCardCycle("visa", { closingDay: 32, dueDay: 5 })).toBe(false);
  });
});

describe("pagar dólares con soles", () => {
  it("baja la deuda en dólares y saca los soles de la cuenta", () => {
    const s = preparado();
    s.addMovement(compra(s, 10_000, "2026-10-10", { cardCurrency: "USD" }));
    expect(s.addMovement({ kind: "transfer", amountMinor: 38_100, amountToMinor: 10_000, date: "2026-11-03", from: ref("account", "bcp"), to: { kind: "card", id: "visa", currency: "USD" } })).toBe(true);
    expect(cardDebt(doc(s), "visa", undefined, "USD")).toBe(0);
    expect(accountBalance(doc(s), "bcp", "2026-11-03")).toBe(961_900);
  });
  it("la hoja pregunta cuánto salió sólo si la cuenta está en otra moneda", () => {
    const libro = (cuentas: ReturnType<typeof account>[]) => emptyDoc({ accounts: cuentas, creditCards: [card("visa", { currency: "USD", currencies: ["USD"] })], movements: [expense({ amountMinor: 10_000, date: "2026-07-01", paymentMethod: "credit", cardId: "visa", cardCurrency: "USD" })] });
    const hoja = (d: ReturnType<typeof libro>) => renderToStaticMarkup(<CardPayForm doc={d} card={cardViews(d)[0]!} initialCurrency="USD" onCurrency={() => {}} onPaid={() => {}} />);
    expect(hoja(libro([account("soles", "PEN", 100_000)]))).toContain("Monto cargado en tu cuenta");
    expect(hoja(libro([account("soles", "PEN", 100_000), account("dolares", "USD", 100_000)]))).not.toContain("Monto cargado en tu cuenta");
  });
});

it("la hoja de días dice que lo de antes no se mueve", () => {
  const d = emptyDoc({ creditCards: [card("visa")] });
  const html = renderToStaticMarkup(<CardDaysForm card={cardViews(d)[0]!} onDone={() => {}} />);
  expect(html).toContain("Los estados anteriores conservan sus días");
  expect(html).toContain("Guardar días");
});

it("la hoja de días muestra los 31, con el de cierre y el de pago marcados", () => {
  const d = emptyDoc({ creditCards: [card("visa", { closingDay: 20, dueDay: 8 })] });
  const html = renderToStaticMarkup(<CardDaysForm card={cardViews(d)[0]!} onDone={() => {}} />);
  expect([...html.matchAll(/data-day="/g)]).toHaveLength(31);
  expect(html).toMatch(/data-day="20" aria-checked="true"[^>]*class="card-day is-closing"/);
  expect(html).toMatch(/data-day="8" aria-checked="false"[^>]*class="card-day is-due"/);
  expect(html).toMatch(/type="submit" disabled=""/); // sin cambios no hay qué guardar
});
it("el tipo de cambio se lee en soles por dólar en los dos sentidos", () => {
  const lee = (fromCurrency: string, debtCurrency: string, paidMinor: number, leftMinor: number) =>
    renderToStaticMarkup(<CardCrossPay fromCurrency={fromCurrency} debtCurrency={debtCurrency} paidMinor={paidMinor} leftMinor={leftMinor} value="" usualRate={{ base: "PEN", rates: { USD: 3.7 }, asOf: "2026-12-01" }} onChange={() => {}} />);
  expect(lee("PEN", "USD", 12_000, 45_720)).toContain(">3.810<");
  expect(lee("USD", "PEN", 45_720, 12_000)).toContain(">3.810<");
  expect(lee("PEN", "USD", 12_000, 0)).toContain(">—<");
  expect(lee("USD", "PEN", 45_720, 12_000)).toContain("Registrado en Ajustes: 3.700");
});
