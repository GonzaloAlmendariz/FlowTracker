import { describe, expect, it } from "vitest";
import { escribirVisor, prepararRaiz } from "../raiz";

/* Al abrir, varios efectos escribían en <html> y medían por turnos, y la página
   entera se recalculaba cinco veces. Los valores tienen que estar puestos antes
   del primer dibujo, y los mismos que los efectos vuelven a escribir. */

function falso(alto = 852, arriba = 0) {
  const estilo: Record<string, string> = {};
  const raiz = { style: { setProperty: (k: string, v: string) => { estilo[k] = v; } }, dataset: {} as Record<string, string> };
  const visor = { height: alto, offsetTop: arriba } as VisualViewport;
  const ventana = { innerHeight: 852, visualViewport: visor } as unknown as Window;
  let montadas = 0;
  const doc = {
    documentElement: raiz,
    defaultView: ventana,
    createElement: () => ({ style: {}, offsetWidth: 100, clientWidth: 85, remove: () => { montadas -= 1; } }),
    body: { append: () => { montadas += 1; } }
  } as unknown as Document;
  return { doc, ventana, visor, raiz: raiz as unknown as HTMLElement, estilo, dataset: raiz.dataset, montadas: () => montadas };
}

describe("valores de <html> antes del primer dibujo", () => {
  it("deja puestos los que leen las pantallas y retira la caja de prueba", () => {
    const f = falso();
    prepararRaiz(f.doc);
    expect(f.estilo).toEqual({ "--barra-ancho": "15px", "--visual-bottom": "0px", "--visual-height": "852px" });
    expect(f.dataset).toEqual({ motion: "on", chrome: "shown", keyboard: "closed" });
    expect(f.montadas()).toBe(0);
  });

  it("distingue el teclado de la barra del navegador", () => {
    const barra = falso(772);
    escribirVisor(barra.ventana, barra.visor, barra.raiz);
    expect(barra.estilo["--visual-bottom"]).toBe("80px");
    expect(barra.dataset.keyboard).toBe("closed");

    const teclado = falso(512);
    escribirVisor(teclado.ventana, teclado.visor, teclado.raiz);
    expect(teclado.estilo).toEqual({ "--visual-bottom": "340px", "--visual-height": "512px" });
    expect(teclado.dataset.keyboard).toBe("open");
  });
});
