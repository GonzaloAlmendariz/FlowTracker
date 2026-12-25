/* La foto de un voucher está solo en el aparato que la tomó. Si el gasto se
 * fusiona o pasa a la casa en otro, aquí tiene que seguir al movimiento nuevo.
 * Archivos inventados. */
import { beforeEach, expect, it, vi } from "vitest";

const filas = new Map<string, { id: string; profileId: string; movementId: string }>();
vi.mock("dexie", () => {
  const tabla = {
    async put(f: never) { filas.set((f as { id: string }).id, f); },
    async bulkPut(fs: never[]) { for (const f of fs) filas.set((f as { id: string }).id, f); },
    async bulkGet(ks: string[]) { return ks.map((k) => filas.get(k)); },
    async bulkDelete(ks: string[]) { ks.forEach((k) => filas.delete(k)); },
    where: () => {
      const con = (claves: string[][]) => {
        const lista = () => [...filas.values()].filter((f) => claves.some(([p, m]) => f.profileId === p && f.movementId === m));
        return { toArray: async () => lista(), sortBy: async () => lista() };
      };
      return { anyOf: con, equals: (clave: string[]) => con([clave]) };
    },
    db: { transaction: (_modo: string, _tabla: unknown, tarea: () => Promise<unknown>) => tarea() }
  };
  class Dexie { version() { return { stores: () => { Object.assign(this, { attachments: tabla }); } }; } }
  return { default: Dexie };
});

const { addAttachment, attachmentsOf, copyAttachments, followMovedAttachments, takeOutAttachments } = await import("../attachments");
const foto = (nombre: string) => new File([nombre], nombre, { type: "application/pdf" });
const nombres = async (id: string) => (await attachmentsOf("yo", id)).map((f) => f.name).sort();
const libro = [{ id: "pan", deletedAt: 1 }, { id: "luz", deletedAt: 1 }, { id: "junto", insteadOf: ["luz", "pan"] }];

beforeEach(async () => { filas.clear(); await addAttachment("yo", "pan", foto("pan.pdf")); });

it("sigue al gasto que ocupó su lugar, una sola vez", async () => {
  await followMovedAttachments("yo", libro);
  await followMovedAttachments("yo", libro);
  expect(await nombres("junto")).toEqual(["pan.pdf"]);
  expect(await nombres("pan")).toEqual(["pan.pdf"]);
});

it("la foto quitada del gasto nuevo no vuelve", async () => {
  await followMovedAttachments("yo", libro);
  await takeOutAttachments((await attachmentsOf("yo", "junto")).map((f) => f.id));
  await followMovedAttachments("yo", libro);
  expect(await nombres("junto")).toEqual([]);
});

it("la que se quitó al pasar el gasto a la casa tampoco", async () => {
  await addAttachment("yo", "pan", foto("otra.pdf"));
  const quitada = (await attachmentsOf("yo", "pan")).find((f) => f.name === "pan.pdf")!;
  await copyAttachments("yo", ["pan"], "junto", [quitada.id]);
  await followMovedAttachments("yo", libro);
  expect(await nombres("junto")).toEqual(["otra.pdf"]);
});

it("un gasto que sigue en el libro conserva la suya sin copiarla", async () => {
  await followMovedAttachments("yo", [{ id: "pan" }, { id: "luz", deletedAt: 1 }, { id: "junto", insteadOf: ["luz", "pan"] }]);
  expect(await nombres("junto")).toEqual([]);
});
