/* Avisos con la app cerrada (ADR-0015): que nunca lleven montos, que no se
 * repitan, que lleguen a quien corresponde y que cerrar la sesión los corte. */
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { avisarPagosDelDia, textoDelDia } from "../avisos.js";
import { D1RelayStore } from "../d1-store.js";
import { MemoryRelayStore } from "../memory-store.js";
import { handleSyncRequest } from "../protocol.js";
import { base64UrlToBytes, bytesToBase64Url } from "../util.js";
import { cifrar, direccionValida } from "../web-push.js";

const origin = "https://flowtracker.example";
const env = { SYNC_ALLOWED_ORIGINS: origin, ACCOUNT_DEV_CODES: "1" };

class BaseD1 {
  constructor() {
    this.db = new DatabaseSync(":memory:");
    const carpeta = new URL("../../migrations/", import.meta.url);
    for (const archivo of readdirSync(carpeta).sort()) this.db.exec(readFileSync(new URL(archivo, carpeta), "utf8"));
  }
  prepare(sql) {
    const s = { args: [], bind: (...a) => { s.args = a; return s; },
      first: async () => this.db.prepare(sql).get(...s.args) ?? null,
      run: async () => ({ meta: { changes: Number(this.db.prepare(sql).run(...s.args).changes) } }),
      all: async () => ({ results: this.db.prepare(sql).all(...s.args) }) };
    return s;
  }
  async batch(lista) { const r = []; for (const s of lista) r.push(await s.run()); return r; }
}

/** Un aparato de mentira: recibe lo que el servidor manda y lo descifra. */
async function aparato(nombre) {
  const par = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const publica = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const enc = new TextEncoder();
  const hkdf = async (salt, clave, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", clave, "HKDF", false, ["deriveBits"]), n * 8));
  return {
    datos: { endpoint: `https://web.push.apple.com/${nombre}`, p256dh: bytesToBase64Url(publica), auth: bytesToBase64Url(auth) },
    async leer(cuerpo) {
      const salt = cuerpo.slice(0, 16), suya = cuerpo.slice(21, 86);
      const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", suya, { name: "ECDH", namedCurve: "P-256" }, false, []) }, par.privateKey, 256));
      const ikm = await hkdf(auth, ecdh, new Uint8Array([...enc.encode("WebPush: info\0"), ...publica, ...suya]), 32);
      const clave = await crypto.subtle.importKey("raw", await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["decrypt"]);
      const claro = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12) }, clave, cuerpo.slice(86)));
      return JSON.parse(new TextDecoder().decode(claro.slice(0, -1)));
    }
  };
}

const pedir = (store, method, path, token, body) => handleSyncRequest(new Request(`${origin}/api/sync/v1/accounts${path}`, {
  method, headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {})
}), env, store);
const cuenta = async (store, email) => {
  const { devCode } = await (await pedir(store, "POST", "/register", null, { email, password: "una-clave-larga" })).json();
  return (await (await pedir(store, "POST", "/verify", null, { email, code: devCode })).json()).token;
};

/** La casa de Ana, con Rocco adentro. */
async function casa(store) {
  const ana = await cuenta(store, "ana@ejemplo.pe"), rocco = await cuenta(store, "rocco@ejemplo.pe");
  const registro = (id, name, extra = []) => ({ profiles: [{ id, name, kind: "personal" }, ...extra] });
  await pedir(store, "POST", "/data", ana, { registry: registro("p-ana", "Ana", [{ id: "casa", name: "Casita", kind: "shared", linkedProfileIds: ["p-ana"] }]), documents: [{ profileId: "casa", document: { v: 1 }, updatedAt: 1, baseRevision: 0 }] });
  await pedir(store, "POST", "/data", rocco, { registry: registro("p-rocco", "Rocco"), documents: [] });
  const { token } = await (await pedir(store, "POST", "/invitations", ana, { profileId: "casa", label: "Casita" })).json();
  await pedir(store, "POST", "/invitations/accept", rocco, { token, localProfileId: "p-rocco", localName: "Rocco" });
  return { ana, rocco };
}
let subidas = 0;
const subirCasa = (store, token, refundNotices) => pedir(store, "POST", "/data", token, { documents: [{ profileId: "casa", document: { refundNotices }, updatedAt: 100 + (subidas += 1) }] });
const devolucion = (extra = {}) => ({ id: "dev-1", fromProfileId: "p-ana", toProfileId: "p-rocco", label: "Cine", amountMinor: 4250, currency: "PEN", date: "2026-12-24", createdAt: Date.now(), updatedAt: 1, ...extra });

