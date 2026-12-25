import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { mensajeParaLaPersona } from "../account/session";
import * as Popover from "@radix-ui/react-popover";
import { useEsTelefono } from "../lib/viewport";
import { IconAdd, IconDelete, IconDocument, IconExport, IconWallet, IconOpen, IconReports, IconRestore, IconTune } from "../visual-kit/icons";
import type { ProfileChoice } from "../state/profileChoices";
import { ProfileRow } from "./ProfileSwitcher";
import { AvatarPicker } from "./AvatarPicker";
import { FtMark } from "./Brand";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { useSalida } from "../lib/salida";
import { SectionHeading, SettingRow, SwitchRow } from "./ProductPrimitives";
import { primeraLetra } from "../lib/letras";

export interface ProfileInstrumentItem {
  id: string;
  name: string;
  kind: "personal" | "shared";
  linkedProfileIds?: string[];
  /** Una casa de la que ya no formas parte: se mira, no se cambia. */
  detachedAt?: number;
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
  profiles: readonly ProfileChoice[];
  onSelect: (profileId: string) => boolean;
  onExit: () => void;
  preview?: boolean;
}

export interface ProfilesInstrumentProps {
  profiles: readonly ProfileInstrumentItem[];
  activeProfileId: string;
  /** El id del perfil creado, o `null` si no se pudo. */
  onCreate: (name: string, kind: ProfileInstrumentItem["kind"], linkedProfileIds?: string[]) => string | null;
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
  /** Qué cambia al restaurarlo, para leerlo antes de aceptar. */
  detail?: ReactNode;
}

export interface DataResilienceWorkspaceProps<T> {
  onExport: () => void;
  /** El CSV del ciclo, para abrir en Excel. */
  onExportCsv?: () => void;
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
  /** Revisa el archivo y abre su contenido. Si no sirve, falla con el motivo. */
  onRestoreEverything: (file: File) => Promise<void>;
  /** Lo anterior a una restauración, mientras se conserva. Va bajo «Todos los perfiles». */
  previousState?: ReactNode;
  /** Lo demás que se guarda en archivo, debajo de los respaldos. */
  children?: ReactNode;
  /** Lo que va entre los archivos y el restablecimiento: conectar el teléfono. */
  connections?: ReactNode;
  onInspectBackup: (file: File) => Promise<BackupInspection<T>>;
  onRestore: (data: T) => boolean;
  /** Sin él no hay fila: un perfil compartido no se restablece. */
  onReset?: () => boolean;
  /** Al abrir la confirmación: un aviso flotante no puede taparla. */
  onAskReset?: () => void;
  /** La casa de quien restablece, para decir que no cambia. */
  houseName?: string;
  initialPreview?: { kind: "restore"; inspection: BackupInspection<T> } | { kind: "error"; message: string } | { kind: "reset" };
}

/** La entrada cuando el último perfil ya no se puede abrir: elegir otro.
 *  No es una puerta de seguridad, y no tiene «volver»: no hay a dónde. */
