/* Las categorías de fábrica y las sugeridas (Gonzalo, 2026-12-22). */
import { describe, expect, it } from "vitest";
import { categoriasALaVista } from "../../state/paymentChoices";
import { STARTING_CATEGORY_IDS, seededBefore20261222, suggestedCategories, withSuggestedCategories } from "../categorySeeds";
import { categoriaParaTipo, comercioConocido } from "../comercios";
import { seedDocument, seedHouseholdDocument, type ProfileDocument } from "../model";

const HOY = "2026-12-22";
const nuevo = seedDocument("p", 1, HOY);
const casa = seedHouseholdDocument("c", 1, HOY);
const anterior: ProfileDocument = { ...nuevo, ...seededBefore20261222(1) };
let serie = 0;
const id = (prefix: string) => `${prefix}-nuevo-${serie++}`;
const nombres = (doc: ProfileDocument, household = false) => suggestedCategories(doc, household).flatMap((g) => g.categories.map((c) => c.name));

describe("categorías de fábrica", () => {
  it.each([["personal", nuevo], ["casa", casa]] as const)("%s: ids y nombres únicos, y cada una en un grupo que existe", (_, doc) => {
    expect(new Set(doc.categories.map((c) => c.id)).size).toBe(doc.categories.length);
    expect(new Set(doc.categories.map((c) => c.name)).size).toBe(doc.categories.length);
    const grupos = new Set(doc.categoryGroups.map((g) => g.id));
    expect(doc.categories.filter((c) => !grupos.has(c.groupId!))).toEqual([]);
    expect(doc.categories.every((c) => c.budgetMinor == null)).toBe(true);
  });
  it("conserva las claves que otro código busca", () => {
    expect(nuevo.categories.map((c) => c.id)).toEqual(expect.arrayContaining(["food", "fees", "other"]));
  });
  it("los dos libros no comparten ids", () => {
    const personales = new Set([...nuevo.categories, ...nuevo.categoryGroups].map((x) => x.id));
    expect([...casa.categories, ...casa.categoryGroups].filter((x) => personales.has(x.id))).toEqual([]);
  });
  it.each([
    ["PLAZA VEA", "Mercado"], ["TAMBO+ 0345", "Bodega y snacks"], ["KFC", "Comer fuera"], ["RAPPI", "Delivery"], ["STARBUCKS", "Café y postres"],
    ["UBER *TRIP", "Taxi"], ["METROPOLITANO", "Transporte público"], ["PEAJE", "Peajes y estacionamiento"], ["PRIMAX", "Gasolina"],
    ["LUZ DEL SUR", "Luz y agua"], ["CLARO", "Celular"], ["PROMART", "Muebles y hogar"], ["INKAFARMA", "Farmacia"],
    ["CLINICA", "Consultas médicas"], ["SMART FIT", "Gimnasio y deporte"], ["ZARA", "Ropa"], ["COOLBOX", "Tecnología"],
    ["UDEMY", "Cursos"], ["CRISOL", "Libros"], ["VETERINARIA", "Veterinario"], ["SUPERPET", "Comida de mascotas"], ["CINEPLANET", "Cine y teatro"],
    ["NETFLIX", "Suscripciones"], ["LATAM", "Viajes"], ["DENTAL SONRISAS", "Dentista"], ["CENTRO ODONTOLOGICO LIMA", "Dentista"], ["TAI LOY", "Útiles y copias"], ["WIN INTERNET", "Internet y cable"], ["TELETICKET", "Conciertos y eventos"], ["CALIDDA", "Gas"], ["CRUZ DEL SUR", "Pasajes interprovinciales"], ["PANADERIA", "Panadería"], ["OPTICA", "Lentes y óptica"], ["LABORATORIO", "Análisis y exámenes"], ["AIRBNB", "Hoteles y alojamiento"]
  ])("«%s» cae en %s", (comercio, categoria) => {
    expect(categoriaParaTipo(nuevo.categories, comercioConocido(comercio)!.tipo)?.name).toBe(categoria);
  });
  it("con las categorías anteriores los comercios siguen cayendo donde caían", () => {
    const en = (comercio: string) => categoriaParaTipo(anterior.categories, comercioConocido(comercio)!.tipo)?.id;
    expect([en("UBER"), en("PEAJE"), en("CRISOL"), en("TAMBO")]).toEqual(["transport", "transport", "education", undefined]);
  });
});

describe("lo que el registro muestra primero", () => {
  it("sin historial, las de todos los días; con historial, manda el uso", () => {
    expect(categoriasALaVista(nuevo.categories, []).map((c) => c.id)).toEqual(STARTING_CATEGORY_IDS);
    expect(categoriasALaVista(nuevo.categories, ["travel"])[0]?.id).toBe("travel");
  });
  it("a un libro anterior no se le reordena nada", () => {
    expect(categoriasALaVista(anterior.categories, []).map((c) => c.id)).toEqual(["health", "transport", "food", "fees", "care", "leisure", "other"]);
  });
});

describe("categorías sugeridas", () => {
  it("un perfil nuevo no tiene ninguna por sumar", () => {
    expect(suggestedCategories(nuevo, false)).toEqual([]);
    expect(suggestedCategories(casa, true)).toEqual([]);
  });
  it("no ofrece las que ya están, aunque cambien tildes o mayúsculas", () => {
    const doc = { ...anterior, categories: [...anterior.categories, { ...anterior.categories[0]!, id: "x", name: "TECNOLOGIA" }] };
    expect(nombres(doc)).not.toEqual(expect.arrayContaining(["Tecnología"]));
    expect(nombres(doc)).not.toContain("Comer fuera");
    expect(nombres(doc)).toContain("Taxi");
  });
  it("suma sólo lo elegido, al grupo que ya existe, y no toca lo demás", () => {
    const next = withSuggestedCategories(anterior, ["taxi", "groceries"], false, 9, id);
    expect(next.categories.slice(0, anterior.categories.length)).toEqual(anterior.categories);
    expect(next.categoryGroups.slice(0, anterior.categoryGroups.length)).toEqual(anterior.categoryGroups);
    expect(next.categories.slice(anterior.categories.length).map((c) => [c.name, c.groupId])).toEqual([["Mercado", "pg-comida"], ["Taxi", "pg-moverme"]]);
    expect(next.categoryGroups.at(-1)?.name).toBe("Comida");
  });
  it("no reutiliza un id ocupado ni revive uno retirado", () => {
    const doc = { ...anterior, categories: [...anterior.categories, { ...anterior.categories[0]!, id: "taxi", name: "Taxi", deletedAt: 5 }] };
    const next = withSuggestedCategories(doc, ["transport", "taxi"], false, 9, id);
    const nuevas = next.categories.slice(doc.categories.length);
    expect(nuevas.map((c) => c.name)).toEqual(["Transporte público", "Taxi"]);
    expect(nuevas.every((c) => c.id.startsWith("cat-nuevo"))).toBe(true);
    expect(next.categories.find((c) => c.id === "transport")?.name).toBe("Transporte");
  });
  it("sin nada válido devuelve el mismo libro", () => {
    expect(withSuggestedCategories(anterior, ["food", "no-existe"], false, 9, id)).toBe(anterior);
  });
});