let envios, estado, esperas;
beforeEach(() => {
  envios = []; estado = 201; esperas = [];
  // La espera antes del segundo intento no se vive en las pruebas.
  vi.stubGlobal("setTimeout", (tarea, ms) => { esperas.push(ms); queueMicrotask(tarea); return 0; });
  vi.stubGlobal("fetch", vi.fn(async (url, init) => { envios.push({ url: String(url), headers: init.headers, body: new Uint8Array(init.body) }); return new Response(null, { status: estado }); }));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("cifra como el ejemplo del RFC 8291", async () => {
  const jwk = (publica, d) => { const b = base64UrlToBytes(publica); return { kty: "EC", crv: "P-256", x: bytesToBase64Url(b.slice(1, 33)), y: bytesToBase64Url(b.slice(33)), ...(d ? { d } : {}), ext: true }; };
  const publica = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
  const curva = { name: "ECDH", namedCurve: "P-256" };
  const par = { publicKey: await crypto.subtle.importKey("jwk", jwk(publica), curva, true, []), privateKey: await crypto.subtle.importKey("jwk", jwk(publica, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"), curva, true, ["deriveBits"]) };
  const salida = await cifrar("When I grow up, I want to be a watermelon", { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" }, { salt: base64UrlToBytes("DGv6ra1nlYgDCS1FRnbzlw"), par });
  expect(bytesToBase64Url(salida)).toBe("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

it("sólo escribe en los servicios de avisos conocidos", () => {
  expect(direccionValida("https://web.push.apple.com/abc")).toBe(true);
  expect(direccionValida("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
  for (const mala of ["https://ejemplo.pe/x", "http://web.push.apple.com/x", "https://web.push.apple.com.ejemplo.pe/x", "https://web.push.apple.com:8443/x", "http://127.0.0.1:9/x", "nada", null]) expect(direccionValida(mala)).toBe(false);
});

describe.each([["memoria", () => new MemoryRelayStore()], ["D1", () => new D1RelayStore(new BaseD1())]])("avisos con %s", (_nombre, crear) => {
  it("al activarlos confirma en el momento, firmado y dirigido a Apple", async () => {
    const store = crear(), token = await cuenta(store, "ana@ejemplo.pe"), iphone = await aparato("ana");
    const { publicKey } = await (await pedir(store, "GET", "/push", token)).json();
    expect((await pedir(store, "POST", "/push", token, { ...iphone.datos, confirm: true })).status).toBe(204);
    expect(envios).toHaveLength(1);
    const { headers, body } = envios[0];
    expect((await iphone.leer(body)).notification).toMatchObject({ title: "Avisos activados", navigate: `${origin}/#settings/avisos` });
    const [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(headers.Authorization);
    expect(k).toBe(publicKey);
    const [cabeza, cuerpo, firma] = jwt.split(".");
    const datos = JSON.parse(new TextDecoder().decode(base64UrlToBytes(cuerpo)));
    expect(datos).toMatchObject({ aud: "https://web.push.apple.com", sub: origin });
    expect(datos.exp * 1000 - Date.now()).toBeLessThan(86_400_000);
    const llave = await crypto.subtle.importKey("raw", base64UrlToBytes(publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, llave, base64UrlToBytes(firma), new TextEncoder().encode(`${cabeza}.${cuerpo}`))).toBe(true);
  });

  it("si el servicio rechaza la confirmación, el aparato no queda inscrito", async () => {
    const store = crear(), token = await cuenta(store, "ana@ejemplo.pe");
    estado = 403;
    expect((await pedir(store, "POST", "/push", token, { ...(await aparato("ana")).datos, confirm: true })).status).toBe(502);
    expect(await (await pedir(store, "POST", "/push/agenda", token, { items: [] })).json()).toEqual({ stored: false });
  });

  it("avisa la devolución a quien la acepta, una vez y sin el monto", async () => {
    const store = crear(), { ana, rocco } = await casa(store), deRocco = await aparato("rocco"), deAna = await aparato("ana");
    await pedir(store, "POST", "/push", rocco, deRocco.datos);
    await pedir(store, "POST", "/push", ana, deAna.datos);
    await subirCasa(store, ana, [devolucion()]);
    expect(envios.map((e) => e.url)).toEqual([deRocco.datos.endpoint]);
    const texto = await deRocco.leer(envios[0].body);
    expect(texto.notification).toMatchObject({ title: "Devolución por aceptar", body: "A Ana, por Cine.", navigate: `${origin}/#inicio/resumen` });
    expect(JSON.stringify(texto)).not.toMatch(/42/);
    // Subir la casa otra vez, o corregir el monto, no lo repite.
    await subirCasa(store, ana, [devolucion({ amountMinor: 5000 })]);
    expect(envios).toHaveLength(1);
  });

  it("también a quien creó la casa, cuando la registra la otra persona", async () => {
    const store = crear(), { ana, rocco } = await casa(store), deAna = await aparato("ana");
    await pedir(store, "POST", "/push", ana, deAna.datos);
    await subirCasa(store, rocco, [devolucion({ fromProfileId: "p-rocco", toProfileId: "p-ana" })]);
    expect((await deAna.leer(envios[0].body)).notification.body).toBe("A Rocco, por Cine.");
  });

  it("no avisa una respondida, borrada o vieja, ni a quien la sube", async () => {
    const store = crear(), { ana, rocco } = await casa(store);
    await pedir(store, "POST", "/push", rocco, (await aparato("rocco")).datos);
    await subirCasa(store, ana, [devolucion({ answer: "aceptado" }), devolucion({ id: "b", deletedAt: 1 }), devolucion({ id: "c", createdAt: Date.now() - 8 * 86_400_000 })]);
    await subirCasa(store, rocco, [devolucion({ id: "d" })]);
    expect(envios).toHaveLength(0);
  });

  it("si el servicio no contesta, guarda igual y lo intenta con la próxima subida", async () => {
    const store = crear(), { ana, rocco } = await casa(store);
    await pedir(store, "POST", "/push", rocco, (await aparato("rocco")).datos);
    estado = 503;
    expect((await subirCasa(store, ana, [devolucion()])).status).toBe(200);
    expect(envios).toHaveLength(2); // el envío y su segundo intento
    estado = 201;
    await subirCasa(store, ana, [devolucion()]);
    expect(envios).toHaveLength(3);
  });

  it("junta los pagos del día en un aviso y no los repite al día siguiente", async () => {
    const store = crear(), token = await cuenta(store, "ana@ejemplo.pe"), iphone = await aparato("ana");
    const luz = { id: "due:luz", date: "2026-12-26", dueOn: "2026-12-28", label: "Luz" }, visa = { id: "card:visa", date: "2026-12-26", dueOn: "2026-12-27", label: "Visa" }, agua = { id: "due:agua", date: "2026-12-28", dueOn: "2026-12-29", label: "Agua" };
    expect(await (await pedir(store, "POST", "/push/agenda", token, { items: [luz] })).json()).toEqual({ stored: false });
    await pedir(store, "POST", "/push", token, iphone.datos);
    await pedir(store, "POST", "/push/agenda", token, { items: [luz, visa, agua] });
    const nueve = (dia) => Date.parse(`${dia}T14:00:00Z`);
    vi.setSystemTime(nueve("2026-12-26"));
    try {
      await avisarPagosDelDia(store, nueve("2026-12-26"));
      await avisarPagosDelDia(store, nueve("2026-12-26")); // Cloudflare puede repetir la tarea.
      await avisarPagosDelDia(store, nueve("2026-12-27"));
      await avisarPagosDelDia(store, nueve("2026-12-28"));
    } finally { vi.useRealTimers(); }
    const textos = await Promise.all(envios.map(async (e) => (await iphone.leer(e.body)).notification));
    expect(textos.map((t) => [t.title, t.body])).toEqual([["2 pagos por vencer", "Visa: mañana\nLuz: el 28 dic."], ["Pago por vencer", "Agua: mañana"]]);
  });

  it("si falla uno de dos aparatos, se le envía otra vez solo a ese", async () => {
    for (const [falla, intentos] of [[503, 2], [429, 2], [0, 2], [410, 1], [400, 1]]) {
      envios = []; esperas = [];
      const store = crear(), token = await cuenta(store, `ana${falla}@ejemplo.pe`);
      await pedir(store, "POST", "/push", token, (await aparato("ipad")).datos);
      await pedir(store, "POST", "/push", token, (await aparato("iphone")).datos);
      await pedir(store, "POST", "/push/agenda", token, { items: [{ id: "luz", date: "2026-12-26", dueOn: "2026-12-28", label: "Luz" }] });
      const recibidos = [];
      vi.stubGlobal("fetch", vi.fn(async (url) => {
        const nombre = String(url).split("/").pop();
        envios.push(nombre);
        if (nombre === "iphone" && envios.filter((n) => n === "iphone").length === 1) {
          if (falla === 0) throw new TypeError("sin respuesta");
          return new Response(null, { status: falla });
        }
        recibidos.push(nombre);
        return new Response(null, { status: 201 });
      }));
      const dia = Date.parse("2026-12-26T14:00:00Z");
      await avisarPagosDelDia(store, dia);
      expect([falla, envios.filter((n) => n === "iphone").length, envios.filter((n) => n === "ipad").length]).toEqual([falla, intentos, 1]);
      expect(recibidos).toEqual(intentos === 2 ? ["ipad", "iphone"] : ["ipad"]);
      expect(esperas).toHaveLength(intentos - 1);
      await avisarPagosDelDia(store, dia);
      expect(envios).toHaveLength(intentos + 1);
    }
  });

  it("cerrar la sesión, desactivarlos o un aparato que ya no existe los cortan", async () => {
    const store = crear(), token = await cuenta(store, "ana@ejemplo.pe"), iphone = await aparato("ana");
    const item = (id) => ({ id, date: "2026-12-20", dueOn: "2026-12-28", label: id });
    const dia = (n) => avisarPagosDelDia(store, Date.now() + n * 86_400_000);
    await pedir(store, "POST", "/push", token, iphone.datos);
    await pedir(store, "POST", "/push/agenda", token, { items: [item("a")] });
    estado = 410;
    await dia(0);
    expect(envios).toHaveLength(1);
    await dia(1); // el 410 lo retiró
    expect(envios).toHaveLength(1);
    estado = 201;
    await pedir(store, "POST", "/push", token, iphone.datos);
    await pedir(store, "POST", "/push/delete", token, { endpoint: iphone.datos.endpoint });
    await dia(2);
    await pedir(store, "POST", "/push", token, iphone.datos);
    await pedir(store, "POST", "/push/agenda", token, { items: [item("a")] });
    await pedir(store, "POST", "/logout", token);
    await dia(3);
    expect(envios).toHaveLength(1);
  });

  it("sin sesión no hay ruta, y lo mal formado se rechaza", async () => {
    const store = crear(), token = await cuenta(store, "ana@ejemplo.pe"), { datos } = await aparato("ana");
    expect((await pedir(store, "GET", "/push")).status).toBe(401);
    expect((await pedir(store, "POST", "/push/agenda", null, { items: [] })).status).toBe(401);
    expect((await pedir(store, "POST", "/push", token, { ...datos, endpoint: "https://ejemplo.pe/x" })).status).toBe(400);
    expect((await pedir(store, "POST", "/push", token, { ...datos, p256dh: "corta" })).status).toBe(400);
    expect((await pedir(store, "POST", "/push/agenda", token, { items: [{ id: "a", date: "ayer", dueOn: "2026-12-28", label: "Luz" }] })).status).toBe(400);
  });

  it("borrar la cuenta no deja nada de sus avisos", async () => {
    const store = crear(), token = await cuenta(store, "ana@ejemplo.pe");
    await pedir(store, "POST", "/push", token, (await aparato("ana")).datos);
    await pedir(store, "POST", "/push/agenda", token, { items: [] });
    expect((await pedir(store, "POST", "/me/delete", token, { password: "una-clave-larga" })).status).toBe(200);
    expect(await store.pushAgendas(Date.now())).toEqual([]);
  });
});

it("la frase del día dice lo vencido, resume los muchos y no repite una tarjeta en dos monedas", () => {
  const p = (label, dueOn) => ({ id: label, date: dueOn, label, dueOn });
  expect(textoDelDia([p("Luz", "2026-12-20")], "2026-12-26")).toEqual({ title: "Pago pendiente", body: "Luz: venció el 20 dic." });
  expect(textoDelDia([p("Visa", "2026-12-26"), p("Visa", "2026-12-26")], "2026-12-26")).toEqual({ title: "Pago por vencer", body: "Visa: hoy" });
  expect(textoDelDia(["a", "b", "c", "d", "e"].map((l) => p(l, "2027-01-02")), "2026-12-26").body.split("\n")).toHaveLength(4);
});