export function ProfileSelectionHub({ profiles, onSelect, onExit, preview = false }: ProfileSelectionHubProps) {
  const [operationError, setOperationError] = useState<string>();
  const list = useRef<HTMLElement>(null);
  const errorSummary = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!preview) list.current?.querySelector("button")?.focus({ focusVisible: false } as FocusOptions);
  }, [preview]);

  const enter = (profileId: string) => {
    if (onSelect(profileId)) { onExit(); return; }
    setOperationError("No se pudo abrir ese perfil. Prueba con otro.");
    window.requestAnimationFrame(() => errorSummary.current?.focus());
  };

  return (
    <main className={`profile-hub entrada ${preview ? "is-preview" : ""}`.trim()} aria-labelledby="profile-hub-title" data-profile-count={profiles.length}>
      <div className="entrada-marco">
        <FtMark aria-hidden="true" className="entrada-marca" />
        <h1 id="profile-hub-title">Selecciona un perfil</h1>
        <p>El último perfil ya no está disponible.</p>
        {operationError && <div ref={errorSummary} className="status-banner error" role="alert" tabIndex={-1}>{operationError}</div>}
        <section ref={list} className="entrada-lista" aria-label="Perfiles disponibles">
          {profiles.map((profile) => <ProfileRow key={profile.id} profile={profile} onSelect={() => enter(profile.id)} trailing={<IconOpen className="perfil-fila-marca" aria-hidden="true" />} />)}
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
  /* La ventana de la foto se apaga al cerrarse en vez de cortarse. */
  const foto = useSalida(enFoto);
  const fotoActual = foto.shown;

  return (
    <section className={`paper-section route-surface profiles-section profiles-instrument ${className}`.trim()} aria-label="Perfiles locales">
      {fotoActual && (
        <AvatarPicker
          leaving={foto.leaving}
          name={fotoActual.name}
          current={fotoActual.avatar}
          onSave={(dataUrl) => { if (onSetAvatar(fotoActual.id, dataUrl)) setPhotoId(null); }}
          onRemove={() => { if (onSetAvatar(fotoActual.id, undefined)) setPhotoId(null); }}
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
            <div><h2>Perfiles</h2></div>
            <button type="button" aria-expanded={adding} onClick={() => handleCreateOpenChange(!adding)}><IconAdd aria-hidden="true" /> {adding ? "Cerrar" : "Nuevo perfil"}</button>
          </header>
          {adding && (
            <section className="profile-create-popover is-inline" role="group" aria-labelledby={`${createFormId}-title`}>
      <div className="profile-create-popover-head">
        <span className="profile-create-popover-mark" aria-hidden="true"><IconAdd /></span>
        <div><h3 id={`${createFormId}-title`}>Crear perfil</h3></div>
      </div>
      <p>{kind === "shared" ? "Cuentas y movimientos compartidos." : "Cuentas y movimientos privados."}</p>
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
                <SwitchRow key={profile.id} label={profile.name} checked={linkedProfileIds.includes(profile.id)}
                  onChange={(on) => {
                    setLinkedProfileIds((current) => on ? [...new Set([...current, profile.id])] : current.filter((id) => id !== profile.id));
                    setMembersError(undefined);
                  }} />
              ))}
            </div>
            {/* Decía «crea primero otro perfil personal», que pedía un
                libro de la otra persona en TU aparato. Su libro vive en
                el suyo: la casa nace contigo y gana integrantes cuando
                alguien entra por invitación. */}
            <small>Selecciona tu perfil. La otra persona entra con una invitación.</small>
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
          <div><h2>Perfiles</h2></div>
          <Popover.Trigger asChild>
            <button type="button" aria-haspopup="dialog" aria-expanded={adding}><IconAdd aria-hidden="true" /> Nuevo perfil</button>
          </Popover.Trigger>
        </header>
        <Popover.Portal>
          <Popover.Content className="profile-create-popover" role="dialog" aria-labelledby={`${createFormId}-title`} align="end" sideOffset={8} collisionPadding={12}>
            <div className="profile-create-popover-head">
              <span className="profile-create-popover-mark" aria-hidden="true"><IconAdd /></span>
              <div><h3 id={`${createFormId}-title`}>Crear perfil</h3></div>
            </div>
            <p>{kind === "shared" ? "Cuentas y movimientos compartidos." : "Cuentas y movimientos privados."}</p>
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
                      <SwitchRow key={profile.id} label={profile.name} checked={linkedProfileIds.includes(profile.id)}
                  onChange={(on) => {
                    setLinkedProfileIds((current) => on ? [...new Set([...current, profile.id])] : current.filter((id) => id !== profile.id));
                    setMembersError(undefined);
                  }} />
                    ))}
                  </div>
                  {/* Decía «crea primero otro perfil personal», que pedía un
                      libro de la otra persona en TU aparato. Su libro vive en
                      el suyo: la casa nace contigo y gana integrantes cuando
                      alguien entra por invitación. */}
                  <small>Selecciona tu perfil. La otra persona entra con una invitación.</small>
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
              aria-label={profile.avatar ? `Cambiar la foto de ${profile.name}` : `Agregar foto a ${profile.name}`}
            >
              {profile.avatar
                ? <img src={profile.avatar} alt="" />
                : <span aria-hidden="true">{primeraLetra(profile.name).toLocaleUpperCase("es-PE") || "P"}</span>}
            </button>
            <div><strong>{profile.name}</strong><span>{profile.kind === "shared" ? `Compartido con ${(profile.linkedProfileIds ?? []).map((id) => profileNameById.get(id)).filter(Boolean).join(" y ") || "sin integrantes"}` : "Personal"}</span></div>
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
                  catch (causa) { setErrorInvitacion(mensajeParaLaPersona(causa, "No se pudo crear la invitación.")); }
                }}
              >
                <IconAdd aria-hidden="true" />
              </button>
            )}
            {invitando === profile.id && (
              <div className="profile-invite">
                <p className="card-ledger-hint">
                  Quien abra este enlace con su cuenta verá <strong>{profile.name}</strong> junto a sus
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
                      catch { setCopiado(false); setErrorInvitacion("No se pudo copiar. Selecciona el enlace y cópialo."); }
                    }}>{copiado ? "Copiado" : "Copiar enlace"}</button>
                  </>
                )}
                {!enlace && !errorInvitacion && <p className="card-ledger-hint">Generando enlace</p>}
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
export function DataResilienceWorkspace<T>({ onExport, onExportCsv, onExportEverything, onRestoreEverything, onInspectBackup, onRestore, onReset, onAskReset, houseName, initialPreview, profileCount, movementCount, children, connections, previousState }: DataResilienceWorkspaceProps<T>) {
  const importInput = useRef<HTMLInputElement>(null);
  const fullInput = useRef<HTMLInputElement>(null);
  const importTrigger = useRef<HTMLButtonElement>(null);
  const resetTrigger = useRef<HTMLButtonElement>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupInspection<T> | null>(initialPreview?.kind === "restore" ? initialPreview.inspection : null);
  const [importError, setImportError] = useState<string | null>(initialPreview?.kind === "error" ? initialPreview.message : null);
  const [fullError, setFullError] = useState<string | null>(null);
  const [pendingReset, setPendingReset] = useState(initialPreview?.kind === "reset");
  // En el teléfono la barra de abajo tapaba los botones de la confirmación.
  useEffect(() => { if (pendingReset) resetTrigger.current?.parentElement?.scrollIntoView({ block: "center" }); }, [pendingReset]);

  const inspectBackup = async (file?: File) => {
    if (!file) return;
    try {
      setPendingBackup(await onInspectBackup(file));
      setImportError(null);
    } catch (error) {
      setPendingBackup(null);
      setImportError(mensajeParaLaPersona(error, "No se pudo leer el archivo. Elige un respaldo exportado desde la app."));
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
    if (!onReset?.()) return;
    setPendingReset(false);
    returnFocus(resetTrigger.current);
  };

  return (
    <div className="data-resilience-workspace">
      <div className="settings-main">
        <section className="paper-section route-surface backup-section">
          <SectionHeading title="Respaldo en archivo" />
          {/* El respaldo del perfil se lleva SÓLO el perfil abierto, y eso basta
              para volver de un accidente. El de todos lleva además cómo se
              enlazan: sin él, la casa llega a otro navegador sin integrantes. */}
          <div className="archivo-fila">
            <SettingRow icon={IconDocument} title="Este perfil" detail={movementCount === 1 ? "1 movimiento" : `${movementCount} movimientos`}>{null}</SettingRow>
            <div className="archivo-acciones">
              <button className="button-secondary" type="button" aria-label="Exportar respaldo" onClick={onExport}><IconExport aria-hidden="true" /> Exportar</button>
              <input ref={importInput} className="sr-only" type="file" accept="application/json,.json" onChange={(event) => inspectBackup(event.target.files?.[0])} aria-label="Seleccionar respaldo JSON" />
              <button id="backup-import-trigger" ref={importTrigger} className="button-secondary" type="button" aria-label="Restaurar respaldo" onClick={() => importInput.current?.click()}><IconRestore aria-hidden="true" /> Restaurar</button>
            </div>
          </div>
          {pendingBackup && (
            <div className="backup-confirm" role="group" aria-label="Confirmar restauración del respaldo">
              <p><strong>Respaldo listo para restaurar</strong><span>{pendingBackup.movementCount === 1 ? "Incluye 1 movimiento" : `Incluye ${pendingBackup.movementCount} movimientos`} y reemplaza los datos actuales.</span></p>
              {pendingBackup.detail && <div className="backup-confirm-detail">{pendingBackup.detail}</div>}
              <button className="button-secondary" type="button" autoFocus onClick={cancelRestore}>Conservar datos actuales</button>
              <button className="button-primary expense" type="button" onClick={confirmRestore}>Restaurar datos</button>
            </div>
          )}
          {importError && (
            <div className="backup-error" role="alert">
              <strong>No se pudo preparar el respaldo.</strong>
              <span>{importError}</span>
              <button type="button" onClick={() => { setImportError(null); returnFocus(importTrigger.current); }}>Cerrar aviso</button>
            </div>
          )}
          <div className="archivo-fila">
            <SettingRow icon={IconWallet} title="Todos los perfiles" detail={profileCount === 1 ? "1 perfil y su configuración" : `${profileCount} perfiles y su configuración`}>{null}</SettingRow>
            <div className="archivo-acciones">
              <button className="button-secondary" type="button" aria-label="Exportar todos los perfiles" onClick={onExportEverything}><IconExport aria-hidden="true" /> Exportar</button>
              <input ref={fullInput} className="sr-only" type="file" accept="application/json,.json"
                onChange={(event) => { const file = event.target.files?.[0]; if (file) { setFullError(null); onRestoreEverything(file).catch((error: unknown) => setFullError(mensajeParaLaPersona(error, "No se pudo leer el archivo. Elige un respaldo exportado desde la app."))); } event.target.value = ""; }}
                aria-label="Seleccionar respaldo completo JSON" />
              <button className="button-secondary" type="button" aria-label="Restaurar todos los perfiles" onClick={() => fullInput.current?.click()}><IconRestore aria-hidden="true" /> Restaurar</button>
            </div>
          </div>
          {fullError && (
            <div className="backup-error" role="alert">
              <strong>No se pudo preparar el respaldo.</strong>
              <span>{fullError}</span>
              <button type="button" onClick={() => setFullError(null)}>Cerrar aviso</button>
            </div>
          )}
          {previousState}
          {onExportCsv && (
            <div className="archivo-fila">
              <SettingRow icon={IconReports} title="Movimientos del ciclo" detail="CSV para Excel">{null}</SettingRow>
              <div className="archivo-acciones">
                <button className="button-secondary" type="button" aria-label="Exportar CSV del ciclo" onClick={onExportCsv}><IconExport aria-hidden="true" /> Exportar</button>
              </div>
            </div>
          )}
          {children}
        </section>
      </div>
      {connections}
      {onReset && <aside className="settings-aside">
        <button id="reset-local-data" ref={resetTrigger} className="danger-row" type="button" onClick={() => { onAskReset?.(); setPendingReset(true); }} aria-expanded={pendingReset}>
          <IconDelete aria-hidden="true" /><span><strong>Empezar de nuevo</strong><small>Elimina solo los movimientos</small></span>
        </button>
        {pendingReset && (
          <InlineDeleteConfirmation
            ariaLabel="Confirmar un nuevo inicio"
            title="¿Empezar de nuevo?"
            detail={`${movementCount === 1 ? "Se elimina el único movimiento" : `Se eliminan los ${movementCount} movimientos`} de este perfil en todos tus aparatos. Se conservan cuentas, tarjetas, préstamos, ahorro, categorías y gastos fijos. ${houseName ? `${houseName} conserva sus movimientos, aportes y presupuesto.` : "Los demás perfiles no cambian."} Exporta un respaldo antes.`}
            confirmLabel="Empezar de nuevo"
            onCancel={cancelReset}
            onConfirm={confirmReset}
          />
        )}
      </aside>}
    </div>
  );
}
