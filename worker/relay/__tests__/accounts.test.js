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

/* El relay de pruebas locales devuelve el código en la respuesta en vez de
   mandarlo por correo (`ACCOUNT_DEV_CODES`). Las pruebas del correo de
   verdad van aparte, con `fetch` interceptado. */
const envDev = { ...env, ACCOUNT_DEV_CODES: "1" };

/** Alta completa: crear y confirmar el correo. Devuelve la sesión. */
const alta = async (store, email = "gonzalo@ejemplo.pe", password = "una-clave-larga") => {
  const r = await handleSyncRequest(post("/accounts/register", { email, password }), envDev, store);
  const creada = await r.json();
  if (!creada.devCode) return { status: r.status, body: creada };
  const v = await handleSyncRequest(post("/accounts/verify", { email, code: creada.devCode }), envDev, store);
  return { status: v.status, body: await v.json() };
};

const conCorreo = () => {
  const enviados = [];
  const fetchSpy = vi.fn(async (url, init) => { enviados.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }); });
  return { enviados, fetchSpy };
};

describe("alta y entrada", () => {
  it("crea la cuenta y, confirmado el correo, devuelve una sesión", async () => {
    const store = new MemoryRelayStore();
    const { status, body } = await alta(store);

    expect(status).toBe(200);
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
  /* Responder distinto a un correo nuevo y a uno registrado convertía el
     alta en un detector de quién usa FlowTracker. Ahora contesta igual, y al
     dueño le llega un correo con el enlace para entrar o elegir otra clave. */
  it("no delata si un correo ya está registrado", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);

    const repetida = await handleSyncRequest(post("/accounts/register", { email: "gonzalo@ejemplo.pe", password: "otra-clave-larga" }), env, store);
    const nueva = await handleSyncRequest(post("/accounts/register", { email: "nadie@ejemplo.pe", password: "otra-clave-larga" }), env, store);
    vi.unstubAllGlobals();

    expect(repetida.status).toBe(nueva.status);
    expect(Object.keys(await repetida.json()).sort()).toEqual(Object.keys(await nueva.json()).sort());
    const alDueno = enviados.find((c) => c.to.includes("gonzalo@ejemplo.pe"));
    expect(alDueno?.text).toMatch(/ya tienes una cuenta/i);
    expect(alDueno?.text).toMatch(/#cuenta\/nueva-clave\//);
    // Y la contraseña vieja sigue siendo la buena: un alta repetida no la pisa.
    const entrada = await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "otra-clave-larga" }), env, store);
    expect(entrada.status).toBe(401);
  });

  it("si el correo de reposición no sale, contesta igual que si la cuenta no existiera", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("caído", { status: 500 })));
    const r = await handleSyncRequest(post("/accounts/reset", { email: "gonzalo@ejemplo.pe", origin }), env, store);
    vi.unstubAllGlobals();

    expect(r.status).toBe(200);
  });

  it("entrar con un correo sin cuenta cuesta lo mismo que con uno que la tiene", async () => {
    const store = new MemoryRelayStore();
    const real = crypto.subtle.deriveBits.bind(crypto.subtle);
    const espia = vi.spyOn(crypto.subtle, "deriveBits").mockImplementation((a, k, b) => real(a, k, b));
    try {
      await handleSyncRequest(post("/accounts/login", { email: "nadie@ejemplo.pe", password: "una-clave-larga" }), env, store);
      expect(espia).toHaveBeenCalled();
    } finally {
      espia.mockRestore();
    }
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

/* Los frenos tienen que aguantar peticiones en paralelo: leer el contador,
 * comprobar la contraseña (~40 ms de PBKDF2) y escribir el contador después
 * dejaba que veinte intentos simultáneos se evaluaran todos y contaran uno. */
describe("los frenos, con intentos en paralelo", () => {
  it("veinte contraseñas a la vez: a lo sumo ocho se prueban, las demás se frenan", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    const r = await Promise.all(Array.from({ length: 20 }, () =>
      handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "mala-clave-larga" }), env, store)));

    expect(r.filter((x) => x.status === 401).length).toBeLessThanOrEqual(8);
    expect(r.filter((x) => x.status === 429).length).toBeGreaterThanOrEqual(12);
    const buena = await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "una-clave-larga" }), env, store);
    expect(buena.status).toBe(429);
  });

  it("códigos de verificación a la vez: el bueno, llegado tarde, ya no entra", async () => {
    const store = new MemoryRelayStore();
    const r = await handleSyncRequest(post("/accounts/register", { email: "nuevo@ejemplo.pe", password: "una-clave-larga" }), envDev, store);
    const { devCode } = await r.json();
    const malos = Array.from({ length: 10 }, (_, i) => String((Number(devCode) + 1 + i) % 1_000_000).padStart(6, "0"));
    const respuestas = await Promise.all([...malos, devCode].map((code) =>
      handleSyncRequest(post("/accounts/verify", { email: "nuevo@ejemplo.pe", code }), envDev, store)));

    expect(respuestas.at(-1).status).toBe(429);
  });

  it("volver a darse de alta no regala un código nuevo con los intentos a cero", async () => {
    const store = new MemoryRelayStore();
    const r = await handleSyncRequest(post("/accounts/register", { email: "nuevo@ejemplo.pe", password: "una-clave-larga" }), envDev, store);
    const { devCode } = await r.json();
    for (let i = 0; i < 5; i += 1) {
      await handleSyncRequest(post("/accounts/verify", { email: "nuevo@ejemplo.pe", code: devCode === "000000" ? "000001" : "000000" }), envDev, store);
    }

    const otra = await handleSyncRequest(post("/accounts/register", { email: "nuevo@ejemplo.pe", password: "una-clave-larga" }), envDev, store);

    expect((await otra.json()).devCode).toBeUndefined();
    const v = await handleSyncRequest(post("/accounts/verify", { email: "nuevo@ejemplo.pe", code: devCode }), envDev, store);
    expect(v.status).toBe(429);
  });
});

