import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import type { ReactElement } from "react";
import { Home } from "../Home";
import { TransactionList } from "../TransactionList";
import { AccountReadings, DebtReadings, GoalReadings, MovementReadings, useReadingContext } from "../Readings";
import { countsInCategory, displayCategories, displayTransactions } from "../../state/display";
import { movementTotals } from "../../state/movementSearch";
import { categoryReading, composicionDelGasto } from "../../data/readings";
import { HOUSE_SPEND_CATEGORY_ID, householdAsSpending } from "../../data/houseSpending";
import { financialMonthRange, isWithinRange } from "../../data/dates";
import { account, card, emptyDoc, expense, goal, income, transfer } from "../../data/__tests__/helpers";
import type { Category, IncomeSource, LedgerRef } from "../../data/model";

// Las hojas viven en un portal y sin navegador no hay dónde colgarlas: aquí se lee la pantalla.
vi.mock("react-dom", async (original) => ({ ...(await original<typeof import("react-dom")>()), createPortal: () => null }));
vi.stubGlobal("document", { body: null });

/* «¿Cuánto gasté este ciclo?» tenía dos respuestas: Inicio dejaba fuera lo que
   pusiste para la casa y Movimientos y Análisis lo contaban. Aquí las cuatro
   lecturas salen del mismo libro y tienen que coincidir. */
const MES = "2026-12";
const casa = { kind: "account", id: "comun", profileId: "casa" } as LedgerRef;
const sueldo = { kind: "account", id: "sueldo" } as LedgerRef;
const category = (id: string, name: string, over: Partial<Category> = {}) => ({ id, name, colorRole: "food", iconKey: "food", updatedAt: 1, ...over }) as Category;
const doc = emptyDoc({
  accounts: [account("sueldo", "PEN", 1_000_000)],
  creditCards: [card("visa")],
  incomeSources: [{ id: "s", name: "Sueldo", updatedAt: 1 } as IncomeSource],
  categories: [category("food", "Alimentación"), category("health", "Salud"), category("vieja", "Suscripciones", { archived: true })],
  savingsGoals: [goal("viaje")],
  movements: [
    income({ amountMinor: 120_000, accountId: "sueldo", sourceId: "s", date: "2026-11-01" }),
    expense({ id: "nov", amountMinor: 288_450, accountId: "sueldo", date: "2026-11-12" }),
    income({ amountMinor: 700_000, accountId: "sueldo", sourceId: "s", date: "2026-12-01" }),
    transfer({ id: "abono", amountMinor: 80_000, date: "2026-12-05", from: sueldo, to: casa }),
    transfer({ id: "devuelto", amountMinor: 5_000, date: "2026-12-06", from: casa, to: sueldo }),
    expense({ id: "mercado", amountMinor: 12_050, paymentMethod: "credit", cardId: "visa", categoryId: HOUSE_SPEND_CATEGORY_ID, advanceFor: "casa", linkId: "l", date: "2026-12-10", forHousehold: { profileId: "casa", categoryLabel: "Comida" } }),
    expense({ id: "dividida", amountMinor: 10_000, accountId: "sueldo", date: "2026-12-12", splits: [{ categoryId: "food", amountMinor: 7_000 }, { categoryId: "health", amountMinor: 3_000 }] }),
    expense({ id: "musica", amountMinor: 200_000, accountId: "sueldo", categoryId: "vieja", date: "2026-12-13" })
  ]
});
const TOTAL = 80_000 - 5_000 + 12_050 + 10_000 + 200_000;
const rows = displayTransactions(doc);
const cycle = rows.filter((row) => isWithinRange(row.date, financialMonthRange(MES, 1)));
const categories = displayCategories(doc);
const noop = () => {};
const render = async (element: ReactElement): Promise<string> => {
  const { prelude } = await prerenderToNodeStream(element);
  let html = "";
  for await (const chunk of prelude) html += chunk;
  return text(html);
};
const text = (html: string) => html.replace(/<!--.*?-->/g, "").replace(/<(style|script)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/[\s\u00a0]+/g, " ").replace(/(\d) \./g, "$1.");
const Readings = ({ month, panel }: { month: string; panel: "gastos" | "todos" | "cuentas" | "deudas" | "metas" }) => {
  const ctx = useReadingContext(doc, month, "PEN", categories);
  return panel === "cuentas" ? h(AccountReadings, { ctx }) : panel === "deudas" ? h(DebtReadings, { ctx }) : panel === "metas" ? h(GoalReadings, { ctx }) : h(MovementReadings, { ctx, scope: panel });
};
const readings = (month: string, panel: Parameters<typeof Readings>[0]["panel"]) => render(h(Readings, { month, panel }));

beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-21T12:00:00") }); });
afterAll(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("el gasto del ciclo es uno solo en toda la app", () => {
  it("la lista de Movimientos, la lectura por categoría y su composición suman lo mismo", async () => {
    const asSpending = householdAsSpending(doc);
    expect(movementTotals(cycle).spent).toEqual([{ currency: "PEN", minor: TOTAL }]);
    expect(categoryReading(asSpending, MES, "expense", "PEN", "2026-12-21").totalMinor).toBe(TOTAL);
    expect(composicionDelGasto(asSpending, MES, "PEN", "2026-12-21").reduce((sum, row) => sum + row.amountMinor, 0)).toBe(TOTAL);
  });

  it("Inicio dice esa misma cifra y cuánto de ella fue para la casa", async () => {
    const html = await render(h(Home, { lens: "gasto", scopeKey: "all", hideRecent: true, doc, monthKey: MES, transactions: cycle, categories, onNavigate: noop, onEdit: noop, onDelete: () => true, onAdd: noop }));
    expect(html).toContain("2,970.50");
    expect(html).toContain("Incluye S/ 870.50 para la casa");
  });

  it("en el libro de la casa no hay nada que traducir", async () => {
    const html = await render(h(Home, { lens: "gasto", shared: true, scopeKey: "all", hideRecent: true, doc, monthKey: MES, transactions: cycle, categories, onNavigate: noop, onEdit: noop, onDelete: () => true, onAdd: noop }));
    expect(html).not.toContain("para la casa");
  });

  it("la lista que abre cada categoría explica su cifra, con la parte de lo dividido", async () => {
    const abre = (id: string) => cycle.filter((row) => countsInCategory(row, id, "expense")).map((row) => row.id).sort();
    expect(abre("health")).toEqual(["dividida"]);
    expect(abre("vieja")).toEqual(["musica"]);
    const deLaCasa = cycle.filter((row) => countsInCategory(row, HOUSE_SPEND_CATEGORY_ID, "expense"));
    expect(movementTotals(deLaCasa).spent).toEqual([{ currency: "PEN", minor: 87_050 }]);
  });
});

describe("lo que la casa devolvió se ve en la lista", () => {
  it("con su nombre, sumando a favor", async () => {
    expect(rows.find((row) => row.id === "devuelto")).toMatchObject({ type: "household", refund: true, amount: 50, description: "La casa te devolvió" });
  });
  it("en el libro de la casa, el aporte de una persona no es una devolución", async () => {
    const comun = emptyDoc({ profileId: "casa", accounts: [account("comun")], movements: [transfer({ amountMinor: 80_000, from: { kind: "account", id: "yo", profileId: "yo" }, to: { kind: "account", id: "comun" } })] });
    expect(displayTransactions(comun)).toEqual([]);
  });
});

describe("el total de un día cuenta el día entero", () => {
  const pan = [1, 2, 3, 4, 5].map((i) => ({ id: `p${i}`, description: `Pan ${i}`, amount: i, currency: "PEN", type: "expense" as const, date: "2026-12-20", categoryId: "food" }));
  const list = (over: object) => render(h(TransactionList, { transactions: pan.slice(0, 4), categories, ...over }));
  it("aunque la lista sólo muestre una parte, y entonces lo dice", async () => {
    expect(await list({ dayTotalsFrom: pan })).toContain("Todo el día −S/ 15.00");
  });
  it("con el día completo a la vista, el total va solo", async () => {
    expect(await list({})).toContain("−S/ 10.00");
    expect(await list({})).not.toContain("Todo el día");
  });
});

describe("las frases de Análisis", () => {
  it("ningún porcentaje sale con decimales sueltos", async () => {
    for (const month of ["2026-11", MES]) for (const panel of ["gastos", "todos", "cuentas", "deudas", "metas"] as const) expect(await readings(month, panel), `${month} ${panel}`).not.toMatch(/\d\.\d{3,}%|NaN|undefined/);
  });
  it("gastar más de lo que entra se dice con dinero, no con un porcentaje negativo", async () => {
    expect(await readings("2026-11", "todos")).toContain("gastaste S/ 1,684.50 más de lo que ingresó");
  });
  it("un ciclo cerrado se cuenta en pasado y uno futuro no se inventa", async () => {
    expect(await readings("2026-11", "todos")).toContain("cerró con");
    expect(await readings("2026-11", "todos")).not.toContain("hoy el saldo");
    expect(await readings("2027-01", "todos")).toContain("Este ciclo aún no empieza.");
  });
  it("lo gastado en una categoría retirada o en la casa lleva su nombre", async () => {
    const html = await readings(MES, "gastos");
    expect(html).toContain("Suscripciones representa el 67% del gasto del ciclo.");
  });
  it("sin nada reservado no dice «todo apartado»", async () => {
    expect(await readings(MES, "metas")).toContain("Todavía no hay dinero reservado en tus metas.");
  });
});
