/* U8.3 · Las descargas (respaldo, respaldo de emergencia, CSV) revocaban la
 * URL del archivo justo después de `click()`. En Safari y Firefox la descarga
 * arranca después, y con la URL ya revocada puede no bajar nada: justo en el
 * respaldo de emergencia, cuando más importa. Ahora se revoca un rato después. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { descargarArchivo } from "../download";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("descargar un archivo", () => {
  it("no revoca la URL en el mismo instante del clic, sí más tarde", () => {
    vi.useFakeTimers();
    const orden: string[] = [];
    vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => orden.push("revocar") });
    vi.stubGlobal("document", { createElement: () => ({ click: () => orden.push("clic") }) });

    descargarArchivo("hola", "a.json", "application/json");
    expect(orden).toEqual(["clic"]);

    vi.advanceTimersByTime(60_000);
    expect(orden).toEqual(["clic", "revocar"]);
  });
});
