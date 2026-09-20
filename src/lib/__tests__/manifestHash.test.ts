import { describe, expect, it } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/* El sello del manifiesto tiene que poder recalcularlo cualquiera.
 *
 * Hasta el 2026-09-19 `manifest_hash` era un literal escrito a mano: el
 * compilador lo copiaba a los artefactos y el validador sólo comprobaba que
 * todos llevaran el mismo string. Nadie verificaba que fuese el sha256 de nada,
 * y de hecho no lo era — el valor declarado no tenía relación con el contenido.
 *
 * Esta prueba reimplementa la receta desde cero, a propósito: si algún día el
 * compilador la cambia sin querer, aquí se nota. */
const stable = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value as object).sort().map((k) => [k, stable((value as Record<string, unknown>)[k])]));
  }
  return value;
};
const withoutHashes = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(withoutHashes);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => key !== "manifest_hash")
        .map(([key, inner]) => [key, withoutHashes(inner)])
    );
  }
  return value;
};

const manifest = JSON.parse(fs.readFileSync(path.resolve("identity.json"), "utf8"));
const recompute = (doc: unknown) => `sha256:${crypto.createHash("sha256").update(JSON.stringify(stable(withoutHashes(doc)))).digest("hex")}`;

describe("el sello del manifiesto es reproducible", () => {
  it("el manifest_hash declarado ES el sha256 de su propio contenido", () => {
    expect(manifest.identity.manifest_hash).toBe(recompute(manifest));
  });

  it("cambiar cualquier cosa del manifiesto cambia el sello", () => {
    const tampered = { ...manifest, identity: { ...manifest.identity, version: `${manifest.identity.version}-x` } };
    expect(recompute(tampered)).not.toBe(recompute(manifest));
  });

  it("escribir el sello NO cambia el sello: por eso la receta lo excluye", () => {
    const rewritten = { ...manifest, identity: { ...manifest.identity, manifest_hash: "sha256:0000" } };
    expect(recompute(rewritten)).toBe(recompute(manifest));
  });

  it("todos los espejos declaran el mismo sello que el documento", () => {
    const seals = JSON.stringify(manifest).match(/"manifest_hash":"[^"]+"/g) ?? [];
    expect(new Set(seals).size).toBe(1);
    expect(seals.length).toBeGreaterThan(1);
  });
});
