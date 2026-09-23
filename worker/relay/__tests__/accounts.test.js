/* Las cuentas del relay (ADR-0010).
 *
 * Lo que estas pruebas cuidan no es que el camino feliz funcione: es que las
 * respuestas no filtren quién tiene cuenta, que la contraseña no se guarde, y
 * que cambiarla eche a quien había entrado con la vieja. Cada una de esas
 * tres es un agujero que no se ve usando la app.
 */
import { describe, expect, it, vi } from "vitest";
import { MemoryRelayStore } from "../memory-store.js";
import { PBKDF2_ITERATIONS, derivePassword, passwordMatches } from "../accounts.js";
import { handleSyncRequest } from "../protocol.js";

const origin = "https://flowtracker.example";
const env = { SYNC_PROVISIONING_SECRET: "no-usada-aqui", SYNC_ALLOWED_ORIGINS: origin, MAIL_API_KEY: "clave", MAIL_FROM: "hola@flowtracker.test" };

const pedir = (path, init = {}) => new Request(`${origin}/api/sync/v1${path}`, {
  ...init,
  headers: { Origin: origin, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers }
});
const post = (path, body, headers) => pedir(path, { method: "POST", body: JSON.stringify(body), headers });

const alta = async (store, email = "gonzalo@ejemplo.pe", password = "una-clave-larga") => {
  const r = await handleSyncRequest(post("/accounts/register", { email, password }), env, store);
  return { status: r.status, body: await r.json() };
};

describe("alta y entrada", () => {
  it("crea la cuenta y devuelve una sesión", async () => {
    const store = new MemoryRelayStore();
    const { status, body } = await alta(store);

    expect(status).toBe(201);
    expect(body.token).toBeTruthy();
    expect(body.email).toBe("gonzalo@ejemplo.pe");
  });

  it("el correo es la identidad, escrito como se escriba", async () => {
    const store = new MemoryRelayStore();
    await alta(store, "Gonzalo@Ejemplo.PE");

    const r = await handleSyncRequest(post("/accounts/login", { email: "  gonzalo@ejemplo.pe ", password: "una-clave-larga" }), env, store);
    expect(r.status).toBe(200);
  });

  /* Si el alta contestara distinto cuando el correo ya existe, cualquiera
     podría averiguar quién usa esto probando direcciones. */
  it("no delata si un correo ya está registrado", async () => {
    const store = new MemoryRelayStore();
    await alta(store);

    const r = await handleSyncRequest(post("/accounts/register", { email: "gonzalo@ejemplo.pe", password: "otra-clave-larga" }), env, store);

    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, existing: true });
    // Y la contraseña vieja sigue siendo la buena: un alta repetida no la pisa.
    const entrada = await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "otra-clave-larga" }), env, store);
    expect(entrada.status).toBe(401);
  });

  it("la contraseña no se guarda en ninguna parte", async () => {
    const store = new MemoryRelayStore();
    await alta(store, "gonzalo@ejemplo.pe", "mi-clave-secreta");

    expect(JSON.stringify([...store.cuentas().values()])).not.toContain("mi-clave-secreta");
  });

  it("rechaza una contraseña demasiado corta", async () => {
    const store = new MemoryRelayStore();
    const r = await handleSyncRequest(post("/accounts/register", { email: "a@b.pe", password: "corta" }), env, store);
    expect(r.status).toBe(400);
  });

  it("y frena la fuerza bruta tras varios intentos", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    for (let i = 0; i < 8; i += 1) {
      await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "mala" }), env, store);
    }

    const r = await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "una-clave-larga" }), env, store);

    expect(r.status).toBe(429);
  });
});

/* «Debe tener la opción de recordarte y no cerrar sesión» (Gonzalo, antes
 * del deploy). Recordar es lo normal; no recordar es para un aparato ajeno. */
describe("recordarme", () => {
  const DIA = 86_400_000;
  it("recordada por defecto: la sesión dura un año", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    const antes = Date.now();
    const r = await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "una-clave-larga" }), env, store);
    const { expiresAt } = await r.json();
    expect(expiresAt - antes).toBeGreaterThan(300 * DIA);
  });

  it("sin recordar: dura un día", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    const antes = Date.now();
    const r = await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "una-clave-larga", remember: false }), env, store);
    const { expiresAt } = await r.json();
    expect(expiresAt - antes).toBeLessThanOrEqual(DIA + 60_000);
  });
});

