/* Ajustes › Perfiles › Personas e invitaciones: quién está en cada casa, las
 * invitaciones que mandaste y las que te mandaron.
 *
 * Vivía en Cuenta, lejos del perfil del que habla: para invitar había que ir a
 * Perfiles y para saber si ya habían entrado, a Cuenta (2026-12-22).
 *
 * Quitar a alguien, salir o anular se confirma en la misma fila: no se deshace. */
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { House, MailCheck } from "../vendor/lucide-react";
import { iniciales } from "../components/ProfileSwitcher";
import { SectionHeading } from "../components/ProductPrimitives";
import { store } from "../state/useStore";
import { account } from "./controller";
import { SalirSinSubir } from "./localWipe";
import { ReceivedInvitations } from "./ReceivedInvitations";
import { mensajeParaLaPersona, type HouseInfo, type InvitacionPendiente } from "./session";

const fechaDia = (ms: number) => new Date(ms).toLocaleDateString("es-PE", { day: "numeric", month: "long" });

function Fila({ marca, titulo, detalle, accion, pregunta }: { marca: ReactNode; titulo: string; detalle?: string; accion?: ReactNode; pregunta?: { texto: string; botones: ReactNode; alerta?: boolean } }) {
  return (
    <li className="espacio-fila">
      <span className="espacio-marca" aria-hidden="true">{marca}</span>
      <span className="espacio-texto"><strong>{titulo}</strong>{detalle && <small>{detalle}</small>}</span>
      {!pregunta && accion}
      {pregunta && (
        <div className="espacio-pregunta" role={pregunta.alerta ? "alert" : undefined}>
          <p>{pregunta.texto}</p>
          <div className="panel-actions">{pregunta.botones}</div>
        </div>
      )}
    </li>
  );
}

export function EspaciosCompartidos() {
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [invitaciones, setInvitaciones] = useState<InvitacionPendiente[]>([]);
  const recargar = useCallback(() => {
    account.pendingInvitations().then(setInvitaciones).catch(() => setInvitaciones([]));
  }, []);
  useEffect(() => { recargar(); }, [recargar, estado.lastSyncedAt]);

  const nombreDe = (id: string) => store.getSnapshot().registry.profiles.find((p) => p.id === id)?.name ?? "Espacio compartido";
  const hacer = async (accion: () => Promise<void>) => {
    if (ocupado) return;
    setOcupado(true); setError(""); setAviso("");
    try { await accion(); }
    catch (causa) { setError(mensajeParaLaPersona(causa, "No se pudo completar.")); }
    finally { setOcupado(false); }
  };
  const salirDe = (profileId: string, aunqueFalte = false) => void hacer(async () => {
    try {
      await account.leaveHouse(profileId, { aunqueFalte });
    } catch (causa) {
      if (causa instanceof SalirSinSubir) { setConfirmando(`salir-igual:${profileId}`); return; }
      throw causa;
    }
    setConfirmando(null);
    setAviso(`Saliste de ${nombreDe(profileId)}.`);
  });

  const casas = estado.houses ?? [];
  const abrir = (clave: string, texto: string) => <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(clave)}>{texto}</button>;
  const volver = (texto = "Cancelar") => <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>{texto}</button>;
  const seguir = (texto: string, accion: () => void) => <button className="button-danger" type="button" disabled={ocupado} onClick={accion}>{texto}</button>;

  const integrantes = (casa: HouseInfo) => casa.members.map((m) => {
    const clave = `quitar:${casa.profileId}:${m.id}`;
    return (
      <Fila key={m.id} marca={iniciales(m.name)} titulo={m.name} detalle={m.email} accion={abrir(clave, "Quitar")}
        pregunta={confirmando === clave ? {
          texto: `${m.name} conserva en su aparato lo anotado hasta hoy, pero no verá nada nuevo ni podrá escribir. Puedes volver a invitar cuando quieras.`,
          botones: <>{volver()}{seguir("Sí, quitar", () => void hacer(async () => {
            await account.removeHouseMember(casa.profileId, m.id);
            setConfirmando(null);
            setAviso(`${m.name} ya no ve ni escribe en ${nombreDe(casa.profileId)}. Para que vuelva, envía otra invitación.`);
          }))}</>
        } : undefined} />
    );
  });

  const ajena = (casa: HouseInfo) => {
    const igual = confirmando === `salir-igual:${casa.profileId}`;
    return (
      <Fila marca={<House size={20} strokeWidth={1.8} />} titulo={nombreDe(casa.profileId)} detalle="Entraste con una invitación" accion={abrir(`salir:${casa.profileId}`, "Salir de este espacio")}
        pregunta={igual ? {
          alerta: true,
          texto: "Lo último que anotaste todavía no subió. Si sales ahora, la otra persona no lo verá.",
          botones: <>{volver("Esperar")}{seguir("Salir igual", () => salirDe(casa.profileId, true))}</>
        } : confirmando === `salir:${casa.profileId}` ? {
          texto: "Dejarás de ver lo que se anote ahí y ya no podrás cambiar nada. Lo que ya está en este aparato se queda para mirarlo.",
          botones: <>{volver()}{seguir("Sí, salir", () => salirDe(casa.profileId))}</>
        } : undefined} />
    );
  };

  return (
    <>
      <ReceivedInvitations />
      {casas.map((casa) => (
        <section key={casa.profileId} className="paper-section route-surface settings-section" aria-label={`Personas en ${nombreDe(casa.profileId)}`}>
          <SectionHeading title={casa.owned ? `Personas en ${nombreDe(casa.profileId)}` : "Espacio compartido"} />
          <ul className="espacio-lista">
            {!casa.owned ? ajena(casa) : casa.members.length ? integrantes(casa) : <li className="espacio-vacio">Nadie más entró con invitación.</li>}
          </ul>
        </section>
      ))}
      {invitaciones.length > 0 && (
        <section className="paper-section route-surface settings-section" aria-label="Invitaciones enviadas">
          <SectionHeading title="Invitaciones enviadas" />
          <ul className="espacio-lista">
            {invitaciones.map((inv) => {
              const clave = `anular:${inv.id}`;
              return (
                <Fila key={inv.id} marca={<MailCheck size={20} strokeWidth={1.8} />} titulo={inv.inviteeName ?? inv.inviteeEmail ?? "Por enlace"}
                  detalle={`${inv.label}. Vence el ${fechaDia(inv.expiresAt)}.`} accion={abrir(clave, "Anular")}
                  pregunta={confirmando === clave ? {
                    texto: "El enlace dejará de servir.",
                    botones: <>{volver()}{seguir("Sí, anular", () => void hacer(async () => {
                      await account.cancelInvitation(inv.id);
                      setConfirmando(null);
                      setAviso("Invitación anulada. Ese enlace ya no sirve.");
                      recargar();
                    }))}</>
                  } : undefined} />
              );
            })}
          </ul>
        </section>
      )}
      {aviso && <p className="account-note account-result" role="status">{aviso}</p>}
      {error && <p className="form-error account-result" role="alert">{error}</p>}
    </>
  );
}
