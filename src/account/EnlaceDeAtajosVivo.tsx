/* Inicio: tras cambiar la contraseña o cerrar las otras sesiones, avisa que el
 * enlace de los atajos sigue activo. Sólo si lo está. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { account } from "./controller";
import { alCambiarEnlacePorRevisar, enlacePorRevisar, enlaceRevisado, queCambio } from "./enlaceVivo";
import { IconWarning } from "../visual-kit/icons";

export function EnlaceDeAtajosVivo({ onRevisar, inicial = false }: { onRevisar: () => void; /** Para la prueba de la pantalla. */ inicial?: boolean }) {
  const porRevisar = useSyncExternalStore(alCambiarEnlacePorRevisar, enlacePorRevisar, enlacePorRevisar);
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const conCuenta = estado.phase === "ready";
  const [activo, setActivo] = useState(inicial);
  useEffect(() => {
    if (!porRevisar || !conCuenta) return;
    let vivo = true;
    account.captureKeyStatus()
      .then((s) => { if (!vivo) return; if (s.active) setActivo(true); else enlaceRevisado(); })
      .catch(() => { /* sin red: se pregunta en la próxima visita */ });
    return () => { vivo = false; };
  }, [porRevisar, conCuenta]);
  if (!porRevisar || !activo) return null;
  return (
    <div className="device-notices">
      <div className="device-notice is-enlace" role="status">
        <span className="enlace-aviso-icono"><IconWarning aria-hidden="true" /></span>
        <span><strong>Tus atajos siguen activos</strong> {queCambio(porRevisar.motivo)}, pero su enlace funciona aparte.</span>
        <span className="device-notice-actions">
          <button type="button" className="button-secondary" onClick={enlaceRevisado}>Dejarlo así</button>
          <button type="button" className="button-primary" onClick={onRevisar}>Revisar</button>
        </span>
      </div>
    </div>
  );
}
