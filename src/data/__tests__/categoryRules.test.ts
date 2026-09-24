// Reglas de autocategorización: «si la descripción dice TAMBO, es Comida».
import { describe, expect, it } from "vitest";
import { categoryRuleFor } from "../selectors";
import { emptyDoc, T0 } from "./helpers";
import type { Category, CategoryRule } from "../model";

const cat = (id: string, over: Partial<Category> = {}): Category => ({ id, name: id, colorRole: "other", iconKey: "other", updatedAt: T0, ...over } as Category);
const rule = (id: string, match: string, categoryId: string, over: Partial<CategoryRule> = {}): CategoryRule => ({ id, match, type: "expense", categoryId, updatedAt: T0, ...over });

describe("categoryRuleFor", () => {
  const doc = emptyDoc({
    categories: [cat("comida"), cat("auto"), cat("vieja", { archived: true })],
    categoryRules: [rule("r1", "Tambo", "comida"), rule("r2", "tambo gas", "auto"), rule("r3", "plaza vea", "vieja")]
  });

  it("reconoce sin distinguir mayúsculas ni tildes", () => {
    expect(categoryRuleFor(doc, "Compra en TAMBÓ Miraflores", "expense")?.categoryId).toBe("comida");
  });

  it("gana la coincidencia más larga", () => {
    expect(categoryRuleFor(doc, "tambo gas grifo", "expense")?.categoryId).toBe("auto");
  });

  it("no propone una categoría archivada ni cruza de tipo", () => {
    expect(categoryRuleFor(doc, "plaza vea", "expense")).toBeUndefined();
    expect(categoryRuleFor(doc, "tambo", "income")).toBeUndefined();
  });

  it("ignora reglas borradas y descripciones vacías", () => {
    const gone = { ...doc, categoryRules: [rule("r1", "tambo", "comida", { deletedAt: 1 })] };
    expect(categoryRuleFor(gone, "tambo", "expense")).toBeUndefined();
    expect(categoryRuleFor(doc, "   ", "expense")).toBeUndefined();
  });
});
