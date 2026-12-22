import { describe, expect, it } from "vitest";
import { conCambios, fundirRegistro, marcaDeCampo, marcarRegistro, traerCambios } from "../camposMarcados";
import { invertirHacia } from "../../state/undoInverse";
import { better, mergeById, mergeDocuments } from "../merge";
import { seedHouseholdDocument, type Account, type ExpenseMovement, type ProfileDocument, type RecurringRule } from "../../data/model";

const base: ExpenseMovement = {
  id: "m1", kind: "expense", amountMinor: 1_000, date: "2026-12-05", categoryId: "food", behavior: "flexible",
  paymentMethod: "debit", accountId: "acc", createdAt: 1, updatedAt: 1
};
const editar = (cambios: Partial<ExpenseMovement>, t: number, de = base) => conCambios(de, cambios, t);
const fundir = (x: ExpenseMovement, y: ExpenseMovement) => fundirRegistro(x, y, better);

describe("fundir campo por campo", () => {
  it("se quedan las dos correcciones, y da igual quién funda", () => {
    const monto = editar({ amountMinor: 2_000 }, 10);
    const categoria = editar({ categoryId: "casa" }, 20);
    expect(fundir(monto, categoria)).toMatchObject({ amountMinor: 2_000, categoryId: "casa", updatedAt: 20 });
    expect(fundir(categoria, monto)).toEqual(fundir(monto, categoria));
  });

  it("un borrado no lo deshace una edición posterior de otro campo", () => {
    const borrado = editar({ deletedAt: 10 }, 10);
    expect(fundir(borrado, editar({ categoryId: "casa" }, 20)).deletedAt).toBe(10);
    // Sí lo deshace quien lo repone después a propósito.
    const repuesto = editar({ deletedAt: undefined }, 30, borrado);
    expect(fundir(borrado, repuesto).deletedAt).toBeUndefined();
  });

  it("el medio de pago viaja junto: nunca queda la tarjeta de uno con la cuenta del otro", () => {
    const tarjeta = editar({ paymentMethod: "credit", cardId: "visa", accountId: undefined }, 10);
    const cuenta = editar({ accountId: "otra" }, 20);
    expect(fundir(tarjeta, cuenta)).toMatchObject({ paymentMethod: "debit", accountId: "otra" });
    expect(fundir(tarjeta, cuenta).cardId).toBeUndefined();
  });

  it("lo que escribió una versión anterior vale entero, como siempre", () => {
    const marcado = editar({ categoryId: "casa" }, 10);
    const viejo = { ...marcado, amountMinor: 3_000, updatedAt: 20 }; // conserva marcas que ya no llegan a su fecha
    expect(fundir(marcado, viejo)).toMatchObject({ amountMinor: 3_000, categoryId: "casa" });
    expect(marcaDeCampo(viejo, "note")).toBe(20);
    expect(mergeById([base], [{ ...base, note: "x", updatedAt: 5 }])).toEqual([{ ...base, note: "x", updatedAt: 5 }]);
  });

  it("fundir es asociativo: tres aparatos acaban igual en cualquier orden", () => {
    const [x, y, z] = [editar({ amountMinor: 2_000 }, 10), editar({ categoryId: "casa" }, 20), editar({ deletedAt: 15 }, 15)];
    expect(fundir(fundir(x, y), z)).toEqual(fundir(x, fundir(y, z)));
    expect(fundir(fundir(z, x), y)).toEqual(fundir(x, fundir(y, z)));
  });

  it("guardar sin cambiar nada no deja marca, y traer cambios respeta lo demás", () => {
    expect(marcarRegistro(base, { ...base, updatedAt: 50 })).toBe(base);
    const foto = editar({ amountMinor: 900 }, 5);
    expect(traerCambios(foto, base, editar({ categoryId: "casa" }, 9))).toMatchObject({ amountMinor: 900, categoryId: "casa" });
  });
});

