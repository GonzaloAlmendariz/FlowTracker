/* Fechas a fin de mes. El mismo defecto en dos sitios: se recortaba el día al
 * largo del mes y DESPUÉS se sumaban o restaban meses a la fecha ya recortada,
 * así que el recorte se arrastraba. Un fijo del 31 empezado en abril caía el 30
 * todos los meses siguientes; uno del 30 creado en febrero, el 28 para siempre;
 * y el cierre del 31 visto el 10 de abril daba el 30 de marzo. */
import { describe, expect, it } from "vitest";
import { recurringOccurrenceDates } from "../recurrenceSchedule";
import { confirmedRecurrenceDates, lastStatementClose } from "../selectors";
import { emptyDoc } from "./helpers";
import type { RecurringRule } from "../model";

describe("fijos a fin de mes", () => {
  it("el del 31 vuelve al 31 en los meses que lo tienen", () => {
    const fechas = recurringOccurrenceDates({ cadence: "monthly", startDate: "2026-04-15", dueDay: 31 }, "2026-08-31");
    expect(fechas).toEqual(["2026-04-30", "2026-05-31", "2026-06-30", "2026-07-31", "2026-08-31"]);
  });

  it("el del 30 creado en febrero no se queda en el 28", () => {
    const fechas = recurringOccurrenceDates({ cadence: "monthly", startDate: "2026-02-01", dueDay: 30 }, "2026-04-30");
    expect(fechas).toEqual(["2026-02-28", "2026-03-30", "2026-04-30"]);
  });

  it("una fecha omitida con la fecha vieja (corrida) sigue contando como omitida ese mes", () => {
    const rule = { id: "r", label: "Luz", type: "expense", amountMinor: 100, cadence: "monthly", startDate: "2026-04-15", dueDay: 31, skippedDates: ["2026-05-30"], updatedAt: 1 } as unknown as RecurringRule;
    const confirmadas = confirmedRecurrenceDates(emptyDoc(), rule, ["2026-05-31"]);
    expect(confirmadas.has("2026-05-31")).toBe(true);
  });
});

describe("cierre de tarjeta el 31", () => {
  it("el último cierre es el 31 del mes anterior, no el 30", () => {
    expect(lastStatementClose("2026-04-10", 31)).toBe("2026-03-31");
    expect(lastStatementClose("2026-02-10", 31)).toBe("2026-01-31");
    expect(lastStatementClose("2026-03-10", 31)).toBe("2026-02-28");
    expect(lastStatementClose("2026-05-31", 31)).toBe("2026-05-31");
  });
});
