/* Las fechas clave de dos tarjetas que no coinciden.
 *
 * Con una tarjeta nadie se confunde. El escenario real de Gonzalo, 2026-09-20,
 * son dos ciclos distintos —Scotiabank cierra el 4 y vence el 1; Interbank
 * cierra el 21 y vence el 15— y lo que la pantalla tiene que contestar no es
 * «¿cuál es el ciclo de esta tarjeta?» sino «¿qué me toca a mí primero?».
 */
import { describe, expect, it } from "vitest";
import { creditCalendarView } from "../views";
import { emptyDoc, card, expense } from "../../data/__tests__/helpers";
import type { ProfileDocument } from "../../data/model";

const susTarjetas = (movements: unknown[] = []): ProfileDocument => emptyDoc({
  creditCards: [
    card("scotia", { name: "Scotiabank Gold", closingDay: 4, dueDay: 1, creditLimitMinor: 800_000 }),
    card("inter", { name: "Interbank", closingDay: 21, dueDay: 15, creditLimitMinor: 500_000 })
  ],
  movements
} as Partial<ProfileDocument>);

describe("las fechas clave de las tarjetas", () => {
  it("dice las dos fechas de cada tarjeta, como fecha y no como número de día", () => {
    const { dates } = creditCalendarView(susTarjetas(), "2026-09-10");

    expect(dates).toHaveLength(4);
    expect(dates.every((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.date))).toBe(true);
    expect(dates.every((entry) => entry.dateLabel.length > 0)).toBe(true);
  });

  /* Lo que de verdad resuelve la confusión: mezcladas y en orden, no agrupadas
     por tarjeta. El 10 de setiembre lo siguiente es el vencimiento de la
     Interbank el 15, no el de la Scotiabank aunque su ciclo cierre antes. */
  it("las ordena entre sí, que es la pregunta que uno se hace", () => {
    const { dates } = creditCalendarView(susTarjetas(), "2026-09-10");

    expect(dates.map((entry) => `${entry.dateLabel} ${entry.cardName} ${entry.kind}`)).toEqual([
      // Abreviatura de `es-PE`, con su punto: «set.», no «sep».
      "15 set. Interbank pago",
      "21 set. Interbank cierre",
      "1 oct. Scotiabank Gold pago",
      "4 oct. Scotiabank Gold cierre"
    ]);
  });

  it("y señala la próxima OBLIGACIÓN, que es un pago y no un cierre", () => {
    const { nextDue } = creditCalendarView(susTarjetas(), "2026-09-10");

    expect(nextDue).toMatchObject({ cardName: "Interbank", kind: "pago" });
    expect(nextDue?.inDays).toBe(5);
  });

  it("un vencimiento de hoy es hoy, no ayer ni mañana", () => {
    const { dates } = creditCalendarView(susTarjetas(), "2026-09-15");
    const hoy = dates.find((entry) => entry.cardName === "Interbank" && entry.kind === "pago");

    expect(hoy?.inDays).toBe(0);
  });

  /* La cifra del cierre y la del pago son dos cosas distintas: lo que se está
     acumulando hacia el próximo estado, y lo que el estado ya cerrado exige.
     Confundirlas es justo el error que esta pantalla evita. */
  it("cada fecha lleva su propia cifra, y sin cifra no inventa un cero", () => {
    const doc = susTarjetas([
      expense({ id: "c1", amountMinor: 24_500, date: "2026-09-08", paymentMethod: "credit", cardId: "inter" })
    ]);

    const { dates } = creditCalendarView(doc, "2026-09-10");
    const cierre = dates.find((entry) => entry.cardName === "Interbank" && entry.kind === "cierre");
    const sinNada = dates.find((entry) => entry.cardName === "Scotiabank Gold");

    expect(cierre?.amountLabel).toContain("245.00");
    expect(sinNada?.amountLabel).toBeUndefined();
  });
});
