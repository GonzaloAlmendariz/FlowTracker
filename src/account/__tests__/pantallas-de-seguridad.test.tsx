/* Aparatos conectados y fotos de vouchers, dibujadas: qué dicen, y que usan
 * sólo piezas de la casa (sin casillas ni botones con aspecto de enlace). */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("window", globalThis);
/* Las hojas viven en un portal, que no existe al dibujar sin navegador. */
vi.mock("../../components/TaskPrimitives", async (original) => ({ ...(await original<object>()), DetailSheet: () => null }));
const { ConnectedDevices, describirAparato } = await import("../ConnectedDevices");
const { VoucherPhotos } = await import("../../components/VoucherPhotos");
const { haceCuanto } = await import("../../lib/cuando");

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
  it("la lista reconoce el aparato propio y no lo abre; los otros sí", () => {
    expect(lista).toContain("Este aparato");
    expect(lista).toContain("Aparato sin identificar");
    expect(lista).toMatch(/Sin usar desde el \d+ de/);
    expect(lista.match(/<button[^>]*class="aparato-fila"/g)).toHaveLength(2);
    expect(lista.match(/<div class="aparato-fila is-current">/g)).toHaveLength(1);
    expect(lista).toContain("Cerrar las otras sesiones");
    expect(renderToStaticMarkup(<ConnectedDevices inicial={aparatos.slice(0, 2)} />)).not.toContain("Cerrar las otras sesiones");
  });
  it("cada aparato se nombra con su tipo y desde dónde entró", () => {
    expect(describirAparato("iPhone, Safari")).toMatchObject({ nombre: "iPhone", desde: "Safari" });
    expect(describirAparato("App de Mac")).toMatchObject({ nombre: "Mac", desde: "App de FlowTracker" });
    expect(describirAparato("Windows")).toMatchObject({ nombre: "Windows", desde: "" });
    expect(describirAparato(null)).toMatchObject({ nombre: "Aparato sin identificar", desde: "" });
  });
  it("el último uso se dice por días de calendario", () => {
    const hoy = new Date(2026, 11, 22, 1, 0).getTime();
    const el = (dia: number, hora: number) => haceCuanto(new Date(2026, 11, dia, hora).getTime(), hoy);
    expect(haceCuanto(hoy - 60_000, hoy)).toBe("Hace menos de una hora");
    expect(el(21, 22)).toBe("Ayer");
    expect(el(19, 23)).toBe("Hace 3 días");
    expect(el(10, 12)).toBe("10 de diciembre");
    expect(haceCuanto(new Date(2025, 11, 10).getTime(), hoy)).toContain("2025");
  });
  it("sin aparatos que mostrar no dibuja nada", () => {
    expect(renderToStaticMarkup(<ConnectedDevices inicial={[]} />)).toBe("");
  });
  it("las fotos dicen dónde están y cuántas son", () => {
    expect(fotos).toContain("3 fotos. Solo en este aparato");
    expect(fotos).toContain("Descargar fotos");
    const vacio = renderToStaticMarkup(<VoucherPhotos inicial={0} />);
    expect(vacio).toContain("Aún no hay fotos en este aparato");
    expect(vacio).not.toContain("Descargar fotos");
    expect(vacio).toContain("Restaurar fotos");
  });
  it("sólo piezas de la casa", () => {
    for (const html of [lista, fotos, dias, vuelta]) {
      expect(html).not.toMatch(/type="checkbox"|text-button|button-danger|style=/);
      for (const [, clase] of html.matchAll(/<button[^>]*class="([^"]*)"/g)) expect(clase).toMatch(/^(button-(primary|secondary)|previous-day|aparato-fila)( |$)/);
      expect(html).not.toMatch(/<(h3|strong)[^>]*>[^<]*[·—][^<]*</);
    }
  });
});
