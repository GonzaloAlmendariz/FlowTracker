import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import * as Popover from "@radix-ui/react-popover";
import { useEsTelefono } from "../lib/viewport";
import { IconAdd, IconContinue, IconDelete, IconExport, IconOffline, IconRestore, IconTune } from "../visual-kit/icons";
import { AvatarPicker } from "./AvatarPicker";
import { FtMark } from "./Brand";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { SectionHeading } from "./ProductPrimitives";

export interface ProfileInstrumentItem {
  id: string;
  name: string;
  kind: "personal" | "shared";
  linkedProfileIds?: string[];
  /** La foto del espacio, si su dueño puso una. Local a este aparato. */
  avatar?: string;
}

export interface ProfileHubItem extends ProfileInstrumentItem {
  currency: string;
  updatedAt: number;
  /** La foto del espacio, si su dueño puso una. */
  avatar?: string;
}

export interface ProfileSelectionHubProps {
  profiles: readonly ProfileHubItem[];
  activeProfileId: string;
  onSelect: (profileId: string) => boolean;
  onExit: () => void;
  preview?: boolean;
}

export interface ProfilesInstrumentProps {
  profiles: readonly ProfileInstrumentItem[];
  activeProfileId: string;
  onCreate: (name: string, kind: ProfileInstrumentItem["kind"], linkedProfileIds?: string[]) => boolean;
  onSwitch: (profileId: string) => boolean;
  onRename: (profileId: string, name: string) => boolean;
  /** `undefined` quita la foto. Vive sólo en este aparato. */
  onSetAvatar: (profileId: string, avatar: string | undefined) => boolean;
  /** Crear el enlace con el que otra persona entra a un espacio compartido.
   *  Ausente cuando no hay sesión de cuenta: sin cuenta no hay a qué invitar. */
  onInvite?: (profileId: string, name: string) => Promise<string>;
  className?: string;
}

export interface BackupInspection<T> {
  data: T;
  movementCount: number;
}

export interface DataResilienceWorkspaceProps<T> {
  onExport: () => void;
  /** Todos los perfiles y cómo se enlazan, en un archivo. */
  onExportEverything: () => void;
  /** Cuántos perfiles hay de verdad. El texto decía «los tres perfiles»
   *  escrito a mano, de cuando el modelo suponía tres —tú, la otra persona y
   *  la casa—: con un solo perfil, como el de Gonzalo, la frase afirmaba dos
   *  que no existen. */
  profileCount: number;
  /** Cuántos movimientos se van a perder al restablecer. El aviso de RESTAURAR
   *  ya dice «{n} movimientos · reemplazará los datos actuales», y el de
   *  restablecer —que es MÁS destructivo, porque no hay archivo del que
   *  volver— no decía nada de lo que estaba en juego. La asimetría iba al
   *  revés: más información en el acto menos peligroso. */
  movementCount: number;
  onRestoreEverything: (file: File) => void;
  onInspectBackup: (file: File) => Promise<BackupInspection<T>>;
  onRestore: (data: T) => boolean;
  onReset: () => boolean;
  initialPreview?: { kind: "restore"; inspection: BackupInspection<T> } | { kind: "error"; message: string } | { kind: "reset" };
}

