import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CashNowCard, recentMovements } from "../CashNow";
import { FIGURES } from "../../data/figures";
import { account, emptyDoc } from "../../data/__tests__/helpers";
import type { DisplayTx } from "../../state/display";

const TODAY = "2026-12-13";

/* Inicio decía cuánto puedes gastar hasta el sueldo, pero no cuánto tienes hoy
   ni en qué cuentas (Gonzalo, 2026-12-13). */
describe("«En tus cuentas hoy» en Inicio", () => {
  it("dice el total, cada cuenta con su monto y su parte", () => {
    const doc = emptyDoc({ accounts: [{ ...account("sueldo", "PEN", 342050), name: "Cuenta sueldo", bankName: "BCP" }, { ...account("yape", "PEN", 49770), name: "Saldo digital" }] });
    const html = renderToStaticMarkup(createElement(CashNowCard, { doc, baseCurrency: "PEN", today: TODAY, onOpenAccount: () => {} }));
    expect(html).toContain(`${FIGURES.enCuentas.label} hoy`);
    expect(html.replace(/<[^>]+>/g, "")).toContain("3,918.20");
    expect(html).toContain("Cuenta sueldo");
    expect(html).toContain("87%");
    expect(html).toContain("13%");
    // Cada cuenta es un botón entero, que la elige en el selector de Inicio.
    expect((html.match(/class="cash-now-row"/g) ?? []).length).toBe(2);
  });

  it("los dólares van en una línea aparte, sin sumarse a los soles", () => {
    const doc = emptyDoc({ accounts: [account("a", "PEN", 10000), { ...account("u", "USD", 125000), name: "Ahorros dólares" }] });
    const html = renderToStaticMarkup(createElement(CashNowCard, { doc, baseCurrency: "PEN", today: TODAY, onOpenAccount: () => {} }));
    expect(html).toContain("en Ahorros dólares");
  });

  it("sin cuentas no dibuja una tarjeta en cero", () => {
    const html = renderToStaticMarkup(createElement(CashNowCard, { doc: emptyDoc(), baseCurrency: "PEN", today: TODAY, onOpenAccount: () => {} }));
    expect(html).toBe("");
  });
});

const tx = (id: string, type: DisplayTx["type"], date: string): DisplayTx => ({ id, type, date, description: id, amount: 10, currency: "PEN", categoryId: "c" });

describe("Últimos movimientos de Inicio", () => {
  const list = [tx("futuro", "income", "2026-12-25"), tx("a", "expense", "2026-12-13"), tx("b", "income", "2026-12-12"), tx("c", "household", "2026-12-11"),
    tx("d", "expense", "2026-12-10"), tx("e", "expense", "2026-12-09"), tx("f", "income", "2026-12-08")];

  it("son los cinco más recientes que ya ocurrieron", () => {
    expect(recentMovements(list, "todos", TODAY).map((row) => row.id)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("el filtro separa ingresos de gastos, y el aporte a la casa es salida", () => {
    expect(recentMovements(list, "ingresos", TODAY).map((row) => row.id)).toEqual(["b", "f"]);
    expect(recentMovements(list, "gastos", TODAY).map((row) => row.id)).toEqual(["a", "c", "d", "e"]);
  });
});

/* La hoja 13 fija filas en el escritorio ancho; sin esto la tarjeta caía debajo
   del gráfico del ciclo (revisión automática del PR 36). */
describe("Inicio en escritorio ancho", () => {
  const css = readFileSync(resolve(__dirname, "..", "..", "styles", "23-hoy-tienes.css"), "utf8");
  const ancho = css.slice(css.indexOf("@media (min-width: 1180px)"));
  it("pone la tarjeta y los movimientos en la primera fila y baja lo demás", () => {
    expect(ancho).toMatch(/> \.cash-now \{[^}]*grid-row: 1;/);
    expect(ancho).toMatch(/> \.cash-now-recent \{[^}]*grid-row: 1;/);
    expect(ancho).toMatch(/\.personal-available \{ grid-row: 2; \}/);
    expect(ancho).toMatch(/\.personal-projection \{ grid-row: 2; \}/);
    expect(ancho).toMatch(/\.por-resolver \{ grid-row: 3; \}/);
  });
});
