import { describe, expect, it } from "vitest";
import { backfillDocument } from "../../src/data/migrate";
import { accountBalance } from "../../src/data/selectors";
import { validateDocumentIntegrity } from "../../src/data/validate";
import { muestra } from "../lib/muestra.mjs";

describe.each([1, 8])("los datos de muestra con %i ciclos", (ciclos) => {
  const entradas = muestra({ perfil: "casa", ciclos, hoy: "2026-12-22" });
  const libros = Object.entries(entradas).filter(([clave]) => clave.includes(".profile.")).map(([, doc]) => backfillDocument(doc, Date.parse("2026-12-22")));

  it("cumplen las reglas del modelo", () => {
    for (const libro of libros) expect(validateDocumentIntegrity(libro).errors).toEqual([]);
  });

  it("no dejan una cuenta en negativo y la caja de la casa cierra en cero", () => {
    for (const libro of libros) for (const cuenta of libro.accounts) {
      const saldo = accountBalance(libro, cuenta.id);
      if (cuenta.liquidity === "caja") expect(saldo).toBe(0);
      else expect(saldo, cuenta.name).toBeGreaterThanOrEqual(0);
    }
  });

  it("dos corridas dan lo mismo", () => {
    expect(muestra({ perfil: "casa", ciclos, hoy: "2026-12-22" })).toEqual(entradas);
  });
});
