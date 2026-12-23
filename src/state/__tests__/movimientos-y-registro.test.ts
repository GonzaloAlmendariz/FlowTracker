import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TransactionList } from "../../components/TransactionList";
import { accountOptions, displayTransactions, type DisplayTx } from "../display";
import { dayNet, movementMatcher, movementShares, movementTotals } from "../movementSearch";
import { nombresUsados, sugerirNombres } from "../paymentChoices";
import { account, card, emptyDoc, expense, income, transfer } from "../../data/__tests__/helpers";

const doc = emptyDoc({
  accounts: [{ ...account("sueldo"), name: "Cuenta sueldo" }, { ...account("ahorro"), name: "Ahorros" }],
  creditCards: [{ ...card("visa"), name: "Visa" }],
  movements: [
    expense({ id: "taxi", amountMinor: 2_000, date: "2026-07-05", accountId: "sueldo", categoryId: "transport", note: "Taxi" }),
    transfer({ id: "propia", amountMinor: 30_000, date: "2026-07-05", from: { kind: "account", id: "sueldo" }, to: { kind: "account", id: "ahorro" } }),
    transfer({ id: "pago", amountMinor: 50_000, date: "2026-07-06", from: { kind: "account", id: "sueldo" }, to: { kind: "card", id: "visa" } })
  ]
});
const filas = displayTransactions(doc, { transfers: true });
const fila = (id: string): DisplayTx => filas.find((tx) => tx.id === id)!;

describe("las transferencias en Movimientos", () => {
  it("sólo aparecen donde se piden: el resto de la app sigue sin verlas", () => {
    expect(displayTransactions(doc).map((tx) => tx.id)).toEqual(["taxi"]);
    expect(filas.map((tx) => tx.id).sort()).toEqual(["pago", "propia", "taxi"]);
  });

  it("dicen de dónde a dónde, y sólo la que va entre cuentas propias se corrige aquí", () => {
    expect(fila("propia")).toMatchObject({ type: "transfer", description: "Transferencia", paymentLabel: "Cuenta sueldo", transferTo: "Ahorros", transferEdit: { fromId: "sueldo", toId: "ahorro" } });
    expect(fila("pago")).toMatchObject({ description: "Pago de Visa", transferTo: "Visa" });
    expect(fila("pago").transferEdit).toBeUndefined();
  });

  it("no suman como gasto ni como ingreso, ni en el total del día", () => {
    expect(movementTotals(filas)).toMatchObject({ spent: [{ currency: "PEN", minor: 2_000 }], earned: [] });
    expect(movementShares(filas, "expense", "PEN")).toEqual(movementShares(displayTransactions(doc), "expense", "PEN"));
    expect(dayNet(filas, "2026-07-05")).toEqual(dayNet(displayTransactions(doc), "2026-07-05"));
  });

  it("se encuentran por la palabra y por la cuenta de destino", () => {
    const busca = (texto: string) => filas.filter(movementMatcher(texto, doc.categories, "2026-07-10")).map((tx) => tx.id).sort();
    expect(busca("transferencia")).toEqual(["pago", "propia"]);
    expect(busca("ahorros")).toEqual(["propia"]);
  });
});

describe("una transferencia con otras monedas o cuentas archivadas", () => {
  it("el total del día va en la moneda de los gastos, no en la de la primera fila", () => {
    const mezcla = [
      { ...fila("propia"), currency: "USD" },
      ...["a", "b"].map((id) => ({ ...fila("taxi"), id })),
      { ...fila("taxi"), id: "c", date: "2026-07-04" }
    ];
    const html = renderToStaticMarkup(createElement(TransactionList, { transactions: mezcla, categories: [] }));
    expect(html).toMatch(/tx-day-total">−S\/\s40\.00/);
  });

  it("al corregirla, sus dos cuentas siguen entre las opciones aunque estén archivadas", () => {
    const viejas = { ...doc, accounts: doc.accounts.map((item) => ({ ...item, archived: true })) };
    expect(accountOptions(viejas)).toEqual([]);
    expect(accountOptions(viejas, { transferEdit: fila("propia").transferEdit }).map((item) => item.id)).toEqual(["sueldo", "ahorro"]);
  });
});

describe("los nombres ya escritos, al registrar", () => {
  const nombres = nombresUsados([
    expense({ amountMinor: 1_000, date: "2026-07-01", categoryId: "food", note: "Taxi" }),
    expense({ amountMinor: 1_000, date: "2026-07-03", categoryId: "transport", note: "taxi" }),
    expense({ amountMinor: 1_000, date: "2026-07-02", categoryId: "food", note: "Pan con palta" }),
    income({ amountMinor: 1_000, date: "2026-07-02", accountId: "sueldo", sourceId: "salary", note: "Taller" })
  ]);

  it("cada nombre una vez, con la categoría que tuvo la última", () => {
    expect(sugerirNombres(nombres, "ta", "expense")).toEqual([{ label: "taxi", categoryId: "transport", type: "expense" }]);
  });

  it("busca al inicio de cualquier palabra y respeta el tipo", () => {
    expect(sugerirNombres(nombres, "pal", "expense").map((name) => name.label)).toEqual(["Pan con palta"]);
    expect(sugerirNombres(nombres, "ta", "income").map((name) => name.label)).toEqual(["Taller"]);
  });

  it("calla con una sola letra y cuando el nombre ya está completo", () => {
    expect(sugerirNombres(nombres, "t", "expense")).toEqual([]);
    expect(sugerirNombres(nombres, "Taxi", "expense")).toEqual([]);
  });
});
