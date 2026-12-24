import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import type { ReactElement } from "react";
import { Home } from "../Home";
import { MonthReport } from "../MonthReport";
import { TransactionList } from "../TransactionList";
import { sortMovements } from "../MovementsDesk";
import { AccountReadings, DebtReadings, GoalReadings, MovementReadings, useReadingContext } from "../Readings";
import { countsInCategory, displayCategories, displayTransactions } from "../../state/display";
import { movementTotals } from "../../state/movementSearch";
import { categoryReading, composicionDelGasto } from "../../data/readings";
import { HOUSE_SPEND_CATEGORY_ID, householdAsSpending } from "../../data/houseSpending";
import { financialMonthRange, isWithinRange } from "../../data/dates";
import { account, card, emptyDoc, expense, goal, income, registrado, transfer } from "../../data/__tests__/helpers";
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
    ...registrado("sueldo", "2026-10", "2026-11"),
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
    expect(html).toMatch(/Gasto personal S\/ 2,100\.00/);
    expect(html).toMatch(/Para la casa S\/ 870\.50/);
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

describe("Inicio por grupo", () => {
  it("el gasto de un grupo retirado va a «Sin categoría»: la lista suma la cifra de arriba", async () => {
    const grouped = emptyDoc({ ...doc, movements: [expense({ amountMinor: 4_000, accountId: "sueldo", categoryId: "food", date: "2026-12-02" })],
      categories: [category("food", "Alimentación", { groupId: "g" })], categoryGroups: [{ id: "g", name: "Esenciales", colorRole: "food", archived: true, updatedAt: 1 } as unknown as (typeof doc.categoryGroups)[number]] });
    const html = await render(h(Home, { lens: "gasto", scopeKey: "all", hideRecent: true, doc: grouped, monthKey: MES, transactions: displayTransactions(grouped), categories: displayCategories(grouped), onNavigate: noop, onEdit: noop, onDelete: () => true, onAdd: noop }));
    expect(html).toContain("Sin categoría Alimentación");
  });
});

describe("el informe del mes", () => {
  const Report = ({ month }: { month: string }) => h(MonthReport, { ctx: useReadingContext(doc, month, "PEN", categories) });
  it("reparte lo dividido igual que Análisis y su tabla suma el total", async () => {
    const html = await render(h(Report, { month: MES }));
    expect(html).toContain("Salud S/ 30.00");
    expect(html).toContain("Alimentación S/ 70.00");
    expect(html).toContain("Total S/ 2,970.50");
  });
  it("en la casa cuenta una vez el gasto que alguien pagó de su bolsillo", async () => {
    const libro = emptyDoc({
      accounts: [account("comun", "PEN", 0), { ...account("caja", "PEN", 0), liquidity: "caja" as const }],
      categories: [category("gas", "Gas")],
      movements: [
        transfer({ id: "a", linkId: "l", amountMinor: 6_000, date: "2026-12-05", from: { kind: "account", id: "sueldo", profileId: "ana" }, to: { kind: "account", id: "caja" } }),
        expense({ id: "g", linkId: "l", amountMinor: 6_000, date: "2026-12-05", accountId: "caja", categoryId: "gas", paidBy: "ana" }),
        transfer({ id: "d", amountMinor: 50_000, date: "2026-12-06", from: { kind: "account", id: "sueldo", profileId: "ana" }, to: { kind: "account", id: "comun" } })
      ]
    });
    const Casa = () => h(MonthReport, { ctx: useReadingContext(libro, MES, "PEN", categories, true) });
    expect(await render(h(Casa))).toContain(", 2 movimientos");
  });
  it("con el ciclo a medias compara con el anterior hasta el mismo día, y lo dice", async () => {
    vi.setSystemTime(new Date("2026-12-18T12:00:00"));
    expect(await render(h(Report, { month: MES }))).toContain("respecto al 18 nov.");
    // El último registro es del 13: con más de una semana sin registrar, no compara.
    vi.setSystemTime(new Date("2026-12-21T12:00:00"));
    expect(await render(h(Report, { month: MES }))).not.toContain("respecto a");
    expect(await render(h(Report, { month: "2026-11" }))).toContain("respecto a octubre");
  });
});

