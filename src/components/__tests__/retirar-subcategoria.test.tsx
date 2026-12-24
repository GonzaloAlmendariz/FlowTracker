import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { account, emptyDoc, expense } from "../../data/__tests__/helpers";
import type { ProfileDocument } from "../../data/model";
import { CategoryForm } from "../CategoryForms";

const categoria = (id: string, name: string) => ({ id, name, colorRole: "other" as const, iconKey: "other" as const, updatedAt: 0 });
const hoja = (doc: ProfileDocument, id: string) => renderToStaticMarkup(createElement(CategoryForm, { doc, id, groupId: "", usedMinor: 0, currency: "PEN", onExpenses: () => {}, onDone: () => {} }));

describe("Retirar o fusionar una subcategoría", () => {
  /* Con la subcategoría solo en una parte de un gasto repartido se ofrecía
     retirarla, eso se rechazaba y la opción de fusionarla no aparecía. */
  it("usada solo en un gasto repartido, ofrece fusionarla", () => {
    const base = emptyDoc({ accounts: [account("a", "PEN", 100_000)], categories: [categoria("comida", "Comida"), categoria("aseo", "Aseo"), categoria("viajes", "Viajes")],
      movements: [expense({ amountMinor: 3_000, date: "2026-12-10", accountId: "a", categoryId: "comida", splits: [{ categoryId: "comida", amountMinor: 2_000 }, { categoryId: "aseo", amountMinor: 1_000 }] })] });
    expect(hoja(base, "aseo")).toContain("Fusionar con otra subcategoría");
    expect(hoja(base, "aseo")).not.toContain("Retirar la subcategoría");
    expect(hoja(base, "viajes")).toContain("Retirar la subcategoría");
  });
});
