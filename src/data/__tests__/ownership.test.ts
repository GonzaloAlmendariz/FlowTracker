import { describe, expect, it } from "vitest";
import { deviceOwnerId, housemateIds, openableProfiles } from "../ownership";
import type { Profile, Registry } from "../model";

const p = (id: string, kind: Profile["kind"], createdAt: number, extra: Partial<Profile> = {}): Profile =>
  ({ id, name: id, kind, currency: "PEN", locale: "es-PE", createdAt, updatedAt: createdAt, ...extra });

/* «Me deja entrar a la cuenta personal de Renzo; eso no debería pasar, en
 * ambos lados» (Gonzalo, 2026-09-22). */
describe("de quién es este aparato", () => {
  const registry = (over: Partial<Registry> = {}): Registry => ({
    schemaVersion: 3, activeProfileId: "casa",
    profiles: [p("yo", "personal", 1), p("renzo", "personal", 2), p("casa", "shared", 3, { linkedProfileIds: ["yo", "renzo"] })],
    ...over
  } as Registry);

  it("sin declararlo, el dueño es el primer perfil personal creado", () => {
    expect(deviceOwnerId(registry())).toBe("yo");
  });

  it("el perfil personal de otra persona de la casa no se ofrece para abrir", () => {
    expect([...housemateIds(registry())]).toEqual(["renzo"]);
    expect(openableProfiles(registry()).map((x) => x.id)).toEqual(["yo", "casa"]);
  });

  it("y en el aparato de Renzo, al revés", () => {
    const suyo = registry({ ownerProfileId: "renzo" });
    expect(openableProfiles(suyo).map((x) => x.id)).toEqual(["renzo", "casa"]);
  });

  it("un perfil personal que no es de la casa sigue abriéndose (p. ej. uno de negocio)", () => {
    const conNegocio = registry({ profiles: [...registry().profiles, p("negocio", "personal", 4)] });
    expect(openableProfiles(conNegocio).map((x) => x.id)).toContain("negocio");
  });

  it("un dueño declarado que ya no existe no cuenta", () => {
    expect(deviceOwnerId(registry({ ownerProfileId: "fantasma" }))).toBe("yo");
  });
});
