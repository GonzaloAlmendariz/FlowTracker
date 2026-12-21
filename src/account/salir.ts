/* Lo que hay que decirle a alguien antes de que salga y pierda algo. */

/** Salir de una casa con algo sin subir: después ya no hay cómo subirlo. */
export class SalirSinSubir extends Error {
  constructor() {
    super("Lo último que anotaste todavía no subió, y si sales ahora la otra persona no lo verá. Revisa tu conexión e inténtalo otra vez.");
    this.name = "SalirSinSubir";
  }
}

/** Una casa de la que ya no formas parte no está en tu cuenta: la única copia es
 *  la de este aparato, y cerrar sesión la borraría sin forma de recuperarla. */
export const casaSoloAqui = (casas: string[]): Error => new Error(
  `Lo anotado en ${casas.join(" y ")} sólo está en este aparato, porque ya no formas parte de esa casa. Antes de cerrar sesión, ábrela en Ajustes › Perfiles y elige "Seguir por mi cuenta" para conservarla o "Quitar de este aparato" para borrarla.`
);