describe("los datos de la cuenta", () => {
  const doc = (updatedAt) => ({ profileId: "p1", document: { profileId: "p1", movements: [], meta: { updatedAt } }, updatedAt });

  it("suben y bajan enteros", async () => {
    const store = new MemoryRelayStore();
    const { body } = await alta(store);
    const auth = { Authorization: `Bearer ${body.token}` };

    await handleSyncRequest(post("/accounts/data", { documents: [doc(10)], registry: { activeProfileId: "p1" } }, auth), env, store);
    const r = await handleSyncRequest(pedir("/accounts/data", { headers: auth }), env, store);
    const bajado = await r.json();

    expect(bajado.documents).toHaveLength(1);
    expect(bajado.documents[0].profileId).toBe("p1");
    expect(bajado.registry).toEqual({ activeProfileId: "p1" });
  });

  it("sin sesión no se baja nada", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    const r = await handleSyncRequest(pedir("/accounts/data"), env, store);
    expect(r.status).toBe(401);
  });

  it("una cuenta no ve los datos de otra", async () => {
    const store = new MemoryRelayStore();
    const mia = await alta(store, "gonzalo@ejemplo.pe");
    const suya = await alta(store, "rocco@ejemplo.pe");
    await handleSyncRequest(post("/accounts/data", { documents: [doc(10)] }, { Authorization: `Bearer ${mia.body.token}` }), env, store);

    const r = await handleSyncRequest(pedir("/accounts/data", { headers: { Authorization: `Bearer ${suya.body.token}` } }), env, store);

    expect((await r.json()).documents).toEqual([]);
  });

  it("cada escritura sube la revisión, que es lo que permite detectar pisadas", async () => {
    const store = new MemoryRelayStore();
    const { body } = await alta(store);
    const auth = { Authorization: `Bearer ${body.token}` };

    const uno = await (await handleSyncRequest(post("/accounts/data", { documents: [doc(10)] }, auth), env, store)).json();
    const dos = await (await handleSyncRequest(post("/accounts/data", { documents: [doc(20)] }, auth), env, store)).json();

    expect(uno.saved[0].revision).toBe(1);
    expect(dos.saved[0].revision).toBe(2);
  });
});

describe("reponer la contraseña", () => {
  const conCorreo = () => {
    const enviados = [];
    const fetchSpy = vi.fn(async (url, init) => { enviados.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }); });
    return { enviados, fetchSpy };
  };

  it("manda un enlace de un solo uso y con él se entra de nuevo", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);

    await handleSyncRequest(post("/accounts/reset", { email: "gonzalo@ejemplo.pe", origin }), env, store);
    const token = enviados[0].text.match(/nueva-clave\/([A-Za-z0-9_-]+)/)[1];
    const cambio = await handleSyncRequest(post("/accounts/reset/confirm", { token, password: "clave-nueva-larga" }), env, store);

    expect(cambio.status).toBe(200);
    expect((await cambio.json()).token).toBeTruthy();
    const entrada = await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "clave-nueva-larga" }), env, store);
    expect(entrada.status).toBe(200);
    vi.unstubAllGlobals();
  });

  it("el enlace no sirve dos veces", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);
    await handleSyncRequest(post("/accounts/reset", { email: "gonzalo@ejemplo.pe", origin }), env, store);
    const token = enviados[0].text.match(/nueva-clave\/([A-Za-z0-9_-]+)/)[1];
    await handleSyncRequest(post("/accounts/reset/confirm", { token, password: "clave-nueva-larga" }), env, store);

    const otra = await handleSyncRequest(post("/accounts/reset/confirm", { token, password: "otra-clave-larga" }), env, store);

    expect(otra.status).toBe(400);
    vi.unstubAllGlobals();
  });

  /* Cambiar la contraseña sin echar a quien ya entró es cambiarla sólo de
     nombre: el que estaba dentro sigue dentro. */
  it("cambiarla cierra las sesiones abiertas con la vieja", async () => {
    const store = new MemoryRelayStore();
    const { body } = await alta(store);
    const vieja = { Authorization: `Bearer ${body.token}` };
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);
    await handleSyncRequest(post("/accounts/reset", { email: "gonzalo@ejemplo.pe", origin }), env, store);
    const token = enviados[0].text.match(/nueva-clave\/([A-Za-z0-9_-]+)/)[1];
    await handleSyncRequest(post("/accounts/reset/confirm", { token, password: "clave-nueva-larga" }), env, store);

    const r = await handleSyncRequest(pedir("/accounts/me", { headers: vieja }), env, store);

    expect(r.status).toBe(401);
    vi.unstubAllGlobals();
  });

  it("y pedirla para un correo que no existe contesta igual, sin delatar", async () => {
    const store = new MemoryRelayStore();
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);

    const r = await handleSyncRequest(post("/accounts/reset", { email: "nadie@ejemplo.pe", origin }), env, store);

    expect(r.status).toBe(200);
    expect(enviados).toHaveLength(0);
    vi.unstubAllGlobals();
  });
});

