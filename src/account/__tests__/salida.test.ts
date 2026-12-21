/* Cerrar sesión pregunta por cada cosa que se perdería, y un sí no dura más que
 * ese intento. */
import { describe, expect, it, vi } from "vitest";
import { CambiosSinSubir, CasaSoloAqui, FotosSinCopia } from "../localWipe";
import { SIN_SALIDA, aceptar, intentarSalir, type PermisosDeSalida } from "../salida";

/** Un aparato con fotos, una casa que ya no compartes y cambios sin subir. */
const aparato = () => {
  const borrado = vi.fn();
  const logout = async ({ force, borrarCasas, fotos }: PermisosDeSalida) => {
    if (!fotos) throw new FotosSinCopia(2);
    if (!borrarCasas) throw new CasaSoloAqui(["Casita"]);
    if (!force) throw new CambiosSinSubir();
    borrado();
  };
  return { borrado, logout };
};

describe("cerrar sesión, con sus preguntas", () => {
  it("pregunta una cosa a la vez y sólo borra con todas aceptadas", async () => {
    const { borrado, logout } = aparato();
    let salida = await intentarSalir(logout);
    const vistas = [];
    while (salida.pregunta) {
      vistas.push(salida.pregunta.sobre);
      expect(borrado).not.toHaveBeenCalled();
      salida = await intentarSalir(logout, aceptar(salida));
    }
    expect(vistas).toEqual(["fotos", "casa", "cambios"]);
    expect(borrado).toHaveBeenCalledTimes(1);
    expect(salida).toEqual(SIN_SALIDA);
  });

  it("aceptar borrar la casa y arrepentirse después: la próxima vez se vuelve a preguntar", async () => {
    const { borrado, logout } = aparato();
    const sinFotos = async (permisos: PermisosDeSalida) => logout({ ...permisos, fotos: "borrar" });
    const casa = await intentarSalir(sinFotos);
    const cambios = await intentarSalir(sinFotos, aceptar(casa));
    expect(cambios.pregunta).toEqual({ sobre: "cambios" });
    // Cancela aquí. Otro día toca «Cerrar sesión» otra vez.
    const otroDia = await intentarSalir(sinFotos, aceptar(SIN_SALIDA));
    expect(otroDia.pregunta).toMatchObject({ sobre: "casa", mensaje: expect.stringContaining("Casita") });
    expect(borrado).not.toHaveBeenCalled();
  });

  it("un sí responde sólo por su pregunta", () => {
    expect(aceptar({ permisos: {}, pregunta: { sobre: "cambios" } })).toEqual({ force: true });
    expect(aceptar({ permisos: { fotos: "borrar" }, pregunta: { sobre: "casa", mensaje: "" } })).toEqual({ fotos: "borrar", borrarCasas: true });
  });

  it("otro error no se vuelve pregunta", async () => {
    await expect(intentarSalir(async () => { throw new Error("roto"); })).rejects.toThrow("roto");
  });
});
