/* Aparatos conectados y fotos de vouchers, dibujadas: qué dicen, y que usan
 * sólo piezas de la casa (sin casillas ni botones con aspecto de enlace). */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("window", globalThis);
const { ConnectedDevices } = await import("../ConnectedDevices");
const { VoucherPhotos } = await import("../../components/VoucherPhotos");

const { PreviousDays } = await import("../PreviousDays");
const { DayReturn } = await import("../DayReturn");
const { demoDocument } = await import("../../data/model");

const ahora = Date.now();
const aparatos = [
  { id: "a", device: "Mac, Chrome", createdAt: ahora, lastSeenAt: ahora, current: true },
  { id: "b", device: "iPhone, Safari", createdAt: ahora, lastSeenAt: ahora - 5 * 3_600_000, current: false },
  { id: "c", device: null, createdAt: ahora, lastSeenAt: ahora - 60 * 86_400_000, current: false }
];

describe("pantallas nuevas de Ajustes", () => {
  const lista = renderToStaticMarkup(<ConnectedDevices inicial={aparatos} />);
  const fotos = renderToStaticMarkup(<VoucherPhotos inicial={3} />);

  const copias = [20, 19, 18, 14].map((d) => ({ dia: `2026-12-${d + 1}`, storedAt: Date.parse(`2026-12-${d}T20:00:00Z`) }));
  const dias = renderToStaticMarkup(<PreviousDays profileId="p" inicial={{ copias }} />);
  const hoy = demoDocument("p", ahora, "2026-12-21");
  const gastos = hoy.movements.filter((m) => m.kind === "expense");
  /* Ese día faltaba el último gasto y había uno que después se borró. */
  const eseDia = { ...hoy, movements: [...hoy.movements.filter((m) => m.id !== gastos[0].id), { ...gastos[1], id: "borrado", note: "Pollería Don Lucho" }] };
  const vuelta = renderToStaticMarkup(<DayReturn ahora={hoy} antes={eseDia} shared accion="Volver a ese día" />);

  it("los días anteriores se eligen por su fecha", () => {
    expect(dias).toContain("Domingo, 20 de diciembre");
    expect(dias).toContain("Ver 1 día más");
    expect(dias).not.toContain("Lunes, 14 de diciembre");
  });
  it("antes de volver dice qué vuelve y qué se quita, por su nombre", () => {
    expect(vuelta).toMatch(/Vuelven<\/dt><dd>1<\/dd>/);
    expect(vuelta).toMatch(/Se quitan<\/dt><dd>1<\/dd>/);
    expect(vuelta).toContain("Pollería Don Lucho");
    expect(vuelta).toContain("llega a quienes comparten la casa");
    expect(vuelta).toContain("Volver a ese día");
  });
  it("un día igual a hoy no ofrece volver", () => {
    const igual = renderToStaticMarkup(<DayReturn ahora={hoy} antes={hoy} accion="Volver a ese día" />);
    expect(igual).toContain("Está igual que ahora");
    expect(igual).not.toContain("<button");
  });
  it("sin días guardados lo dice, y sin cuenta no se dibuja", () => {
    expect(renderToStaticMarkup(<PreviousDays profileId="p" inicial={{ copias: [] }} />)).toContain("Todavía no hay días guardados");
    expect(renderToStaticMarkup(<PreviousDays profileId="p" />)).toBe("");
  });
  it("la lista reconoce el aparato propio y no ofrece cerrarlo", () => {
    expect(lista).toContain("Este aparato");
    expect(lista).toContain("Usado hace 5 horas");
    expect(lista).toContain("Aparato sin identificar");
    expect(lista.match(/Cerrar su sesión/g)).toHaveLength(2);
  });
  it("sin aparatos que mostrar no dibuja nada", () => {
    expect(renderToStaticMarkup(<ConnectedDevices inicial={[]} />)).toBe("");
  });
  it("las fotos dicen dónde están y cuántas son", () => {
    expect(fotos).toContain("Hay 3 fotos solo en este aparato");
    expect(renderToStaticMarkup(<VoucherPhotos inicial={0} />)).toMatch(/<button[^>]*disabled=""[^>]*>[^]*?Descargar fotos/);
  });
  it("sólo piezas de la casa", () => {
    for (const html of [lista, fotos, dias, vuelta]) {
      expect(html).not.toMatch(/type="checkbox"|text-button|button-danger|style=/);
      for (const [, clase] of html.matchAll(/<button[^>]*class="([^"]*)"/g)) expect(clase).toMatch(/^(button-(primary|secondary)|previous-day)\b/);
      expect(html).not.toMatch(/<(h3|strong)[^>]*>[^<]*[·—][^<]*</);
    }
  });
});
