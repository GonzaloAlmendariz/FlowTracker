/* El registro a mano, recorrido de punta a punta (2026-12-21). Cada caso es un
 * tropiezo que existía: algo que se cambiaba solo, se perdía sin avisar o no
 * dejaba seguir. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../store";
import { MemoryAdapter } from "../../data/repository";
import { validateDocumentIntegrity } from "../../data/validate";
import { householdCyclePlan, repeatedExpenses } from "../../data/selectors";
import { errorDeMonto, montoEditable } from "../../data/money";
import { emptyDoc, account } from "../../data/__tests__/helpers";
import type { ExpenseMovement, Movement, ProfileDocument } from "../../data/model";
import { buildMovementInput, categoriasQueUsa, displayCategories, displayTransactions, notaPropia, restoDelReparto, type MovementForm } from "../display";
import { categoriasALaVista, categoriasFrecuentes, gastosQueRepites } from "../paymentChoices";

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
    expect(s.addMovement({ ...gasto, note: "Cine", reimbursable: true, owedBy: "Rocco" })).toBe(true);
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

  it("borrarlo dice qué devolución hay que retirar antes", () => {
    const { s, original, devolucion } = conDevolucion();
    expect(s.removeMovement(original)).toBe(false);
    expect(s.getSnapshot().notice?.message).toMatch(/su devolución: "Devolución de Rocco", del 4 /);
    expect(s.removeMovement(devolucion)).toBe(true);
    expect(s.removeMovement(original)).toBe(true);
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

describe("sin nota, las lecturas lo siguen encontrando", () => {
  const cat = (id: string, name: string) => ({ id, name, colorRole: "other", iconKey: "other", updatedAt: 1 });
  const gastoDe = (id: string, categoryId: string, amountMinor: number) => ({ ...gasto, id, accountId: "a", categoryId, amountMinor, createdAt: 1, updatedAt: 1 });

  it("se cuenta entre lo que más se repite, con el nombre de su categoría", () => {
    const d = emptyDoc({ accounts: [account("a")], categories: [cat("pasaje", "Pasaje")], movements: [gastoDe("1", "pasaje", 100), gastoDe("2", "pasaje", 100)] } as unknown as Partial<ProfileDocument>);
    expect(repeatedExpenses(d, "2026-07-01", "2026-07-31")).toEqual([{ label: "Pasaje", count: 2, totalMinor: 200, medianMinor: 100, categoryId: "pasaje" }]);
  });

  it("un recibo que varía se reconoce como el pago de su fijo", () => {
    const d = emptyDoc({
      accounts: [account("a")], categories: [cat("luz", "Luz")], movements: [gastoDe("1", "luz", 13_000)],
      recurringRules: [{ id: "r", type: "expense", label: "Luz", amountMinor: 10_000, currency: "PEN", cadence: "monthly", startDate: "2026-01-01", dueDay: 3, categoryId: "luz", behavior: "fixed", updatedAt: 1 }]
    } as unknown as Partial<ProfileDocument>);
    const plan = JSON.stringify(householdCyclePlan(d, "2026-07"));
    const conNota = JSON.stringify(householdCyclePlan({ ...d, movements: d.movements.map((m) => ({ ...m, note: "Luz" })) }, "2026-07"));
    expect(plan.replaceAll('"note":"Luz"', "")).toBe(conNota.replaceAll('"note":"Luz"', ""));
    expect(plan).toContain("13000");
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
    expect(repartir(["food", "60"], ["", ""])).toEqual({ error: expect.stringMatching(/al menos dos subcategorías/) });
  });
  it("un monto sin categoría se avisa", () => {
    expect(repartir(["food", "60"], ["", "40"])).toEqual({ error: expect.stringMatching(/Elige la subcategoría/) });
  });
  it("dos categorías sin ningún monto se avisan", () => {
    expect(repartir(["food", ""], ["taxi", ""])).toEqual({ error: expect.stringMatching(/monto de cada subcategoría/) });
  });
  it("la única parte sin monto se lleva el resto", () => {
    expect(repartir(["food", "60"], ["taxi", ""])).toMatchObject({ splits: [{ categoryId: "food", amountMinor: 6_000 }, { categoryId: "taxi", amountMinor: 4_000 }] });
  });
  it("quitar una parte y dejar una sola se avisa, no guarda el gasto entero en otra", () => {
    expect(repartir(["food", "60"])).toEqual({ error: expect.stringMatching(/al menos dos subcategorías/) });
  });
  it("si no queda resto, o si no suma, no se guarda", () => {
    expect(repartir(["food", "100"], ["taxi", ""])).toHaveProperty("error");
    expect(repartir(["food", "60"], ["taxi", "30"])).toHaveProperty("error");
  });
  it("lo dice en vivo", () => {
    const nombre = (id: string) => (id === "taxi" ? "Taxi" : "Comida");
    expect(restoDelReparto([{ categoryId: "food", amount: "60" }, { categoryId: "taxi", amount: "" }], "100", "PEN", nombre)).toMatch(/^Resto en Taxi: .*40\.00$/);
    expect(restoDelReparto([{ categoryId: "food", amount: "60" }, { categoryId: "", amount: "" }], "100", "PEN", nombre)).toMatch(/^Por asignar: /);
    expect(restoDelReparto([{ categoryId: "food", amount: "100" }], "100", "PEN", nombre)).toBe("Coincide con el total");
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
  const delForm = (s: FlowStore, id: string, over: Partial<MovementForm>) => buildMovementInput(form({ amount: "600", paymentMethod: "credit", cardId: "visa", cardCurrency: "PEN", installmentCount: 6, ...over }), s.getSnapshot().document, id) as never;
  it("cambiar la nota no corre las cuotas de mes", () => {
    const { s, id } = conCuotas();
    expect(s.editMovement(id, delForm(s, id, { description: "Monitor" }))).toBe(true);
    expect(vivo(s, id)).toMatchObject({ note: "Monitor", installments: { count: 6, startMonth: "2026-06" } });
  });
  it("cambiar la fecha sí las recalcula", () => {
    const { s, id } = conCuotas();
    expect(s.editMovement(id, delForm(s, id, { date: "2026-09-10" }))).toBe(true);
    expect(vivo(s, id)).toMatchObject({ installments: { startMonth: "2026-10" } });
  });
  it("quien elige el mes a propósito lo cambia, sin tocar la fecha", () => {
    const { s, id } = conCuotas();
    const { id: _id, createdAt: _c, updatedAt: _u, ...compra } = vivo(s, id) as ExpenseMovement;
    expect(s.editMovement(id, { ...compra, installments: { count: 6, startMonth: "2026-08" } })).toBe(true);
    expect(vivo(s, id)).toMatchObject({ date: "2026-07-03", installments: { count: 6, startMonth: "2026-08" } });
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
    // Borrada mientras se corregía (aquí o en otro aparato): guardar la crea de nuevo.
    s.removeCategoryRule(uber.id);
    expect(s.upsertCategoryRule({ id: uber.id, match: "uber eats", type: "expense", categoryId: "food" })).toBe(true);
    expect(vivas().map((r) => r.match)).toEqual(["uber eats"]);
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

describe("lo que más repites", () => {
  const cat = (id: string, name: string, over = {}) => ({ id, name, emoji: "🚌", colorRole: "other", iconKey: "other", updatedAt: 1, ...over });
  const uno = (id: string, date: string, over: object) => ({ ...gasto, id, date, accountId: "a", createdAt: 1, updatedAt: 1, ...over });
  const d = emptyDoc({
    accounts: [account("a")], categories: [cat("pasaje", "Pasaje"), cat("comida", "Comida"), cat("vieja", "Vieja", { archived: true })],
    movements: [
      ...["01", "02", "03", "04"].map((dia) => uno(`p${dia}`, `2026-07-${dia}`, { categoryId: "pasaje", amountMinor: 100 })),
      ...["01", "02"].map((dia) => uno(`c${dia}`, `2026-07-${dia}`, { categoryId: "comida", note: "Menú", amountMinor: 1_500 })),
      ...["01", "02", "03"].map((dia) => uno(`v${dia}`, `2026-07-${dia}`, { categoryId: "vieja", note: "Clase", amountMinor: 2_000 }))
    ]
  } as unknown as Partial<ProfileDocument>);
  it("desde tres veces, con su monto típico, y nunca hacia una categoría archivada", () => {
    expect(gastosQueRepites(d, "2026-07-10")).toEqual([{ label: "Pasaje", amountMinor: 100, categoryId: "pasaje", emoji: "🚌" }]);
    expect(gastosQueRepites(d, "2026-12-10")).toEqual([]);
  });
  it.each([
    ["de la casa", { linkId: "casa-1" }],
    ["repartido", { splits: [{ categoryId: "comida", amountMinor: 1_000 }, { categoryId: "pasaje", amountMinor: 2_000 }] }],
    ["que te deben", { reimbursable: true, owedBy: "Rocco" }]
  ])("un gasto %s no se ofrece: un toque lo anotaría como simple y tuyo", (_, over) => {
    const otros = ["05", "06", "07"].map((dia) => uno(`x${dia}`, `2026-07-${dia}`, { categoryId: "comida", note: "Súper", amountMinor: 3_000, ...over }));
    const simples = otros.map((m) => ({ ...m, linkId: undefined, splits: undefined, reimbursable: undefined }));
    const con = (lista: unknown[]) => gastosQueRepites({ ...d, movements: [...d.movements, ...lista] } as ProfileDocument, "2026-07-10").map((g) => g.label);
    expect(con(simples)).toContain("Súper");
    expect(con(otros)).not.toContain("Súper");
  });
});

describe("Frecuentes según la hora", () => {
  const cat = { id: "comida", name: "Comida", emoji: "🍽️", colorRole: "food", iconKey: "food", updatedAt: 1 };
  const uno = (note: string, veces: number, time?: string) => Array.from({ length: veces }, (_, i) => ({ ...gasto, id: `${note}${i}`, date: `2026-07-0${i + 1}`, categoryId: "comida", note, time, accountId: "a", createdAt: 1, updatedAt: 1 }));
  const d = emptyDoc({ accounts: [account("a")], categories: [cat], movements: [...uno("Café", 6, "08:00"), ...uno("Menú", 5, "13:10"), ...uno("Fruta", 4), ...uno("Pan", 3, "19:40")] } as unknown as Partial<ProfileDocument>);
  const a = (hora?: string) => gastosQueRepites(d, "2026-07-10", hora).map((g) => g.label);
  it("ofrece los de esa hora, en el orden de siempre", () => {
    expect(a()).toEqual(["Café", "Menú", "Fruta"]);
    expect(a("19:30")).toEqual(["Menú", "Fruta", "Pan"]);
    expect(a("07:30")).toContain("Café");
  });
});

describe("el monto", () => {
  it("dice qué corregir: no es lo mismo cero que algo que no se entiende", () => {
    expect(errorDeMonto("12.50", "PEN")).toBeUndefined();
    expect(errorDeMonto("1,500", "PEN")).toBeUndefined();
    expect(errorDeMonto("", "PEN")).toBe("Ingresa un monto mayor que cero.");
    expect(errorDeMonto("0", "PEN")).toBe("Ingresa un monto mayor que cero.");
    expect(errorDeMonto("12.5050", "PEN")).toMatch(/no válido/);
    expect(errorDeMonto("doce", "PEN")).toMatch(/no válido/);
  });
  it("al corregir se lee como se escribe", () => {
    expect(montoEditable(12.5)).toBe("12.50");
    expect(montoEditable(45)).toBe("45");
    expect(montoEditable(undefined)).toBe("");
  });
});
