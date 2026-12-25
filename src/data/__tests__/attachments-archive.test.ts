/* Las fotos de los vouchers: bajarlas, volver a ponerlas, y que cerrar sesión
 * no las borre sin preguntar. Archivos inventados. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const bases = new Map<string, Map<string, Map<string, unknown>>>();
vi.mock("dexie", () => {
  class Tabla {
    constructor(private base: string, private nombre: string) {}
    private get m() { const b = bases.get(this.base) ?? new Map(); bases.set(this.base, b); const t = b.get(this.nombre) ?? new Map(); b.set(this.nombre, t); return t as Map<string, never>; }
    async put(f: { id?: string; key?: string }) { this.m.set((f.id ?? f.key)!, f as never); }
    async bulkPut(fs: { id: string }[]) { for (const f of fs) this.m.set(f.id, f as never); }
    async count() { return this.m.size; }
    async toArray() { return [...this.m.values()]; }
    async delete(k: string) { this.m.delete(k); }
    async bulkGet(ks: string[]) { return ks.map((k) => this.m.get(k)); }
    async bulkDelete(ks: string[]) { ks.forEach((k) => this.m.delete(k)); }
    orderBy() { return this; }
  }
  class Dexie {
    constructor(private base: string) {}
    version() { return { stores: (e: Record<string, string>) => { for (const t of Object.keys(e)) (this as unknown as Record<string, unknown>)[t] = new Tabla(this.base, t); } }; }
  }
  return { default: Dexie };
});
class Almacen {
  [clave: string]: unknown;
  getItem(k: string) { return Object.hasOwn(this, k) ? String(this[k]) : null; }
  setItem(k: string, v: string) { this[k] = String(v); }
  removeItem(k: string) { delete this[k]; }
}
vi.stubGlobal("localStorage", new Almacen());
vi.stubGlobal("sessionStorage", new Almacen());
vi.stubGlobal("window", globalThis);
vi.stubGlobal("navigator", { onLine: true });
vi.stubGlobal("location", { reload: vi.fn(), origin: "https://flowtracker.example", protocol: "https:", hash: "" });
vi.stubGlobal("indexedDB", { deleteDatabase: (nombre: string) => { bases.delete(nombre); const p: { onsuccess?: () => void } = {}; queueMicrotask(() => p.onsuccess?.()); return p; } });
vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => String(url).endsWith("/logout") ? new Response(null, { status: 204 })
  : new Response(JSON.stringify((init?.method ?? "GET") === "GET" ? { registry: null, documents: [], houses: [] } : { saved: [] }), { status: 200, headers: { "Content-Type": "application/json" } })));

const { addAttachment, allAttachments, putAttachments, takeOutAttachments, countAttachments } = await import("../attachments");
const { archivoDeFotos, restaurarFotos } = await import("../attachmentsArchive");
const { textoRestauradas } = await import("../../components/VoucherPhotos");
const { crearZip, crc32, leerZip } = await import("../../lib/zip");
const FOTOS = "flowtracker-attachments";
const foto = (texto: string, tipo = "application/pdf") => new File([texto], "boleta.pdf", { type: tipo });

describe("el ZIP", () => {
  it("vuelve igual, con acentos en los nombres", async () => {
    const entradas = [{ nombre: "Fotos/Café Ñandú.jpg", contenido: new Blob([new Uint8Array([0, 255, 80, 75, 5, 6])]) }, { nombre: "vacío.txt", contenido: new Blob([]) }];
    const leidas = await leerZip(await crearZip(entradas));
    expect(leidas.map((e) => e.nombre)).toEqual(entradas.map((e) => e.nombre));
    expect([...new Uint8Array(await leidas[0].contenido.arrayBuffer())]).toEqual([0, 255, 80, 75, 5, 6]);
  });
  it("usa el CRC estándar, para que lo abra cualquier programa", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
  it("rechaza lo ajeno y lo dañado", async () => {
    await expect(leerZip(new Blob(["hola"]))).rejects.toThrow("no es de FlowTracker");
    const bytes = new Uint8Array(await (await crearZip([{ nombre: "a.txt", contenido: new Blob(["contenido"]) }])).arrayBuffer());
    bytes[37] ^= 1;
    await expect(leerZip(new Blob([bytes]))).rejects.toThrow("dañado");
  });
});

describe("las fotos en archivo", () => {
  beforeEach(() => { bases.delete(FOTOS); });

  it("todo lo que se puede adjuntar vuelve, sea cual sea el formato", async () => {
    const tipos = ["application/pdf", "image/jpeg", "image/avif", "image/bmp", "image/tiff", "image/heif"];
    for (const [i, tipo] of tipos.entries()) expect(await addAttachment("p1", `mov-${i}`, foto(tipo, tipo))).toEqual({ ok: true });
    const { archivo } = await archivoDeFotos(() => null);
    expect((await leerZip(archivo)).some((e) => e.nombre.endsWith(".avif"))).toBe(true);
    bases.delete(FOTOS);
    expect(await restaurarFotos(archivo)).toEqual({ puestas: tipos.length, omitidas: 0 });
    expect((await allAttachments()).map((a) => a.type).sort()).toEqual([...tipos].sort());
  });

  it("vuelve la foto de un gasto con un emoji justo donde se corta el nombre", async () => {
    await addAttachment("p1", "mov-1", foto("uno"));
    const { archivo } = await archivoDeFotos(() => ({ movements: [{ id: "mov-1", date: "2026-12-20", note: `${"a".repeat(39)}🎁 regalo` }] }) as never);
    expect(await restaurarFotos(archivo)).toEqual({ puestas: 1, omitidas: 0 });
    // Uno descargado antes de esta corrección, con el emoji partido.
    const fila = { archivo: "Fotos/a\ud83c 1.pdf", id: "x", profileId: "p1", movementId: "mov-1", name: "a", type: "application/pdf", createdAt: 1 };
    const viejo = await crearZip([{ nombre: fila.archivo, contenido: new Blob(["a"]) }, { nombre: "flowtracker-fotos.json", contenido: new Blob([JSON.stringify({ schema: "flowtracker.voucher-photos", version: 1, fotos: [fila] })]) }]);
    expect(await restaurarFotos(viejo)).toEqual({ puestas: 1, omitidas: 0 });
  });

  it("un SVG no se adjunta, y si el archivo trae uno se dice", async () => {
    expect(await addAttachment("p1", "mov-1", foto("<svg/>", "image/svg+xml"))).toMatchObject({ ok: false });
    const fila = (id: string, type: string) => ({ archivo: `Fotos/${id}`, id, profileId: "p1", movementId: "m", name: id, type, createdAt: 1 });
    const zip = await crearZip([{ nombre: "Fotos/a", contenido: new Blob(["a"]) }, { nombre: "Fotos/b", contenido: new Blob(["b"]) },
      { nombre: "flowtracker-fotos.json", contenido: new Blob([JSON.stringify({ schema: "flowtracker.voucher-photos", version: 1, fotos: [fila("a", "image/png"), fila("b", "image/svg+xml")] })]) }]);
    const r = await restaurarFotos(zip);
    expect(r).toEqual({ puestas: 1, omitidas: 1 });
    expect(textoRestauradas(r)).toBe("1 foto restaurada. 1 no se pudo agregar y sigue en el archivo que descargaste.");
  });

  it("bajan todas y vuelven a su movimiento, sin repetirse", async () => {
    await addAttachment("p1", "mov-1", foto("uno"));
    await addAttachment("p2", "mov-2", foto("dos"));
    /* Y cuál es copia de cuál: sin eso, la galería la repetía al restaurar. */
    const primera = (await allAttachments()).find((f) => f.movementId === "mov-1")!;
    await putAttachments([{ ...primera, id: "copia", movementId: "mov-3", copyOf: primera.id }]);
    const antes = await allAttachments();
    const { archivo, cuantas } = await archivoDeFotos((id) => id === "p1" ? { movements: [{ id: "mov-1", date: "2026-12-20", note: "Bodega: \"La/Esquina\"" }] } as never : null);
    expect(cuantas).toBe(3);
    expect((await leerZip(archivo)).some((e) => e.nombre === "Fotos/2026-12-20 Bodega La Esquina 1.pdf" || e.nombre === "Fotos/2026-12-20 Bodega La Esquina 2.pdf")).toBe(true);

    bases.delete(FOTOS);
    expect(await restaurarFotos(archivo)).toEqual({ puestas: 3, omitidas: 0 });
    expect(await restaurarFotos(archivo)).toEqual({ puestas: 3, omitidas: 0 });
    const despues = await allAttachments();
    const forma = async (fs: typeof antes) => Promise.all([...fs].sort((a, b) => a.id.localeCompare(b.id)).map(async ({ blob, ...f }) => ({ ...f, texto: await blob.text(), tipo: blob.type })));
    expect(await forma(despues)).toEqual(await forma(antes));
  });

  it("no acepta un archivo sin la lista ni un tipo que no sea foto o PDF", async () => {
    await expect(restaurarFotos(await crearZip([{ nombre: "x.jpg", contenido: new Blob(["x"]) }]))).rejects.toThrow("no contiene fotos");
    const lista = { schema: "flowtracker.voucher-photos", fotos: [{ archivo: "x.html", id: "a", profileId: "p", movementId: "m", name: "x", type: "text/html", createdAt: 1 }] };
    await expect(restaurarFotos(await crearZip([{ nombre: "x.html", contenido: new Blob(["<b>"]) }, { nombre: "flowtracker-fotos.json", contenido: new Blob([JSON.stringify(lista)]) }]))).rejects.toThrow("no contiene fotos");
    expect(await countAttachments()).toBe(0);
  });
});

