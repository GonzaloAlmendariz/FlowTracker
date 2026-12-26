/* El service worker, ejecutado de verdad (en un contexto aislado con cachés y
 * red falsas).
 * - Un SVG o el manifest abiertos en una pestaña no pasan a ser la app.
 * - La app abre desde su copia completa, sin esperar a la red. Con la red
 *   primero, la señal débil la dejaba en blanco, y una señal cortada tras
 *   publicar entregaba la página nueva sin sus archivos.
 * - `/apertura.js`, que `index.html` pide antes de pintar, no estaba en la
 *   lista: sin él la copia guardada tampoco pintaba.
 * - La copia sin conexión se instalaba desde «/index.html», que Cloudflare
 *   redirige a «/». Safari no abre una página servida con una respuesta
 *   redirigida: con la red lenta, la app no abría en el iPhone. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

const codigo = readFileSync(resolve(__dirname, "../../../public/sw.js"), "utf8");

function montar(red: (url: string, cache?: string) => Promise<Response>) {
  const oyentes: Record<string, (e: unknown) => void> = {};
  const cajas = new Map<string, Map<string, Response>>();
  /* La caché real conserva `redirected`; `clone()` de Node no. */
  const copia = (r: Response | undefined) => {
    if (!r) return r;
    const c = r.clone();
    if (r.redirected) Object.defineProperty(c, "redirected", { value: true });
    return c;
  };
  const ruta = (r: string | { url: string }) => new URL(typeof r === "string" ? r : r.url, "https://ft.example").pathname;
  const caches = {
    open: async (nombre: string) => {
      if (!cajas.has(nombre)) cajas.set(nombre, new Map());
      const caja = cajas.get(nombre)!;
      return {
        put: async (r: string | { url: string }, resp: Response) => { caja.set(ruta(r), resp); },
        addAll: async (rs: string[]) => { for (const r of rs) caja.set(ruta(r), await red(r)); },
        match: async (r: string) => copia(caja.get(ruta(r)))
      };
    },
    match: async (r: string | { url: string }) => { for (const caja of cajas.values()) { const hit = caja.get(ruta(r)); if (hit) return copia(hit); } return undefined; },
    keys: async () => [...cajas.keys()],
    delete: async (n: string) => cajas.delete(n)
  };
  const self = { addEventListener: (t: string, f: (e: unknown) => void) => { oyentes[t] = f; }, location: { origin: "https://ft.example" }, skipWaiting: async () => {}, clients: { claim: async () => {} }, registration: {} };
  vm.runInNewContext(codigo, { self, caches, fetch: (r: string | { url: string }, como?: { cache?: string }) => red(typeof r === "string" ? r : r.url, como?.cache), Response, URL, setTimeout, clearTimeout, Promise, Intl, console });
  const navegar = async (url: string) => {
    let respuesta: Promise<Response> | undefined;
    oyentes.fetch({ request: { method: "GET", url, mode: "navigate", destination: "document" }, respondWith: (p: Promise<Response>) => { respuesta = p; }, waitUntil: () => {} });
    return respuesta!;
  };
  const pedir = async (ruta: string) => {
    let respuesta: Promise<Response> | undefined;
    const pendientes: Promise<unknown>[] = [];
    oyentes.fetch({ request: { method: "GET", url: `https://ft.example${ruta}`, mode: "cors", destination: "script" }, respondWith: (p: Promise<Response>) => { respuesta = p; }, waitUntil: (p: Promise<unknown>) => { pendientes.push(p); } });
    const r = await respuesta!;
    await Promise.all(pendientes);
    return r;
  };
  const evento = (nombre: "install" | "activate") => async () => {
    let listo: Promise<unknown> | undefined;
    oyentes[nombre]({ waitUntil: (p: Promise<unknown>) => { listo = p; } });
    await listo;
  };
  return { navegar, pedir, instalar: evento("install"), activar: evento("activate"), caches, cajas };
}

