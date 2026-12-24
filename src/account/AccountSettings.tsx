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

import { useCallback, useState, useSyncExternalStore } from "react";
import { SectionHeading, SettingRow } from "../components/ProductPrimitives";
import { diaYHora } from "../lib/cuando";
import { IconConfirmed, IconDelete, IconOffline, IconPassword, IconSignOut, IconSync, IconWarning } from "../visual-kit/icons";
import { account } from "./controller";
import { cuantasFotos, descargarFotos, useCuantasFotos } from "../components/VoucherPhotos";
import { LockSetting } from "../components/PasskeyLock";
import { ConnectedDevices } from "./ConnectedDevices";
import { CambiosSinSubir, CasaSoloAqui, FotosSinCopia } from "./localWipe";
import { mensajeParaLaPersona } from "./session";

type Zona = "cuenta" | "borrar";

/* Lo que se abre al tocar un botón quedaba debajo de la barra del teléfono:
   al aparecer, se acerca lo justo para leerse. */
const aLaVista = (bloque: HTMLElement | null) => bloque?.scrollIntoView?.({ block: "nearest" });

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
  const hacer = useCallback(async (accion: () => Promise<void>, donde: Zona = "cuenta") => {
    if (ocupado) return;
    setZona(donde);
    setOcupado(true); setError(""); setAviso("");
    try { await accion(); }
    catch (causa) { setError(mensajeParaLaPersona(causa, "No se pudo completar.")); }
    finally { setOcupado(false); }
  }, [ocupado]);

  const guardado = estado.lastSyncedAt ? `Guardado ${diaYHora(estado.lastSyncedAt)}` : "Todavía no se guarda en tu cuenta";
  const situacion = estado.phase === "working" ? { titulo: "Sincronizando", detalle: guardado, icono: IconSync }
    : estado.phase === "offline" ? { titulo: "Sin conexión", detalle: "Tus registros se guardan aquí y suben al volver la conexión.", icono: IconOffline }
    : estado.phase === "error" ? { titulo: "Con un problema", detalle: guardado, icono: IconWarning }
    : { titulo: "Al día", detalle: guardado, icono: IconConfirmed };
  const resultado = (donde: Zona) => zona === donde && (
    <>
      {aviso && <p className="account-note account-result" role="status">{aviso}</p>}
      {error && <p className="form-error account-result" role="alert">{error}</p>}
    </>
  );

  return (
    <>
    <section className="paper-section route-surface settings-section account-settings" aria-label="Tu cuenta" aria-busy={estado.phase === "working"}>
      <SectionHeading title={estado.email ?? "Tu cuenta"} />

      <div className="account-rows" data-phase={estado.phase}>
        <SettingRow icon={situacion.icono} title={situacion.titulo} detail={situacion.detalle}>
          <button className="button-secondary" type="button" aria-label="Sincronizar ahora" disabled={ocupado} onClick={() => void hacer(() => account.syncNow())}>Sincronizar</button>
        </SettingRow>
        {estado.phase === "error" && estado.message && <p className="form-error" role="alert">{estado.message}</p>}
        <SettingRow icon={IconPassword} title="Contraseña" detail="Cierra las otras sesiones.">
          {!cambiando && <button className="button-secondary" type="button" aria-label="Cambiar contraseña" disabled={ocupado} onClick={() => { setCambiando(true); setAviso(""); setError(""); }}>Cambiar</button>}
        </SettingRow>
        {cambiando && (
        <form ref={aLaVista} className="account-form" onSubmit={(e) => { e.preventDefault(); void hacer(async () => {
          await account.changePassword(actual, nueva);
          setActual(""); setNueva(""); setCambiando(false);
          setVersionAparatos((n) => n + 1);
          setAviso("Contraseña cambiada. Las sesiones abiertas en otros aparatos se cerraron.");
        }); }}>
          <label>Contraseña actual<input type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} /></label>
          <label>Contraseña nueva<input type="password" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} /></label>
          <div className="panel-actions">
            <button className="button-primary" type="submit" disabled={ocupado || !actual || nueva.length < 8}>Guardar contraseña</button>
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => { setCambiando(false); setActual(""); setNueva(""); setError(""); }}>Cancelar</button>
          </div>
        </form>
        )}
        <LockSetting />
        <SettingRow icon={IconSignOut} title="Este aparato" detail="Borra tus perfiles de este aparato. Siguen en tu cuenta.">
          <button className="button-secondary" type="button" disabled={ocupado} onClick={() => cerrarSesion()}>Cerrar sesión</button>
        </SettingRow>
      </div>

      {fotosSinCopia > 0 && (
        <div ref={aLaVista} className="account-form" role="alert">
          <p className="form-error">{fotosSinCopia === 1 ? "Hay 1 foto de voucher que está" : `Hay ${fotosSinCopia} fotos de vouchers que están`} solo en este aparato. Si cierras sesión sin descargarlas, no se pueden recuperar.</p>
          <div className="panel-actions">
            <button className="button-primary" type="button" disabled={ocupado} onClick={() => void hacer(async () => { setAviso(`Descargaste ${cuantasFotos(await descargarFotos())}. Revisa que el archivo esté guardado antes de cerrar sesión.`); })}>Descargar fotos</button>
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => cerrarSesion({ ...aceptado, fotos: "borrar" })}>Cerrar sesión y borrarlas</button>
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setFotosSinCopia(0)}>Cancelar</button>
          </div>
        </div>
      )}

      {casaSoloAqui && (
        <div ref={aLaVista} className="account-form" role="alert">
          <p className="form-error">{casaSoloAqui}</p>
          <div className="panel-actions">
            <a className="button-primary" href="#settings/perfiles">Abrir Perfiles</a>
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => setCasaSoloAqui("")}>Cancelar</button>
            <button className="button-danger" type="button" disabled={ocupado} onClick={() => cerrarSesion({ ...aceptado, borrarCasas: true })}>Cerrar sesión y borrarlo</button>
          </div>
        </div>
      )}

      {sinSubir && (
        <div ref={aLaVista} className="account-form" role="alert">
          <p className="form-error">Hay cambios que todavía no subieron a tu cuenta (sin conexión o con un problema). Si cierras sesión ahora, se pierden en este aparato.</p>
          <div className="panel-actions">
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => { setSinSubir(false); void hacer(() => account.syncNow()); }}>Intentar subirlos</button>
            <button className="button-secondary" type="button" disabled={ocupado} onClick={() => cerrarSesion({ ...aceptado, force: true })}>Cerrar sesión y borrarlos</button>
          </div>
        </div>
      )}

      {resultado("cuenta")}

      <p className="account-note account-privacy">El servidor puede leer tus perfiles para devolverte el acceso si olvidas la contraseña.</p>
    </section>

      <ConnectedDevices version={versionAparatos} />

      <section className="paper-section route-surface settings-section account-goodbye" aria-label="Borrar tu cuenta">
        <SettingRow icon={IconDelete} title="Borrar tu cuenta" detail="Borra todos tus datos del servidor. No se puede deshacer.">
          {!borrando && <button className="button-danger" type="button" disabled={ocupado} onClick={() => { setBorrando(true); setAviso(""); setError(""); }}>Borrar mi cuenta</button>}
        </SettingRow>
        {borrando && (
        <form ref={aLaVista} className="account-form" onSubmit={(e) => { e.preventDefault(); void hacer(() => account.deleteAccount(claveBorrar), "borrar"); }}>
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
