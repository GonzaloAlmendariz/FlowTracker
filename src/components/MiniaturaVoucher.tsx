/* La cara de un voucher, igual en el formulario, en el detalle y en Ajustes: la
 * foto recortada desde arriba (ahí va el nombre del comercio) o, si es un PDF o
 * el navegador no sabe dibujarla, una boleta con los datos del gasto. */
import { useEffect, useState, type CSSProperties } from "react";
import { IconDocument, IconPhoto } from "../visual-kit/icons";
import type { DatosVoucher } from "./voucherDatos";
import { Glifo } from "./Glifo";

export function useUrlDe(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) { setUrl(undefined); return; }
    const nueva = URL.createObjectURL(blob);
    setUrl(nueva);
    return () => URL.revokeObjectURL(nueva);
  }, [blob]);
  return url;
}

const conColor = (color?: string) => (color ? ({ "--voucher-color": color } as CSSProperties) : undefined);

/** El sello de la categoría sobre el papel. */
export function SelloVoucher({ datos }: { datos: DatosVoucher }) {
  if (!datos.color && !datos.emoji) return null;
  return <span className="voucher-sello" style={conColor(datos.color)} aria-hidden="true"><Glifo emoji={datos.emoji} /></span>;
}

/** La boleta dibujada: sello, renglones, total y el borde picado de abajo. */
function Boleta({ esPdf, datos }: { esPdf: boolean; datos?: DatosVoucher }) {
  return (
    <span className="voucher-boleta" style={conColor(datos?.color)} aria-hidden="true">
      <span className="voucher-boleta-papel">
        <span className="voucher-boleta-sello"><Glifo emoji={datos?.emoji} fallback={(esPdf ? <IconDocument /> : <IconPhoto />)} /></span>
        <strong>{datos?.titulo ?? "Voucher"}</strong>
        <i /><i /><i />
        <b>{datos?.monto ?? (esPdf ? "PDF" : "Foto")}</b>
      </span>
      <em>{esPdf ? "PDF" : "Foto"}</em>
    </span>
  );
}

/** `url` llega ya creada: quien la muestra también la abre. */
export function MiniaturaVoucher({ type, url, datos }: { type: string; url?: string; datos?: DatosVoucher }) {
  const [fallo, setFallo] = useState(false);
  useEffect(() => setFallo(false), [url]);
  if (type.startsWith("image/") && !fallo) return url ? <img src={url} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFallo(true)} /> : null;
  return <Boleta esPdf={type === "application/pdf"} datos={datos} />;
}