describe("lo que cada uno hizo bien y junto no cuadra", () => {
  const casa = (parte: Partial<ProfileDocument>): ProfileDocument => ({ ...seedHouseholdDocument("casa", 1, "2026-12-01"), ...parte });
  const caja = (id: string, updatedAt: number): Account => ({
    id, name: "Adelantos", kind: "cash", liquidity: "caja", currency: "PEN", openingBalanceMinor: 0, openingAsOf: "2026-12-01", colorRole: "other", iconKey: "cash", updatedAt
  });
  const ambos = (x: ProfileDocument, y: ProfileDocument) => {
    const ida = mergeDocuments(x, y); const vuelta = mergeDocuments(y, x);
    const orden = (doc: ProfileDocument) => Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, Array.isArray(v) ? [...v as { id: string }[]].sort((a, b) => (a.id < b.id ? -1 : 1)) : v]));
    expect(orden(ida)).toEqual(orden(vuelta));
    // Y fundir otra vez no cambia nada: si no, cada sincronización escribiría algo nuevo.
    expect(orden(mergeDocuments(ida, y))).toEqual(orden(ida));
    return ida;
  };

  it("dos cajas quedan en una", () => {
    const doc = ambos(casa({ accounts: [caja("caja-a", 5)] }), casa({ accounts: [caja("caja-b", 9)] }));
    expect(doc.accounts.filter((c) => c.deletedAt == null).map((c) => c.id)).toEqual(["caja-a"]);
  });

  it("dos acuerdos de la misma persona quedan en uno, con lo que cada uno dijo", () => {
    const doc = ambos(
      casa({ householdAgreements: [{ id: "x", profileId: "g", sharePercent: 60, contributionDay: 30, updatedAt: 5 }] }),
      casa({ householdAgreements: [{ id: "y", profileId: "g", sharePercent: 55, updatedAt: 9 }] })
    );
    expect(doc.householdAgreements!.filter((r) => r.deletedAt == null)).toMatchObject([{ profileId: "g", sharePercent: 55, contributionDay: 30 }]);
  });

  it("un fijo no se queda sin su categoría", () => {
    const semilla = casa({});
    const usada = semilla.categories[0];
    const sin = casa({ categories: semilla.categories.map((c) => (c.id === usada.id ? conCambios(c, { deletedAt: 5 }, 5) : c)) });
    const con = casa({ recurringRules: [{ id: "r", label: "Luz", type: "expense", amountMinor: 100, cadence: "monthly", categoryId: usada.id, startDate: "2026-12-01", updatedAt: 6 } as RecurringRule] });
    expect(ambos(sin, con).categories.find((c) => c.id === usada.id)?.deletedAt).toBeUndefined();
  });

  it("la misma devolución anotada por los dos cuenta una vez", () => {
    const gasto = { ...base, id: "gasto" };
    const devolucion = (id: string, createdAt: number): ExpenseMovement => ({ ...base, id, refundOf: "gasto", amountMinor: 1_000, createdAt, updatedAt: createdAt });
    const doc = ambos(casa({ movements: [gasto, devolucion("d1", 5)] }), casa({ movements: [gasto, devolucion("d2", 6)] }));
    expect(doc.movements.filter((m) => m.deletedAt == null).map((m) => m.id).sort()).toEqual(["d1", "gasto"]);
  });
});

/* Un gasto con id propio (un fijo, uno del iPhone) anotado por separado en dos
   aparatos: mismo id, distinto `createdAt`. */
describe("el mismo gasto anotado por separado en dos aparatos", () => {
  const a: ExpenseMovement = { ...base, createdAt: 100, updatedAt: 100 };
  const b: ExpenseMovement = { ...base, createdAt: 200, updatedAt: 200 };

  it("borrarlo después de juntarlo lo borra para todos, aunque vuelva un aparato atrasado", () => {
    const borrado = editar({ deletedAt: 300 }, 300, fundir(a, b));
    for (const atrasado of [a, b]) {
      expect(fundir(borrado, atrasado).deletedAt).toBe(300);
      expect(fundir(atrasado, borrado)).toEqual(fundir(borrado, atrasado));
    }
    expect(fundir(fundir(borrado, a), b).deletedAt).toBe(300);
  });

  it("borrar o deshacer el mío sin saber del otro no borra el otro", () => {
    const deshecho = editar({ deletedAt: 300 }, 300, a);
    expect(fundir(deshecho, b).deletedAt).toBeUndefined();
    expect(fundir(b, deshecho)).toEqual(fundir(deshecho, b));
  });

  it("deshacer el mío después de juntarlos no alcanza a la copia del otro", () => {
    const vacio = seedHouseholdDocument("p", 1, "2026-12-01");
    const junto = { ...vacio, movements: [fundir(a, b)] } as ProfileDocument;
    const deshecho = invertirHacia(junto, { ...vacio, movements: [] } as ProfileDocument, 300).movements[0] as ExpenseMovement;
    expect(deshecho.deletedAt).toBe(300);
    expect(fundir(deshecho, a).deletedAt).toBeUndefined();
  });

  it("juntar otra vez lo ya junto no cambia nada", () => {
    const junto = fundir(a, b);
    expect(fundir(junto, a)).toEqual(junto);
    expect(fundir(b, junto)).toEqual(junto);
    expect(fundir({ ...base }, { ...base, note: "x" }).bornAt).toBeUndefined();
  });
});
