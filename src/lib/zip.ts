/* Un ZIP sin comprimir, lo justo para bajar varias fotos en un archivo que
 * cualquier teléfono o computadora abre, y para volver a leer ESE archivo.
 *
 * Sin comprimir a propósito: las fotos ya son JPEG y no se achican, y así no
 * hace falta una dependencia. Sólo lee lo que este mismo módulo escribe
 * (entradas guardadas tal cual); cualquier otro ZIP se rechaza. */

export interface EntradaZip { nombre: string; contenido: Blob }

const TABLA = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  return tabla;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLA[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const FIN = 0x06054b50;
/** Bit 11: los nombres van en UTF-8. */
const UTF8 = 0x0800;
/** 1 de enero de 1980, la fecha más vieja que admite el formato. */
const FECHA = 0x0021;
const MAXIMO = 0xffffffff;

const bloque = (largo: number, escribir: (v: DataView<ArrayBuffer>) => void): ArrayBuffer => {
  const buffer = new ArrayBuffer(largo);
  escribir(new DataView(buffer));
  return buffer;
};

export async function crearZip(entradas: EntradaZip[]): Promise<Blob> {
  const cuerpo: BlobPart[] = [];
  const indice: BlobPart[] = [];
  let desde = 0;
  let largoIndice = 0;
  for (const { nombre, contenido } of entradas) {
    const texto = new TextEncoder().encode(nombre) as Uint8Array<ArrayBuffer>;
    const crc = crc32(new Uint8Array(await contenido.arrayBuffer()));
    const comun = (v: DataView, en: number) => {
      v.setUint16(en, 20, true); v.setUint16(en + 2, UTF8, true); v.setUint16(en + 4, 0, true);
      v.setUint16(en + 6, 0, true); v.setUint16(en + 8, FECHA, true);
      v.setUint32(en + 10, crc, true); v.setUint32(en + 14, contenido.size, true); v.setUint32(en + 18, contenido.size, true);
      v.setUint16(en + 22, texto.length, true);
    };
    cuerpo.push(bloque(30, (v) => { v.setUint32(0, LOCAL, true); comun(v, 4); }), texto, contenido);
    const inicio = desde;
    indice.push(bloque(46, (v) => { v.setUint32(0, CENTRAL, true); v.setUint16(4, 20, true); comun(v, 6); v.setUint32(42, inicio, true); }), texto);
    desde += 30 + texto.length + contenido.size;
    largoIndice += 46 + texto.length;
    if (desde + largoIndice > MAXIMO || entradas.length > 0xffff) throw new Error("Son demasiadas fotos para un solo archivo.");
  }
  const fin = bloque(22, (v) => {
    v.setUint32(0, FIN, true); v.setUint16(8, entradas.length, true); v.setUint16(10, entradas.length, true);
    v.setUint32(12, largoIndice, true); v.setUint32(16, desde, true);
  });
  return new Blob([...cuerpo, ...indice, fin], { type: "application/zip" });
}

export async function leerZip(archivo: Blob): Promise<EntradaZip[]> {
  const ajeno = () => new Error("Ese archivo no es de FlowTracker.");
  if (archivo.size < 22) throw ajeno();
  const fin = new DataView(await archivo.slice(archivo.size - 22).arrayBuffer());
  if (fin.getUint32(0, true) !== FIN) throw ajeno();
  const cuantas = fin.getUint16(10, true);
  const largo = fin.getUint32(12, true);
  const desde = fin.getUint32(16, true);
  if (desde + largo + 22 !== archivo.size) throw ajeno();
  const indice = new DataView(await archivo.slice(desde, desde + largo).arrayBuffer());
  const salida: EntradaZip[] = [];
  let en = 0;
  for (let i = 0; i < cuantas; i += 1) {
    if (en + 46 > largo || indice.getUint32(en, true) !== CENTRAL || indice.getUint16(en + 10, true) !== 0) throw ajeno();
    const crc = indice.getUint32(en + 16, true);
    const tamano = indice.getUint32(en + 24, true);
    const largoNombre = indice.getUint16(en + 28, true);
    const inicio = indice.getUint32(en + 42, true) + 30 + largoNombre;
    if (en + 46 + largoNombre > largo || inicio + tamano > desde) throw ajeno();
    const nombre = new TextDecoder().decode(new Uint8Array(indice.buffer, en + 46, largoNombre));
    const contenido = archivo.slice(inicio, inicio + tamano);
    if (crc32(new Uint8Array(await contenido.arrayBuffer())) !== crc) throw new Error("El archivo está dañado: descárgalo otra vez.");
    salida.push({ nombre, contenido });
    en += 46 + largoNombre + indice.getUint16(en + 30, true) + indice.getUint16(en + 32, true);
  }
  return salida;
}
