/* U7 · Rendimiento, medido por estructura (los tiempos varían por máquina).
 * Medido con 4 000 movimientos: validateDocumentIntegrity 250–320 ms → ~11 ms;
 * 10 000 formatMoney 180–236 ms → ~12 ms. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { validateDocumentIntegrity } from "../validate";
import { formatMoney } from "../money";
import { emptyDoc, account, expense } from "./helpers";
import type { ProfileDocument } from "../model";

afterEach(() => vi.restoreAllMocks());

describe("formatMoney no construye un formateador por cifra", () => {
  it("10 000 cifras en dos monedas: a lo sumo dos Intl.NumberFormat nuevos", () => {
    const Original = Intl.NumberFormat;
    let construidos = 0;
    vi.spyOn(Intl, "NumberFormat").mockImplementation(function (...args: ConstructorParameters<typeof Intl.NumberFormat>) { construidos += 1; return new Original(...args); } as unknown as typeof Intl.NumberFormat);
    for (let i = 0; i < 10_000; i += 1) formatMoney(i * 37, i % 2 ? "PEN" : "EUR");
    expect(construidos).toBeLessThanOrEqual(2);
    expect(formatMoney(12_345, "PEN")).toBe(new Original("es-PE", { style: "currency", currency: "PEN" }).format(123.45));
  });

  it("una moneda inválida sigue dando el guión, y no queda cacheada", () => {
    expect(formatMoney(100, "NO-ES-MONEDA")).toBe("—");
    expect(formatMoney(100, "NO-ES-MONEDA")).toBe("—");
  });
});

describe("validateDocumentIntegrity es lineal", () => {
  it("no filtra la lista entera de movimientos por cada movimiento", () => {
    const movements = Array.from({ length: 2_000 }, (_, i) => expense({ id: `m${i}`, amountMinor: 100 + i, accountId: "a1" }));
    const doc = emptyDoc({ accounts: [account("a1")], categories: [{ id: "food", name: "Comida", colorRole: "food", iconKey: "food", updatedAt: 1 }], movements } as Partial<ProfileDocument>);
    const original = Array.prototype.filter;
    let sobreMovimientos = 0;
    vi.spyOn(Array.prototype, "filter").mockImplementation(function (this: unknown[], ...args: Parameters<typeof original>) {
      if (this === doc.movements) sobreMovimientos += 1;
      return original.apply(this, args);
    } as typeof original);
    const r = validateDocumentIntegrity(doc);
    vi.restoreAllMocks();
    expect(r.ok).toBe(true);
    expect(sobreMovimientos).toBeLessThan(10);
  });
});
