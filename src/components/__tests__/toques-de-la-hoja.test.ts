import { expect, it } from "vitest";
import { readFileSync } from "node:fs";

/* Mientras una hoja se va, sigue bajo el dedo: sin esto, un doble clic en
 * «Registrar pago» anotaba dos pagos en PC y iPad. El caso en pantalla se
 * prueba con un navegador; aquí se cuida que las dos hojas lo conserven. */
it.each(["TaskPrimitives", "TransactionDialog"])("%s ignora los toques al abrir y al irse", (archivo) => {
  const codigo = readFileSync(new URL(`../${archivo}.tsx`, import.meta.url), "utf8");
  expect(codigo).toContain("useToquesDeLaHoja(open)");
  expect(codigo).toContain("onClickCapture={toquesDeLaHoja}");
});

it("el pie nuevo de una hoja ya abierta también espera", () => {
  expect(readFileSync(new URL("../HojaPie.tsx", import.meta.url), "utf8")).toContain("anotarPieNuevo(sitio)");
});
