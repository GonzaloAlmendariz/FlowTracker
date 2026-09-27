/* Y9 · Un documento de un esquema más nuevo (otro aparato con la app ya
 * actualizada) no pasaba `isValidDocumentShape` —exige `schemaVersion: 3`—,
 * caía en un `continue` mudo y el evento quedaba aceptado en el checkpoint:
 * ese cambio no volvía nunca a este aparato, ni siquiera tras actualizarlo.
 * Ahora se lanza ANTES del commit: el cursor no avanza, la pantalla dice que
 * hay que actualizar, y al actualizar el cambio entra. */
import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION, type ProfileDocument } from "../../data/model";
import { isValidDocumentShape } from "../../data/schema";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../../data/repository";
import { revisarEsquema } from "../schemaGate";

const doc = () => new FlowStore(new MemoryAdapter()).getSnapshot().document;

describe("puerta de esquema de lo que llega de otro aparato", () => {
  it("un documento de un esquema más nuevo no se descarta: se detiene y pide actualizar", () => {
    const nuevo = { ...doc(), meta: { ...doc().meta, schemaVersion: SCHEMA_VERSION + 1 } } as unknown as ProfileDocument;
    expect(() => revisarEsquema(nuevo, isValidDocumentShape)).toThrow(/versión más nueva de FlowTracker/);
  });

  it("uno del esquema vigente y bien formado pasa", () => {
    const d = doc();
    expect(revisarEsquema(d, isValidDocumentShape)).toBe(true);
  });

  it("uno mal formado del esquema vigente se salta (no traba la sync)", () => {
    expect(revisarEsquema({ ...doc(), movements: "no es una lista" }, isValidDocumentShape)).toBe(false);
  });
});
