/* Quien sale de la casa deja de llegar en `houses`: el dueño se entera por ahí. */
import { describe, expect, it } from "vitest";
import type { Registry } from "../../data/model";
import { peopleWithoutAccess } from "../session";

const registro = (extra: object = {}): Registry => ({ activeProfileId: "ana", profiles: [
  { id: "ana", name: "Ana", kind: "personal" }, { id: "rocco", name: "Rocco", kind: "personal", remote: true }, { id: "luz", name: "Luz", kind: "personal" },
  { id: "casa", name: "Casa", kind: "shared", linkedProfileIds: ["ana", "rocco", "luz"], ...extra }
] }) as unknown as Registry;
const nombres = (r: Registry, houses?: Parameters<typeof peopleWithoutAccess>[1]) => peopleWithoutAccess(r, houses).map(({ person }) => person.name);

describe("integrante sin acceso", () => {
  it("se sabe cuando el servidor deja de nombrarlo", () => {
    expect(nombres(registro(), [{ profileId: "casa", owned: true, members: [{ id: "rocco", name: "Rocco" }] }])).toEqual([]);
    expect(nombres(registro(), [{ profileId: "casa", owned: true, members: [] }])).toEqual(["Rocco"]);
    // Con el último integrante, la casa entera deja de venir.
    expect(nombres(registro(), [])).toEqual(["Rocco"]);
  });
  it("sin haber sincronizado, o en una casa ajena, no se afirma nada", () => {
    expect(nombres(registro())).toEqual([]);
    expect(nombres(registro({ sharedFrom: "otra" }), [])).toEqual([]);
    expect(nombres(registro({ detachedAt: 1 }), [])).toEqual([]);
  });
});
