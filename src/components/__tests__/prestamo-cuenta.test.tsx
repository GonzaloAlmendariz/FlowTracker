import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LoanForm } from "../Loans";
import { account, emptyDoc } from "../../data/__tests__/helpers";

/* 2026-12-13: el formulario del préstamo no preguntaba dónde entró el dinero,
   y el de Yape quedó sin subir a ninguna cuenta. Ahora lo pregunta al crear
   y deja corregirlo al editar. */
const loan = { id: "yape", name: "Préstamo yape", currency: "PEN", openingBalanceMinor: 35_000, openingAsOf: "2026-12-13", installmentMinor: 35_000, dueDay: 20, colorRole: "debt", iconKey: "other", updatedAt: 0 };
const base = emptyDoc({ accounts: [account("bcp", "PEN", 50_000)], loans: [loan as never] });

describe("dónde entró el dinero del préstamo", () => {
  it("al crear se elige si es reciente o de antes, sin ninguna marcada", () => {
    const html = renderToStaticMarkup(<LoanForm doc={base} onDone={() => {}} />);
    expect(html).toMatch(/aria-checked="false"[^>]*>Recién recibido/);
    expect(html).toMatch(/aria-checked="false"[^>]*>Recibido antes/);
    expect(html).not.toContain("Cuenta de destino");
  });

  it("un préstamo guardado sin cuenta figura como recibido antes", () => {
    const html = renderToStaticMarkup(<LoanForm doc={base} loan={loan as never} onDone={() => {}} />);
    expect(html).toMatch(/aria-checked="true"[^>]*>Recibido antes/);
    expect(html).not.toContain("Monto recibido");
  });

  it("con su cuenta ya elegida, muestra cuánto recibió", () => {
    const conDesembolso = { ...base, movements: [{ id: "d1", kind: "transfer", amountMinor: 30_000, date: "2026-12-13", from: { kind: "loan", id: "yape" }, to: { kind: "account", id: "bcp" }, createdAt: 0, updatedAt: 0 }] } as never;
    const html = renderToStaticMarkup(<LoanForm doc={conDesembolso} loan={loan as never} onDone={() => {}} />);
    expect(html).toContain("Cuenta de destino");
    expect(html).toContain("Fecha de recepción");
    expect(html).toContain('value="300.00"');
  });
});

/* Gonzalo, 2026-12-13: «a veces no tengo el interés, solo el monto que voy
   a tener que devolver». El costo se anota con la tasa O con el total. */
describe("tasa o total a devolver", () => {
  it("un préstamo nuevo abre en el total, sin campo de tasa", () => {
    const html = renderToStaticMarkup(<LoanForm doc={base} onDone={() => {}} />);
    expect(html).toContain("Dato del costo");
    expect(html).toMatch(/aria-checked="true"[^>]*>Total por devolver/);
    expect(html).toContain("Total por devolver");
    expect(html).not.toContain("Tasa anual (TEA)");
  });

  it("uno con tasa abre en la tasa", () => {
    const html = renderToStaticMarkup(<LoanForm doc={base} loan={{ ...loan, annualRatePercent: 30 } as never} onDone={() => {}} />);
    expect(html).toMatch(/aria-checked="true"[^>]*>Tasa anual/);
    expect(html).toContain("Tasa anual (TEA)");
  });

  it("con lo prestado anotado, dice cuánto se devuelve de más", () => {
    const conDesembolso = { ...base, movements: [{ id: "d1", kind: "transfer", amountMinor: 30_000, date: "2026-12-13", from: { kind: "loan", id: "yape" }, to: { kind: "account", id: "bcp" }, createdAt: 0, updatedAt: 0 }] } as never;
    const html = renderToStaticMarkup(<LoanForm doc={conDesembolso} loan={loan as never} onDone={() => {}} />);
    expect(html).toContain("Monto recibido");
    expect(html).toMatch(/Costo del préstamo: S\/\s?50\.00/);
  });
});