/** Standalone local-space gate. It selects the existing profile registry; it is not authentication. */
export function ProfileSelectionHub({ profiles, activeProfileId, onSelect, onExit, preview = false }: ProfileSelectionHubProps) {
  const [operationError, setOperationError] = useState<string>();
  const activeButton = useRef<HTMLButtonElement>(null);
  const errorSummary = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (preview) return;
    window.requestAnimationFrame(() => activeButton.current?.focus());
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onExit();
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onExit, preview]);

  const announceFailure = (message: string) => {
    setOperationError(message);
    window.requestAnimationFrame(() => errorSummary.current?.focus());
  };

  const enter = (profileId: string) => {
    if (profileId === activeProfileId || onSelect(profileId)) {
      setOperationError(undefined);
      onExit();
      return;
    }
    announceFailure("No se pudo abrir ese espacio. El espacio activo no cambió.");
  };

  return (
    <main className={`profile-hub ${preview ? "is-preview" : ""}`.trim()} aria-labelledby="profile-hub-title" data-profile-count={profiles.length}>
      <div className="profile-hub-frame">
        <header className="profile-hub-brand">
          <div className="profile-hub-lockup"><FtMark aria-hidden="true" /><span><strong>FLOW</strong><strong>TRACKER</strong></span></div>
        </header>

        <section className="profile-hub-main">
          <div className="profile-hub-stage">
            <div className="profile-hub-intro">
              <span className="eyebrow">ESPACIOS LOCALES</span>
              <h1 id="profile-hub-title">Elige un espacio</h1>
              <p>Cada perfil mantiene sus movimientos y preferencias por separado.</p>
            </div>

            <button className="profile-hub-close" type="button" onClick={onExit}>Volver</button>

            {operationError && <div ref={errorSummary} className="status-banner error profile-hub-error" role="alert" tabIndex={-1}>{operationError}</div>}

            <section className={`profile-hub-accounts ${profiles.length === 1 ? "is-single" : ""}`} aria-label="Espacios disponibles">
              <div className="profile-hub-list">
                {profiles.map((profile) => {
                  const active = profile.id === activeProfileId;
                  const initials = profile.name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toLocaleUpperCase("es-PE") || "P";
                  return (
                    <button
                      key={profile.id}
                      ref={active ? activeButton : undefined}
                      type="button"
                      className={`profile-hub-account ${active ? "is-active" : ""}`}
                      aria-current={active ? "true" : undefined}
                      aria-label={`${active ? "Continuar con" : "Abrir"} ${profile.name}. Espacio local en ${profile.currency}`}
                      onClick={() => enter(profile.id)}
                    >
                      {/* La foto si la hay, y la inicial si no: el defecto no
                          cambia, sólo deja de ser la única opción. */}
                      <span className="profile-hub-avatar" role="img" aria-label={`Perfil local ${profile.name}`}>
                        {profile.avatar ? <img src={profile.avatar} alt="" /> : initials}
                      </span>
                      <span className="profile-hub-account-copy">
                        <strong>{profile.name}</strong>
                        {active && profiles.length > 1 && <span className="profile-hub-current">Actual</span>}
                        <small>{profile.kind === "shared" ? "Compartido" : "Personal"} · {profile.currency} · Local</small>
                      </span>
                      <span className="profile-hub-action">{active ? "Continuar" : "Abrir"} <IconContinue aria-hidden="true" /></span>
                    </button>
                  );
                })}
              </div>
            </section>

            <aside className="profile-hub-foot" aria-label="Privacidad y administración">
              <span><IconOffline aria-hidden="true" /> Datos locales</span>
              <p>Gestionar en <strong>Ajustes · Perfiles</strong></p>
            </aside>
          </div>
        </section>
      </div>
    </main>
  );
}