describe("el cierre previsto", () => {
  it("lo registrado y lo previsto suman el ahorro proyectado que dice la tarjeta", async () => {
    const html = await readings(MES, "todos");
    const minor = (label: string) => {
      const [, sign, amount] = html.match(new RegExp(`${label}[^+−]*?([+−])S/ ([\\d,.]+)`)) ?? [];
      return amount ? (sign === "−" ? -1 : 1) * Math.round(Number(amount.replaceAll(",", "")) * 100) : 0;
    };
    const [, word, saved] = html.match(/(Ahorro|Faltante) proyectado al cierre: S\/ ([\d,]+\.\d\d)/)!;
    const parts = ["Ingreso registrado", "Gasto registrado", "Gasto previsto"].map(minor);
    expect(parts.slice(0, 2)).toEqual([700_000, -TOTAL]);
    expect(parts.reduce((sum, part) => sum + part, 0)).toBe((word === "Faltante" ? -1 : 1) * Math.round(Number(saved.replaceAll(",", "")) * 100));
  });
});

describe("dentro del día, lo último va primero", () => {
  const at = (id: string, over: object) => ({ ...expense({ id, amountMinor: 100, accountId: "sueldo", date: "2026-12-20" }), ...over });
  const lima = (time: string, day = "2026-12-20") => Date.parse(`${day}T${time}:00-05:00`);
  // Guardados en cualquier orden, como quedan al unir dos aparatos.
  const day = displayTransactions(emptyDoc({ accounts: [account("sueldo")], movements: [
    at("cafe", { time: "08:10" }), at("cena", { time: "20:30", createdAt: lima("09:00", "2026-12-21") }), at("almuerzo", { createdAt: lima("13:15") }), at("sin-hora", { createdAt: lima("10:00", "2026-12-21") })
  ] }));
  it("por la hora anotada o, sin ella, la de registro de ese día", () => expect(day.map((row) => row.id)).toEqual(["cena", "almuerzo", "cafe", "sin-hora"]));
  it("y la tabla ordenada por fecha lo respeta y lo voltea entero", () => {
    expect(sortMovements(day, "date", -1, []).map((row) => row.id)).toEqual(day.map((row) => row.id));
    expect(sortMovements(day, "date", 1, []).map((row) => row.id)).toEqual(day.map((row) => row.id).reverse());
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
    expect(await readings("2026-11", "todos")).toContain("El margen del ciclo fue de");
    expect(await readings("2026-11", "todos")).not.toContain("El margen del ciclo es de");
    expect(await readings("2027-01", "todos")).toContain("Este ciclo aún no empieza.");
  });
  it("lo gastado en una categoría retirada o en la casa lleva su nombre", async () => {
    const html = await readings(MES, "gastos");
    expect(html).toContain("Suscripciones representa el 67% del gasto del ciclo.");
  });
  it("una deuda que ya se pagó no se lee como «No hay deuda registrada»", async () => {
    const paid = emptyDoc({ accounts: [account("sueldo", "PEN", 100_000)], creditCards: [card("visa")], movements: [
      expense({ amountMinor: 10_000, paymentMethod: "credit", cardId: "visa", date: "2026-06-10" }),
      transfer({ amountMinor: 10_000, date: "2026-07-05", from: sueldo, to: { kind: "card", id: "visa" } as LedgerRef })
    ] });
    const Debt = ({ book }: { book: typeof doc }) => h(DebtReadings, { ctx: useReadingContext(book, MES, "PEN", []) });
    expect(await render(h(Debt, { book: paid }))).toContain("Hoy no tienes deuda. El máximo fue S/ 100.00, en el ciclo mensual de junio.");
    expect(await render(h(Debt, { book: emptyDoc({ creditCards: [card("visa")] }) }))).toContain("No hay deuda registrada.");
  });
  it("sin nada reservado no dice «todo apartado»", async () => {
    expect(await readings(MES, "metas")).toContain("Sin dinero apartado.");
  });
});
