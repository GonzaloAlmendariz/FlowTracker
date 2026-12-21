/* Ajustes › Cuenta › invitaciones que te mandaron. Aquí queda la que se dejó
 * con "Ahora no" y la que no se pudo aceptar, hasta que venza. */
import { useCallback, useEffect, useState } from "react";
import { account } from "./controller";
import { publishAviso, mensajeParaLaPersona, type InvitacionRecibida } from "./session";

export function ReceivedInvitations() {
  const [recibidas, setRecibidas] = useState<InvitacionRecibida[]>([]);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [error, setError] = useState("");
  const cargar = useCallback(() => { account.receivedInvitations().then(setRecibidas).catch(() => setRecibidas([])); }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const unirme = async (inv: InvitacionRecibida) => {
    if (ocupada) return;
    setOcupada(inv.id); setError("");
    try {
      const nombre = await account.acceptInvitation({ id: inv.id });
      publishAviso({ message: `Ya formas parte de ${nombre}.`, enterProfile: true });
    } catch (causa) {
      setError(mensajeParaLaPersona(causa, "No se pudo aceptar la invitación."));
    } finally {
      setOcupada(null);
      cargar();
    }
  };
  return <ReceivedList recibidas={recibidas} ocupada={ocupada} error={error} onJoin={(inv) => void unirme(inv)} />;
}

export function ReceivedList({ recibidas, ocupada, error, onJoin }: { recibidas: InvitacionRecibida[]; ocupada: string | null; error?: string; onJoin: (inv: InvitacionRecibida) => void }) {
  if (recibidas.length === 0 && !error) return null;
  return (
    <div className="account-houses">
      <h3>Te invitaron</h3>
      <ul className="account-house">
        {recibidas.map((inv) => (
          <li key={inv.id}>
            <span>{inv.label}, de {inv.inviterName ?? "alguien"}{inv.inviterEmail && inv.inviterEmail !== inv.inviterName ? ` (${inv.inviterEmail})` : ""}. Vence el {new Date(inv.expiresAt).toLocaleDateString("es-PE")}.</span>
            <button className="button-secondary" type="button" disabled={ocupada != null} onClick={() => onJoin(inv)}>{ocupada === inv.id ? "Uniéndote…" : `Unirme a ${inv.label}`}</button>
          </li>
        ))}
      </ul>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
