/* El dibujo de una categoría, un medio, una cuenta o una meta (Gonzalo,
 * 2026-12-23: íconos de dos tonos). Recibe el emoji guardado: si es de fábrica
 * pinta su dibujo y, si no, el emoji tal cual. Mide 1em, así que ocupa el mismo
 * sitio que la letra que reemplaza; el color sale de `--tono` (37-elementos-
 * visuales.css). Es decoración: el nombre siempre va escrito al lado. */
import type { ReactNode } from "react";
import { glyphOf } from "../visual-kit/categoryGlyphs";
import { PHOSPHOR_DUOTONE } from "../visual-kit/phosphorDuotone";

export function Glifo({ emoji, fallback = null, antes = false }: {
  emoji?: string;
  /** Lo que se pinta si no hay emoji. */
  fallback?: ReactNode;
  /** Va delante de un nombre, en la misma línea: deja su espacio. */
  antes?: boolean;
}) {
  if (!emoji) return <>{fallback}</>;
  const glyph = glyphOf(emoji);
  if (!glyph) return antes ? <><span aria-hidden="true">{emoji}</span> </> : <>{emoji}</>;
  const [fill, line] = PHOSPHOR_DUOTONE[glyph.icon];
  return (
    <svg className={antes ? "glifo is-antes" : "glifo"} viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" focusable="false">
      <path className="glifo-relleno" d={fill} />
      <path d={line} />
    </svg>
  );
}
