import { describe, expect, it } from "vitest";
import { cargarRaiz } from "../bootRoot";

describe("cargar la raíz de la app", () => {
  it("si construirla falla, devuelve un componente que lanza ese error dentro del árbol protegido", async () => {
    const Raiz = await cargarRaiz(async () => { throw new Error("libro a medio escribir"); });
    expect(() => (Raiz as () => unknown)()).toThrow("libro a medio escribir");
  });

  it("si carga, devuelve la raíz tal cual", async () => {
    const Root = () => null;
    expect(await cargarRaiz(async () => ({ Root }))).toBe(Root);
  });
});
