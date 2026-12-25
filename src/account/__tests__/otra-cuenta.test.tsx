/* AJU-26 y AJU-40: con la sesión cerrada y algo sin subir, entraba otra cuenta y
 * lo borraba sin decir nada. Ahora se cuenta y se pregunta. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { todayISO } from "../../data/dates";

class Almacen {
  [clave: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
  clear() { for (const k of Object.keys(this)) delete this[k]; }
}
const local = new Almacen();
vi.stubGlobal("localStorage", local);
vi.stubGlobal("sessionStorage", new Almacen());
vi.stubGlobal("window", globalThis);
const recargar = vi.fn();
vi.stubGlobal("location", { reload: recargar, origin: "https://flowtracker.example", protocol: "https:", hash: "" });
vi.stubGlobal("navigator", { onLine: true, userAgent: "" });

let fotos = 0;
vi.mock("../../data/attachments", async (original) => ({ ...await original<object>(), countAttachments: async () => fotos }));

let modo: "normal" | "cerrada" = "normal";
const documentos = new Map<string, { document: unknown; updatedAt: number; revision: number }>();
const salidas: string[] = [];
const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
  const ruta = String(url);
  if (ruta.endsWith("/accounts/logout")) { salidas.push(ruta); return new Response(null, { status: 204 }); }
  if (modo === "cerrada") return json({ error: { code: "invalid-session", message: "La sesión venció o no es válida." } }, 401);
  if (ruta.endsWith("/accounts/data") && (init?.method ?? "GET") === "GET") return json({ registry: null, houses: [], documents: [...documentos].map(([profileId, d]) => ({ profileId, ...d })) });
  if (ruta.endsWith("/accounts/data")) {
    const cuerpo = JSON.parse(String(init?.body));
    return json({ saved: cuerpo.documents.map((d: { profileId: string; document: unknown; updatedAt: number }) => {
      const revision = (documentos.get(d.profileId)?.revision ?? 0) + 1;
      documentos.set(d.profileId, { document: d.document, updatedAt: d.updatedAt, revision });
      return { profileId: d.profileId, revision };
    }) });
  }
  return json({ error: { message: "no" } }, 404);
}));

const sesion = (email: string) => ({ token: "tok", email, expiresAt: Date.now() + 1e9, remember: true });
const gasto = (note: string) => ({ kind: "expense", paymentMethod: "debit", accountId: "acc-bank", categoryId: "food", behavior: "flexible", amountMinor: 1_000, date: todayISO(), note });

describe("entrar con otra cuenta en un aparato con datos sin copia", () => {
  beforeEach(() => { modo = "normal"; fotos = 0; recargar.mockClear(); salidas.length = 0; });

  it("cuenta lo que no subió, lo conserva si se vuelve atrás y lo borra solo con el sí", async () => {
    const { account } = await import("../controller");
    const { store } = await import("../../state/useStore");
    const { leerCierre, leerSubido, duenoOculto } = await import("../localWipe");
    await account.adoptar(sesion("ana@ejemplo.pe"));
    expect(store.addMovement(gasto("subido") as never)).toBeTruthy();
    await account.syncNow();
    expect(account.getSnapshot().phase).toBe("ready");
    expect(account.sinSubirAqui()).toEqual({ registros: 0, cambios: false, deOtraCasa: 0 });
    expect(leerSubido()?.at).toBeGreaterThan(0);

    // Cambió la contraseña en otro aparato y aquí quedaron dos gastos.
    await new Promise((listo) => setTimeout(listo, 5));
    modo = "cerrada";
    store.addMovement(gasto("sin señal 1") as never);
    store.addMovement(gasto("sin señal 2") as never);
    await account.syncNow();
    expect(account.getSnapshot().phase).toBe("anonymous");
    expect(leerCierre()).toBe("cerrada");
    expect(duenoOculto()).toBe("a***@ejemplo.pe");
    expect(account.sinSubirAqui()).toMatchObject({ registros: 2, cambios: true });

    modo = "normal"; fotos = 1;
    const rechazo = await account.adoptar(sesion("rocco@ejemplo.pe")).catch((causa) => causa);
    expect(rechazo).toMatchObject({ name: "OtraCuentaSinCopia", sinCopia: { registros: 2, fotos: 1 } });
    expect(recargar).not.toHaveBeenCalled();
    expect(localStorage.getItem("flowtracker.v3.account")).toBeNull();
    await account.noAdoptar(rechazo.sesion);
    expect(salidas).toHaveLength(1);

    // Vuelve Ana: sus dos gastos suben y ya no hay aviso.
    await account.adoptar(sesion("ANA@ejemplo.pe"));
    expect(account.getSnapshot().phase).toBe("ready");
    expect(JSON.stringify([...documentos.values()])).toContain("sin señal 2");
    expect(account.sinSubirAqui().registros).toBe(0);
    expect(leerCierre()).toBeUndefined();

    // Todo tiene copia menos una foto: basta para preguntar.
    await expect(account.adoptar(sesion("rocco@ejemplo.pe"))).rejects.toMatchObject({ sinCopia: { registros: 0, cambios: false, fotos: 1 } });
    // Con todo copiado se entra como siempre.
    fotos = 0;
    await account.adoptar(sesion("rocco@ejemplo.pe"));
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("flowtracker.v3.account")).toContain("rocco@ejemplo.pe");
  });

  it("si en otra ventana entró otra cuenta, ésta no mezcla ni sube nada y se recarga", async () => {
    const { account } = await import("../controller");
    const { store } = await import("../../state/useStore");
    const { borrarDatosLocales } = await import("../localWipe");
    await borrarDatosLocales();
    await account.adoptar(sesion("ana@ejemplo.pe"));
    expect(account.getSnapshot().phase).toBe("ready");
    recargar.mockClear();
    // La otra ventana: el libro guardado y la sesión son ahora de Rocco.
    localStorage.setItem("flowtracker.v3.owner", "rocco@ejemplo.pe");
    localStorage.setItem("flowtracker.v3.account", JSON.stringify(sesion("rocco@ejemplo.pe")));
    const antes = JSON.stringify([...documentos]);
    store.addMovement(gasto("de Ana, en la ventana vieja") as never);
    await account.syncNow();
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(JSON.stringify([...documentos])).toBe(antes);
    expect(localStorage.getItem("flowtracker.v3.account")).toContain("rocco@ejemplo.pe");
    expect(localStorage.getItem("flowtracker.v3.owner")).toBe("rocco@ejemplo.pe");
    await account.syncNow();
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it("si otra cuenta entra mientras ésta baja lo suyo, no funde, no sube y no marca el libro como propio", async () => {
    const { account } = await import("../controller");
    const { borrarDatosLocales } = await import("../localWipe");
    const { store } = await import("../../state/useStore");
    account.cederSesion();
    await borrarDatosLocales();
    await account.adoptar(sesion("ana@ejemplo.pe"));
    expect(account.getSnapshot().phase).toBe("ready");
    store.addMovement(gasto("de Ana, a medio subir") as never);
    const enCamino = account.syncNow();
    // La otra ventana borra el libro y guarda la sesión de Rocco.
    localStorage.removeItem("flowtracker.v3.owner");
    localStorage.setItem("flowtracker.v3.account", JSON.stringify(sesion("rocco@ejemplo.pe")));
    account.seBorroElLibro();
    const antes = JSON.stringify([...documentos]);
    await enCamino;
    expect(JSON.stringify([...documentos])).toBe(antes);
    expect(localStorage.getItem("flowtracker.v3.owner")).toBeNull();
    expect(localStorage.getItem("flowtracker.v3.account")).toContain("rocco@ejemplo.pe");
    expect(account.getSnapshot().phase).toBe("anonymous");

    // Rocco entra después en esta ventana, que aún tiene en memoria el libro de Ana.
    recargar.mockClear();
    await account.adoptar(sesion("rocco@ejemplo.pe"));
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(JSON.stringify([...documentos])).toBe(antes);
    await borrarDatosLocales();
  });

  it("una sesión que no es la del libro guardado se cierra: la recarga no se repite", async () => {
    const { account } = await import("../controller");
    const { borrarDatosLocales } = await import("../localWipe");
    await borrarDatosLocales();
    localStorage.setItem("flowtracker.v3.owner", "rocco@ejemplo.pe");
    localStorage.setItem("flowtracker.v3.account", JSON.stringify(sesion("ana@ejemplo.pe")));
    recargar.mockClear();
    await account.boot();
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("flowtracker.v3.account")).toBeNull();
    await borrarDatosLocales();
  });

  it("sin constancia de la última subida, un saldo sin movimientos también se pregunta", async () => {
    const { account } = await import("../controller");
    const { store } = await import("../../state/useStore");
    const { FlowStore } = await import("../../state/store");
    const { MemoryAdapter } = await import("../../data/repository");
    localStorage.removeItem("flowtracker.v3.subido");
    const nuevo = new FlowStore(new MemoryAdapter());
    const mirar = vi.spyOn(store, "getSnapshot").mockImplementation(nuevo.getSnapshot);
    const leer = vi.spyOn(store, "documentOf").mockImplementation((id) => nuevo.documentOf(id));
    const estrenado = vi.spyOn(store, "isUntouched").mockImplementation((id) => nuevo.isUntouched(id));
    expect(account.sinSubirAqui()).toEqual({ registros: undefined, cambios: false, deOtraCasa: 0 });
    nuevo.declareFirstBalances({ balances: [{ id: "acc-bank", balanceMinor: 45_000 }] });
    expect(account.sinSubirAqui()).toMatchObject({ registros: undefined, cambios: true });
    [mirar, leer, estrenado].forEach((espia) => espia.mockRestore());
  });

  it("la pantalla dice cuánto hay, sin nombres ni correos", async () => {
    const { OtraCuenta } = await import("../AccountGate");
    const dibujar = (sinCopia: Parameters<typeof OtraCuenta>[0]["sinCopia"]) => renderToStaticMarkup(<OtraCuenta sinCopia={sinCopia} ocupado={false} onVolver={() => {}} onBorrar={() => {}} />);
    const todo = dibujar({ registros: 3, cambios: true, deOtraCasa: 0, fotos: 1 });
    expect(todo).toMatch(/Registros sin subir<\/dt><dd>3/);
    expect(todo).toMatch(/Fotos de vouchers<\/dt><dd>1/);
    expect(todo).toContain("Conservar y volver");
    expect(todo).not.toContain("@");
    expect(dibujar({ registros: undefined, cambios: true, deOtraCasa: 0, fotos: 0 })).toContain("Por comprobar");
  });
});

describe("estado del respaldo", () => {
  it("«al día» solo si se acaba de comprobar", async () => {
    const { resumenDelRespaldo, detalleDeLaCuenta } = await import("../EstadoRespaldo");
    const ahora = new Date("2026-12-24T20:00:00-05:00").getTime();
    const ayer = ahora - 86_400_000;
    expect(resumenDelRespaldo({ alDia: true, fotos: 0 })).toBe("Cuenta al día");
    expect(resumenDelRespaldo({ alDia: false, fotos: 3 })).toBe("Sin actualizar, 3 fotos sin copia");
    expect(detalleDeLaCuenta({ alDia: false, revisado: ayer, fotos: 0 }, ahora)).toMatch(/^Última revisión, ayer/);
    expect(detalleDeLaCuenta({ alDia: false, fotos: 0 }, ahora)).toBe("Sin sincronizar todavía");
  });
});
