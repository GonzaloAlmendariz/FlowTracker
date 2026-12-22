import { describe, expect, it } from "vitest";
import type { Profile, Registry } from "../../data/model";
import { activeChoice, profileChoices } from "../profileChoices";

const perfil = (id: string, name: string, extra: Partial<Profile> = {}): Profile =>
  ({ id, name, kind: "personal", currency: "PEN", locale: "es-PE", createdAt: 1, updatedAt: 1, ...extra }) as Profile;
const registro = (profiles: Profile[], activeProfileId = "yo"): Registry => ({ schemaVersion: 3, activeProfileId, profiles }) as Registry;

describe("los perfiles que se ofrecen", () => {
  const casa = perfil("casa", "La casa", { kind: "shared", linkedProfileIds: ["rocco", "yo"], createdAt: 3 });
  const todos = [perfil("yo", "Gonzalo"), perfil("rocco", "Rocco", { remote: true, createdAt: 2 }), casa];

  it("la casa se dice con quién y pone tu cara primero, con el color de tu lugar en ella", () => {
    const [yo, suya] = profileChoices(registro(todos));
    expect(yo).toMatchObject({ name: "Gonzalo", detail: "Personal", people: [{ id: "yo", tone: 1 }] });
    expect(suya).toMatchObject({ name: "La casa", detail: "Con Rocco", people: [{ id: "yo", tone: 1 }, { id: "rocco", tone: 0 }] });
  });
  it("nunca ofrece el libro personal de la otra persona", () => {
    expect(profileChoices(registro(todos)).map((choice) => choice.id)).toEqual(["yo", "casa"]);
  });
  it("una casa sin nadie más, y una de la que saliste, lo dicen", () => {
    expect(profileChoices(registro([todos[0], { ...casa, linkedProfileIds: ["yo"] }]))[1].detail).toBe("Solo tú");
    expect(profileChoices(registro([todos[0], todos[1], { ...casa, detachedAt: 9 }]))[1].detail).toBe("Ya no participas");
  });
  it("el abierto existe aunque ya no se pueda abrir", () => {
    const r = registro(todos, "rocco");
    expect(activeChoice(r, profileChoices(r))).toMatchObject({ id: "rocco", name: "Rocco" });
  });
});
