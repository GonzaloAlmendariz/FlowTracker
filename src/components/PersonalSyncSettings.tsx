import { useId, useState, type FormEvent } from "react";
import type { Profile, ProfileDocument } from "../data/model";
import { personalSync } from "../sync/personal/controller";
import { usePersonalSync } from "../sync/personal/usePersonalSync";
import { IconConfirmed, IconCopy, IconDelete, IconDisclosure, IconOffline, IconPhone, IconSync } from "../visual-kit/icons";
import { SectionHeading } from "./ProductPrimitives";
import { StatusBanner } from "./FeedbackPrimitives";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { PersonalSyncQr } from "./PersonalSyncQr";

function ConnectionSteps({ current }: { current: 1 | 2 | 3 }) {
  const steps = [
    { number: 1, title: "Prepara", detail: "Una acción en la laptop" },
    { number: 2, title: "Escanea", detail: "Con la cámara del teléfono" },
    { number: 3, title: "Listo", detail: "Se sincroniza al abrir" }
  ] as const;

  return (
    <ol className="personal-sync-steps" aria-label={`Paso ${current} de 3`}>
      {steps.map((step) => {
        const completed = step.number < current;
        const active = step.number === current;
        return (
          <li key={step.number} className={active ? "is-active" : completed ? "is-complete" : ""} aria-current={active ? "step" : undefined}>
            <span aria-hidden="true">{completed ? <IconConfirmed /> : step.number}</span>
            <div><strong>{step.title}</strong><small>{step.detail}</small></div>
          </li>
        );
      })}
    </ol>
  );
}

function activationMessage(cause: unknown): { message: string; detail?: string } {
  const detail = cause instanceof Error ? cause.message : undefined;
  return {
    message: "No pude preparar la conexión. Comprueba Internet y vuelve a intentarlo; tus datos no cambiaron.",
    ...(detail && detail !== "No se pudo activar la sincronización móvil." ? { detail } : {})
  };
}

function lastSyncLabel(value?: number): string {
  if (!value) return "Esperando el primer cambio";
  return new Date(value).toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" });
}