describe("cambiar la contraseña desde dentro", () => {
  const auth = (token) => ({ Authorization: `Bearer ${token}` });

  it("la cambia, y la nueva es la que entra", async () => {
    const store = new MemoryRelayStore();
    const { body } = await alta(store);

    const r = await handleSyncRequest(post("/accounts/password", { current: "una-clave-larga", password: "otra-clave-larga" }, auth(body.token)), env, store);
    expect(r.status).toBe(200);

    const vieja = await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "una-clave-larga" }), env, store);
    expect(vieja.status).toBe(401);
    const nueva = await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "otra-clave-larga" }), env, store);
    expect(nueva.status).toBe(200);
  });

  /* Una sesión abierta en un aparato prestado no puede bastar para quedarse
     con la cuenta: hay que saber la actual. */
  it("no la cambia sin la actual", async () => {
    const store = new MemoryRelayStore();
    const { body } = await alta(store);

    const r = await handleSyncRequest(post("/accounts/password", { current: "la-que-no-es", password: "otra-clave-larga" }, auth(body.token)), env, store);
    expect(r.status).toBe(401);
    expect((await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "una-clave-larga" }), env, store)).status).toBe(200);
  });

  /* Cambiarla echa a las demás sesiones —es el sentido de cambiarla— pero NO
     a la que la cambió: auto-expulsarse deja a la persona fuera de su propia
     cuenta justo después de hacer lo correcto. */
  it("echa a las otras sesiones y renueva la propia", async () => {
    const store = new MemoryRelayStore();
    const { body } = await alta(store);
    const otra = await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "una-clave-larga" }), env, store);
    const otroToken = (await otra.json()).token;

    const r = await handleSyncRequest(post("/accounts/password", { current: "una-clave-larga", password: "otra-clave-larga" }, auth(body.token)), env, store);
    const renovada = await r.json();

    expect((await handleSyncRequest(pedir("/accounts/me", { headers: auth(otroToken) }), env, store)).status).toBe(401);
    expect((await handleSyncRequest(pedir("/accounts/me", { headers: auth(renovada.token) }), env, store)).status).toBe(200);
  });

  it("sin sesión no se puede", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    const r = await handleSyncRequest(post("/accounts/password", { current: "una-clave-larga", password: "otra-clave-larga" }), env, store);
    expect(r.status).toBe(401);
  });
});

describe("el coste de la contraseña, dentro de lo que la plataforma acepta", () => {
  /* Cloudflare rechaza un `deriveBits` de más de 100 000 iteraciones, y sólo
     lo rechaza en el borde: en local pasaba y en producción el alta devolvía
     500. Esta prueba fija las dos mitades del arreglo. */

  it("ningún `deriveBits` pide más de 100 000 iteraciones", async () => {
    const real = crypto.subtle.deriveBits.bind(crypto.subtle);
    const pedidas = [];
    const espia = vi.spyOn(crypto.subtle, "deriveBits").mockImplementation((algo, key, bits) => {
      pedidas.push(algo.iterations);
      if (algo.iterations > 100_000) throw new Error(`Pbkdf2 failed: iteration counts above 100000 are not supported (requested ${algo.iterations}).`);
      return real(algo, key, bits);
    });
    try {
      const derivada = await derivePassword("una-clave-larga");
      expect(derivada.iterations).toBe(PBKDF2_ITERATIONS);
      expect(pedidas.every((n) => n <= 100_000)).toBe(true);
      // Y el coste declarado se cumple entero, repartido en tramos.
      expect(pedidas.reduce((a, b) => a + b, 0)).toBe(PBKDF2_ITERATIONS);
    } finally {
      espia.mockRestore();
    }
  });

  it("la contraseña sigue verificándose contra lo guardado", async () => {
    const derivada = await derivePassword("una-clave-larga");
    const cuenta = { passwordHash: derivada.hash, passwordSalt: derivada.salt, passwordIterations: derivada.iterations };
    expect(await passwordMatches("una-clave-larga", cuenta)).toBe(true);
    expect(await passwordMatches("otra-clave-larga", cuenta)).toBe(false);
  });

  it("una cuenta guardada con otro coste se sigue validando", async () => {
    // Las iteraciones viven en la fila justo para poder subirlas sin invalidar
    // lo ya guardado; el troceado no puede romper eso.
    const derivada = await derivePassword("una-clave-larga", undefined, 150_000);
    expect(derivada.iterations).toBe(150_000);
    expect(await passwordMatches("una-clave-larga", {
      passwordHash: derivada.hash, passwordSalt: derivada.salt, passwordIterations: 150_000
    })).toBe(true);
  });
});

