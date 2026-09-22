import { describe, expect, it } from "vitest";
import { knownCashEventKindLabel } from "../selectors";

/* La pantalla escribía «Pago de tarjeta» a mano para TODOS los eventos
 * conocidos. El sueldo de la demo, +S/ 2,900.00, salía así rotulado, aunque
 * la línea siguiente del mismo código ya miraba `kind === "income"` para
 * pintarlo en verde: el dato estaba y el rótulo no lo consultaba. */
describe("knownCashEventKindLabel", () => {
  it("un ingreso no se llama pago de tarjeta", () => {
    expect(knownCashEventKindLabel("income")).toBe("Ingreso previsto");
  });

  it("el estado de cuenta de una tarjeta sí", () => {
    expect(knownCashEventKindLabel("cardDue")).toBe("Pago de tarjeta");
  });

  it("una cuota de préstamo o una regla de gasto son una salida", () => {
    expect(knownCashEventKindLabel("expense")).toBe("Salida prevista");
  });

  it("los tres tipos dan tres rótulos distintos", () => {
    const rotulos = (["income", "cardDue", "expense"] as const).map(knownCashEventKindLabel);
    expect(new Set(rotulos).size).toBe(3);
  });
});