describe("service worker", () => {
  it("abrir un SVG en una pestaña no lo guarda como la app sin conexión", async () => {
    const sw = montar(async () => new Response("<svg/>", { status: 200, headers: { "content-type": "image/svg+xml" } }));
    await (await sw.navegar("https://ft.example/generated/ft-mark.svg")).text();
    await new Promise((r) => setTimeout(r, 10));
    const guardado = await sw.caches.match("/index.html");
    expect(guardado).toBeUndefined();
  });

  /** Un servidor con una versión publicada: su página pide `/assets/index-<v>.js`. */
  const publicada = (v: string) => async (url: string) => {
    const ruta = new URL(url, "https://ft.example").pathname;
    if (ruta === "/") return new Response(`<!doctype html>${v}<script src="/assets/index-${v}.js"></script>`, { headers: { "content-type": "text/html" } });
    if (ruta.startsWith("/assets/") && ruta !== `/assets/index-${v}.js`) return new Response("", { status: 404 });
    return new Response(`${ruta} de ${v}`, { headers: { "content-type": "text/javascript" } });
  };
  const NOMBRE = codigo.match(/const CACHE = "([^"]+)"/)![1];

  it("todo lo que la página pide antes de pintar está en la copia", async () => {
    const sw = montar(publicada("uno"));
    await sw.instalar();
    const html = readFileSync(resolve(__dirname, "../../../index.html"), "utf8");
    const pedidos = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]).filter((r) => !r.startsWith("/src/"));
    expect(pedidos).toContain("/apertura.js");
    for (const ruta of pedidos) expect([...sw.cajas.get(NOMBRE)!.keys()], ruta).toContain(ruta);
  });

  it("con la red colgada abre al momento desde la copia", async () => {
    let red = publicada("uno");
    const sw = montar((url) => red(url));
    await sw.instalar();
    red = () => new Promise<Response>(() => {});
    const inicio = Date.now();
    expect(await (await sw.navegar("https://ft.example/")).text()).toContain("uno");
    expect((await sw.pedir("/apertura.js")).status).toBe(200);
    expect(Date.now() - inicio).toBeLessThan(500);
  });

  it("recién publicada otra versión, abre la que está completa y no una mezcla", async () => {
    let red = publicada("uno");
    const sw = montar((url) => red(url));
    await sw.instalar();
    red = publicada("dos");
    expect(await (await sw.navegar("https://ft.example/")).text()).toContain("uno");
    expect(await (await sw.pedir("/assets/index-uno.js")).text()).toContain("de uno");
  });

  it("una descarga cortada no deja una copia a medias", async () => {
    const buena = publicada("uno");
    const sw = montar(async (url) => { if (url.includes("/assets/")) throw new TypeError("sin red"); return buena(url); });
    await expect(sw.instalar()).rejects.toThrow();
    expect(sw.cajas.has(NOMBRE)).toBe(false);
  });

  it("reutiliza lo que la página ya bajó, y vuelve a pedir lo que el navegador guardó mal", async () => {
    const buena = publicada("uno");
    const pedidos: string[] = [];
    let mala = "";
    const sw = montar(async (url, cache) => {
      if (!url.includes("/assets/")) return buena(url);
      pedidos.push(`${url} ${cache}`);
      mala ||= url;
      return url === mala && cache !== "reload" ? new Response("no está", { status: 404 }) : buena(url);
    });
    await sw.instalar();
    expect(pedidos.filter((pedido) => pedido.endsWith(" reload"))).toEqual([`${mala} reload`]);
    expect((await sw.pedir(new URL(mala, "https://ft.example").pathname)).ok).toBe(true);
  });

  it("conserva la copia anterior para la página abierta y sirve primero la suya", async () => {
    const sw = montar(publicada("dos"));
    for (const v of ["muy-vieja", "anterior"]) {
      const caja = await sw.caches.open(`flowtracker-shell-${v}`);
      await caja.put("/apertura.js", new Response(v));
      await caja.put(`/assets/index-${v}.js`, new Response(v));
    }
    await sw.instalar();
    await sw.activar();
    expect([...sw.cajas.keys()]).toEqual(["flowtracker-shell-anterior", NOMBRE]);
    expect(await (await sw.pedir("/assets/index-anterior.js")).text()).toBe("anterior");
    expect(await (await sw.pedir("/apertura.js")).text()).toContain("de dos");
  });

  it("si a la copia le falta un archivo que ya no se publica, se rehace entera", async () => {
    let red = publicada("uno");
    const sw = montar((url) => red(url));
    await sw.instalar();
    sw.cajas.get(NOMBRE)!.delete("/assets/index-uno.js");
    red = publicada("dos");
    expect((await sw.pedir("/assets/index-uno.js")).status).toBe(404);
    expect(await (await sw.navegar("https://ft.example/")).text()).toContain("dos");
  });

  it("la copia sin conexión nunca se entrega como respuesta redirigida", async () => {
    let colgar = false;
    const redirigida = (cuerpo: string, tipo: string) => {
      const r = new Response(cuerpo, { status: 200, headers: { "content-type": tipo } });
      Object.defineProperty(r, "redirected", { value: true });
      return r;
    };
    const sw = montar(async (url) => {
      if (colgar) return new Promise<Response>(() => {});
      const ruta = new URL(url, "https://ft.example").pathname;
      if (ruta === "/index.html") return redirigida("<!doctype html>app", "text/html");
      return new Response(ruta === "/" ? "<!doctype html>app" : "x", { status: 200, headers: { "content-type": ruta === "/" ? "text/html" : "application/octet-stream" } });
    });
    await sw.instalar();
    colgar = true;
    const respuesta = await sw.navegar("https://ft.example/");
    expect(respuesta.redirected).toBe(false);
    expect(await respuesta.text()).toContain("app");
  }, 10_000);
});
