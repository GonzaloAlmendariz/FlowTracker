import { describe, expect, it } from "vitest";
import { namesOfCounted } from "../format";

/* El renglón bajo un conteo dice QUÉ se contó. Antes listaba ejemplos
 * hipotéticos —«Sueldo, freelance, extras…»— en el sitio donde caben los
 * nombres reales, así que parecía dato sin serlo. */
describe("namesOfCounted", () => {
  it("nombra lo que hay cuando son pocos", () => {
    expect(namesOfCounted(["Sueldo", "Freelance"], "vacío")).toBe("Sueldo · Freelance");
  });

  it("nombra tres y resume el resto: una casilla no es una lista", () => {
    expect(namesOfCounted(["Yape", "Plin", "Efectivo", "Llave", "Transferencia"], "vacío"))
      .toBe("Yape · Plin · Efectivo · +2 más");
  });

  it("con exactamente tres no resume nada", () => {
    expect(namesOfCounted(["a", "b", "c"], "vacío")).toBe("a · b · c");
  });

  it("sin nada que nombrar dice lo que el llamador declara, no una lista vacía", () => {
    expect(namesOfCounted([], "Todavía no declaras ninguna")).toBe("Todavía no declaras ninguna");
  });

  it("un nombre en blanco no cuenta como nombre", () => {
    expect(namesOfCounted(["  ", ""], "vacío")).toBe("vacío");
    expect(namesOfCounted(["  ", "Sueldo"], "vacío")).toBe("Sueldo");
  });
});
