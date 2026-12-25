/* Invitar a la casa, y entrar a una.
 *
 * Va debajo de la conexión personal y sólo con la casa activa, porque completa
 * el par: arriba se conecta tu propio teléfono con tu laptop, aquí se conecta
 * el libro de la casa con quien la comparte. Son dos espacios distintos, con
 * dos claves distintas, y verlos juntos es lo que deja clara la diferencia.
 *
 * El intercambio va por dos códigos que se pasan de mano en mano. El primero
 * sólo lleva mitades públicas; el segundo lleva la clave de la casa sellada
 * contra el teléfono que la pidió, así que reenviarlo no le sirve a nadie más.
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { SectionHeading } from "./ProductPrimitives";
import { householdSync } from "../sync/household/session";
import { loadSession, mensajeParaLaPersona } from "../account/session";
import type { Profile, ProfileDocument } from "../data/model";

const copiar = (value: string) => { void navigator.clipboard?.writeText(value); };

export function HouseholdSyncSettings({ profile, document, profiles }: { profile?: Profile; document: ProfileDocument; profiles: Profile[] }) {
  const sync = useSyncExternalStore(
    useCallback((listener: () => void) => householdSync.subscribe(() => listener()), []),
    useCallback(() => householdSync.getSnapshot(), [])
  );
  const [nombre, setNombre] = useState("");
  const [miPerfil, setMiPerfil] = useState("");
  const [invitado, setInvitado] = useState(false);
  const [relayUrl, setRelayUrl] = useState(window.location.origin);
  const [secret, setSecret] = useState("");
  const [pegado, setPegado] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [respuesta, setRespuesta] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sinCuenta, setSinCuenta] = useState(false);

  useEffect(() => { void householdSync.load(); }, []);

  /* Se ve también desde un perfil PERSONAL, y ahí sólo con la mitad de entrar.
     Quien recibe una invitación todavía no tiene casa —la creó el otro—, así
     que exigirle una casa activa para poder entrar cerraba la puerta desde
     dentro: no podía ni empezar. */
  if (!profile) return null;
  /* Con cuenta (ADR-0010) la casa se comparte con un enlace de invitación
     desde Perfiles. Ver aquí, además, «dos códigos + dirección del servidor»
     dejaba dos puertas para lo mismo y ninguna pista de cuál usar (recorrido
     del 2026-09-25). Los códigos siguen existiendo —son el camino cifrado de
     punta a punta, sin cuenta—, pero detrás de un enlace. */
  if (!sinCuenta && loadSession() && sync.phase === "disabled" && !sync.code && !invitado) {
    const esCasa = profile.kind === "shared";
    return (
      <section className="paper-section route-surface settings-section household-sync household-sync-account" aria-label="Compartir la casa">
        <SectionHeading title={esCasa ? "Invitación con enlace" : "Acceso con invitación"} />
        <p>
          {esCasa
            ? <>La otra persona recibe un enlace por correo o WhatsApp y accede a <strong>{profile.name}</strong> desde su teléfono.</>
            : <>El enlace llega por correo o WhatsApp y abre la casa con tu cuenta. Tu perfil personal no cambia.</>}
        </p>
        <div className="panel-actions">
          {esCasa && <a className="button-primary" href="#settings/perfiles">Invitar desde Perfiles</a>}
          <button className="button-secondary" type="button" onClick={() => setSinCuenta(true)}>Conectar sin cuenta</button>
        </div>
      </section>
    );
  }
  if (profile.kind !== "shared" && sync.phase === "disabled" && !sync.code && !invitado) {
    return (
      <section className="paper-section route-surface settings-section household-sync" aria-label="Entrar a una casa compartida">
        <SectionHeading title="Acceso con invitación" />
        <p>
          Permite entrar a una casa creada por otra persona. Tu clave privada se guarda solo en este aparato y tu perfil personal no cambia.
        </p>
        <div className="panel-actions">
          <button className="button-secondary" type="button" onClick={() => setInvitado(true)}>Tengo una invitación</button>
        </div>
      </section>
    );
  }

  /* Los perfiles que esta casa enlaza son las personas que la comparten, así
     que son los candidatos a «quién eres tú». En un perfil personal el único
     candidato es él mismo. */
  const miembros = profile.kind === "shared"
    ? (profile.linkedProfileIds ?? [])
        .map((id) => profiles.find((candidato) => candidato.id === id))
        .filter((candidato): candidato is Profile => Boolean(candidato))
    : [profile];

  const hacer = async (accion: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError("");
    try { await accion(); }
    catch (cause) { setError(mensajeParaLaPersona(cause, "No se pudo completar el paso.")); }
    finally { setBusy(false); }
  };

  /* Antes que nada y sin nada más en pantalla: la clave del espacio es no
     exportable, así que después de este momento no hay manera de volver a
     generar este código (docs/sync/02-recuperacion.md). */
  if (recoveryCode) return (
    <section className="paper-section route-surface settings-section" aria-label="Código de recuperación de la casa">
      <SectionHeading title="Código de recuperación de la casa" />
      {/* F4: decía «si nadie tiene este código, queda cifrado para siempre», que da a
          entender que con él se recupera. La casa no deja su bóveda en el relay y
          recuperarla con el código todavía no existe (docs/ideas-proximas-features.md). */}
      <p>
        Guárdalo fuera de este teléfono. <strong>No se muestra otra vez</strong> y todavía no permite recuperar la casa en un equipo nuevo. Los datos están completos en los dos teléfonos y se pueden exportar en Ajustes › Respaldo.
      </p>
      <p className="recovery-code" role="note"><code>{recoveryCode}</code></p>
      <div className="panel-actions">
        <button type="button" className="button-secondary" onClick={() => copiar(recoveryCode)}>Copiar el código</button>
        <button type="button" className="button-primary" onClick={() => setRecoveryCode("")}>Código guardado</button>
      </div>
    </section>
  );

  return (
    <section className="paper-section route-surface settings-section household-sync" aria-label="Sincronización de la casa" aria-busy={busy}>
      <SectionHeading title="Sincronización de la casa" />

      {sync.phase === "disabled" && (
        <>
          <p>
            Los datos de la casa se cifran de extremo a extremo. Los perfiles personales no se sincronizan.
          </p>
          {/* Una sola vez y arriba: las dos preguntas son las mismas para los
              dos caminos, y repetirlas obligaba a elegir qué campo rellenar
              antes de saber qué camino tomas. */}
          <label className="household-sync-name">
            Tu nombre
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="off" placeholder="Visible para la otra persona" />
          </label>
          {/* Sin esto el libro no sabe que los gastos que dicen «los pagó este
              perfil» los pagaste tú, y en el otro aparato quedarían atribuidos
              a una referencia que allá no existe. */}
          <label className="household-sync-name">
            Tu perfil personal
            <select value={miPerfil} onChange={(e) => setMiPerfil(e.target.value)}>
              <option value="">Elige un perfil</option>
              {miembros.map((miembro) => <option key={miembro.id} value={miembro.id}>{miembro.name}</option>)}
            </select>
          </label>
          {/* Crear la casa sólo tiene sentido desde la casa. Desde un perfil
              personal lo único que cabe es entrar a una que ya existe. */}
          {profile.kind === "shared" && (
          <form className="household-sync-form" onSubmit={(event) => { event.preventDefault(); void hacer(async () => {
            const code = await householdSync.startHousehold(profile, document, relayUrl, secret, nombre, miPerfil);
            setRecoveryCode(code); setSecret("");
          }); }}>
            <h3>Espacio de la casa</h3>
            <label>Dirección del servidor<input value={relayUrl} onChange={(e) => setRelayUrl(e.target.value)} autoComplete="off" /></label>
            <label>Código de activación avanzada<input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" autoComplete="off" /></label>
            <button className="button-primary" type="submit" disabled={busy || !nombre.trim() || !miPerfil}>{busy ? "Preparando" : "Crear espacio"}</button>
          </form>
          )}

          <div className="household-sync-alt">
            <h3>{profile.kind === "shared" ? "Espacio creado por la otra persona" : "Casa creada por la otra persona"}</h3>
            <p>Genera un código y envíaselo. Tu clave privada se guarda solo en este aparato.</p>
            <button className="button-secondary" type="button" disabled={busy || !nombre.trim() || !miPerfil}
              onClick={() => void hacer(async () => { await householdSync.createJoinCode(nombre, "Este aparato"); })}>
              Generar código de acceso
            </button>
          </div>
        </>
      )}

      {sync.code && (
        <div className="household-sync-code">
          <h3>Código de acceso</h3>
          <p>Envíalo a quien creó el espacio. Te devolverá un código de respuesta.</p>
          <p className="recovery-code"><code>{sync.code}</code></p>
          <div className="panel-actions">
            <button type="button" className="button-secondary" onClick={() => copiar(sync.code ?? "")}>Copiar</button>
          </div>
          <form onSubmit={(event) => { event.preventDefault(); void hacer(async () => { await householdSync.acceptGrantCode(pegado, profile.kind === "shared" ? document.profileId : undefined, miPerfil); setPegado(""); }); }}>
            <label>Código de respuesta<textarea value={pegado} onChange={(e) => setPegado(e.target.value)} rows={3} /></label>
            <button className="button-primary" type="submit" disabled={busy || !pegado.trim()}>Entrar a la casa</button>
          </form>
        </div>
      )}

      {sync.phase !== "disabled" && sync.role === "host" && (
        <div className="household-sync-invite">
          <h3>Nuevo integrante</h3>
          <p>Pega el código de acceso que te envíe. Se genera un código de respuesta para devolverle.</p>
          <form onSubmit={(event) => { event.preventDefault(); void hacer(async () => {
            setRespuesta(await householdSync.grantFromJoinCode(pegado)); setPegado("");
          }); }}>
            <label>Código de acceso<textarea value={pegado} onChange={(e) => setPegado(e.target.value)} rows={3} /></label>
            <button className="button-primary" type="submit" disabled={busy || !pegado.trim()}>Agregar a la casa</button>
          </form>
          {respuesta && (
            <>
              <p>Código de respuesta. Solo su teléfono puede abrirlo.</p>
              <p className="recovery-code"><code>{respuesta}</code></p>
              <div className="panel-actions">
                <button type="button" className="button-secondary" onClick={() => copiar(respuesta)}>Copiar código</button>
              </div>
            </>
          )}
        </div>
      )}

      {sync.phase !== "disabled" && (sync.members?.length ?? 0) > 0 && (
        <dl className="household-sync-state">
          <div><dt>Integrantes</dt><dd>{sync.members?.map((member) => member.displayName).join(" y ")}</dd></div>
          <div><dt>Guardado por última vez</dt><dd>{sync.lastSyncedAt ? new Date(sync.lastSyncedAt).toLocaleString("es-PE") : "Ninguna"}</dd></div>
        </dl>
      )}

      {sync.phase !== "disabled" && (
        <>
          <p className="household-sync-limit">
            Se sincroniza mientras la casa está abierta. Lo registrado en tu perfil personal se envía al abrirla.
          </p>
          <div className="panel-actions">
            <button type="button" className="button-secondary" disabled={busy}
              onClick={() => void hacer(() => householdSync.syncNow())}>
              {sync.phase === "syncing" ? "Sincronizando" : "Sincronizar ahora"}
            </button>
          </div>
        </>
      )}

      {(sync.unmatchedPeople?.length ?? 0) > 0 && (
        <p className="form-error" role="alert">
          No se pudo asociar a {sync.unmatchedPeople?.map((person) => person.displayName).join(" y ")} con
          ninguno de tus perfiles. Sus gastos aparecerán sin nombre.
        </p>
      )}
      {(error || sync.phase === "error") && <p className="form-error" role="alert">{error || sync.message}</p>}
      {!error && sync.message && sync.phase !== "error" && <p className="household-sync-note">{sync.message}</p>}
    </section>
  );
}
