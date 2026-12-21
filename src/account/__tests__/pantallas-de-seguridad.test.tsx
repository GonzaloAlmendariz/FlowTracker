/* Aparatos conectados y fotos de vouchers, dibujadas: qué dicen, y que usan
 * sólo piezas de la casa (sin casillas ni botones con aspecto de enlace). */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("window", globalThis);
const { ConnectedDevices } = await import("../ConnectedDevices");
const { VoucherPhotos } = await import("../../components/VoucherPhotos");

const { PreviousDays } = await import("../PreviousDays");
const { store } = await import("../../state/useStore");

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
  const vuelta = renderToStaticMarkup(<PreviousDays profileId="p" shared inicial={{ copias, elegida: { copia: copias[0], documento: store.getSnapshot().document } }} />);

  it("los días anteriores se eligen por su fecha, y antes de volver dice qué se quita", () => {
    expect(dias).toContain("Domingo, 20 de diciembre");
    expect(dias).toContain("Más días");
    expect(dias).not.toContain("Lunes, 14 de diciembre");
    expect(vuelta).toContain("Como estaba el domingo, 20 de diciembre");
    expect(vuelta).toContain("lo anotado después de ese día se quita, también para quienes comparten la casa");
    expect(vuelta).toContain("Dejar como está");
    expect(renderToStaticMarkup(<PreviousDays profileId="p" inicial={{ copias: [] }} />)).toBe("");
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
      for (const [, clase] of html.matchAll(/<button[^>]*class="([^"]*)"/g)) expect(clase).toMatch(/^button-(primary|secondary)$/);
      expect(html).not.toMatch(/<(h3|strong)[^>]*>[^<]*[·—][^<]*</);
    }
  });
});
