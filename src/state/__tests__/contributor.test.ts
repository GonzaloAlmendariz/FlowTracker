/* U4 · Quién aporta a la casa se elegía al montar el diálogo y no se
 * reiniciaba: al reabrirlo en otra casa (o después de que alguien saliera),
 * el aporte se enviaba a nombre de un integrante que ya no está ahí. */
import { describe, expect, it } from "vitest";
import { aportanteValido } from "../display";

const casaA = [{ id: "gonzalo-a" }, { id: "rocco-a" }];
const casaB = [{ id: "gonzalo-b" }, { id: "ana-b" }];

describe("quién aporta", () => {
  it("si lo elegido no es de esta casa, vuelve al primer integrante", () => {
    expect(aportanteValido(casaB, "rocco-a")).toBe("gonzalo-b");
  });
  it("si es de esta casa, se respeta", () => {
    expect(aportanteValido(casaA, "rocco-a")).toBe("rocco-a");
  });
  it("sin integrantes, nadie", () => {
    expect(aportanteValido([], "rocco-a")).toBe("");
    expect(aportanteValido(undefined, "rocco-a")).toBe("");
  });
});
