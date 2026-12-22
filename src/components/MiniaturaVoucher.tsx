/* La miniatura de un voucher, igual en el formulario y en Ajustes: la foto
 * recortada desde arriba (ahí va el nombre del comercio) o, si es un PDF o el
 * navegador no sabe dibujarla, una hoja con su tipo. */
import { useEffect, useState } from "react";
import { IconDocument, IconPhoto } from "../visual-kit/icons";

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

/** `url` llega ya creada: quien la muestra también la abre. */
export function MiniaturaVoucher({ type, url }: { type: string; url?: string }) {
  const [fallo, setFallo] = useState(false);
  useEffect(() => setFallo(false), [url]);
  if (type.startsWith("image/") && !fallo) return url ? <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFallo(true)} /> : null;
  return <span className="miniatura-hoja" aria-hidden="true">{type === "application/pdf" ? <><IconDocument />PDF</> : <><IconPhoto />Foto</>}</span>;
}
