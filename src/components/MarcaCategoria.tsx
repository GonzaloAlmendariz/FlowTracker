/* La marca de una categoría: un punto de su color, sin dibujo (Gonzalo,
 * 2026-12-24). El dibujo queda para la subcategoría, así los dos niveles no se
 * confunden. Es decoración: el nombre siempre va escrito al lado. */
import type { CSSProperties } from "react";

export function MarcaCategoria({ color, antes = false }: {
  color: string;
  /** Va delante de un nombre, en la misma línea: deja su espacio. */
  antes?: boolean;
}) {
  return <i className={antes ? "marca-categoria is-antes" : "marca-categoria"} style={{ "--marca": color } as CSSProperties} aria-hidden="true" />;
}
