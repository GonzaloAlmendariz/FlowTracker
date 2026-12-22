/* Cómo poner la app en la pantalla de inicio del iPhone, antes de crear la
 * cuenta: instalada después, había que entrar otra vez. Los pasos sirven para
 * las dos barras de Safari, la que trae el botón Compartir y la de los tres
 * puntos. */

export function InstallSteps({ email, onUseHere }: {
  /** El correo de la invitación, si se llegó por una: con él espera en la app. */
  email?: string | null;
  onUseHere: () => void;
}) {
  return (
    <div className="gate-install">
      <ol>
        <li>Toca <b>Compartir</b>, el cuadro con una flecha hacia arriba. Si no lo ves, está en los tres puntos junto a la dirección.</li>
        <li>Baja y elige <b>Agregar a pantalla de inicio</b>.</li>
        <li>Toca <b>Agregar</b> y abre FlowTracker desde su ícono.</li>
      </ol>
      {email && <p className="account-gate-note">Ahí entra con <strong>{email}</strong>. La invitación te espera dentro.</p>}
      <button type="button" className="button-secondary" onClick={onUseHere}>Prefiero usarla en Safari</button>
    </div>
  );
}
