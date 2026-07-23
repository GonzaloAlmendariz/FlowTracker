import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function PersonalSyncQr({ value }: { value: string }) {
  const [source, setSource] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setSource("");
    setFailed(false);
    void QRCode.toDataURL(value, {
      width: 272,
      margin: 2,
      errorCorrectionLevel: "M"
    }).then((next) => {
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
