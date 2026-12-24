/* Cortar un texto por letras enteras. `texto[0]` o `slice` parten un emoji por
 * la mitad: «🏠 Casa» salía con «�» de inicial, y una nota cortada así daba a
 * la foto de un voucher un nombre que después no se encontraba al restaurarla. */
const separador = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("es-PE", { granularity: "grapheme" }) : undefined;

const letras = (texto: string): string[] => (separador ? [...separador.segment(texto)].map((parte) => parte.segment) : [...texto]);

/** Las primeras letras de un texto, hasta donde quepan enteras en `largo`. */
export const recortar = (texto: string, largo: number): string => {
  if (texto.length <= largo) return texto;
  let out = "";
  for (const letra of letras(texto)) { if (out.length + letra.length > largo) break; out += letra; }
  return out;
};

/** La primera letra, o el emoji completo con que empieza. */
export const primeraLetra = (texto: string): string => letras(texto.trim())[0] ?? "";
