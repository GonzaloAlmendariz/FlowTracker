/* El registro a mano, recorrido de punta a punta (2026-12-21). Cada caso es un
 * tropiezo que existía: algo que se cambiaba solo, se perdía sin avisar o no
 * dejaba seguir. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { validateDocumentIntegrity } from "../../data/validate";
import { errorDeMonto, montoEditable } from "../../data/money";
import { emptyDoc, account } from "../../data/__tests__/helpers";
import type { Movement, ProfileDocument } from "../../data/model";
import { buildMovementInput, categoriasQueUsa, displayCategories, displayTransactions, notaPropia, restoDelReparto, type MovementForm } from "../display";
import { categoriasALaVista, categoriasFrecuentes } from "../paymentChoices";

const fresh = () => {
  const s = new FlowStore(new MemoryAdapter());
  expect(s.upsertCategory({ id: "taxi", name: "Taxi" })).toBe(true);
  return s;
};
const gasto = { kind: "expense", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 5_000 } as const;
const form = (over: Partial<MovementForm> = {}): MovementForm => ({
  description: "", amount: "100", type: "expense", behavior: "flexible", categoryId: "food", date: "2026-07-03", paymentMethod: "debit", accountId: "acc-bank", cardId: "", recurrence: "none", ...over
});
const vivo = (s: FlowStore, id: string) => s.getSnapshot().document.movements.find((m) => m.id === id)!;

describe("reclasificar un gasto que ya te devolvieron", () => {
  const conDevolucion = () => {
    const s = fresh();
    expect(s.addMovement({ ...gasto, note: "Cine", reimbursable: true, owedBy: "Renzo" })).toBe(true);
    const original = s.getSnapshot().document.movements[0]!.id;
    expect(s.settleReceivable(original, { accountId: "acc-bank", amountMinor: 2_000, date: "2026-07-04" })).toBe(true);
    const devolucion = s.getSnapshot().document.movements[0]!.id;
    return { s, original, devolucion };
  };

  it("desde su fila se puede, y la devolución va con él", () => {
    const { s, original, devolucion } = conDevolucion();
    expect(s.recategorizeMovement(original, "taxi")).toBe(true);
    expect(vivo(s, original)).toMatchObject({ categoryId: "taxi" });
    expect(vivo(s, devolucion)).toMatchObject({ categoryId: "taxi" });
  });

  it("eligiendo varios, el documento sigue íntegro y un deshacer lo devuelve", () => {
    const { s, original, devolucion } = conDevolucion();
    expect(s.recategorizeMovements([original], "taxi")).toEqual({ changed: 1, skipped: 0 });
    expect(vivo(s, devolucion)).toMatchObject({ categoryId: "taxi" });
    expect(validateDocumentIntegrity(s.getSnapshot().document).errors).toEqual([]);
    expect(s.undo()).toBe(true);
    expect(vivo(s, original)).toMatchObject({ categoryId: "food" });
    expect(vivo(s, devolucion)).toMatchObject({ categoryId: "food" });
  });

  it("si se eligen los dos, ninguno cuenta como omitido", () => {
    const { s, original, devolucion } = conDevolucion();
    expect(s.recategorizeMovements([original, devolucion], "taxi")).toEqual({ changed: 1, skipped: 0 });
  });
});

describe("un gasto sin descripción se llama como su categoría de hoy", () => {
  it("se guarda sin nota y su nombre sigue a la categoría", () => {
    const s = fresh();
    expect(s.addMovement(buildMovementInput(form(), s.getSnapshot().document) as never)).toBe(true);
    const id = s.getSnapshot().document.movements[0]!.id;
    expect(vivo(s, id).note).toBeUndefined();
    s.recategorizeMovement(id, "taxi");
    expect(displayTransactions(s.getSnapshot().document).find((tx) => tx.id === id)!.description).toBe("Taxi");
  });

  it("los de antes, con el nombre de la categoría escrito como nota, lo sueltan al cambiar", () => {
    const s = fresh();
    const nombre = s.getSnapshot().document.categories.find((c) => c.id === "food")!.name;
    s.addMovement({ ...gasto, note: nombre });
    s.addMovement({ ...gasto, note: "Cena con Ana" });
    const [conNota, sinNota] = s.getSnapshot().document.movements.map((m) => m.id);
    expect(s.recategorizeMovements([conNota!, sinNota!], "taxi")).toEqual({ changed: 2, skipped: 0 });
    expect(vivo(s, sinNota!).note).toBeUndefined();
    expect(vivo(s, conNota!).note).toBe("Cena con Ana");
  });

  it("al corregirlo, el nombre de la categoría no aparece como descripción", () => {
    expect(notaPropia("Comida", "comida")).toBe("");
    expect(notaPropia(undefined, "Comida")).toBe("");
    expect(notaPropia(" Cena ", "Comida")).toBe("Cena");
  });

  it("juntar varios sin nota conserva el nombre y la cuenta", () => {
    const s = fresh();
    s.addMovement({ ...gasto, categoryId: "taxi" });
    s.addMovement({ ...gasto, categoryId: "taxi" });
    const ids = s.getSnapshot().document.movements.map((m) => m.id);
    const junto = s.mergeMovements(ids);
    expect(vivo(s, junto!.id).note).toBe("Taxi ×2");
  });
});

describe("corregir algo con la categoría o la fuente archivada", () => {
  const doc = () => emptyDoc({
    accounts: [account("a")],
    categories: [{ id: "ocio", name: "Ocio", colorRole: "other", iconKey: "other", updatedAt: 1 }, { id: "vieja", name: "Vieja", colorRole: "other", iconKey: "other", updatedAt: 1, archived: true }],
    incomeSources: [{ id: "sueldo", name: "Sueldo", updatedAt: 1 }, { id: "clases", name: "Clases", updatedAt: 1, archived: true }]
  } as unknown as Partial<ProfileDocument>);

  it("para registrar, sólo las vigentes", () => {
    expect(displayCategories(doc()).map((c) => c.id)).toEqual(["sueldo", "ocio"]);
  });

  it("al corregir entra la suya, marcada, y ninguna otra archivada", () => {
    const deIngreso = displayCategories(doc(), categoriasQueUsa({ categoryId: "clases" }));
    expect(deIngreso.find((c) => c.id === "clases")?.name).toBe("Clases (archivada)");
    expect(deIngreso.some((c) => c.id === "vieja")).toBe(false);
    const repartido = displayCategories(doc(), categoriasQueUsa({ categoryId: "ocio", splits: [{ categoryId: "ocio", amountMinor: 1 }, { categoryId: "vieja", amountMinor: 1 }] }));
    expect(repartido.some((c) => c.id === "vieja")).toBe(true);
  });
});

describe("el reparto entre categorías no se pierde a medias", () => {
  const doc = () => fresh().getSnapshot().document;
  const repartir = (...filas: [string, string][]) => buildMovementInput(form({ categorySplits: filas.map(([categoryId, amount]) => ({ categoryId, amount })) }), doc());

  it("abierto y sin llenar, el gasto va entero", () => {
    expect(repartir(["food", ""], ["", ""])).toMatchObject({ splits: undefined });
  });
  it("una parte con monto y la otra vacía se avisa", () => {
    expect(repartir(["food", "60"], ["", ""])).toEqual({ error: expect.stringMatching(/falta la otra categoría/) });
  });
  it("un monto sin categoría se avisa", () => {
    expect(repartir(["food", "60"], ["", "40"])).toEqual({ error: expect.stringMatching(/Elige la categoría/) });
  });
  it("dos categorías sin ningún monto se avisan", () => {
    expect(repartir(["food", ""], ["taxi", ""])).toEqual({ error: expect.stringMatching(/cuánto va/) });
  });
  it("la única parte sin monto se lleva el resto", () => {
    expect(repartir(["food", "60"], ["taxi", ""])).toMatchObject({ splits: [{ categoryId: "food", amountMinor: 6_000 }, { categoryId: "taxi", amountMinor: 4_000 }] });
  });
  it("si no queda resto, o si no suma, no se guarda", () => {
    expect(repartir(["food", "100"], ["taxi", ""])).toHaveProperty("error");
    expect(repartir(["food", "60"], ["taxi", "30"])).toHaveProperty("error");
  });
  it("lo dice en vivo", () => {
    const nombre = (id: string) => (id === "taxi" ? "Taxi" : "Comida");
    expect(restoDelReparto([{ categoryId: "food", amount: "60" }, { categoryId: "taxi", amount: "" }], "100", "PEN", nombre)).toMatch(/^El resto, .*40\.00, va a Taxi$/);
    expect(restoDelReparto([{ categoryId: "food", amount: "60" }, { categoryId: "", amount: "" }], "100", "PEN", nombre)).toMatch(/^Falta repartir/);
    expect(restoDelReparto([{ categoryId: "food", amount: "100" }], "100", "PEN", nombre)).toBe("Cuadra con el total");
  });
});

describe("el medio antiguo se puede corregir", () => {
  it("un gasto que sólo guardaba la clave trae su medio al formulario", () => {
    const d = emptyDoc({
      accounts: [account("a")],
      paymentInstruments: [{ id: "yape", name: "Yape", kind: "wallet", legacyMedium: "yape", accountId: "a", updatedAt: 1 }],
      movements: [{ ...gasto, id: "m", accountId: "a", paymentMedium: "yape", createdAt: 1, updatedAt: 1 }]
    } as unknown as Partial<ProfileDocument>);
    expect(displayTransactions(d)[0]).toMatchObject({ instrumentId: "yape" });
  });
});

describe("la regla automática aplicada a ingresos ya registrados", () => {
  it("es un solo acto: un deshacer los devuelve todos", () => {
    const s = fresh();
    const fuente = s.getSnapshot().document.incomeSources[0]!.id;
    expect(s.upsertIncomeSource({ id: "src-clases", name: "Clases" })).toBe(true);
    for (const dia of ["01", "08"]) s.addMovement({ kind: "income", amountMinor: 10_000, date: `2026-07-${dia}`, accountId: "acc-bank", sourceId: fuente, note: "Ingles" });
    const ids = s.getSnapshot().document.movements.map((m) => m.id);
    expect(s.reassignIncomeSource(ids, "src-clases")).toEqual({ changed: 2, skipped: 0 });
    expect(s.undo()).toBe(true);
    expect(ids.map((id) => (vivo(s, id) as { sourceId?: string }).sourceId)).toEqual([fuente, fuente]);
  });
});

describe("corregir una compra en cuotas", () => {
  const conCuotas = () => {
    const s = fresh();
    expect(s.upsertCard({ id: "visa", name: "Visa", currency: "PEN", creditLimitMinor: 500_000, closingDay: 4, dueDay: 1, openingAsOf: "2026-01-01" })).toBe(true);
    const compra = { kind: "expense", date: "2026-07-03", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", categoryId: "food", behavior: "flexible", amountMinor: 60_000 } as const;
    expect(s.addMovement({ ...compra, installments: { count: 6, startMonth: "2026-06" } })).toBe(true);
    return { s, id: s.getSnapshot().document.movements[0]!.id };
  };
  const delForm = (s: FlowStore, over: Partial<MovementForm>) => buildMovementInput(form({ amount: "600", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", installmentCount: 6, ...over }), s.getSnapshot().document) as never;
  it("cambiar la nota no corre las cuotas de mes", () => {
    const { s, id } = conCuotas();
    expect(s.editMovement(id, delForm(s, { description: "Monitor" }))).toBe(true);
    expect(vivo(s, id)).toMatchObject({ note: "Monitor", installments: { count: 6, startMonth: "2026-06" } });
  });
  it("cambiar la fecha sí las recalcula", () => {
    const { s, id } = conCuotas();
    expect(s.editMovement(id, delForm(s, { date: "2026-09-10" }))).toBe(true);
    expect(vivo(s, id)).toMatchObject({ installments: { startMonth: "2026-10" } });
  });
});

describe("corregir una regla", () => {
  it("cambia la misma, y si queda igual a otra no hay gemelas", () => {
    const s = fresh();
    s.upsertCategoryRule({ match: "tambo", type: "expense", categoryId: "food" });
    s.upsertCategoryRule({ match: "uber", type: "expense", categoryId: "taxi" });
    const vivas = () => (s.getSnapshot().document.categoryRules ?? []).filter((r) => r.deletedAt == null);
    const uber = vivas().find((r) => r.match === "uber")!;
    expect(s.upsertCategoryRule({ id: uber.id, match: "Tambo", type: "expense", categoryId: "taxi" })).toBe(true);
    expect(vivas()).toHaveLength(1);
    expect(vivas()[0]).toMatchObject({ id: uber.id, match: "Tambo", categoryId: "taxi" });
  });
});

describe("las categorías a la vista", () => {
  const cats = [{ id: "a1", groupId: "A" }, { id: "a2", groupId: "A" }, { id: "b1", groupId: "B" }, { id: "c1", groupId: "C" }];
  it("primero las tuyas; las que faltan, una de cada grupo", () => {
    expect(categoriasALaVista(cats, ["a2", "ya-no-existe"], 3).map((c) => c.id)).toEqual(["a2", "a1", "b1"]);
    expect(categoriasALaVista(cats, [], 7).map((c) => c.id)).toEqual(["a1", "b1", "c1", "a2"]);
  });
  it("no cuentan los adelantos de la casa ni las devoluciones", () => {
    const m = (id: string, extra: object) => ({ ...gasto, id, createdAt: 1, updatedAt: 1, ...extra }) as unknown as Movement;
    const lista = [m("1", { categoryId: "para-la-casa", advanceFor: "casa" }), m("2", { categoryId: "food", refundOf: "3" }), m("3", { categoryId: "taxi" })];
    expect(categoriasFrecuentes(lista, "2026-01-01")).toEqual(["taxi"]);
  });
});

describe("el monto", () => {
  it("dice qué corregir: no es lo mismo cero que algo que no se entiende", () => {
    expect(errorDeMonto("12.50", "PEN")).toBeUndefined();
    expect(errorDeMonto("1,500", "PEN")).toBeUndefined();
    expect(errorDeMonto("", "PEN")).toBe("Ingresa un monto mayor que cero.");
    expect(errorDeMonto("0", "PEN")).toBe("Ingresa un monto mayor que cero.");
    expect(errorDeMonto("12.5050", "PEN")).toMatch(/No se entiende/);
    expect(errorDeMonto("doce", "PEN")).toMatch(/No se entiende/);
  });
  it("al corregir se lee como se escribe", () => {
    expect(montoEditable(12.5)).toBe("12.50");
    expect(montoEditable(45)).toBe("45");
    expect(montoEditable(undefined)).toBe("");
  });
});
