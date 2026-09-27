/* U2 · Un gasto de una categoría ARCHIVADA se mostraba con el nombre y el
 * color de OTRA: la lista sólo conoce las vigentes y caía a
 * `categories.at(-1)!`, la última de la lista. Ahora lleva su propio nombre y
 * un aspecto neutro; nunca el de otra categoría. */
import { describe, expect, it } from "vitest";
import { categoriaDeLaFila, displayCategories, displayTransactions } from "../display";
import { emptyDoc, account, expense } from "../../data/__tests__/helpers";
import type { ProfileDocument } from "../../data/model";

const doc = (): ProfileDocument => emptyDoc({
  accounts: [account("a1")],
  categories: [
    { id: "vieja", name: "Gimnasio", colorRole: "health", iconKey: "health", archived: true, updatedAt: 1 },
    { id: "comida", name: "Comida", colorRole: "food", iconKey: "food", updatedAt: 1 },
    { id: "ocio", name: "Ocio", colorRole: "leisure", iconKey: "leisure", updatedAt: 1 }
  ],
  movements: [expense({ id: "g1", amountMinor: 9_000, accountId: "a1", categoryId: "vieja" })]
} as Partial<ProfileDocument>);

describe("la categoría de una fila", () => {
  it("una archivada conserva su nombre y no toma el de otra", () => {
    const d = doc();
    const fila = displayTransactions(d).find((tx) => tx.id === "g1")!;
    const categoria = categoriaDeLaFila(displayCategories(d), fila);
    expect(categoria.name).toBe("Gimnasio");
    expect(categoria.name).not.toBe("Ocio");
    expect(categoria.color).not.toBe(displayCategories(d).find((c) => c.id === "ocio")!.color);
  });

  it("una vigente es la de siempre", () => {
    const d = { ...doc(), movements: [expense({ id: "g2", amountMinor: 100, accountId: "a1", categoryId: "comida" })] };
    const fila = displayTransactions(d).find((tx) => tx.id === "g2")!;
    expect(categoriaDeLaFila(displayCategories(d), fila).name).toBe("Comida");
  });
});
