/* El service worker, ejecutado de verdad (en un contexto aislado con cachés y
 * red falsas).
 * - Guardaba como «/index.html» CUALQUIER navegación que respondiera bien: un
 *   SVG o el manifest abiertos en una pestaña pasaban a ser la app sin
 *   conexión.
 * - La red iba primero y sin límite: con señal débil, abrir la app esperaba al
 *   tiempo de espera del navegador aunque hubiera una copia guardada.
 * - La copia sin conexión se instalaba desde «/index.html», que Cloudflare
 *   redirige a «/». Safari no abre una página servida con una respuesta
 *   redirigida: con la red lenta, la app no abría en el iPhone. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

const codigo = readFileSync(resolve(__dirname, "../../../public/sw.js"), "utf8");

function montar(red: (url: string) => Promise<Response>) {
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
  vm.runInNewContext(codigo, { self, caches, fetch: (r: string | { url: string }) => red(typeof r === "string" ? r : r.url), Response, URL, setTimeout, clearTimeout, Promise, Intl, console });
  const navegar = async (url: string) => {
    let respuesta: Promise<Response> | undefined;
    oyentes.fetch({ request: { method: "GET", url, mode: "navigate", destination: "document" }, respondWith: (p: Promise<Response>) => { respuesta = p; } });
    return respuesta!;
  };
  const instalar = async () => {
    let listo: Promise<unknown> | undefined;
    oyentes.install({ waitUntil: (p: Promise<unknown>) => { listo = p; } });
    await listo;
  };
  return { navegar, instalar, caches, cajas };
}

describe("service worker", () => {
  it("abrir un SVG en una pestaña no lo guarda como la app sin conexión", async () => {
    const sw = montar(async () => new Response("<svg/>", { status: 200, headers: { "content-type": "image/svg+xml" } }));
    await (await sw.navegar("https://ft.example/generated/ft-mark.svg")).text();
    await new Promise((r) => setTimeout(r, 10));
    const guardado = await sw.caches.match("/index.html");
    expect(guardado).toBeUndefined();
  });

  it("una página de la app sí se guarda para abrir sin conexión", async () => {
    const sw = montar(async () => new Response("<!doctype html>app", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }));
    await (await sw.navegar("https://ft.example/")).text();
    await new Promise((r) => setTimeout(r, 10));
    expect(await (await sw.caches.match("/index.html"))?.text()).toContain("app");
  });

  it("con la red colgada, en pocos segundos abre la copia guardada", async () => {
    const sw = montar(() => new Promise<Response>(() => {}));
    await (await sw.caches.open("flowtracker-shell-x")).put("/index.html", new Response("<!doctype html>copia", { headers: { "content-type": "text/html" } }));
    const inicio = Date.now();
    const texto = await (await sw.navegar("https://ft.example/")).text();
    expect(texto).toContain("copia");
    expect(Date.now() - inicio).toBeLessThan(4_500);
  }, 10_000);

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
