import { useEffect, useState } from "react";

export function PersonalSyncQr({ value }: { value: string }) {
  const [source, setSource] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setSource("");
    setFailed(false);
    /* La librería del QR (~70 kB) se carga sólo cuando se dibuja uno: antes viajaba
       con la app entera para una pantalla que se abre una vez al conectar el teléfono. */
    void import("qrcode").then(({ default: QRCode }) => QRCode.toDataURL(value, {
      width: 272,
      margin: 2,
      errorCorrectionLevel: "M"
    })).then((next) => {
      if (current) setSource(next);
    }).catch(() => {
      if (current) setFailed(true);
    });
    return () => {
      current = false;
    };
  }, [value]);

  return (
    <figure className="personal-sync-qr">
      <div className="personal-sync-qr-frame" aria-busy={!source && !failed}>
        {source
          ? <img src={source} alt="" aria-hidden="true" />
          : failed
            ? <span role="alert">No pudimos dibujar el QR.</span>
            : <span role="status">Creando QR…</span>}
      </div>
      <figcaption>
        <strong>Escanéalo con la cámara del teléfono</strong>
        <span>No necesitas instalar otra app.</span>
      </figcaption>
    </figure>
  );
}
