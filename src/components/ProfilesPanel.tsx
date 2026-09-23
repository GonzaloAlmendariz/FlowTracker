/* Ajustes › Perfiles con el lenguaje del resto de la app (antes del deploy,
 * 2026-09-22). Era la pantalla vieja: botones «Usar», un ícono de ajuste que
 * desplegaba el renombre en línea, el alta en un popover y la foto escondida
 * tras el círculo. Ahora: una LISTA, y cada perfil abre su pantalla con lo que
 * se puede hacer con él —abrirlo, cambiarle la foto, renombrarlo, invitar a su
 * casa—.
 *
 * Y la regla del aparato (ver `data/ownership.ts`): el perfil personal de otra
 * persona de tu casa se ve, porque la casa lo nombra, pero no se abre. */
import { useId, useState, type FormEvent } from "react";
import { AvatarPicker } from "./AvatarPicker";
import { DetailSheet } from "./TaskPrimitives";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { IconAdd } from "../visual-kit/icons";
import type { ProfileInstrumentItem, ProfilesInstrumentProps } from "./SettingsPrimitives";

type Screen = { id: string; step: "detalle" | "renombrar" | "invitar" } | null;

export function ProfilesPanel({ profiles, activeProfileId, onCreate, onSwitch, onRename, onSetAvatar, onInvite, ownerId, housemates, onSetOwner }: ProfilesInstrumentProps & {
  ownerId?: string;
  housemates: ReadonlySet<string>;
  onSetOwner: (profileId: string) => boolean;
}) {
  const formId = useId();
  const [screen, setScreen] = useState<Screen>(null);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProfileInstrumentItem["kind"]>("personal");
  const [error, setError] = useState<string>();
  const [newName, setNewName] = useState("");
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<string>();
  const [copied, setCopied] = useState(false);

  const nameOf = new Map(profiles.map((profile) => [profile.id, profile.name]));
  const open = profiles.find((profile) => profile.id === screen?.id);
  const inPhoto = profiles.find((profile) => profile.id === photoId);
  const initial = (text: string) => text.trim().charAt(0).toLocaleUpperCase("es-PE") || "P";
  const detailOf = (profile: ProfileInstrumentItem) => profile.kind === "shared"
    ? `Casa · ${(profile.linkedProfileIds ?? []).map((id) => nameOf.get(id)).filter(Boolean).join(" y ") || "sin integrantes"}`
    : profile.id === ownerId ? "Personal · tú"
    : housemates.has(profile.id) ? "Integrante de la casa · su libro no se abre aquí"
    : "Personal";

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) { setError("Escribe un nombre para el perfil."); focusFirstInvalid(event.currentTarget); return; }
    // Una casa nace contigo: la otra persona entra después, con una invitación.
    const members = kind === "shared" && ownerId ? [ownerId] : undefined;
    if (!onCreate(name.trim(), kind, members)) { setError("No se pudo crear el perfil."); return; }
    setName(""); setKind("personal"); setError(undefined); setAdding(false);
  };

  const invite = async (profile: ProfileInstrumentItem) => {
    if (!onInvite) return;
    setScreen({ id: profile.id, step: "invitar" }); setLink(""); setLinkError(undefined); setCopied(false);
    try { setLink(await onInvite(profile.id, profile.name)); }
    catch (cause) { setLinkError(cause instanceof Error ? cause.message : "No se pudo crear la invitación."); }
  };

  return (
    <DomainPanel className="profiles-panel">
      <PanelHeading title="Perfiles">
        <div className="panel-actions">
          <button type="button" className="pill-button primary" onClick={() => setAdding(true)} aria-haspopup="dialog"><IconAdd size={15} /> Nuevo perfil</button>
        </div>
      </PanelHeading>
      <div className="panel-body">
        <ul className="task-row-list">
          {profiles.map((profile) => (
            <li key={profile.id} className="task-row-item">
              <button type="button" className="task-row category-row profile-list-row" onClick={() => { setScreen({ id: profile.id, step: "detalle" }); setNewName(profile.name); }}>
                <span className="task-row-glyph profile-list-avatar" aria-hidden="true">
                  {profile.avatar ? <img src={profile.avatar} alt="" /> : initial(profile.name)}
                </span>
                <span className="task-row-name">{profile.name}<small>{detailOf(profile)}</small></span>
                <span className="task-row-amount task-row-chevron">{profile.id === activeProfileId ? "Abierto" : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <DetailSheet open={Boolean(open) && screen?.step === "detalle"} title={open?.name ?? ""} onClose={() => setScreen(null)}>
        {open && (
          <section className="cost-detail">
            <button type="button" className="profile-sheet-avatar" onClick={() => setPhotoId(open.id)} aria-label={open.avatar ? `Cambiar la foto de ${open.name}` : `Poner una foto a ${open.name}`}>
              {open.avatar ? <img src={open.avatar} alt="" /> : <span aria-hidden="true">{initial(open.name)}</span>}
              <small>{open.avatar ? "Cambiar foto" : "Poner foto"}</small>
            </button>
            <p className="detail-note">{detailOf(open)}</p>
            <div className="detail-actions">
              {open.id !== activeProfileId && !housemates.has(open.id) && (
                <button type="button" className="button-primary" onClick={() => { if (onSwitch(open.id)) setScreen(null); }}>Abrir {open.name}</button>
              )}
              <button type="button" className="button-secondary" aria-label={`Renombrar ${open.name}`} onClick={() => setScreen({ id: open.id, step: "renombrar" })}>Renombrar</button>
              {onInvite && open.kind === "shared" && (
                <button type="button" className="button-secondary" onClick={() => invite(open)}>Invitar a alguien a {open.name}</button>
              )}
              {open.kind === "personal" && open.id !== ownerId && (
                <button type="button" className="button-secondary" onClick={() => { if (onSetOwner(open.id)) setScreen(null); }}>Este es mi perfil</button>
              )}
            </div>
            {housemates.has(open.id) && (
              <p className="detail-note">Es de otra persona de tu casa: la casa lo nombra para decir quién pagó o aportó, pero su libro no se abre desde tu aparato. Si en realidad eres tú, toca «Este es mi perfil».</p>
            )}
            {open.kind === "shared" && !onInvite && (
              <p className="detail-note">Para invitar a alguien a la casa hace falta entrar con tu cuenta (Ajustes › Cuenta).</p>
            )}
          </section>
        )}
      </DetailSheet>

      <DetailSheet open={Boolean(open) && screen?.step === "renombrar"} title={open ? `Renombrar ${open.name}` : ""} onClose={() => setScreen(open ? { id: open.id, step: "detalle" } : null)}>
        {open && (
          <form className="panel-form" onSubmit={(event) => {
            event.preventDefault();
            if (!newName.trim()) { setError("Escribe el nuevo nombre."); return; }
            if (onRename(open.id, newName.trim())) { setError(undefined); setScreen({ id: open.id, step: "detalle" }); }
            else setError("No se pudo guardar el nuevo nombre.");
          }}>
            <label className={`field ${error ? "is-error" : ""}`}>
              <span>Nombre</span>
              <input autoFocus value={newName} onChange={(event) => { setNewName(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-label={`Nuevo nombre de ${open.name}`} />
              <FieldError id={`${formId}-rename-error`}>{error}</FieldError>
            </label>
            <button type="submit" className="button-primary">Guardar</button>
          </form>
        )}
      </DetailSheet>

      <DetailSheet open={Boolean(open) && screen?.step === "invitar"} title={open ? `Invitar a ${open.name}` : ""} onClose={() => setScreen(open ? { id: open.id, step: "detalle" } : null)}>
        {open && (
          <section className="cost-detail">
            <p className="detail-note">Quien abra este enlace y entre a su cuenta verá <strong>{open.name}</strong> junto a sus propios espacios. Sirve una sola vez y vence en tres días.</p>
            {/* El enlace se ENSEÑA además de copiarse: en Safari el portapapeles
                falla sin gesto directo. */}
            {link && (
              <>
                <label className="field"><span>Enlace</span><input readOnly value={link} onFocus={(event) => event.currentTarget.select()} aria-label={`Enlace de invitación a ${open.name}`} /></label>
                <div className="detail-actions">
                  <button type="button" className="button-primary" onClick={async () => {
                    try { await navigator.clipboard.writeText(link); setCopied(true); }
                    catch { setLinkError("No se pudo copiar. Selecciona el enlace y cópialo a mano."); }
                  }}>{copied ? "Copiado" : "Copiar enlace"}</button>
                  {typeof navigator.share === "function" && (
                    <button type="button" className="button-secondary" onClick={() => navigator.share({ title: `Únete a ${open.name}`, url: link }).catch(() => undefined)}>Compartir</button>
                  )}
                </div>
              </>
            )}
            {!link && !linkError && <p className="detail-note">Creando el enlace…</p>}
            <FieldError id={`${formId}-invite-error`}>{linkError}</FieldError>
          </section>
        )}
      </DetailSheet>

      <DetailSheet open={adding} title="Nuevo perfil" onClose={() => setAdding(false)}>
        <form className="panel-form" onSubmit={create}>
          <label className={`field ${error ? "is-error" : ""}`}>
            <span>Nombre</span>
            <input autoFocus value={name} onChange={(event) => { setName(event.target.value); setError(undefined); }} placeholder={kind === "shared" ? "Ej. La casa" : "Ej. Negocio"} aria-invalid={Boolean(error)} />
            <FieldError id={`${formId}-create-error`}>{error}</FieldError>
          </label>
          <div className="scope-chips" role="radiogroup" aria-label="Tipo de perfil">
            <button type="button" role="radio" aria-checked={kind === "personal"} className={`scope-chip ${kind === "personal" ? "is-on" : ""}`.trim()} onClick={() => setKind("personal")}>Personal</button>
            <button type="button" role="radio" aria-checked={kind === "shared"} className={`scope-chip ${kind === "shared" ? "is-on" : ""}`.trim()} onClick={() => setKind("shared")}>Compartido</button>
          </div>
          <p className="detail-note">{kind === "shared" ? "La casa nace contigo; la otra persona entra después con una invitación." : "Un libro privado, sólo tuyo."}</p>
          <button type="submit" className="button-primary">Crear perfil</button>
        </form>
      </DetailSheet>

      {inPhoto && (
        <AvatarPicker
          name={inPhoto.name}
          current={inPhoto.avatar}
          onSave={(dataUrl) => { if (onSetAvatar(inPhoto.id, dataUrl)) setPhotoId(null); }}
          onRemove={() => { if (onSetAvatar(inPhoto.id, undefined)) setPhotoId(null); }}
          onClose={() => setPhotoId(null)}
        />
      )}
    </DomainPanel>
  );
}