describe("cerrar sesión con fotos en el aparato", () => {
  const sesion = { token: "tok", email: "ana@prueba.pe", expiresAt: Date.now() + 1e9, remember: true };
  beforeEach(async () => { bases.delete(FOTOS); await addAttachment("p1", "mov-1", foto("uno")); });

  it("no borra nada hasta que la persona decide, y entonces sí", async () => {
    const { account } = await import("../../account/controller");
    await account.adoptar(sesion);
    await expect(account.logout()).rejects.toMatchObject({ name: "FotosSinCopia", cuantas: 1 });
    await expect(account.logout({ force: true })).rejects.toMatchObject({ name: "FotosSinCopia" });
    expect(await countAttachments()).toBe(1);
    expect(localStorage.getItem("flowtracker.v3.account")).toBeTruthy();
    await account.logout({ fotos: "borrar" });
    expect(await countAttachments()).toBe(0);
  });

  it("al elegir otra contraseña desde el correo se quedan, y otra cuenta solo las borra si lo acepta", async () => {
    const { account } = await import("../../account/controller");
    await account.adoptar(sesion);
    await account.logout({ fotos: "conservar" });
    expect(await countAttachments()).toBe(1);
    expect(Object.keys(localStorage).filter((k) => k.startsWith("flowtracker.v3.profile."))).toEqual([]);
    const otra = { ...sesion, email: "otra@prueba.pe" };
    await expect(account.adoptar(otra)).rejects.toMatchObject({ name: "OtraCuentaSinCopia", sinCopia: { fotos: 1 } });
    expect(await countAttachments()).toBe(1);
    await account.adoptar(otra, { borrarAjenos: true });
    expect(await countAttachments()).toBe(0);
  });
});

it("quitar un voucher devuelve su archivo, y reponerlo lo deja igual", async () => {
  bases.clear();
  await addAttachment("ana", "gasto", new File(["boleta"], "boleta.pdf", { type: "application/pdf" }));
  const [antes] = await allAttachments();
  const quitados = await takeOutAttachments([antes!.id, "no-existe"]);
  expect(quitados).toEqual([antes]);
  expect(await countAttachments()).toBe(0);
  await putAttachments(quitados);
  expect(await allAttachments()).toEqual([antes]);
});
