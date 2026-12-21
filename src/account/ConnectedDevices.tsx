/* Ajustes › Cuenta › Aparatos conectados: dónde está abierta la sesión, para
 * reconocer el teléfono perdido y cerrarlo sin tocar los demás. */
import { useCallback, useEffect, useState } from "react";
import { account } from "./controller";
import { mensajeParaLaPersona, type AparatoConectado } from "./session";

const cuando = (ms: number, ahora = Date.now()) => {
  const horas = Math.floor((ahora - ms) / 3_600_000);
  if (horas < 1) return "Usado hace menos de una hora";
  if (horas < 24) return `Usado hace ${horas === 1 ? "1 hora" : `${horas} horas`}`;
  return `Usado el ${new Date(ms).toLocaleDateString("es-PE", { day: "numeric", month: "long", year: "numeric" })}`;
};

export function ConnectedDevices({ inicial, version }: { inicial?: AparatoConectado[]; /** Cambia cuando la lista pudo cambiar. */ version?: unknown }) {
  const [aparatos, setAparatos] = useState<AparatoConectado[]>(inicial ?? []);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const recargar = useCallback(() => account.connectedDevices().then(setAparatos).catch(() => { /* sin red: queda lo último que se vio */ }), []);
  useEffect(() => { void recargar(); }, [recargar, version]);

  const cerrar = async (aparato: AparatoConectado) => {
    setOcupado(true); setAviso(""); setError("");
    try {
      await account.closeDevice(aparato.id);
      setAviso(`Se cerró la sesión en ${aparato.device ?? "ese aparato"}. Lo que ya tenía guardado deja de verse cuando se conecte a internet.`);
    } catch (causa) {
      setError(mensajeParaLaPersona(causa, "No se pudo cerrar esa sesión."));
    } finally {
      setOcupado(false); setConfirmando(null);
      await recargar();
    }
  };

  if (!aparatos.length) return null;
  return (
    <div className="account-houses">
      <h3>Aparatos conectados</h3>
      {aparatos.map((aparato) => (
        <div key={aparato.id} className="account-house">
          <p><strong>{aparato.device ?? "Aparato sin identificar"}</strong></p>
          <p className="account-note">{aparato.current ? "Este aparato" : cuando(aparato.lastSeenAt)}</p>
          {!aparato.current && (confirmando === aparato.id ? (
            <div className="panel-actions">
              <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void cerrar(aparato)}>Sí, cerrar su sesión</button>
              <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Cancelar</button>
            </div>
          ) : (
            <div className="panel-actions">
              <button className="button-secondary" type="button" disabled={ocupado} onClick={() => { setAviso(""); setError(""); setConfirmando(aparato.id); }}>Cerrar su sesión</button>
            </div>
          ))}
        </div>
      ))}
      {aviso && <p className="account-note" role="status">{aviso}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