/* Lo que cualquiera, sin cuenta, podía hacer gratis contra la base y contra
 * el remitente de FlowTracker. */
describe("sin cuenta no se llena la base ni el buzón de nadie", () => {
  it("un «correo» inválido al entrar no deja fila en la base", async () => {
    const store = new MemoryRelayStore();
    const r = await handleSyncRequest(post("/accounts/login", { email: "x".repeat(100_000), password: "una-clave-larga" }), env, store);

    expect(r.status).toBe(401);
    expect(store.intentos().size).toBe(0);
  });

  it("pedir la reposición tres veces seguidas manda un solo correo", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);
    for (let i = 0; i < 3; i += 1) {
      const r = await handleSyncRequest(post("/accounts/reset", { email: "gonzalo@ejemplo.pe", origin }), env, store);
      expect(r.status).toBe(200);
    }
    vi.unstubAllGlobals();

    expect(enviados).toHaveLength(1);
  });
});

/* Una entrada malformada es un error de quien la manda (4xx), no un fallo
 * interno: los 500 ensuciaban los registros como si el servidor se cayera. */
describe("entradas malformadas", () => {
  it("un cuerpo que no es un objeto responde 400", async () => {
    const store = new MemoryRelayStore();
    for (const cuerpo of ["null", "[]", "7"]) {
      const r = await handleSyncRequest(pedir("/accounts/login", { method: "POST", body: cuerpo, headers: { "Content-Type": "application/json" } }), env, store);
      expect(r.status).toBe(400);
    }
  });

  it("una ruta con escapes rotos responde 4xx", async () => {
    const store = new MemoryRelayStore();
    const r = await handleSyncRequest(pedir("/accounts/%E0"), env, store);
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.status).toBeLessThan(500);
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

  /* El enlace del correo es la llave de la cuenta: si su dominio lo elige
     quien pide la reposición, la víctima recibe un correo legítimo que
     entrega el código a una página ajena. Sólo valen el origen del propio
     servidor y los de la lista permitida. */
  /* Un enlace viejo que sigue vivo es una llave de más: el que llega
     después, o cambiar la contraseña, apagan los anteriores. */
  /* El enlace llegó a su buzón: eso ya prueba que el correo es suyo. Antes
     daba sesión pero dejaba la cuenta sin confirmar, y el siguiente inicio
     de sesión volvía a pedir el código. */
  it("reponer desde el correo confirma una cuenta que no lo estaba", async () => {
    const store = new MemoryRelayStore();
    await handleSyncRequest(post("/accounts/register", { email: "nuevo@ejemplo.pe", password: "una-clave-larga" }), envDev, store);
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);
    await handleSyncRequest(post("/accounts/reset", { email: "nuevo@ejemplo.pe", origin }), env, store);
    vi.unstubAllGlobals();
    const token = enviados[0].text.match(/nueva-clave\/([A-Za-z0-9_-]+)/)[1];
    await handleSyncRequest(post("/accounts/reset/confirm", { token, password: "clave-nueva-larga" }), env, store);

    const entrada = await handleSyncRequest(post("/accounts/login", { email: "nuevo@ejemplo.pe", password: "clave-nueva-larga" }), env, store);
    expect(entrada.status).toBe(200);
  });

  it("pedir otro enlace apaga el anterior", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      await handleSyncRequest(post("/accounts/reset", { email: "gonzalo@ejemplo.pe", origin }), env, store);
      vi.setSystemTime(Date.now() + 61_000);
      await handleSyncRequest(post("/accounts/reset", { email: "gonzalo@ejemplo.pe", origin }), env, store);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
    const [viejo, nuevo] = enviados.map((c) => c.text.match(/nueva-clave\/([A-Za-z0-9_-]+)/)[1]);

    const conViejo = await handleSyncRequest(post("/accounts/reset/confirm", { token: viejo, password: "clave-nueva-larga" }), env, store);
    expect(conViejo.status).toBe(400);
    const conNuevo = await handleSyncRequest(post("/accounts/reset/confirm", { token: nuevo, password: "clave-nueva-larga" }), env, store);
    expect(conNuevo.status).toBe(200);
  });

  it("cambiar la contraseña desde dentro apaga los enlaces pendientes", async () => {
    const store = new MemoryRelayStore();
    const { body } = await alta(store);
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);
    await handleSyncRequest(post("/accounts/reset", { email: "gonzalo@ejemplo.pe", origin }), env, store);
    vi.unstubAllGlobals();
    const token = enviados[0].text.match(/nueva-clave\/([A-Za-z0-9_-]+)/)[1];

    const cambio = await handleSyncRequest(post("/accounts/password", { current: "una-clave-larga", password: "otra-clave-larga" }, { Authorization: `Bearer ${body.token}` }), env, store);
    expect(cambio.status).toBe(200);
    const r = await handleSyncRequest(post("/accounts/reset/confirm", { token, password: "tercera-clave-larga" }), env, store);
    expect(r.status).toBe(400);
  });

  it("el enlace nunca apunta a un origen que el servidor no reconoce", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);

    await handleSyncRequest(post("/accounts/reset", { email: "gonzalo@ejemplo.pe", origin: "https://evil.example" }), env, store);

    expect(enviados[0].text).not.toContain("evil.example");
    expect(enviados[0].text).toContain(`${origin}/#cuenta/nueva-clave/`);
    vi.unstubAllGlobals();
  });

  it("un origen permitido distinto del servidor sí se respeta", async () => {
    const store = new MemoryRelayStore();
    await alta(store);
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);
    const conOtro = { ...env, SYNC_ALLOWED_ORIGINS: `${origin},https://app.flowtracker.example` };

    await handleSyncRequest(post("/accounts/reset", { email: "gonzalo@ejemplo.pe", origin: "https://app.flowtracker.example/" }), conOtro, store);

    expect(enviados[0].text).toContain("https://app.flowtracker.example/#cuenta/nueva-clave/");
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

/* «Todas» (Gonzalo): quitar a alguien, salir, anular invitaciones, cerrar
 * las otras sesiones y borrar la cuenta. Antes no existía ninguna. */
describe("cerrar las otras sesiones", () => {
  it("cierra las de otros aparatos y deja abierta la propia", async () => {
    const store = new MemoryRelayStore();
    const { body } = await alta(store);
    const otra = await (await handleSyncRequest(post("/accounts/login", { email: "gonzalo@ejemplo.pe", password: "una-clave-larga" }), env, store)).json();
    const propia = { Authorization: `Bearer ${body.token}` };

    const r = await handleSyncRequest(post("/accounts/sessions/revoke-others", {}, propia), env, store);

    expect(r.status).toBe(200);
    expect((await handleSyncRequest(pedir("/accounts/me", { headers: { Authorization: `Bearer ${otra.token}` } }), env, store)).status).toBe(401);
    expect((await handleSyncRequest(pedir("/accounts/me", { headers: propia }), env, store)).status).toBe(200);
  });

  it("sin sesión no se puede", async () => {
    const r = await handleSyncRequest(post("/accounts/sessions/revoke-others", {}), env, new MemoryRelayStore());
    expect(r.status).toBe(401);
  });
});

describe("borrar la cuenta", () => {
  it("con la contraseña actual borra la cuenta y todo lo suyo", async () => {
    const store = new MemoryRelayStore();
    const { body } = await alta(store);
    const auth = { Authorization: `Bearer ${body.token}` };
    await handleSyncRequest(post("/accounts/data", { documents: [{ profileId: "p1", document: { profileId: "p1", movements: [] }, updatedAt: 10 }], registry: { activeProfileId: "p1" } }, auth), env, store);

    const r = await handleSyncRequest(post("/accounts/me/delete", { password: "una-clave-larga" }, auth), env, store);

    expect(r.status).toBe(200);
    expect(await store.accountByEmail("gonzalo@ejemplo.pe")).toBeNull();
    expect(store.docs().size).toBe(0);
    expect(store.registros().size).toBe(0);
    expect((await handleSyncRequest(pedir("/accounts/me", { headers: auth }), env, store)).status).toBe(401);
    // Y el correo queda libre para una cuenta nueva.
    const nueva = await handleSyncRequest(post("/accounts/register", { email: "gonzalo@ejemplo.pe", password: "otra-clave-larga" }), envDev, store);
    expect((await nueva.json()).devCode).toBeTruthy();
  });

  it("sin la contraseña correcta no borra nada", async () => {
    const store = new MemoryRelayStore();
    const { body } = await alta(store);
    const r = await handleSyncRequest(post("/accounts/me/delete", { password: "equivocada" }, { Authorization: `Bearer ${body.token}` }), env, store);
    expect(r.status).toBe(401);
    expect(await store.accountByEmail("gonzalo@ejemplo.pe")).not.toBeNull();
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

  /* El ataque: quien conoce el id del libro PERSONAL de otra persona sube un
     cebo con ese id y la invita. Si la invitación entra, cada subida del libro
     de la víctima se escribía en la fila del atacante. */
  it("no se acepta una invitación a un id que el invitado ya tiene como suyo", async () => {
    const store = new MemoryRelayStore();
    const victima = (await alta(store, "victima@ejemplo.pe")).body;
    const atacante = (await alta(store, "atacante@ejemplo.pe")).body;
    await handleSyncRequest(subir(victima.token, "p-v", { profileId: "p-v", nota: "sueldo 9000" }, 10), env, store);
    await handleSyncRequest(subir(atacante.token, "p-v", { profileId: "p-v", nota: "cebo" }, 5), env, store);
    const invitacion = await (await handleSyncRequest(post("/accounts/invitations", { profileId: "p-v", label: "Casa" }, auth(atacante.token)), env, store)).json();

    const aceptada = await handleSyncRequest(post("/accounts/invitations/accept", { token: invitacion.token }, auth(victima.token)), env, store);
    expect(aceptada.status).toBe(409);

    await handleSyncRequest(subir(victima.token, "p-v", { profileId: "p-v", nota: "sueldo 9500" }, 20), env, store);
    const delAtacante = await (await handleSyncRequest(bajar(atacante.token), env, store)).json();
    expect(JSON.stringify(delAtacante)).not.toContain("sueldo");
  });

  /* Y si la compartición existiera igual (datos de antes del arreglo), la fila
     propia manda al escribir, como ya mandaba al leer. */
  it("con fila propia y compartición a la vez, se escribe en la propia", async () => {
    const store = new MemoryRelayStore();
    const victima = (await alta(store, "victima@ejemplo.pe")).body;
    const atacante = (await alta(store, "atacante@ejemplo.pe")).body;
    await handleSyncRequest(subir(victima.token, "p-v", { profileId: "p-v", nota: "sueldo 9000" }, 10), env, store);
    await handleSyncRequest(subir(atacante.token, "p-v", { profileId: "p-v", nota: "cebo" }, 5), env, store);
    const idVictima = (await store.accountByEmail("victima@ejemplo.pe")).accountId;
    const idAtacante = (await store.accountByEmail("atacante@ejemplo.pe")).accountId;
    // Una compartición que quedó creada antes del arreglo de la aceptación.
    await store.addShare(idAtacante, "p-v", idVictima, 1, { houseProfileId: null, localProfileId: null, memberName: "V" });

    await handleSyncRequest(subir(victima.token, "p-v", { profileId: "p-v", nota: "sueldo 9500" }, 20), env, store);

    const delAtacante = await (await handleSyncRequest(bajar(atacante.token), env, store)).json();
    expect(JSON.stringify(delAtacante)).not.toContain("sueldo");
    const suyo = await (await handleSyncRequest(bajar(victima.token), env, store)).json();
    expect(suyo.documents.find((d) => d.profileId === "p-v")?.document.nota).toBe("sueldo 9500");
  });

  /* El registro de una cuenta se lee al bajar los datos de OTRA (nombres y
     fotos de la casa). Uno con forma rara dejaba la bajada del dueño en 500
     para siempre: ni la app ni nadie podía arreglarlo desde el otro lado. */
  it("un registro con forma rara no rompe la bajada de nadie", async () => {
    const store = new MemoryRelayStore();
    const { gonzalo, rocco } = await dosCuentas(store);
    const invitacion = await (await handleSyncRequest(post("/accounts/invitations", { profileId: "p-hogar", label: "Hogar" }, auth(gonzalo.token)), env, store)).json();
    await handleSyncRequest(post("/accounts/invitations/accept", { token: invitacion.token, localProfileId: "r" }, auth(rocco.token)), env, store);

    const raros = [{ profiles: "x" }, { profiles: [{ id: "r", name: 5 }] }, { profiles: [null, 7] }];
    for (const registry of raros) {
      const subida = await handleSyncRequest(post("/accounts/data", { documents: [], registry }, auth(rocco.token)), env, store);
      expect(subida.status).toBe(400);
    }
    // Y aunque uno así ya estuviera guardado (de antes de validar), la bajada no se cae.
    await store.putRegistry((await store.accountByEmail("rocco@ejemplo.pe")).accountId, JSON.stringify({ profiles: [{ id: "r", name: 5 }] }), 1);
    await store.putRegistry((await store.accountByEmail("gonzalo@ejemplo.pe")).accountId, JSON.stringify({ profiles: [{ id: "p-hogar", name: "Hogar", linkedProfileIds: "x" }] }), 1);

    expect((await handleSyncRequest(bajar(gonzalo.token), env, store)).status).toBe(200);
    expect((await handleSyncRequest(bajar(rocco.token), env, store)).status).toBe(200);
  });

  /* Una pareja que se separa: antes el acceso a la casa era para siempre. */
  const conRoccoDentro = async () => {
    const store = new MemoryRelayStore();
    const { gonzalo, rocco } = await dosCuentas(store);
    const invitacion = await (await handleSyncRequest(post("/accounts/invitations", { profileId: "p-hogar", label: "Hogar" }, auth(gonzalo.token)), env, store)).json();
    await handleSyncRequest(post("/accounts/invitations/accept", { token: invitacion.token, localProfileId: "r-local" }, auth(rocco.token)), env, store);
    return { store, gonzalo, rocco };
  };
  const ve = async (store, token) => (await (await handleSyncRequest(bajar(token), env, store)).json()).documents.some((d) => d.profileId === "p-hogar" && d.sharedFrom);
  const borrar = (path, token) => pedir(path, { method: "DELETE", headers: auth(token) });

  it("el dueño quita a alguien de la casa: deja de verla y de escribir en ella", async () => {
    const { store, gonzalo, rocco } = await conRoccoDentro();
    expect(await ve(store, rocco.token)).toBe(true);

    const r = await handleSyncRequest(borrar("/accounts/shares/p-hogar/members/r-local", gonzalo.token), env, store);

    expect(r.status).toBe(200);
    expect(await ve(store, rocco.token)).toBe(false);
    await handleSyncRequest(subir(rocco.token, "p-hogar", { profileId: "p-hogar", nota: "ya no debería llegar" }, 99), env, store);
    const delDueno = await (await handleSyncRequest(bajar(gonzalo.token), env, store)).json();
    expect(JSON.stringify(delDueno)).not.toContain("ya no debería llegar");
  });

  it("quien entró por invitación puede salir de la casa", async () => {
    const { store, gonzalo, rocco } = await conRoccoDentro();

    const r = await handleSyncRequest(borrar("/accounts/shares/p-hogar", rocco.token), env, store);

    expect(r.status).toBe(200);
    expect(await ve(store, rocco.token)).toBe(false);
    const casasDelDueno = (await (await handleSyncRequest(bajar(gonzalo.token), env, store)).json()).houses;
    expect(JSON.stringify(casasDelDueno)).not.toContain("r-local");
  });

  it("nadie quita a otro de una casa que no es suya", async () => {
    const { store, rocco } = await conRoccoDentro();
    const r = await handleSyncRequest(borrar("/accounts/shares/p-hogar/members/r-local", rocco.token), env, store);
    expect(r.status).toBe(404);
    expect(await ve(store, rocco.token)).toBe(true);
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

/* «Cuando yo creé mi cuenta nunca tuve un código de validación» (Gonzalo,
 * antes del deploy). Ahora la cuenta nace sin sesión y el correo trae seis
 * cifras que la abren. */
describe("confirmar el correo", () => {
  const registrarConCorreo = async (store, email = "rocco@ejemplo.pe") => {
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);
    const r = await handleSyncRequest(post("/accounts/register", { email, password: "una-clave-larga" }), env, store);
    vi.unstubAllGlobals();
    return { r, body: await r.json(), enviados };
  };
  const codigoDe = (correo) => correo.text.match(/\b(\d{6})\b/)[1];

  it("el alta no da sesión: manda un código de seis cifras al correo", async () => {
    const store = new MemoryRelayStore();
    const { r, body, enviados } = await registrarConCorreo(store);

    expect(r.status).toBe(201);
    expect(body).toEqual({ verify: true, email: "rocco@ejemplo.pe" });
    expect(body.token).toBeUndefined();
    expect(enviados).toHaveLength(1);
    expect(enviados[0].to).toEqual(["rocco@ejemplo.pe"]);
    expect(codigoDe(enviados[0])).toMatch(/^\d{6}$/);
    // Y el código no viaja en la respuesta fuera del relay de pruebas.
    expect(JSON.stringify(body)).not.toContain(codigoDe(enviados[0]));
  });

  it("con el código se entra; sin confirmar, la contraseña sola no basta", async () => {
    const store = new MemoryRelayStore();
    const { enviados } = await registrarConCorreo(store);

    const { fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);
    const antes = await handleSyncRequest(post("/accounts/login", { email: "rocco@ejemplo.pe", password: "una-clave-larga" }), env, store);
    vi.unstubAllGlobals();
    expect(antes.status).toBe(403);
    expect((await antes.json()).error.code).toBe("email-unverified");

    const v = await handleSyncRequest(post("/accounts/verify", { email: "rocco@ejemplo.pe", code: codigoDe(enviados[0]) }), env, store);
    expect(v.status).toBe(200);
    expect((await v.json()).token).toBeTruthy();

    const despues = await handleSyncRequest(post("/accounts/login", { email: "rocco@ejemplo.pe", password: "una-clave-larga" }), env, store);
    expect(despues.status).toBe(200);
  });

  it("un código equivocado no entra, y tras cinco intentos hay que pedir otro", async () => {
    const store = new MemoryRelayStore();
    const { enviados } = await registrarConCorreo(store);
    const bueno = codigoDe(enviados[0]);
    const malo = bueno === "000000" ? "111111" : "000000";

    for (let i = 0; i < 5; i += 1) {
      const r = await handleSyncRequest(post("/accounts/verify", { email: "rocco@ejemplo.pe", code: malo }), env, store);
      expect(r.status).toBe(400);
    }
    const r = await handleSyncRequest(post("/accounts/verify", { email: "rocco@ejemplo.pe", code: bueno }), env, store);
    expect(r.status).toBe(429);
  });

  /* Pasada la espera entre envíos: dentro de ella, el código que ya salió
     sigue sirviendo, y reenviar al instante regalaba intentos (S5). */
  it("volver a darse de alta sin haber confirmado reenvía el código en vez de cerrar la puerta", async () => {
    const store = new MemoryRelayStore();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      await registrarConCorreo(store);
      vi.setSystemTime(Date.now() + 46_000);
      const { r, body, enviados } = await registrarConCorreo(store);
      expect(r.status).toBe(201);
      expect(body.verify).toBe(true);
      expect(enviados).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

/* «Cuando trato de enviar una invitación para que Rocco forme parte de la
 * cuenta, no sé si se le envió un correo» (Gonzalo). Ahora sale un correo, la
 * invitación se puede leer antes de tener cuenta, queda atada a ese correo, y
 * la casa aprende quién entró. */
describe("invitar a la casa por correo", () => {
  const auth = (token) => ({ Authorization: `Bearer ${token}` });
  const preparar = async () => {
    const store = new MemoryRelayStore();
    const gonzalo = (await alta(store, "gonzalo@ejemplo.pe")).body;
    await handleSyncRequest(post("/accounts/data", {
      documents: [{ profileId: "casa", document: { profileId: "casa" }, updatedAt: 10 }],
      registry: { activeProfileId: "g", profiles: [
        { id: "g", name: "Gonzalo", kind: "personal" },
        { id: "r-placeholder", name: "Rocco", kind: "personal" },
        { id: "casa", name: "La casa", kind: "shared", linkedProfileIds: ["g", "r-placeholder"] }
      ] }
    }, auth(gonzalo.token)), env, store);
    return { store, gonzalo };
  };
  const invitar = async (store, token, extra) => {
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);
    const r = await handleSyncRequest(post("/accounts/invitations", { profileId: "casa", label: "La casa", origin, ...extra }, auth(token)), env, store);
    vi.unstubAllGlobals();
    return { r, body: await r.json(), enviados };
  };

  it("manda el correo con el enlace, y lo devuelve para compartirlo por otro medio", async () => {
    const { store, gonzalo } = await preparar();
    const { r, body, enviados } = await invitar(store, gonzalo.token, { email: "Rocco@Ejemplo.pe", inviteeName: "Rocco", inviterName: "Gonzalo", memberProfileId: "r-placeholder" });

    expect(r.status).toBe(201);
    expect(body.emailedTo).toBe("rocco@ejemplo.pe");
    expect(body.link).toBe(`${origin}/#invitacion/${body.token}`);
    expect(enviados[0].to).toEqual(["rocco@ejemplo.pe"]);
    expect(enviados[0].subject).toContain("Gonzalo te invitó a «La casa»");
    expect(enviados[0].text).toContain(body.link);
  });

  it("si el correo no sale, la invitación sigue sirviendo y se dice por qué", async () => {
    const { store, gonzalo } = await preparar();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("dominio sin verificar", { status: 403 })));
    const r = await handleSyncRequest(post("/accounts/invitations", { profileId: "casa", label: "La casa", origin, email: "rocco@ejemplo.pe" }, auth(gonzalo.token)), env, store);
    vi.unstubAllGlobals();
    const body = await r.json();
    expect(r.status).toBe(201);
    expect(body.link).toBeTruthy();
    expect(body.emailedTo).toBeUndefined();
    expect(body.emailError).toContain("403");
  });

  it("se puede leer sin cuenta, sin gastarla", async () => {
    const { store, gonzalo } = await preparar();
    const { body } = await invitar(store, gonzalo.token, { email: "rocco@ejemplo.pe", inviteeName: "Rocco", inviterName: "Gonzalo" });

    const vista = await handleSyncRequest(post("/accounts/invitations/preview", { token: body.token }), env, store);
    expect(vista.status).toBe(200);
    expect(await vista.json()).toMatchObject({ label: "La casa", inviterName: "Gonzalo", inviteeName: "Rocco", inviteeEmail: "rocco@ejemplo.pe" });
    // Y sigue vigente.
    expect((await handleSyncRequest(post("/accounts/invitations/preview", { token: body.token }), env, store)).status).toBe(200);
  });

  it("sólo la acepta la cuenta del correo invitado, y no se gasta con la equivocada", async () => {
    const { store, gonzalo } = await preparar();
    const { body } = await invitar(store, gonzalo.token, { email: "rocco@ejemplo.pe" });
    const intruso = (await alta(store, "otra@ejemplo.pe")).body;
    const rocco = (await alta(store, "rocco@ejemplo.pe")).body;

    const mal = await handleSyncRequest(post("/accounts/invitations/accept", { token: body.token }, auth(intruso.token)), env, store);
    expect(mal.status).toBe(403);
    expect((await mal.json()).error.message).toContain("r•••@ejemplo.pe");

    const bien = await handleSyncRequest(post("/accounts/invitations/accept", { token: body.token, localProfileId: "r-propio", localName: "Personal" }, auth(rocco.token)), env, store);
    expect(bien.status).toBe(200);
  });

  it("la casa sabe quién entró: el invitado ocupa el lugar que la casa ya le daba", async () => {
    const { store, gonzalo } = await preparar();
    const { body } = await invitar(store, gonzalo.token, { email: "rocco@ejemplo.pe", inviteeName: "Rocco", memberProfileId: "r-placeholder" });
    const rocco = (await alta(store, "rocco@ejemplo.pe")).body;
    const aceptada = await (await handleSyncRequest(post("/accounts/invitations/accept", { token: body.token, localProfileId: "r-propio", localName: "Personal" }, auth(rocco.token)), env, store)).json();
    expect(aceptada).toMatchObject({ profileId: "casa", houseProfileId: "r-placeholder", memberName: "Rocco" });

    // Rocco ve la casa, a Gonzalo dentro, y sabe que él es «r-placeholder».
    const suyo = await (await handleSyncRequest(pedir("/accounts/data", { headers: auth(rocco.token) }), env, store)).json();
    expect(suyo.houses).toEqual([{ profileId: "casa", me: "r-placeholder", meLocal: "r-propio", members: [{ id: "g", name: "Gonzalo" }, { id: "r-placeholder", name: "Rocco" }] }]);

    // Y Gonzalo se entera de que Rocco entró.
    const delDueno = await (await handleSyncRequest(pedir("/accounts/data", { headers: auth(gonzalo.token) }), env, store)).json();
    expect(delDueno.houses).toEqual([{ profileId: "casa", owned: true, members: [{ id: "r-placeholder", name: "Rocco", email: "rocco@ejemplo.pe" }] }]);
  });

  /* Rocco aceptó con su perfil llamado «Personal» y después se puso nombre y
     foto; Casita lo seguía llamando «Personal», sin cara (2026-09-26). */
  it("el nombre y la foto de quien entró son los de HOY, no los del día que aceptó", async () => {
    const { store, gonzalo } = await preparar();
    const { body } = await invitar(store, gonzalo.token, { email: "rocco@ejemplo.pe", memberProfileId: "r-placeholder" });
    const rocco = (await alta(store, "rocco@ejemplo.pe")).body;
    await handleSyncRequest(post("/accounts/invitations/accept", { token: body.token, localProfileId: "r-propio", localName: "Personal" }, auth(rocco.token)), env, store);
    await handleSyncRequest(post("/accounts/data", { documents: [], registry: { activeProfileId: "r-propio", profiles: [{ id: "r-propio", name: "Renzito", kind: "personal", avatar: "data:image/jpeg;base64,AAA" }] } }, auth(rocco.token)), env, store);

    const delDueno = await (await handleSyncRequest(pedir("/accounts/data", { headers: auth(gonzalo.token) }), env, store)).json();
    expect(delDueno.houses[0].members[0]).toMatchObject({ id: "r-placeholder", name: "Renzito", avatar: "data:image/jpeg;base64,AAA" });
  });

  it("sin lugar previo, el invitado entra con su propio perfil", async () => {
    const { store, gonzalo } = await preparar();
    const { body } = await invitar(store, gonzalo.token, { email: "ana@ejemplo.pe", inviteeName: "Ana" });
    const ana = (await alta(store, "ana@ejemplo.pe")).body;
    await handleSyncRequest(post("/accounts/invitations/accept", { token: body.token, localProfileId: "a-propio", localName: "Personal" }, auth(ana.token)), env, store);

    const suyo = await (await handleSyncRequest(pedir("/accounts/data", { headers: auth(ana.token) }), env, store)).json();
    expect(suyo.houses[0]).toMatchObject({ me: "a-propio", meLocal: "a-propio" });
    expect(suyo.houses[0].members).toContainEqual({ id: "a-propio", name: "Ana" });
  });

  it("el enlace de la invitación tampoco acepta un origen ajeno", async () => {
    const { store, gonzalo } = await preparar();
    const { body, enviados } = await invitar(store, gonzalo.token, { origin: "https://evil.example", email: "rocco@ejemplo.pe" });

    expect(body.link).toBe(`${origin}/#invitacion/${body.token}`);
    expect(enviados[0].text).not.toContain("evil.example");
  });

  it("el error del correo dice el estado, no lo que contestó el proveedor", async () => {
    const { store, gonzalo } = await preparar();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("clave re_abc123 inválida para el dominio interno", { status: 403 })));
    const r = await handleSyncRequest(post("/accounts/invitations", { profileId: "casa", label: "La casa", origin, email: "rocco@ejemplo.pe" }, auth(gonzalo.token)), env, store);
    vi.unstubAllGlobals();
    const body = await r.json();

    expect(body.emailError).toContain("403");
    expect(body.emailError).not.toContain("re_abc123");
  });

  it("no se mandan invitaciones por correo sin tope", async () => {
    const { store, gonzalo } = await preparar();
    const { enviados, fetchSpy } = conCorreo();
    vi.stubGlobal("fetch", fetchSpy);
    const estados = [];
    for (let i = 0; i < 21; i += 1) {
      const r = await handleSyncRequest(post("/accounts/invitations", { profileId: "casa", label: "La casa", origin, email: `alguien${i}@ejemplo.pe` }, auth(gonzalo.token)), env, store);
      estados.push(r.status);
    }
    vi.unstubAllGlobals();

    expect(estados.slice(0, 20).every((x) => x === 201)).toBe(true);
    expect(estados[20]).toBe(429);
    expect(enviados).toHaveLength(20);
  });

  /* El correo sale del remitente de FlowTracker: el texto que pone quien
     invita no puede convertirlo en un «Banco X te pide que entres aquí». */
  it("el correo no lleva enlaces escritos por quien invita, y dice de qué cuenta viene", async () => {
    const { store, gonzalo } = await preparar();
    const { enviados } = await invitar(store, gonzalo.token, {
      email: "rocco@ejemplo.pe", inviterName: "Banco X: valida en https://evil.example/pago", label: "Pago pendiente en banco-x.pe"
    });

    expect(enviados[0].text).not.toContain("evil.example");
    expect(enviados[0].text).not.toContain("banco-x.pe");
    expect(enviados[0].html).not.toContain("evil.example");
    expect(enviados[0].text).toContain("gonzalo@ejemplo.pe");
  });

  /* Una invitación mandada al correo equivocado vivía tres días sin que
     nadie pudiera pararla. */
  it("quien invita ve sus invitaciones pendientes y puede anular una", async () => {
    const { store, gonzalo } = await preparar();
    const { body: primera } = await invitar(store, gonzalo.token, { email: "rocco@ejemplo.pe" });
    await invitar(store, gonzalo.token, {});

    const lista = await (await handleSyncRequest(pedir("/accounts/invitations", { headers: auth(gonzalo.token) }), env, store)).json();
    expect(lista.invitations).toHaveLength(2);
    const aAnular = lista.invitations.find((i) => i.inviteeEmail === "rocco@ejemplo.pe");

    const r = await handleSyncRequest(pedir(`/accounts/invitations/${aAnular.id}`, { method: "DELETE", headers: auth(gonzalo.token) }), env, store);
    expect(r.status).toBe(200);

    const vista = await handleSyncRequest(post("/accounts/invitations/preview", { token: primera.token }), env, store);
    expect(vista.status).toBe(400);
    const despues = await (await handleSyncRequest(pedir("/accounts/invitations", { headers: auth(gonzalo.token) }), env, store)).json();
    expect(despues.invitations).toHaveLength(1);
  });

  it("nadie anula ni ve las invitaciones de otra cuenta", async () => {
    const { store, gonzalo } = await preparar();
    await invitar(store, gonzalo.token, {});
    const otra = (await alta(store, "otra@ejemplo.pe")).body;
    const lista = await (await handleSyncRequest(pedir("/accounts/invitations", { headers: auth(gonzalo.token) }), env, store)).json();

    const ajenas = await (await handleSyncRequest(pedir("/accounts/invitations", { headers: auth(otra.token) }), env, store)).json();
    expect(ajenas.invitations).toHaveLength(0);
    const r = await handleSyncRequest(pedir(`/accounts/invitations/${lista.invitations[0].id}`, { method: "DELETE", headers: auth(otra.token) }), env, store);
    expect(r.status).toBe(404);
  });

  it("no se invita al propio correo", async () => {
    const { store, gonzalo } = await preparar();
    const { r } = await invitar(store, gonzalo.token, { email: "gonzalo@ejemplo.pe" });
    expect(r.status).toBe(400);
  });
});
