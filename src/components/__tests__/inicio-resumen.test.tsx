/* Inicio corto (2026-12-23): seis filas con su monto y el detalle en una hoja. Datos inventados. */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ProfileDocument, RecurringRule } from "../../data/model";
import { outlookEvents } from "../../data/outlook";
import type { KnownCashEvent } from "../../data/selectors";
import { account, card, emptyDoc, expense, registrado } from "../../data/__tests__/helpers";
import type { DisplayTx } from "../../state/display";
import { digestRows } from "../HomeDigest";
import { HomeSummary } from "../HomeSummary";
import { PorResolver } from "../PorResolver";

const TODAY = "2026-12-22";
const regla = (over: Partial<RecurringRule> & { id: string }): RecurringRule => ({ label: over.id, type: "expense", amountMinor: 10_000, cadence: "monthly", dueDay: 10, accountId: "acc", categoryId: "varios", paymentMethod: "debit", behavior: "fixed", startDate: "2026-12-01", updatedAt: 0, ...over } as RecurringRule);
const sueldo = regla({ id: "sueldo", type: "income", amountMinor: 300_000, dueDay: 28, sourceId: "empresa", startDate: "2026-12-28" });
const libro = (rules: RecurringRule[] = [], extra: Partial<ProfileDocument> = {}): ProfileDocument => emptyDoc({
  accounts: [account("acc", "PEN", 50_000)], creditCards: [card("norte", { name: "Tarjeta Norte", closingDay: 4, dueDay: 1 })],
  recurringRules: [sueldo, ...rules], ...extra
});
const filas = (doc: ProfileDocument, transactions: DisplayTx[] = []) => digestRows({ doc, spendDoc: doc, monthKey: "2026-12", today: TODAY, currency: "PEN", transactions });
const fila = (doc: ProfileDocument, id: string, transactions?: DisplayTx[]) => filas(doc, transactions).find((row) => row.id === id);
const limpio = (text?: string) => text?.replace(/\s/g, " ");
const texto = (html: string) => limpio(html.replace(/<[^>]+>/g, ""))!;

