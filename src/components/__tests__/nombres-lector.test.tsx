import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DateField } from "../DateField";

describe("nombres para el lector de pantalla", () => {
  it("el botón de una fecha dice la fecha elegida, no solo su rótulo", () => {
    expect(renderToStaticMarkup(<DateField value="2026-12-22" onChange={() => undefined} ariaLabel="Fecha del pago" />)).toMatch(/aria-label="Fecha del pago: 22 dic\.? 2026"/);
    expect(renderToStaticMarkup(<DateField value="" onChange={() => undefined} ariaLabel="Fecha del pago" />)).toContain('aria-label="Fecha del pago: Elegir fecha"');
  });
});
