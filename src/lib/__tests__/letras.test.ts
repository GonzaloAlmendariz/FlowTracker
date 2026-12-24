import { describe, expect, it } from "vitest";
import { primeraLetra, recortar } from "../letras";
import { normalizeTags } from "../../data/model";
import { iniciales } from "../../components/ProfileSwitcher";
import { issuerMonogram } from "../../components/TaskPrimitives";

describe("cortar un texto por letras enteras", () => {
  it("la inicial de un nombre con emoji es el emoji completo", () => {
    expect(primeraLetra(" 🏠 Casa")).toBe("🏠");
    expect(primeraLetra("👩‍👧 Familia")).toBe("👩‍👧");
    expect(primeraLetra("Ñandú")).toBe("Ñ");
    expect(primeraLetra("  ")).toBe("");
    expect(iniciales("🏠 Casa")).toBe("🏠C");
    expect(issuerMonogram(undefined, "💳 Viajes")).toBe("💳V");
  });

  it("recorta sin partir un emoji ni pasar del largo", () => {
    expect(recortar("abcdef", 3)).toBe("abc");
    expect(recortar("ab🎁", 3)).toBe("ab");
    expect(recortar("ab🎁", 4)).toBe("ab🎁");
    expect(normalizeTags(`${"a".repeat(23)}🎁`)).toEqual(["a".repeat(23)]);
  });
});
