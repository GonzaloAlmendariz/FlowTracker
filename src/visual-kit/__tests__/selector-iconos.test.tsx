/* El selector de íconos (Gonzalo, 2026-12-23): ofrecía emojis que la app ya no
 * pintaba así. Lo que se elige tiene que ser lo que sale en la lista. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { columnsFor, halfCards } from "../../components/CategoryBoard";
import { Glifo } from "../../components/Glifo";
import { MemoryAdapter } from "../../data/repository";
import { FlowStore } from "../../state/store";
import { glyphOf } from "../categoryGlyphs";
import { categoryColor, colorChoices } from "../categoryVisual";
import { ICON_GROUPS, iconChoiceOf, searchIcons, suggestIcons } from "../iconCatalog";
import { OTHER_EMOJIS } from "../otherEmojis";

const all = ICON_GROUPS.flatMap((group) => group.icons);
const names = (list: { name: string }[]) => list.map((choice) => choice.name);

describe("catálogo de íconos", () => {
  it("todo lo que ofrece se pinta como dibujo, sin repetir ninguno", () => {
    expect(all.filter((choice) => !renderToStaticMarkup(<Glifo emoji={choice.emoji} />).startsWith("<svg"))).toEqual([]);
    expect(new Set(all.map((choice) => glyphOf(choice.emoji)?.icon)).size).toBe(all.length);
    expect(new Set(names(all)).size).toBe(all.length);
  });
  it("la pestaña Emojis sólo trae los que no tienen dibujo", () => {
    expect(OTHER_EMOJIS.filter((choice) => glyphOf(choice.emoji))).toEqual([]);
  });
  it("reconoce dos emojis que comparten dibujo", () => {
    expect(iconChoiceOf("🥣")?.name).toBe(iconChoiceOf("🐾")?.name);
  });
  it("busca sin tildes y por uso, primero el que se llama así", () => {
    expect(names(searchIcons("cafe"))[0]).toBe("Café");
    expect(names(searchIcons("perro"))).toContain("Mascotas");
    expect(searchIcons("zzz")).toEqual([]);
    expect(searchIcons("  ")).toEqual([]);
  });
  it("sugiere por el nombre escrito y no confunde comer con comercial", () => {
    expect(names(suggestIcons("Pasajes de tren"))[0]).toBe("Tren");
    expect(names(suggestIcons("Luz"))).toContain("Luz");
    expect(names(suggestIcons("Comer fuera"))).not.toContain("Compras");
  });
});

describe("color elegido", () => {
  it("cada opción se ve distinta y es la que queda al elegirla", () => {
    for (const emoji of ["🎁", "🛒", "📦", undefined]) {
      const choices = colorChoices({ emoji, colorRole: "food" });
      expect(new Set(choices.map((choice) => choice.color)).size).toBe(choices.length);
      for (const choice of choices) expect(categoryColor({ emoji, colorRole: choice.role })).toBe(choice.color);
    }
  });
  it("conserva a la vista un color que ya no se ofrece", () => {
    expect(colorChoices({ emoji: "💳", colorRole: "savings" }).some((choice) => choice.role === "savings")).toBe(true);
  });
});

describe("grupos y categorías nuevas", () => {
  it("una categoría nueva nace del color de su grupo y el grupo cambia de puesto con un solo Deshacer", () => {
    const store = new FlowStore(new MemoryAdapter());
    const base = 1000;
    for (const [i, id] of ["g1", "g2"].entries()) store.upsertCategoryGroup({ id, name: `Grupo ${id}`, colorRole: "transport", sortOrder: base + i });
    store.upsertCategory({ id: "cat-nueva", name: "Peaje de prueba", groupId: "g1" });
    expect(store.getSnapshot().document.categories.find((category) => category.id === "cat-nueva")?.colorRole).toBe("transport");
    const order = () => store.getSnapshot().document.categoryGroups.filter((group) => group.deletedAt == null).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).map((group) => group.id).slice(-2);
    expect(order()).toEqual(["g1", "g2"]);
    expect(store.moveCategoryGroup("g2", 1)).toBe(false);
    expect(store.moveCategoryGroup("g2", -1)).toBe(true);
    expect(order()).toEqual(["g2", "g1"]);
    store.undo();
    expect(order()).toEqual(["g1", "g2"]);
  });
});

describe("tarjetas de grupo en PC", () => {
  it("dos grupos cortos seguidos comparten renglón; el que queda solo va entero", () => {
    const sizes = (...list: number[]) => [...halfCards(list.map((size, i) => ({ id: String(i), size })))];
    expect(sizes(3, 2, 1, 1)).toEqual(["1", "2"]);
    expect(sizes(1, 3, 1)).toEqual([]);
    expect(sizes(2, 0, 2)).toEqual([]);
  });
  it("las columnas dejan a lo sumo un sitio vacío donde se puede", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map((count) => columnsFor(count, 4))).toEqual([1, 2, 3, 4, 3, 3, 4, 4, 3]);
  });
});