/** Exact local-profile manager shared by Settings and its interactive Kit specimen. */
export function ProfilesInstrument({ profiles, activeProfileId, onCreate, onSwitch, onRename, onSetAvatar, onInvite, className = "" }: ProfilesInstrumentProps) {
  const esTelefono = useEsTelefono();
  const [invitando, setInvitando] = useState<string | null>(null);
  const [enlace, setEnlace] = useState("");
  const [errorInvitacion, setErrorInvitacion] = useState<string | undefined>(undefined);
  const [copiado, setCopiado] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProfileInstrumentItem["kind"]>("personal");
  const [linkedProfileIds, setLinkedProfileIds] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const createFormId = useId();
  const renameFormId = useId();
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string>();
  const [membersError, setMembersError] = useState<string>();
  const [renameError, setRenameError] = useState<string>();
  const [switchError, setSwitchError] = useState<string>();

  const handleCreateOpenChange = (open: boolean) => {
    setAdding(open);
    setCreateError(undefined);
    setMembersError(undefined);
    if (!open) {
      setName("");
      setKind("personal");
      setLinkedProfileIds([]);
    }
  };

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) {
      setCreateError("Escribe un nombre para el perfil.");
      focusFirstInvalid(event.currentTarget);
      return;
    }
    if (kind === "shared" && linkedProfileIds.length < 1) {
      setMembersError("Elige al menos tu propio perfil.");
      focusFirstInvalid(event.currentTarget);
      return;
    }
    if (!onCreate(name.trim(), kind, kind === "shared" ? linkedProfileIds : undefined)) {
      setCreateError("No se pudo guardar el perfil. Tus datos siguen en el formulario.");
      return;
    }
    setName("");
    setKind("personal");
    setLinkedProfileIds([]);
    setCreateError(undefined);
    setMembersError(undefined);
    setAdding(false);
  };

  const personalProfiles = profiles.filter((profile) => profile.kind === "personal");
  const profileNameById = new Map(profiles.map((profile) => [profile.id, profile.name]));

  const rename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingId || !editName.trim()) {
      setRenameError("Escribe el nuevo nombre del perfil.");
      focusFirstInvalid(event.currentTarget);
      return;
    }
    if (!onRename(editingId, editName.trim())) {
      setRenameError("No se pudo guardar el nuevo nombre.");
      return;
    }
    setRenameError(undefined);
    setEditingId(null);
  };

  const enFoto = profiles.find((profile) => profile.id === photoId);

  return (
    <section className={`paper-section route-surface profiles-section profiles-instrument ${className}`.trim()} aria-label="Perfiles locales">
      {enFoto && (
        <AvatarPicker
          name={enFoto.name}
          current={enFoto.avatar}
          onSave={(dataUrl) => { if (onSetAvatar(enFoto.id, dataUrl)) setPhotoId(null); }}
          onRemove={() => { if (onSetAvatar(enFoto.id, undefined)) setPhotoId(null); }}
          onClose={() => setPhotoId(null)}
        />
      )}
      {/* En el TELÉFONO el alta va en línea, no flotando.

          Un popover anclado se reposiciona cuando se abre el teclado del
          iPhone, y el formulario terminaba empujado fuera de la pantalla:
          sólo quedaban «Cancelar» y «Crear perfil» asomando arriba. Lo
          reportó Gonzalo intentando crear el perfil compartido. En línea el
          navegador desplaza el campo enfocado a la vista por sí solo, que es
          el comportamiento que ya funciona en el resto de la app. */}
      {esTelefono ? (
        <>
          <header className="section-heading">
            <div><span className="eyebrow">PERFILES LOCALES</span><h2>Espacios financieros</h2></div>
            <button type="button" aria-expanded={adding} onClick={() => handleCreateOpenChange(!adding)}><IconAdd aria-hidden="true" /> {adding ? "Cerrar" : "Nuevo perfil"}</button>
          </header>
          {adding && (
            <section className="profile-create-popover is-inline" role="group" aria-labelledby={`${createFormId}-title`}>
      <div className="profile-create-popover-head">
        <span className="profile-create-popover-mark" aria-hidden="true"><IconAdd /></span>
        <div><span className="eyebrow">NUEVO PERFIL</span><h3 id={`${createFormId}-title`}>Crear perfil</h3></div>
      </div>
      <p>{kind === "shared" ? "Un espacio común para sus cuentas y movimientos." : "Un espacio financiero privado."}</p>
      <form className="profile-create-form" onSubmit={create}>
        <label className={`field ${createError ? "is-error" : ""}`}>
          <span>Nombre del perfil</span>
          <input autoFocus value={name} onChange={(event) => { setName(event.target.value); setCreateError(undefined); }} placeholder="Ej. Hogar" aria-invalid={Boolean(createError)} aria-describedby={createError ? `${createFormId}-name-error` : undefined} />
          <FieldError id={`${createFormId}-name-error`}>{createError}</FieldError>
        </label>
        <fieldset className="profile-type-field">
          <legend>Tipo</legend>
          <div className="profile-type-options">
            <label><input type="radio" name={`${createFormId}-kind`} value="personal" checked={kind === "personal"} onChange={() => { setKind("personal"); setMembersError(undefined); }} /><span><strong>Personal</strong><small>Solo tú</small></span></label>
            <label><input type="radio" name={`${createFormId}-kind`} value="shared" checked={kind === "shared"} onChange={() => { setKind("shared"); setLinkedProfileIds(personalProfiles.map((profile) => profile.id)); setMembersError(undefined); }} /><span><strong>Compartido</strong><small>Dos o más personas</small></span></label>
          </div>
        </fieldset>
        {kind === "shared" && (
          <fieldset className={`profile-members-field ${membersError ? "is-error" : ""}`} aria-describedby={membersError ? `${createFormId}-members-error` : undefined}>
            <legend>Integrantes</legend>
            <div className="profile-member-options">
              {personalProfiles.map((profile) => (
                <label className="checkbox-field" key={profile.id}>
            <input
              type="checkbox"
              checked={linkedProfileIds.includes(profile.id)}
              onChange={(event) => {
                setLinkedProfileIds((current) => event.target.checked ? [...new Set([...current, profile.id])] : current.filter((id) => id !== profile.id));
                setMembersError(undefined);
              }}
              aria-invalid={Boolean(membersError)}
            />
            <span>{profile.name}</span>
                </label>
              ))}
            </div>
            {/* Decía «crea primero otro perfil personal», que pedía un
                libro de la otra persona en TU aparato. Su libro vive en
                el suyo: la casa nace contigo y gana integrantes cuando
                alguien entra por invitación. */}
            <small>Marca tu propio perfil. La otra persona entra después, con una invitación.</small>
            <FieldError id={`${createFormId}-members-error`}>{membersError}</FieldError>
          </fieldset>
        )}
        <div className="profile-create-actions">
          <button className="button-secondary" type="button" onClick={() => handleCreateOpenChange(false)}>Cancelar</button>
          <button className="button-primary" type="submit">Crear perfil</button>
        </div>
      </form>
            </section>
          )}
        </>
      ) : (
      <Popover.Root open={adding} onOpenChange={handleCreateOpenChange}>
        <header className="section-heading">
          <div><span className="eyebrow">PERFILES LOCALES</span><h2>Espacios financieros</h2></div>
          <Popover.Trigger asChild>
            <button type="button" aria-haspopup="dialog" aria-expanded={adding}><IconAdd aria-hidden="true" /> Nuevo perfil</button>
          </Popover.Trigger>
        </header>
        <Popover.Portal>
          <Popover.Content className="profile-create-popover" role="dialog" aria-labelledby={`${createFormId}-title`} align="end" sideOffset={8} collisionPadding={12}>
            <div className="profile-create-popover-head">
              <span className="profile-create-popover-mark" aria-hidden="true"><IconAdd /></span>
              <div><span className="eyebrow">NUEVO PERFIL</span><h3 id={`${createFormId}-title`}>Crear perfil</h3></div>
            </div>
            <p>{kind === "shared" ? "Un espacio común para sus cuentas y movimientos." : "Un espacio financiero privado."}</p>
            <form className="profile-create-form" onSubmit={create}>
              <label className={`field ${createError ? "is-error" : ""}`}>
                <span>Nombre del perfil</span>
                <input autoFocus value={name} onChange={(event) => { setName(event.target.value); setCreateError(undefined); }} placeholder="Ej. Hogar" aria-invalid={Boolean(createError)} aria-describedby={createError ? `${createFormId}-name-error` : undefined} />
                <FieldError id={`${createFormId}-name-error`}>{createError}</FieldError>
              </label>
              <fieldset className="profile-type-field">
                <legend>Tipo</legend>
                <div className="profile-type-options">
                  <label><input type="radio" name={`${createFormId}-kind`} value="personal" checked={kind === "personal"} onChange={() => { setKind("personal"); setMembersError(undefined); }} /><span><strong>Personal</strong><small>Solo tú</small></span></label>
                  <label><input type="radio" name={`${createFormId}-kind`} value="shared" checked={kind === "shared"} onChange={() => { setKind("shared"); setLinkedProfileIds(personalProfiles.map((profile) => profile.id)); setMembersError(undefined); }} /><span><strong>Compartido</strong><small>Dos o más personas</small></span></label>
                </div>
              </fieldset>
              {kind === "shared" && (
                <fieldset className={`profile-members-field ${membersError ? "is-error" : ""}`} aria-describedby={membersError ? `${createFormId}-members-error` : undefined}>
                  <legend>Integrantes</legend>
                  <div className="profile-member-options">
                    {personalProfiles.map((profile) => (
                      <label className="checkbox-field" key={profile.id}>
                        <input
                          type="checkbox"
                          checked={linkedProfileIds.includes(profile.id)}
                          onChange={(event) => {
                            setLinkedProfileIds((current) => event.target.checked ? [...new Set([...current, profile.id])] : current.filter((id) => id !== profile.id));
                            setMembersError(undefined);
                          }}
                          aria-invalid={Boolean(membersError)}
                        />
                        <span>{profile.name}</span>
                      </label>
                    ))}
                  </div>
                  {/* Decía «crea primero otro perfil personal», que pedía un
                      libro de la otra persona en TU aparato. Su libro vive en
                      el suyo: la casa nace contigo y gana integrantes cuando
                      alguien entra por invitación. */}
                  <small>Marca tu propio perfil. La otra persona entra después, con una invitación.</small>
                  <FieldError id={`${createFormId}-members-error`}>{membersError}</FieldError>
                </fieldset>
              )}
              <div className="profile-create-actions">
                <Popover.Close asChild><button className="button-secondary" type="button">Cancelar</button></Popover.Close>
                <button className="button-primary" type="submit">Crear perfil</button>
              </div>
            </form>
            <Popover.Arrow className="profile-create-popover-arrow" aria-hidden="true" />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      )}
      <div className="profile-list">
        {switchError && <p className="field-message error" role="alert">{switchError}</p>}
        {profiles.map((profile) => (
          <div className="profile-row" key={profile.id}>
            {/* La foto se cambia desde donde se ve, que es el propio espacio
                de la lista: un ajuste aparte obligaría a recordar dónde está. */}
            <button
              className="profile-row-avatar"
              type="button"
              onClick={() => setPhotoId(profile.id)}
              aria-label={profile.avatar ? `Cambiar la foto de ${profile.name}` : `Poner una foto a ${profile.name}`}
            >
              {profile.avatar
                ? <img src={profile.avatar} alt="" />
                : <span aria-hidden="true">{profile.name.trim().charAt(0).toLocaleUpperCase("es-PE") || "P"}</span>}
            </button>
            <div><strong>{profile.name}</strong><span>{profile.kind === "shared" ? `Compartido · ${(profile.linkedProfileIds ?? []).map((id) => profileNameById.get(id)).filter(Boolean).join(" y ") || "sin integrantes"}` : "Personal · local"}</span></div>
            {profile.id === activeProfileId
              ? <span className="profile-active">Activo</span>
              : <button className="button-secondary" type="button" onClick={() => {
                if (onSwitch(profile.id)) setSwitchError(undefined);
                else setSwitchError("No se pudo cambiar de perfil. El perfil actual sigue activo.");
              }}>Usar</button>}
            <button
              className="row-action"
              type="button"
              onClick={() => {
                setEditingId((current) => current === profile.id ? null : profile.id);
                setEditName(profile.name);
                setRenameError(undefined);
              }}
              aria-label={`Renombrar ${profile.name}`}
              aria-expanded={editingId === profile.id}
            >
              <IconTune aria-hidden="true" />
            </button>
            {/* Invitar sólo tiene sentido en un espacio COMPARTIDO y con
                cuenta: sin cuenta no hay dónde alojar lo compartido. */}
            {onInvite && profile.kind === "shared" && (
              <button
                type="button"
                className="row-action"
                aria-label={`Invitar a alguien a ${profile.name}`}
                aria-expanded={invitando === profile.id}
                onClick={async () => {
                  if (invitando === profile.id) { setInvitando(null); return; }
                  setInvitando(profile.id); setEnlace(""); setErrorInvitacion(undefined); setCopiado(false);
                  try { setEnlace(await onInvite(profile.id, profile.name)); }
                  catch (causa) { setErrorInvitacion(causa instanceof Error ? causa.message : "No se pudo crear la invitación."); }
                }}
              >
                <IconAdd aria-hidden="true" />
              </button>
            )}
            {invitando === profile.id && (
              <div className="profile-invite">
                <p className="card-ledger-hint">
                  Quien abra este enlace y entre a su cuenta verá <strong>{profile.name}</strong> junto a sus
                  propios espacios. Sirve una sola vez y vence en tres días.
                </p>
                {/* El enlace se ENSEÑA además de copiarse: en Safari el
                    portapapeles falla sin gesto directo, y quedarse sin
                    enlace visible sería peor que no tener botón. */}
                {enlace && (
                  <>
                    <input readOnly value={enlace} aria-label={`Enlace de invitación a ${profile.name}`} onFocus={(event) => event.currentTarget.select()} />
                    <button type="button" className="button-primary" onClick={async () => {
                      try { await navigator.clipboard.writeText(enlace); setCopiado(true); }
                      catch { setCopiado(false); setErrorInvitacion("No se pudo copiar. Selecciona el enlace y cópialo a mano."); }
                    }}>{copiado ? "Copiado" : "Copiar enlace"}</button>
                  </>
                )}
                {!enlace && !errorInvitacion && <p className="card-ledger-hint">Creando el enlace…</p>}
                <FieldError id={`${renameFormId}-invite-error`}>{errorInvitacion}</FieldError>
              </div>
            )}
            {editingId === profile.id && (
              <form className="profile-rename" onSubmit={rename}>
                <input value={editName} onChange={(event) => { setEditName(event.target.value); setRenameError(undefined); }} aria-label={`Nuevo nombre de ${profile.name}`} autoFocus aria-invalid={Boolean(renameError)} aria-describedby={renameError ? `${renameFormId}-name-error` : undefined} />
                <button className="button-primary" type="submit">Guardar</button>
                <FieldError id={`${renameFormId}-name-error`}>{renameError}</FieldError>
              </form>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Complete local data-resilience workspace: export, inspected restore and safe reset. */
export function DataResilienceWorkspace<T>({ onExport, onExportEverything, onRestoreEverything, onInspectBackup, onRestore, onReset, initialPreview, profileCount, movementCount }: DataResilienceWorkspaceProps<T>) {
  const importInput = useRef<HTMLInputElement>(null);
  const fullInput = useRef<HTMLInputElement>(null);
  const importTrigger = useRef<HTMLButtonElement>(null);
  const resetTrigger = useRef<HTMLButtonElement>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupInspection<T> | null>(initialPreview?.kind === "restore" ? initialPreview.inspection : null);
  const [importError, setImportError] = useState<string | null>(initialPreview?.kind === "error" ? initialPreview.message : null);
  const [pendingReset, setPendingReset] = useState(initialPreview?.kind === "reset");

  const inspectBackup = async (file?: File) => {
    if (!file) return;
    try {
      setPendingBackup(await onInspectBackup(file));
      setImportError(null);
    } catch (error) {
      setPendingBackup(null);
      setImportError(error instanceof Error ? error.message : "No pudimos leer el respaldo.");
    } finally {
      if (importInput.current) importInput.current.value = "";
    }
  };
  const returnFocus = (target: HTMLElement | null) => window.requestAnimationFrame(() => target?.focus());
  const cancelRestore = () => {
    setPendingBackup(null);
    returnFocus(importTrigger.current);
  };
  const confirmRestore = () => {
    if (!pendingBackup) return;
    if (!onRestore(pendingBackup.data)) {
      setImportError("No se pudo restaurar el respaldo. Los datos actuales no cambiaron.");
      return;
    }
    setPendingBackup(null);
    setImportError(null);
    returnFocus(importTrigger.current);
  };
  const cancelReset = () => {
    setPendingReset(false);
    returnFocus(resetTrigger.current);
  };
  const confirmReset = () => {
    if (!onReset()) return;
    setPendingReset(false);
    returnFocus(resetTrigger.current);
  };

  return (
    <div className="data-resilience-workspace">
      <div className="settings-main">
        <section className="paper-section route-surface backup-section">
          <SectionHeading eyebrow="RESGUARDO LOCAL" title="Respaldo en archivo" />
          <p className="backup-copy">Descarga una copia manual o restaura un archivo compatible. Esta sección no conecta el teléfono ni envía el respaldo fuera del dispositivo.</p>
          <div className="backup-actions">
            <button className="button-secondary" type="button" onClick={onExport}><IconExport aria-hidden="true" /> Exportar respaldo</button>
            <input ref={importInput} className="sr-only" type="file" accept="application/json,.json" onChange={(event) => inspectBackup(event.target.files?.[0])} aria-label="Seleccionar respaldo JSON" />
            <button id="backup-import-trigger" ref={importTrigger} className="button-primary" type="button" onClick={() => importInput.current?.click()}><IconRestore aria-hidden="true" /> Restaurar respaldo</button>
          </div>
          {importError && (
            <div className="backup-error" role="alert">
              <strong>No pudimos preparar el respaldo.</strong>
              <span>{importError}</span>
              <button type="button" onClick={() => { setImportError(null); returnFocus(importTrigger.current); }}>Cerrar aviso</button>
            </div>
          )}
          {/* El respaldo de arriba se lleva SÓLO el perfil abierto, y eso basta
              para volver de un accidente. Mudarse a otro navegador es otra
              cosa: sin los demás perfiles ni cómo se enlazan, la casa llega sin
              sus integrantes y hay que rehacerlos a mano. El acto ya existía en
              el store, probado, y no tenía botón. */}
          <div className="backup-full">
            <h3>Mudar todo a otro navegador</h3>
            <p>{profileCount === 1
              ? "Un archivo con tu perfil y su configuración, para abrir FlowTracker en otra dirección sin rehacer nada."
              : `Un archivo con tus ${profileCount} perfiles y cómo se enlazan, para abrir FlowTracker en otra dirección sin rehacer nada.`}</p>
            <div className="backup-actions">
              <button className="button-secondary" type="button" onClick={onExportEverything}><IconExport aria-hidden="true" /> Exportar todos los perfiles</button>
              <input ref={fullInput} className="sr-only" type="file" accept="application/json,.json"
                onChange={(event) => { const file = event.target.files?.[0]; if (file) onRestoreEverything(file); event.target.value = ""; }}
                aria-label="Seleccionar respaldo completo JSON" />
              <button className="button-secondary" type="button" onClick={() => fullInput.current?.click()}><IconRestore aria-hidden="true" /> Restaurar todos los perfiles</button>
            </div>
          </div>
          {pendingBackup && (
            <div className="backup-confirm" role="group" aria-label="Confirmar restauración del respaldo">
              <p><strong>Respaldo listo para restaurar</strong><span>{pendingBackup.movementCount} movimientos · reemplazará los datos actuales.</span></p>
              <button className="button-secondary" type="button" autoFocus onClick={cancelRestore}>Conservar datos actuales</button>
              <button className="button-primary expense" type="button" onClick={confirmRestore}>Restaurar datos</button>
            </div>
          )}
        </section>
      </div>
      <aside className="settings-aside">
        <button id="reset-local-data" ref={resetTrigger} className="danger-row" type="button" onClick={() => setPendingReset(true)} aria-expanded={pendingReset}>
          <IconDelete aria-hidden="true" /><span><strong>Restablecer datos locales</strong><small>Vuelve al conjunto inicial</small></span>
        </button>
        {pendingReset && (
          <InlineDeleteConfirmation
            ariaLabel="Confirmar restablecimiento local"
            title="¿Restablecer este perfil?"
            detail={`Se sustituirán ${movementCount === 1 ? "su único movimiento" : `sus ${movementCount} movimientos`} y sus preferencias por el conjunto inicial. Exporta un respaldo antes si quieres poder volver. Esta acción no afecta otros perfiles.`}
            confirmLabel="Restablecer perfil"
            onCancel={cancelReset}
            onConfirm={confirmReset}
          />
        )}
      </aside>
    </div>
  );
}
