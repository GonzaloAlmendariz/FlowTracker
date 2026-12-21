/* Aparatos conectados y fotos de vouchers, dibujadas: qué dicen, y que usan
 * sólo piezas de la casa (sin casillas ni botones con aspecto de enlace). */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("window", globalThis);
const { ConnectedDevices } = await import("../ConnectedDevices");
const { VoucherPhotos } = await import("../../components/VoucherPhotos");

const ahora = Date.now();
const aparatos = [
  { id: "a", device: "Mac, Chrome", createdAt: ahora, lastSeenAt: ahora, current: true },
  { id: "b", device: "iPhone, Safari", createdAt: ahora, lastSeenAt: ahora - 5 * 3_600_000, current: false },
  { id: "c", device: null, createdAt: ahora, lastSeenAt: ahora - 60 * 86_400_000, current: false }
];

describe("pantallas nuevas de Ajustes", () => {
  const lista = renderToStaticMarkup(<ConnectedDevices inicial={aparatos} />);
  const fotos = renderToStaticMarkup(<VoucherPhotos inicial={3} />);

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
    for (const html of [lista, fotos]) {
      expect(html).not.toMatch(/type="checkbox"|text-button|button-danger|style=/);
      for (const [, clase] of html.matchAll(/<button[^>]*class="([^"]*)"/g)) expect(clase).toMatch(/^button-(primary|secondary)$/);
      expect(html).not.toMatch(/<(h3|strong)[^>]*>[^<]*[·—][^<]*</);
    }
  });
});