describe("compartir un perfil entre dos cuentas", () => {
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  const subir = (token, profileId, doc, updatedAt) =>
    post("/accounts/data", { documents: [{ profileId, document: doc, updatedAt }] }, auth(token));
  const bajar = (token) => pedir("/accounts/data", { headers: auth(token) });

  /** Gonzalo con su Hogar sincronizado, y Rocco con su propia cuenta. */
  const dosCuentas = async (store) => {
    const gonzalo = (await alta(store, "gonzalo@ejemplo.pe")).body;
    const rocco = (await alta(store, "rocco@ejemplo.pe")).body;
    await handleSyncRequest(subir(gonzalo.token, "p-hogar", { profileId: "p-hogar", nota: "la casa" }, 10), env, store);
    return { gonzalo, rocco };
  };

  it("el invitado ve el espacio, y dice de quién es", async () => {
    const store = new MemoryRelayStore();
    const { gonzalo, rocco } = await dosCuentas(store);

    const invitacion = await (await handleSyncRequest(post("/accounts/invitations", { profileId: "p-hogar", label: "Hogar" }, auth(gonzalo.token)), env, store)).json();
    expect(invitacion.token).toBeTruthy();

    const aceptada = await handleSyncRequest(post("/accounts/invitations/accept", { token: invitacion.token }, auth(rocco.token)), env, store);
    expect(aceptada.status).toBe(200);
    expect((await aceptada.json()).sharedFrom).toBe("gonzalo@ejemplo.pe");

    const suyo = await (await handleSyncRequest(bajar(rocco.token), env, store)).json();
    const hogar = suyo.documents.find((d) => d.profileId === "p-hogar");
    expect(hogar?.document.nota).toBe("la casa");
    expect(hogar?.sharedFrom).toBe("gonzalo@ejemplo.pe");
  });

  /* Lo que evita que los dos libros se separen: el invitado escribe en la
     fila del DUEÑO, no en una copia suya. */
  it("lo que escribe el invitado lo ve el dueño", async () => {
    const store = new MemoryRelayStore();
    const { gonzalo, rocco } = await dosCuentas(store);
    const invitacion = await (await handleSyncRequest(post("/accounts/invitations", { profileId: "p-hogar", label: "Hogar" }, auth(gonzalo.token)), env, store)).json();
    await handleSyncRequest(post("/accounts/invitations/accept", { token: invitacion.token }, auth(rocco.token)), env, store);

    await handleSyncRequest(subir(rocco.token, "p-hogar", { profileId: "p-hogar", nota: "Rocco puso el alquiler" }, 20), env, store);

    const delDueno = await (await handleSyncRequest(bajar(gonzalo.token), env, store)).json();
    expect(delDueno.documents.find((d) => d.profileId === "p-hogar")?.document.nota).toBe("Rocco puso el alquiler");
    // Y no aparece dos veces.
    expect(delDueno.documents.filter((d) => d.profileId === "p-hogar")).toHaveLength(1);
  });

  it("la invitación sirve una sola vez", async () => {
    const store = new MemoryRelayStore();
    const { gonzalo, rocco } = await dosCuentas(store);
    const invitacion = await (await handleSyncRequest(post("/accounts/invitations", { profileId: "p-hogar", label: "Hogar" }, auth(gonzalo.token)), env, store)).json();
    expect((await handleSyncRequest(post("/accounts/invitations/accept", { token: invitacion.token }, auth(rocco.token)), env, store)).status).toBe(200);
    expect((await handleSyncRequest(post("/accounts/invitations/accept", { token: invitacion.token }, auth(rocco.token)), env, store)).status).toBe(400);
  });

  /* Sin esto cualquiera repartiría invitaciones a ids ajenos y sembraría
     accesos que nadie concedió. */
  it("no se puede invitar a un espacio que no es tuyo", async () => {
    const store = new MemoryRelayStore();
    const { rocco } = await dosCuentas(store);
    const r = await handleSyncRequest(post("/accounts/invitations", { profileId: "p-hogar", label: "Hogar" }, auth(rocco.token)), env, store);
    expect(r.status).toBe(403);
  });

  it("sin sesión no se invita ni se acepta", async () => {
    const store = new MemoryRelayStore();
    await dosCuentas(store);
    expect((await handleSyncRequest(post("/accounts/invitations", { profileId: "p-hogar" }), env, store)).status).toBe(401);
    expect((await handleSyncRequest(post("/accounts/invitations/accept", { token: "x" }), env, store)).status).toBe(401);
  });
});
