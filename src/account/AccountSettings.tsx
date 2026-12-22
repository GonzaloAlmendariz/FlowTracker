/* Tu cuenta, ya estando dentro (ADR-0010).
 *
 * Entrar, crearla y reponer la contraseña olvidada NO viven aquí: viven en la
 * puerta (`AccountGate`), porque sin sesión no hay Ajustes que abrir. Aquí
 * queda lo que sólo se puede hacer desde dentro —ver el estado, forzar una
 * sincronización, cambiar la contraseña sabiendo la actual y cerrar la
 * sesión—, que fue el encargo de Gonzalo: «en ajustes lo que debería haber en
 * cuenta es cambiar de contraseña […] cosas relacionadas con la cuenta en sí
 * misma, no el ingreso de la misma».
 *
 * Lo que la pantalla dice sin adornos, porque es la consecuencia de ADR-0010:
 * los datos se guardan en el servidor y el servidor puede leerlos. Ése fue el
 * precio acordado a cambio de poder reponer una contraseña olvidada.
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ReceivedInvitations } from "./ReceivedInvitations";
import { store } from "../state/useStore";
import { SectionHeading, SettingRow } from "../components/ProductPrimitives";
import { diaYHora } from "../lib/cuando";
import { IconConfirmed, IconDelete, IconOffline, IconPassword, IconSignOut, IconSync, IconWarning } from "../visual-kit/icons";
import { account } from "./controller";
import { cuantasFotos, descargarFotos, useCuantasFotos } from "../components/VoucherPhotos";
import { AtajosSettings } from "./AtajosSettings";
import { ConnectedDevices } from "./ConnectedDevices";
import { CambiosSinSubir, CasaSoloAqui, FotosSinCopia, SalirSinSubir } from "./localWipe";
import { mensajeParaLaPersona, type InvitacionPendiente } from "./session";

type Zona = "cuenta" | "casas" | "borrar";

export function AccountSettings() {
  const estado = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const [cambiando, setCambiando] = useState(false);
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  /* Lo que pasó se dice en la tarjeta donde se apretó, no al final de la página. */
  const [zona, setZona] = useState<Zona>("cuenta");
  /* Quitar a alguien o salir se confirma en un segundo toque: no se deshace. */
  const [confirmando, setConfirmando] = useState<string | null>(null);
  /* Cerrar sesión borra lo de esta cuenta en este aparato; si quedaron
     cambios sin subir, se pregunta antes de perderlos. */
  const [sinSubir, setSinSubir] = useState(false);
  /* Y las fotos de los vouchers no están en la cuenta: se avisa cuántas son y
     se ofrece bajarlas antes. */
  const [fotosSinCopia, setFotosSinCopia] = useState(0);
  const fotos = useCuantasFotos();
  const [versionAparatos, setVersionAparatos] = useState(0);
  /* Cada sí (fotos, casa, cambios) vale sólo para ese intento: si se arrepiente
     en la pregunta siguiente, otro día se le vuelve a preguntar. */
  const [aceptado, setAceptado] = useState<{ borrarCasas?: boolean; fotos?: "borrar" }>({});
  const [casaSoloAqui, setCasaSoloAqui] = useState("");
  const cerrarSesion = (si: { force?: boolean; borrarCasas?: boolean; fotos?: "borrar" } = {}) => void hacer(async () => {
    const { force = false, ...resto } = si;
    setSinSubir(false); setCasaSoloAqui(""); setFotosSinCopia(0); setAceptado(resto);
    try {
      await account.logout({ force, ...resto });
    } catch (causa) {
      if (causa instanceof FotosSinCopia) { setFotosSinCopia(causa.cuantas); return; }
      if (causa instanceof CambiosSinSubir) { setSinSubir(true); return; }
      if (causa instanceof CasaSoloAqui) { setCasaSoloAqui(causa.message); return; }
      throw causa;
    }
  });
  const [borrando, setBorrando] = useState(false);
  const [claveBorrar, setClaveBorrar] = useState("");
  const [invitaciones, setInvitaciones] = useState<InvitacionPendiente[]>([]);
  const recargarInvitaciones = useCallback(() => {
    account.pendingInvitations().then(setInvitaciones).catch(() => setInvitaciones([]));
  }, []);
  useEffect(() => { recargarInvitaciones(); }, [recargarInvitaciones, estado.lastSyncedAt]);
  const nombreDe = (id: string) => store.getSnapshot().registry.profiles.find((p) => p.id === id)?.name ?? "Espacio compartido";

  const hacer = useCallback(async (accion: () => Promise<void>, donde: Zona = "cuenta") => {
    if (ocupado) return;
    setZona(donde);
    setOcupado(true); setError(""); setAviso("");
    try { await accion(); }
    catch (causa) { setError(mensajeParaLaPersona(causa, "No se pudo completar.")); }
    finally { setOcupado(false); }
  }, [ocupado]);

  const salirDe = (profileId: string, aunqueFalte = false) => void hacer(async () => {
    try {
      await account.leaveHouse(profileId, { aunqueFalte });
    } catch (causa) {
      if (causa instanceof SalirSinSubir) { setConfirmando(`salir-igual:${profileId}`); return; }
      throw causa;
    }
    setConfirmando(null);
    setAviso(`Saliste de ${nombreDe(profileId)}.`);
  }, "casas");

  const guardado = estado.lastSyncedAt ? `Guardado ${diaYHora(estado.lastSyncedAt)}` : "Todavía no se guarda en tu cuenta";
  const situacion = estado.phase === "working" ? { titulo: "Sincronizando…", detalle: guardado, icono: IconSync }
    : estado.phase === "offline" ? { titulo: "Sin conexión", detalle: "Lo que registres se guarda aquí y sube solo en cuanto vuelva.", icono: IconOffline }
    : estado.phase === "error" ? { titulo: "Con un problema", detalle: guardado, icono: IconWarning }
    : { titulo: "Al día", detalle: guardado, icono: IconConfirmed };
  const resultado = (donde: Zona) => zona === donde && (
    <>
      {aviso && <p className="account-note account-result" role="status">{aviso}</p>}
      {error && <p className="form-error account-result" role="alert">{error}</p>}
    </>
  );
  const hayCasas = (estado.houses ?? []).length > 0;

  return (
    <>
    <section className="paper-section route-surface settings-section account-settings" aria-label="Tu cuenta" aria-busy={estado.phase === "working"}>
      <SectionHeading eyebrow="TU CUENTA" title={estado.email ?? "Tu cuenta"} />

      <div className="account-rows" data-phase={estado.phase}>
        <SettingRow icon={situacion.icono} title={situacion.titulo} detail={situacion.detalle}>
          <button className="button-secondary" type="button" aria-label="Sincronizar ahora" disabled={ocupado} onClick={() => void hacer(() => account.syncNow())}>Sincronizar</button>
        </SettingRow>
        {estado.phase === "error" && estado.message && <p className="form-error" role="alert">{estado.message}</p>}
        <SettingRow icon={IconPassword} title="Contraseña" detail="Al cambiarla se cierran las otras sesiones.">
          {!cambiando && <button className="button-secondary" type="button" aria-label="Cambiar contraseña" disabled={ocupado} onClick={() => { setCambiando(true); setAviso(""); setError(""); }}>Cambiar</button>}
        </SettingRow>
        {cambiando && (
        <form className="account-form" onSubmit={(e) => { e.preventDefault(); void hacer(async () => {
          await account.changePassword(actual, nueva);
          setActual(""); setNueva(""); setCambiando(false);
          setVersionAparatos((n) => n + 1);
          setAviso("Contraseña cambiada. Las sesiones abiertas en otros aparatos se cerraron.");
        }); }}>
          <label>Contraseña actual<input type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} /></label>
          <label>Contraseña nueva<input type="password" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} /></label>
          <div className="panel-actions">
            <button className="button-primary" type="submit" disabled={ocupado || !actual || nueva.length < 8}>Guardar la nueva</button>
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => { setCambiando(false); setActual(""); setNueva(""); setError(""); }}>Cancelar</button>
          </div>
        </form>
        )}
        <SettingRow icon={IconSignOut} title="Este aparato" detail="Tus perfiles se borran de aquí y vuelven al entrar.">
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => cerrarSesion()}>Cerrar sesión</button>
        </SettingRow>
      </div>

      {fotosSinCopia > 0 && (
        <div className="account-form" role="alert">
          <p className="form-error">{fotosSinCopia === 1 ? "Hay 1 foto de voucher que está" : `Hay ${fotosSinCopia} fotos de vouchers que están`} solo en este aparato. Si cierras sesión sin descargarlas, no se pueden recuperar.</p>
          <div className="panel-actions">
            <button className="button-primary" type="button" disabled={ocupado} onClick={() => void hacer(async () => { setAviso(`Descargaste ${cuantasFotos(await descargarFotos())}. Revisa que el archivo esté guardado antes de cerrar sesión.`); })}>Descargar fotos</button>
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => cerrarSesion({ ...aceptado, fotos: "borrar" })}>Cerrar sesión y borrarlas</button>
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setFotosSinCopia(0)}>Cancelar</button>
          </div>
        </div>
      )}

      {casaSoloAqui && (
        <div className="account-form" role="alert">
          <p className="form-error">{casaSoloAqui}</p>
          <div className="panel-actions">
            <a className="button-primary" href="#settings/perfiles">Abrir Perfiles</a>
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setCasaSoloAqui("")}>Cancelar</button>
            <button className="button-danger" type="button" disabled={ocupado} onClick={() => cerrarSesion({ ...aceptado, borrarCasas: true })}>Cerrar sesión y borrarlo</button>
          </div>
        </div>
      )}

      {sinSubir && (
        <div className="account-form" role="alert">
          <p className="form-error">Hay cambios que todavía no subieron a tu cuenta (sin conexión o con un problema). Si cierras sesión ahora, se pierden en este aparato.</p>
          <div className="panel-actions">
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => { setSinSubir(false); void hacer(() => account.syncNow()); }}>Intentar subirlos</button>
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => cerrarSesion({ ...aceptado, force: true })}>Cerrar sesión y borrarlos</button>
          </div>
        </div>
      )}

      {resultado("cuenta")}

      <p className="account-note account-privacy">Tus perfiles se guardan en tu cuenta y este servidor puede leerlos: es lo que permite devolverte el acceso si olvidas la contraseña.</p>

      <ReceivedInvitations />
    </section>

      <ConnectedDevices version={versionAparatos} />

      {(hayCasas || invitaciones.length > 0) && (
        <section className="paper-section route-surface settings-section account-shared" aria-label="Espacios compartidos">
          <SectionHeading eyebrow="CON OTRAS PERSONAS" title={hayCasas ? "Espacios compartidos" : "Invitaciones pendientes"} />
      {(estado.houses ?? []).length > 0 && (
        <div className="account-houses">
          {(estado.houses ?? []).map((casa) => (
            <div key={casa.profileId} className="account-house">
              <p><strong>{nombreDe(casa.profileId)}</strong>{casa.owned ? ", creada por ti" : ", te invitaron"}</p>
              {casa.owned ? (
                casa.members.length === 0 ? <p className="account-note">Nadie más entró con invitación.</p> : (
                  <ul>
                    {casa.members.map((m) => {
                      const clave = `quitar:${casa.profileId}:${m.id}`;
                      return (
                        <li key={m.id}>
                          <span>{m.name}{m.email ? ` · ${m.email}` : ""}</span>
                          {confirmando === clave && <p className="account-note">Conserva en su aparato lo anotado hasta hoy, pero no verá nada nuevo ni podrá escribir. Puedes volver a invitar a {m.name} cuando quieras.</p>}
                          {confirmando === clave ? (
                            <span className="panel-actions">
                              <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void hacer(async () => {
                                await account.removeHouseMember(casa.profileId, m.id);
                                setConfirmando(null);
                                setAviso(`${m.name} ya no ve ni escribe en ${nombreDe(casa.profileId)}. Para que vuelva, envía otra invitación desde Ajustes › Perfiles.`);
                              }, "casas")}>Sí, quitar</button>
                              <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Cancelar</button>
                            </span>
                          ) : (
                            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(clave)}>Quitar</button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )
              ) : confirmando === `salir-igual:${casa.profileId}` ? (
                <div className="panel-actions">
                  <p className="form-error" role="alert">Lo último que anotaste todavía no subió. Si sales ahora, la otra persona no lo verá.</p>
                  <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Esperar</button>
                  <button className="button-danger" type="button" disabled={ocupado} onClick={() => salirDe(casa.profileId, true)}>Salir igual</button>
                </div>
              ) : confirmando === `salir:${casa.profileId}` ? (
                <div className="panel-actions">
                  <p className="account-note">Dejarás de ver lo que se anote ahí y ya no podrás cambiar nada. Lo que ya está en este aparato se queda para mirarlo.</p>
                  <button className="button-secondary" type="button" disabled={ocupado} onClick={() => salirDe(casa.profileId)}>Sí, salir</button>
                  <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Cancelar</button>
                </div>
              ) : (
                <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(`salir:${casa.profileId}`)}>Salir de este espacio</button>
              )}
            </div>
          ))}
        </div>
      )}

      {invitaciones.length > 0 && (
        <div className="account-houses">
          {hayCasas && <h3>Invitaciones pendientes</h3>}
          <ul className="account-house">
            {invitaciones.map((inv) => (
              <li key={inv.id}>
                <span>{inv.label} · {inv.inviteeEmail ?? inv.inviteeName ?? "por enlace"} · vence {new Date(inv.expiresAt).toLocaleDateString("es-PE")}</span>
                {confirmando === `anular:${inv.id}` ? (
                  <span className="panel-actions">
                    <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void hacer(async () => {
                      await account.cancelInvitation(inv.id);
                      setConfirmando(null);
                      setAviso("Invitación anulada: ese enlace ya no sirve.");
                      recargarInvitaciones();
                    }, "casas")}>Sí, anular</button>
                    <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(null)}>Cancelar</button>
                  </span>
                ) : (
                  <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setConfirmando(`anular:${inv.id}`)}>Anular</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

          {resultado("casas")}
        </section>
      )}

      <section className="paper-section route-surface settings-section" aria-label="Anotar desde el iPhone">
        <AtajosSettings />
      </section>

      <section className="paper-section route-surface settings-section account-goodbye" aria-label="Borrar tu cuenta">
        <SettingRow icon={IconDelete} title="Borrar tu cuenta" detail="Se borra del servidor con todo lo que guardaba. No se puede deshacer.">
          {!borrando && <button className="button-danger" type="button" disabled={ocupado} onClick={() => { setBorrando(true); setAviso(""); setError(""); }}>Borrar mi cuenta…</button>}
        </SettingRow>
        {borrando && (
        <form className="account-form" onSubmit={(e) => { e.preventDefault(); void hacer(() => account.deleteAccount(claveBorrar), "borrar"); }}>
          <p className="account-note">
            Se borra tu cuenta del servidor con todo lo que guardaba: tus perfiles, las casas que creaste (quienes entraron dejan de verlas)
            y tus invitaciones. También se borra lo que haya en este aparato. Escribe tu contraseña para confirmar.
          </p>
          {fotos > 0 && (
            <>
              <p className="account-note">También se {fotos === 1 ? "borra 1 foto de voucher" : `borran ${fotos} fotos de vouchers`} de este aparato.</p>
              <div className="panel-actions">
                <button className="button-secondary" type="button" disabled={ocupado} onClick={() => void hacer(async () => { setAviso(`Descargaste ${cuantasFotos(await descargarFotos())}.`); }, "borrar")}>Descargar fotos</button>
              </div>
            </>
          )}
          <label>Contraseña<input type="password" autoComplete="current-password" value={claveBorrar} onChange={(e) => setClaveBorrar(e.target.value)} /></label>
          <div className="panel-actions">
            <button className="button-danger" type="submit" disabled={ocupado || !claveBorrar}>Borrar mi cuenta para siempre</button>
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => { setBorrando(false); setClaveBorrar(""); setError(""); }}>Cancelar</button>
          </div>
        </form>
        )}
        {resultado("borrar")}
      </section>
    </>
  );
}
