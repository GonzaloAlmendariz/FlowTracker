/* Cómo poner la app en la pantalla de inicio del iPhone, antes de crear la
 * cuenta: instalada después, había que entrar otra vez. Los pasos sirven para
 * las dos barras de Safari, la que trae el botón Compartir y la de los tres
 * puntos. Cada paso enseña el ícono que hay que buscar. */
import { Share, SquarePlus } from "../vendor/lucide-react";

export function InstallSteps({ email, onUseHere }: {
  /** El correo de la invitación, si se llegó por una: con él espera en la app. */
  email?: string | null;
  onUseHere: () => void;
}) {
  return (
    <div className="entrada-instalar">
      <ol>
        <li><span className="entrada-paso" aria-hidden="true"><Share size={20} strokeWidth={1.8} /></span>
          <p>Toca <b>Compartir</b><small>Si no lo ves, está en los tres puntos junto a la dirección.</small></p></li>
        <li><span className="entrada-paso" aria-hidden="true"><SquarePlus size={20} strokeWidth={1.8} /></span>
          <p>Elige <b>Agregar a pantalla de inicio</b><small>Baja un poco en la lista para encontrarlo.</small></p></li>
        <li><img className="entrada-paso" src="/icons/apple-touch-icon.png" alt="" width={40} height={40} />
          <p>Toca <b>Agregar</b> y abre FlowTracker desde su ícono
            {email && <small>Entra con <strong>{email}</strong>. La invitación te espera dentro.</small>}</p></li>
      </ol>
      <div className="entrada-otras">
        <button type="button" className="button-secondary" onClick={onUseHere}>Prefiero usarla en Safari</button>
      </div>
    </div>
  );
}