export function PersonalSyncSettings({ profile, document }: { profile?: Profile; document: ProfileDocument }) {
  const sync = usePersonalSync();
  const isElectron = window.flowTrackerDesktop?.isElectron === true;
  const automaticActivation = typeof window.flowTrackerDesktop?.provisionPersonalSync === "function";
  const [relayUrl, setRelayUrl] = useState(() => (
    isElectron
      ? __FLOWTRACKER_SYNC_ORIGIN__
      : window.location.origin
  ));
  const [provisioningSecret, setProvisioningSecret] = useState("");
  const [error, setError] = useState("");
  const [errorDetail, setErrorDetail] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  /* Se enseña una vez y no vuelve: no está guardado en ninguna parte, que es
     justo lo que hace que el sobre cifrado sirva de algo. */
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveryAcknowledged, setRecoveryAcknowledged] = useState(false);
  const advancedId = useId();
  /* Y6: volver a ser el escritorio en un equipo nuevo, sólo con el código. */
  const [codigoParaRestaurar, setCodigoParaRestaurar] = useState("");
  const restoreId = useId();

  const restore = async (event: FormEvent) => {
    event.preventDefault();
    if (!codigoParaRestaurar.trim()) return;
    setBusy(true);
    setError("");
    setErrorDetail("");
    try {
      await personalSync.restoreWithCode(codigoParaRestaurar, relayUrl);
      setCodigoParaRestaurar("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo restaurar con ese código.");
    } finally {
      setBusy(false);
    }
  };

  const activate = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    setBusy(true);
    setError("");
    setErrorDetail("");
    try {
      const code = await personalSync.setupDesktop(profile, document, relayUrl, provisioningSecret);
      setProvisioningSecret("");
      setRecoveryCode(code);
      setRecoveryAcknowledged(false);
    } catch (cause) {
      const next = activationMessage(cause);
      setError(next.message);
      setErrorDetail(next.detail ?? "");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    if (!sync.pairingLink) return;
    try {
      await navigator.clipboard.writeText(sync.pairingLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      setError("No pude copiar el enlace. Ábrelo abajo y cópialo manualmente.");
    }
  };

  const revoke = async () => {
    if (busy) return;
    setConfirmingRemoval(false);
    setBusy(true);
    setError("");
    setErrorDetail("");
    try {
      await personalSync.revokeRemoteAndDisable();
      window.requestAnimationFrame(() => window.document.getElementById("personal-sync-start")?.focus());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo retirar la sincronización.");
      window.requestAnimationFrame(() => window.document.getElementById("revoke-personal-sync")?.focus());
    } finally {
      setBusy(false);
    }
  };

  if (profile?.kind === "shared") return (
    <section className="paper-section route-surface settings-section personal-sync-settings">
      <SectionHeading eyebrow="CAPTURA MÓVIL" title="Solo para perfiles personales" />
      <p>La captura desde teléfono no modifica espacios compartidos ni sus movimientos.</p>
    </section>
  );

  /* Antes que nada, y sin nada más en pantalla que distraiga: este código es la
     única forma de volver si se pierde el equipo. La clave del espacio es no
     exportable, así que después de este momento ya no existe manera de
     generarlo otra vez (docs/sync/02-recuperacion.md). */
  if (recoveryCode && !recoveryAcknowledged) return (
    <section className="paper-section route-surface personal-sync-settings" aria-label="Código de recuperación">
      <SectionHeading eyebrow="GUÁRDALO AHORA" title="Tu código de recuperación" />
      <p>
        Con este código recuperas lo sincronizado en otro equipo si pierdes esta laptop
        (Ajustes › Teléfono › «Recuperar con tu código»). Sin él <strong>no hay forma de
        recuperarlo</strong>: ni yo, ni el servidor, ni nadie; lo guardado queda cifrado para
        siempre. No se muestra otra vez.
      </p>
      <p className="recovery-code" role="note"><code>{recoveryCode}</code></p>
      <div className="panel-actions">
        <button type="button" className="button-secondary" onClick={() => navigator.clipboard?.writeText(recoveryCode)}>
          Copiar el código
        </button>
        <button type="button" className="button-primary" onClick={() => { setRecoveryCode(""); setRecoveryAcknowledged(true); }}>
          Ya lo guardé fuera de la laptop
        </button>
      </div>
      <p className="recovery-hint">
        Guárdalo donde no dependa de este equipo: en papel, en tu gestor de contraseñas o
        donde guardas lo importante. Un archivo en esta misma laptop no sirve de nada.
      </p>
    </section>
  );

  return (
    <section className="paper-section route-surface personal-sync-settings" aria-label="Conexión con el teléfono" aria-busy={busy}>
      <SectionHeading eyebrow="CONEXIÓN MÓVIL" title="Usa FlowTracker en tu teléfono" />
      <ConnectionSteps current={!sync.configured ? 1 : sync.pairingLink ? 2 : 3} />

      {sync.recoveryOnServer === false && (
        /* F4: una activación de antes de Y6 no dejó la bóveda en el servidor, y no se
           puede dejar después (la llave de firma de esta laptop no se exporta). Se dice
           en vez de prometer lo que el código no hace. */
        <p className="recovery-hint" role="note">
          Tu código de recuperación es de antes de que pudiera guardarse en el servidor: <strong>con él no se recupera desde otro equipo</strong>.
          Tus datos también viven en el teléfono; si pierdes esta laptop, exporta desde ahí un respaldo completo (Ajustes › Teléfono y respaldo) y restáuralo en la nueva.
        </p>
      )}

      {!sync.configured ? (
        <form className="personal-sync-setup" onSubmit={activate}>
          <div className="personal-sync-start-copy">
            <span className="personal-sync-phone-mark" aria-hidden="true"><IconPhone /></span>
            <div>
              <h3>Conecta este perfil</h3>
              <p>Podrás registrar gastos, ingresos y transferencias desde el teléfono, incluso cuando la laptop esté apagada.</p>
            </div>
          </div>

          {automaticActivation ? (
            <button id="personal-sync-start" className="button-primary personal-sync-primary" type="submit" disabled={busy || !profile}>
              <IconPhone aria-hidden="true" /> {busy ? "Preparando conexión…" : "Preparar mi teléfono"}
            </button>
          ) : (
            <div className="personal-sync-browser-start">
              <strong>Empieza desde la app instalada en tu Mac</strong>
              <span>Ahí FlowTracker puede preparar la conexión de forma segura y mostrarte el QR.</span>
            </div>
          )}

          {!automaticActivation && (
            <details className="personal-sync-advanced">
              <summary aria-controls={advancedId}><IconDisclosure aria-hidden="true" /> Activación avanzada</summary>
              <div id={advancedId}>
                <p>Solo para desarrollo o una instalación administrada.</p>
                <label className="field">
                  <span>Dirección del servicio</span>
                  <input
                    id="personal-sync-relay"
                    type="url"
                    value={relayUrl}
                    onChange={(event) => setRelayUrl(event.target.value)}
                    required
                  />
                </label>
                <label className="field">
                  <span>Código de activación avanzada</span>
                  <input type="password" autoComplete="off" value={provisioningSecret} onChange={(event) => setProvisioningSecret(event.target.value)} required />
                </label>
                <button id="personal-sync-start" className="button-secondary" type="submit" disabled={busy || !profile}>
                  {busy ? "Preparando conexión…" : "Preparar con código"}
                </button>
              </div>
            </details>
          )}

          <p className="personal-sync-boundary"><IconConfirmed aria-hidden="true" /> La laptop conserva el control de cuentas, categorías y presupuestos.</p>
        </form>
      ) : null}

      {!sync.configured ? (
        <form className="personal-sync-restore" onSubmit={restore}>
          <details className="personal-sync-advanced">
            <summary aria-controls={restoreId}><IconDisclosure aria-hidden="true" /> ¿Perdiste la laptop? Recupera con tu código</summary>
            <div id={restoreId}>
              <p>Pega el código de recuperación que guardaste al activar la conexión. Lo sincronizado vuelve a este equipo en un perfil nuevo.</p>
              <label className="field">
                <span>Código de recuperación</span>
                <input
                  id="personal-sync-recovery-code"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={codigoParaRestaurar}
                  onChange={(event) => setCodigoParaRestaurar(event.target.value)}
                  required
                />
              </label>
              <button className="button-secondary" type="submit" disabled={busy || !codigoParaRestaurar.trim()}>
                {busy ? "Recuperando…" : "Recuperar"}
              </button>
            </div>
          </details>
        </form>
      ) : (
        <div className="personal-sync-active">
          {sync.pairingLink ? (
            <div className="pairing-link-panel">
              <PersonalSyncQr value={sync.pairingLink} />
              <div className="pairing-link-copy">
                <span className="eyebrow">PASO 2 DE 3</span>
                <h3>Ahora usa tu teléfono</h3>
                <ol>
                  <li>Abre la app Cámara.</li>
                  <li>Apunta al QR y toca el aviso.</li>
                  <li>Espera hasta ver “Al día”.</li>
                </ol>
                <p><IconOffline aria-hidden="true" /> Este QR es privado. No le tomes una captura ni lo compartas.</p>
                <button className="button-secondary" type="button" onClick={copyLink}><IconCopy aria-hidden="true" /> {copied ? "Enlace copiado" : "Copiar enlace en vez de escanear"}</button>
                <details className="pairing-private-link">
                  <summary>Mostrar enlace privado</summary>
                  <input readOnly value={sync.pairingLink} aria-label="Enlace privado de emparejamiento" />
                </details>
              </div>
            </div>
          ) : (
            <>
              <div className="pairing-complete">
                <span aria-hidden="true"><IconConfirmed /></span>
                <div>
                  <strong>Tu teléfono ya está conectado</strong>
                  <p>Los cambios se sincronizan cuando abres FlowTracker en cualquiera de los dos dispositivos.</p>
                </div>
              </div>
              <StatusBanner
                tone={sync.phase === "error" ? "error" : "info"}
                icon={sync.phase === "offline" ? IconOffline : IconSync}
              >
                {sync.message ?? (sync.pending ? `${sync.pending} cambios pendientes.` : "Cambios al día.")}
              </StatusBanner>
              <dl className="personal-sync-facts">
                <div><dt>Perfil conectado</dt><dd>{sync.profileName}</dd></div>
                <div><dt>Cambios pendientes</dt><dd>{sync.pending}</dd></div>
                <div><dt>Última sincronización</dt><dd>{lastSyncLabel(sync.lastSyncedAt)}</dd></div>
              </dl>
            </>
          )}

          <div className="personal-sync-management">
            <button className="button-secondary" type="button" disabled={sync.phase === "syncing"} onClick={() => void personalSync.syncNow().catch(() => {})}>
              <IconSync aria-hidden="true" /> Sincronizar ahora
            </button>
            <button
              id="revoke-personal-sync"
              className="button-danger"
              type="button"
              disabled={busy || sync.phase === "syncing"}
              aria-expanded={confirmingRemoval}
              onClick={() => setConfirmingRemoval((open) => !open)}
            >
              <IconDelete aria-hidden="true" /> Desconectar teléfono
            </button>
          </div>
          {confirmingRemoval && (
            <InlineDeleteConfirmation
              ariaLabel="Confirmar revocación de la sincronización móvil"
              title="¿Desconectar el teléfono?"
              detail="Se borrará la copia cifrada de sincronización. Tus movimientos guardados en esta laptop no se borrarán."
              confirmLabel="Desconectar"
              onCancel={() => {
                setConfirmingRemoval(false);
                window.requestAnimationFrame(() => window.document.getElementById("revoke-personal-sync")?.focus());
              }}
              onConfirm={() => void revoke()}
            />
          )}
        </div>
      )}
      {error && (
        <div className="personal-sync-error" role="alert">
          <strong>{error}</strong>
          {errorDetail && <details><summary>Ver detalle técnico</summary><p>{errorDetail}</p></details>}
        </div>
      )}
    </section>
  );
}