describe("Inicio › Resumen", () => {
  it("la fila de cuentas suma el saldo y cuenta las cuentas", () => {
    const row = fila(libro(), "cuentas")!;
    expect(row.note).toBe("1 cuenta");
    expect(row.amounts.map(limpio)).toEqual(["S/ 500.00"]);
  });

  it("dice cuando el saldo incluye dólares", () => {
    const doc = libro([], { accounts: [account("acc", "PEN", 50_000), account("usd", "USD", 10_000)] });
    expect(fila(doc, "cuentas")!.note).toBe("Soles y dólares");
  });

  it("compara con el ciclo anterior desde el día 10 y con registros recientes; antes cuenta las compras", () => {
    const anterior = [...registrado("acc", "2026-11"), expense({ amountMinor: 10_000, date: "2026-11-02", accountId: "acc" })];
    const nota = (today: string, dates: string[]) => {
      const doc = libro([], { movements: [...anterior, ...dates.map((date) => expense({ amountMinor: 7_500, date, accountId: "acc" }))] });
      return digestRows({ doc, spendDoc: doc, monthKey: "2026-12", today, currency: "PEN" }).find((row) => row.id === "gasto")!.note;
    };
    expect(nota("2026-12-09", ["2026-12-02", "2026-12-08"])).toBe("2 compras");
    expect(nota("2026-12-10", ["2026-12-02", "2026-12-08"])).toBe("50% más");
    expect(nota("2026-12-22", ["2026-12-02"])).toBe("1 compra");
    expect(nota("2026-12-22", [])).toBe("Sin gastos");
  });

  it("próximos pagos suma lo que vence y deja lo vencido a los pendientes", () => {
    const row = fila(libro([regla({ id: "internet", dueDay: 24 }), regla({ id: "gimnasio", dueDay: 10 })]), "pagos")!;
    expect(row.note).toBe("internet, 24 dic.");
    expect(row.amounts.map(limpio)).toEqual(["S/ 100.00"]);
  });

  it("sin pagos por venir no pone un monto en cero", () => {
    const row = fila(libro(), "pagos")!;
    expect(row.amounts).toEqual([]);
    expect(row.note).toBe("Ninguno hasta el 5 ene.");
  });

  it("próximos pagos mira 14 días aunque cierre el ciclo, y nombra el primero con el aporte a la casa", () => {
    const doc = libro([regla({ id: "clase", cadence: "weekly", startDate: "2026-12-17", amountMinor: 5_000 }), regla({ id: "alquiler", dueDay: 4, amountMinor: 90_000, startDate: "2027-01-04" })]);
    const houseEvents = [{ id: "casa", date: "2026-12-23", label: "Aporte a la casa", amountMinor: 80_000, kind: "houseContribution" }] as KnownCashEvent[];
    const pagos = (events = houseEvents) => digestRows({ doc, spendDoc: doc, monthKey: "2026-12", today: TODAY, currency: "PEN", houseEvents: events }).find((row) => row.id === "pagos")!;
    expect(pagos().note).toBe("Casa, 23 dic. y 3 más");
    expect(pagos().amounts.map(limpio)).toEqual(["S/ 800.00"]);
    // La clase del 17 quedó sin registrar: no oculta la del 24 ni la del 31.
    expect(pagos([]).note).toBe("clase, 24 dic. y 2 más");
    expect(pagos([{ ...houseEvents[0], date: TODAY, dueOn: "2026-12-20", overdue: true }]).note).toBe("Casa, vencido y 3 más");
  });

  it("no hay fila de deuda sin deudas ni de movimientos sin movimientos", () => {
    expect(filas(libro()).map((row) => row.id)).toEqual(["cuentas", "gasto", "pagos"]);
  });
});

describe("Inicio corto", () => {
  const pagina = (doc: ProfileDocument, corto: boolean) => texto(renderToStaticMarkup(createElement(HomeSummary, {
    doc, profileId: "p", today: TODAY, monthKey: "2026-12", onNavigate: () => {}, onAdd: () => {}, transactions: [], categories: [],
    outlookEvents: corto ? outlookEvents(doc, TODAY, []) : undefined,
    renderTask: (_key: string, parte?: string) => createElement("p", null, `tablero ${parte ?? "completo"}`),
    resolver: (parte?: string) => createElement("p", null, `resolver ${parte ?? "completo"}`)
  } as unknown as Parameters<typeof HomeSummary>[0])));
  const conGasto = () => libro([regla({ id: "internet", dueDay: 24 })], {
    movements: [expense({ amountMinor: 2_000, date: "2026-12-20", accountId: "acc" })]
  });

  it("el libro personal muestra el Resumen y no el tablero abierto", () => {
    const html = pagina(conGasto(), true);
    expect(html).toContain("Resumen");
    expect(html).not.toContain("tablero");
    expect(html).toContain("resolver resto");
  });

  it("la casa conserva su tablero abierto", () => {
    const html = pagina(conGasto(), false);
    expect(html).not.toContain("Resumen");
    expect(html).toContain("tablero completo");
    expect(html).toContain("resolver completo");
  });
});

describe("Por resolver, por partes", () => {
  const partes = (doc: ProfileDocument, parte: "lista" | "resto") => texto(renderToStaticMarkup(createElement(PorResolver, { doc, today: TODAY, parte } as unknown as Parameters<typeof PorResolver>[0])));
  it("la lista va en su hoja y el resto no la repite", () => {
    const doc = libro([regla({ id: "gimnasio", dueDay: 10 })]);
    expect(partes(doc, "lista")).toContain("gimnasio");
    expect(partes(doc, "resto")).not.toContain("gimnasio");
    expect(partes(libro(), "lista")).toBe("Sin pendientes.");
  });
});
