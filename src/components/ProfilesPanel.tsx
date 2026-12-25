/* Ajustes › Perfiles con el lenguaje del resto de la app (antes del deploy,
 * 2026-09-22). Era la pantalla vieja: botones «Usar», un ícono de ajuste que
 * desplegaba el renombre en línea, el alta en un popover y la foto escondida
 * tras el círculo. Ahora: una LISTA, y cada perfil abre su pantalla con lo que
 * se puede hacer con él —abrirlo, cambiarle la foto, renombrarlo, invitar a su
 * casa—.
 *
 * Y la regla del aparato (ver `data/ownership.ts`): el perfil personal de otra
 * persona de tu casa se ve, porque la casa lo nombra, pero no se abre. */
import { mensajeParaLaPersona } from "../account/session";
import { useEffect, useId, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { AvatarPicker } from "./AvatarPicker";
import { DetailSheet } from "./TaskPrimitives";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { IconAdd, IconConfirmed, IconDelete, IconEdit, IconHousingCategory, IconOpen, IconWallet } from "../visual-kit/icons";
import type { ProfileInstrumentItem, ProfilesInstrumentProps } from "./SettingsPrimitives";
import { useSalida } from "../lib/salida";
import type { DatosInvitacion, Invitacion } from "../account/session";
import { primeraLetra } from "../lib/letras";
import { HojaPie } from "./HojaPie";
import { invitacionPedida, olvidarInvitacion } from "../lib/invitarAhora";

/** `directo`: la invitación se abrió sin pasar por la ficha, así que cerrarla tampoco lleva ahí. */
type Screen = { id: string; step: "detalle" | "renombrar" | "invitar"; directo?: boolean } | null;

/** Quien vive en una casa, con lo que este aparato sabe de él. */
export interface HousePerson { id: string; name: string; remote?: boolean }

/** Una acción de la ficha: fila entera, con ícono y destino. */
function Accion({ icon: Icon, label, ariaLabel, onClick }: { icon: typeof IconAdd; label: string; ariaLabel?: string; onClick: () => void }) {
  return (
    <button type="button" className="profile-action" aria-label={ariaLabel} onClick={onClick}>
      <span className="profile-action-icon" aria-hidden="true"><Icon /></span>
      <span>{label}</span>
      <IconOpen aria-hidden="true" />
    </button>
  );
}

const OTRA = "__otra__";
const fechaCorta = (ms: number) => new Date(ms).toLocaleDateString("es-PE", { day: "numeric", month: "long" });

export function ProfilesPanel({ profiles, people, activeProfileId, onCreate, onSwitch, onRename, onSetAvatar, onInvite, ownerId, housemates, onSetOwner, joined, onForgetHouse, onKeepHouse, onRemoveProfile, removable }: Omit<ProfilesInstrumentProps, "onInvite"> & {
  /** Todos los perfiles del registro, también los de otras personas que no
   *  se abren aquí: hacen falta para nombrar a quién vive en cada casa. */
  people: readonly HousePerson[];
  onInvite?: (datos: DatosInvitacion) => Promise<Invitacion>;
  ownerId?: string;
  housemates: ReadonlySet<string>;
  onSetOwner: (profileId: string) => boolean;
  /** Quiénes están HOY en cada casa tuya, según la cuenta. Sin dato (sin
   *  conexión todavía) no se afirma que alguien haya salido. */
  joined?: ReadonlyMap<string, ReadonlySet<string>>;
  /** Quitar de este aparato una casa de la que ya no formas parte. */
  onForgetHouse?: (profileId: string) => boolean;
  /** Eliminar un perfil sin registros. `removable` dice cuál se puede. */
  onRemoveProfile?: (profileId: string) => boolean;
  removable?: (profileId: string) => boolean;
  /** Seguir con ella por tu cuenta, como una casa nueva y tuya. */
  onKeepHouse?: (profileId: string) => boolean;
}) {
  const formId = useId();
  const [screen, setScreen] = useState<Screen>(null);
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProfileInstrumentItem["kind"]>("personal");
  const [error, setError] = useState<string>();
  const [newName, setNewName] = useState("");
  const [sent, setSent] = useState<Invitacion | null>(null);
  const [linkError, setLinkError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [slot, setSlot] = useState<string>(OTRA);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [myName, setMyName] = useState("");
  const [forgetting, setForgetting] = useState(false);

  const nameOf = new Map(people.map((person) => [person.id, person.name]));
  const personOf = new Map(people.map((person) => [person.id, person]));
  const open = profiles.find((profile) => profile.id === screen?.id);
  const inPhoto = profiles.find((profile) => profile.id === photoId);
  /* La ventana de la foto se apaga al cerrarse en vez de cortarse. */
  const foto = useSalida(inPhoto);
  const fotoActual = foto.shown;
  /* Un perfil que se sigue llamando «Personal» firmaba la invitación como
     «Personal te invitó a Hogar» y aparecía así en «Quién aporta»: antes de
     invitar se le pregunta cómo se llama quien invita. */
  const ownerName = ownerId ? nameOf.get(ownerId)?.trim() ?? "" : "";
  const needsMyName = Boolean(ownerId) && (!ownerName || ownerName.toLocaleLowerCase("es-PE") === "personal");
  const initial = (text: string) => primeraLetra(text).toLocaleUpperCase("es-PE") || "P";
  const detailOf = (profile: ProfileInstrumentItem) => profile.detachedAt != null ? "Casa de la que ya no formas parte"
    : profile.kind === "shared"
    ? `Casa de ${(profile.linkedProfileIds ?? []).map((id) => nameOf.get(id)).filter(Boolean).join(" y ") || "un solo integrante"}`
    : profile.id === ownerId ? "Tu perfil"
    : housemates.has(profile.id) ? "Integrante de la casa"
    : "Personal";

  /* El color de cada persona es el mismo que en Casa: su orden en la casa. */
  const casaDe = (id: string) => profiles.find((profile) => profile.kind === "shared" && profile.detachedAt == null && (profile.linkedProfileIds ?? []).includes(id));
  const tonoDe = (id: string): CSSProperties | undefined => {
    const index = casaDe(id)?.linkedProfileIds?.indexOf(id) ?? -1;
    return index < 0 ? undefined : ({ "--person": `var(--house-person-${index % 4})` } as CSSProperties);
  };
  const fotoDe = (id: string) => profiles.find((profile) => profile.id === id)?.avatar;
  const cara = (id: string, name: string, avatar?: string): ReactNode => (
    <span key={id} className="profile-face" style={tonoDe(id)} aria-hidden="true">{avatar ? <img src={avatar} alt="" /> : initial(name)}</span>
  );
  /* Una casa sin foto se reconoce por quienes viven en ella. */
  const caras = (profile: ProfileInstrumentItem): ReactNode => {
    const dentro = profile.kind === "shared" && !profile.avatar ? (profile.linkedProfileIds ?? []).filter((id) => nameOf.has(id)).slice(0, 3) : [];
    return dentro.length > 1 ? dentro.map((id) => cara(id, nameOf.get(id)!, fotoDe(id))) : cara(profile.id, profile.name, profile.avatar);
  };

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) { setError("Escribe un nombre para el perfil."); focusFirstInvalid(event.currentTarget); return; }
    // Una casa nace contigo: la otra persona entra después, con una invitación.
    const members = kind === "shared" && ownerId ? [ownerId] : undefined;
    const creado = onCreate(name.trim(), kind, members);
    if (!creado) { setError("No se pudo crear el perfil."); return; }
    setName(""); setKind("personal"); setError(undefined); setAdding(false);
    /* Una casa se crea para compartirla: sigue la invitación, que se puede cerrar. */
    if (kind === "shared" && onInvite) prepararInvitacion(creado, []);
  };

  /* Los lugares que la casa ya daba a alguien que todavía no entró con su
     cuenta: el perfil que se armó a mano para poder registrar sus aportes.
     Invitarlo a ESE lugar hace que lo ya registrado siga siendo suyo. */
  /* Y a quien salió se le vuelve a invitar a SU lugar: invitada como «otra
     persona» entraba de tercera y lo que ya había puesto quedaba a nombre de
     alguien que nadie reconocía. */
  const salio = (house: ProfileInstrumentItem, id: string) => {
    const dentro = joined?.get(house.id);
    return Boolean(dentro && personOf.get(id)?.remote && !dentro.has(id));
  };
  const slotsOf = (house: ProfileInstrumentItem) => (house.linkedProfileIds ?? [])
    .filter((id) => id !== ownerId && personOf.get(id) && (!personOf.get(id)?.remote || salio(house, id)))
    .map((id) => ({ id, name: nameOf.get(id) ?? "Integrante" }));

  const prepararInvitacion = (id: string, slots: { id: string }[], directo = true) => {
    setScreen({ id, step: "invitar", directo });
    setSent(null); setLinkError(undefined); setCopied(false); setGuestEmail("");
    setSlot(slots[0]?.id ?? OTRA);
    setGuestName(""); setMyName("");
  };
  const openInvite = (house: ProfileInstrumentItem, directo = false) => prepararInvitacion(house.id, slotsOf(house), directo);

  /* Se llegó desde «Invitar a alguien» de otra pantalla. */
  const pedida = onInvite ? profiles.find((profile) => profile.id === invitacionPedida() && profile.kind === "shared" && profile.detachedAt == null) : undefined;
  useEffect(() => {
    if (pedida) openInvite(pedida, true);
    olvidarInvitacion();
    // Solo al entrar a la pantalla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendInvite = async (house: ProfileInstrumentItem, withEmail: boolean) => {
    if (!onInvite || sending) return;
    const email = guestEmail.trim();
    const slotName = slot !== OTRA ? nameOf.get(slot) : undefined;
    const name = (slotName ?? guestName).trim();
    const signer = needsMyName ? myName.trim() : ownerName;
    if (needsMyName && !signer) { setLinkError("Escribe tu nombre. Aparece en la invitación."); return; }
    // Para WhatsApp el correo es opcional, pero si se escribió tiene que servir.
    if ((withEmail || email) && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setLinkError("Escribe un correo válido, por ejemplo nombre@gmail.com."); return; }
    setSending(true); setLinkError(undefined);
    if (needsMyName && ownerId) onRename(ownerId, signer);
    try {
      setSent(await onInvite({
        profileId: house.id, label: house.name,
        ...(email ? { email, ...(withEmail ? {} : { sendEmail: false }) } : {}),
        ...(name ? { inviteeName: name } : {}),
        ...(signer ? { inviterName: signer } : {}),
        ...(slot !== OTRA ? { memberProfileId: slot } : {})
      }));
    } catch (cause) {
      setLinkError(mensajeParaLaPersona(cause, "No se pudo crear la invitación."));
    } finally {
      setSending(false);
    }
  };

  return (
    <DomainPanel className="profiles-panel">
      <PanelHeading title="Tus perfiles">
        <div className="panel-actions">
          <button type="button" className="pill-button primary" onClick={() => setAdding(true)} aria-haspopup="dialog"><IconAdd size={15} /> Nuevo perfil</button>
        </div>
      </PanelHeading>
      <div className="panel-body">
        <ul className="profile-tiles" data-count={profiles.length}>
          {profiles.map((profile) => (
            <li key={profile.id}>
              <button type="button" className="profile-list-row" aria-haspopup="dialog" onClick={() => { setScreen({ id: profile.id, step: "detalle" }); setNewName(profile.name); setForgetting(false); }}>
                <span className="profile-faces">{caras(profile)}</span>
                <span className="profile-tile-text"><strong>{profile.name}</strong><small>{detailOf(profile)}</small></span>
                {profile.id === activeProfileId
                  ? <span className="house-chip is-done"><IconConfirmed aria-hidden="true" />Abierto</span>
                  : <IconOpen className="profile-tile-go" aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <DetailSheet open={Boolean(open) && screen?.step === "detalle"} title={open?.name ?? ""} onClose={() => setScreen(null)}>
        {open && (
          <section className="cost-detail profile-sheet">
            <button type="button" className="profile-sheet-avatar" onClick={() => setPhotoId(open.id)} aria-label={open.avatar ? `Cambiar la foto de ${open.name}` : `Agregar foto a ${open.name}`}>
              <span className="profile-faces is-grande">{caras(open)}</span>
              <small>{open.avatar ? "Cambiar foto" : "Agregar foto"}</small>
            </button>
            <p className="detail-note profile-sheet-kind">{open.kind === "shared" && open.detachedAt == null ? "Casa compartida" : detailOf(open)}</p>
            {open.kind === "shared" && open.detachedAt == null && (open.linkedProfileIds ?? []).length > 0 && (
              <ul className="profile-people" aria-label={`Integrantes de ${open.name}`}>
                {(open.linkedProfileIds ?? []).map((id) => (
                  <li key={id}>
                    {cara(id, nameOf.get(id) ?? "Integrante", fotoDe(id))}
                    <strong>{nameOf.get(id) ?? "Integrante"}</strong>
                    <span>{id === ownerId ? "Tú" : salio(open, id) ? "Sin acceso" : personOf.get(id)?.remote ? "Con acceso" : "Acceso pendiente"}</span>
                  </li>
                ))}
              </ul>
            )}
            {open.id !== activeProfileId && !housemates.has(open.id) && (
              <HojaPie><button type="button" className="button-primary" onClick={() => { if (onSwitch(open.id)) setScreen(null); }}>Abrir {open.name}</button></HojaPie>
            )}
            {!forgetting && (open.detachedAt == null || onKeepHouse) && (
              <div className="profile-actions">
                {open.detachedAt == null && <Accion icon={IconEdit} label="Renombrar" ariaLabel={`Renombrar ${open.name}`} onClick={() => setScreen({ id: open.id, step: "renombrar" })} />}
                {onInvite && open.kind === "shared" && open.detachedAt == null && <Accion icon={IconAdd} label={`Invitar a alguien a ${open.name}`} onClick={() => openInvite(open)} />}
                {open.kind === "personal" && open.id !== ownerId && <Accion icon={IconConfirmed} label="Este es mi perfil" onClick={() => { if (onSetOwner(open.id)) setScreen(null); }} />}
                {open.detachedAt != null && onKeepHouse && <Accion icon={IconHousingCategory} label="Seguir por mi cuenta" onClick={() => { if (onKeepHouse(open.id)) setScreen(null); }} />}
              </div>
            )}
            {onRemoveProfile && removable?.(open.id) && (forgetting
              ? <InlineDeleteConfirmation ariaLabel={`Confirmar que eliminas ${open.name}`} title={`¿Eliminar ${open.name}?`} detail="No tiene registros. Se elimina también en tus otros aparatos." confirmLabel="Eliminar perfil" onCancel={() => setForgetting(false)} onConfirm={() => { if (onRemoveProfile(open.id)) setScreen(null); }} />
              : <button type="button" className="button-danger" onClick={() => setForgetting(true)}><IconDelete /> Eliminar perfil</button>)}
            {open.detachedAt != null && onForgetHouse && !forgetting && (
              <button type="button" className="button-danger" onClick={() => setForgetting(true)}><IconDelete /> Quitar de este aparato</button>
            )}
            {open.detachedAt != null && (
              forgetting && onForgetHouse
                ? <InlineDeleteConfirmation ariaLabel={`Confirmar que quitas ${open.name} de este aparato`} title={`¿Quitar ${open.name} de este aparato?`} detail="Se quita solo de este aparato. La otra persona conserva la casa." confirmLabel="Quitar la casa" onCancel={() => setForgetting(false)} onConfirm={() => { if (onForgetHouse(open.id)) { setForgetting(false); setScreen(null); } }} />
                : <p className="detail-note">Solo lectura hasta la fecha en que saliste. Para volver necesitas otra invitación. "Seguir por mi cuenta" crea una casa tuya con estos datos.</p>
            )}
            {housemates.has(open.id) && (
              <p className="detail-note">Perfil de otro integrante de la casa. Sus datos personales no se abren desde este aparato. Si te corresponde, usa "Este es mi perfil".</p>
            )}
            {open.kind === "shared" && open.detachedAt == null && !onInvite && (
              <p className="detail-note">Para invitar, inicia sesión en Ajustes › Cuenta.</p>
            )}
          </section>
        )}
      </DetailSheet>

      <DetailSheet open={Boolean(open) && screen?.step === "renombrar"} title={open ? `Renombrar ${open.name}` : ""} onClose={() => setScreen(open ? { id: open.id, step: "detalle" } : null)}>
        {open && (
          <form className="panel-form" onSubmit={(event) => {
            event.preventDefault();
            if (!newName.trim()) { setError("Escribe el nuevo nombre."); focusFirstInvalid(event.currentTarget); return; }
            if (onRename(open.id, newName.trim())) { setError(undefined); setScreen({ id: open.id, step: "detalle" }); }
            else setError("No se pudo guardar el nuevo nombre.");
          }}>
            <label className={`field ${error ? "is-error" : ""}`}>
              <span>Nombre</span>
              <input autoFocus value={newName} onChange={(event) => { setNewName(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-rename-error` : undefined} aria-label={`Nuevo nombre de ${open.name}`} />
              <FieldError id={`${formId}-rename-error`}>{error}</FieldError>
            </label>
            <HojaPie><button type="submit" className="button-primary">Guardar</button></HojaPie>
          </form>
        )}
      </DetailSheet>

      <DetailSheet open={Boolean(open) && screen?.step === "invitar"} title={open ? `Invitar a ${open.name}` : ""} onClose={() => setScreen(open && !screen?.directo ? { id: open.id, step: "detalle" } : null)}>
        {open && !sent && (
          <form className="panel-form invite-form" onSubmit={(event) => { event.preventDefault(); void sendInvite(open, true); }}>
            <p className="detail-note">Recibirá un correo para unirse a <strong>{open.name}</strong>. Si no tiene cuenta, la crea en ese paso.</p>
            {slotsOf(open).length > 0 && (
              <div className="field">
                <span id={`${formId}-slot`}>Invitado</span>
                <div className="scope-chips" role="radiogroup" aria-labelledby={`${formId}-slot`}>
                  {[...slotsOf(open), { id: OTRA, name: "Otra persona" }].map((option) => (
                    <button key={option.id} type="button" role="radio" aria-checked={slot === option.id} className={`scope-chip ${slot === option.id ? "is-on" : ""}`.trim()} onClick={() => setSlot(option.id)}>{option.name}</button>
                  ))}
                </div>
              </div>
            )}
            {slot === OTRA && (
              <label className="field">
                <span>Nombre</span>
                <input value={guestName} onChange={(event) => setGuestName(event.target.value)} placeholder="Ej. Rocco" autoComplete="off" />
              </label>
            )}
            {needsMyName && (
              <label className="field">
                <span>Tu nombre</span>
                <input value={myName} onChange={(event) => { setMyName(event.target.value); setLinkError(undefined); }} placeholder="Ej. Gonzalo" autoComplete="given-name" aria-describedby={`${formId}-myname-note`} />
                <small id={`${formId}-myname-note`} className="field-hint">Aparece en la invitación y será el nombre de tu perfil personal.</small>
              </label>
            )}
            <label className={`field ${linkError ? "is-error" : ""}`}>
              <span>Correo{slot !== OTRA && nameOf.get(slot) ? ` de ${nameOf.get(slot)}` : ""}</span>
              <input type="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete="off" value={guestEmail}
                onChange={(event) => { setGuestEmail(event.target.value); setLinkError(undefined); }} placeholder="nombre@correo.com" aria-invalid={Boolean(linkError)} />
              <small className="field-hint">Con el correo, la invitación también aparece dentro de la app.</small>
              <FieldError id={`${formId}-invite-error`}>{linkError}</FieldError>
            </label>
            <HojaPie><button type="submit" className="button-primary" disabled={sending}>{sending ? "Enviando" : "Enviar invitación"}</button></HojaPie>
            <button type="button" className="button-secondary invite-linkonly" disabled={sending} onClick={() => void sendInvite(open, false)}>Crear un enlace para WhatsApp</button>
          </form>
        )}
        {open && sent && (
          <section className="cost-detail invite-done">
            {sent.emailedTo
              ? <p className="invite-status is-ok" role="status"><strong>Invitación enviada a {sent.emailedTo}.</strong> Puede llegar a Promociones o Spam.</p>
              : sent.emailError
                ? <p className="invite-status is-warn" role="alert"><strong>No se pudo enviar el correo.</strong> Envía este enlace por WhatsApp u otro medio. <small>{sent.emailError}</small></p>
                : <p className="invite-status" role="status"><strong>Enlace creado.</strong> Envíalo por WhatsApp u otro medio.</p>}
            {/* El enlace se ENSEÑA además de copiarse: en Safari el portapapeles
                falla sin gesto directo. */}
            <label className="field"><span>Enlace de invitación</span><input readOnly value={sent.link} onFocus={(event) => event.currentTarget.select()} aria-label={`Enlace de invitación a ${open.name}`} /></label>
            <HojaPie>
              <button type="button" className={sent.emailedTo ? "button-secondary" : "button-primary"} onClick={async () => {
                try { await navigator.clipboard.writeText(sent.link); setCopied(true); }
                catch { setLinkError("No se pudo copiar. Selecciona el enlace y cópialo."); }
              }}>{copied ? "Copiado" : "Copiar enlace"}</button>
              {typeof navigator.share === "function" ? (
                <button type="button" className="button-secondary" onClick={() => navigator.share({ title: `Únete a ${open.name}`, text: `Te invito a ${open.name} en FlowTracker`, url: sent.link }).catch(() => undefined)}>Compartir</button>
              ) : (
                /* Sin la hoja de compartir del sistema (la mayoría de los
                   navegadores de escritorio) sólo quedaba «Copiar enlace»:
                   WhatsApp Web abre el mensaje ya escrito. */
                <a className="button-secondary" href={`https://wa.me/?text=${encodeURIComponent(`Te invito a ${open.name} en FlowTracker: ${sent.link}`)}`} target="_blank" rel="noopener noreferrer">Enviar por WhatsApp</a>
              )}
            </HojaPie>
            <p className="detail-note">Vence el {fechaCorta(sent.expiresAt)} y sirve una sola vez.{sent.forEmail ? ` Solo se acepta con la cuenta ${sent.forEmail}. También aparece dentro de la app.` : ""}</p>
            <FieldError id={`${formId}-copy-error`}>{linkError}</FieldError>
            <button type="button" className="button-secondary" onClick={() => openInvite(open, screen?.directo)}>Invitar a otra persona</button>
          </section>
        )}
      </DetailSheet>

      <DetailSheet open={adding} title="Nuevo perfil" onClose={() => setAdding(false)}>
        <form className="panel-form" onSubmit={create}>
          <label className={`field ${error ? "is-error" : ""}`}>
            <span>Nombre</span>
            <input autoFocus value={name} onChange={(event) => { setName(event.target.value); setError(undefined); }} placeholder={kind === "shared" ? "Ej. La casa" : "Ej. Negocio"} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-create-error` : undefined} />
            <FieldError id={`${formId}-create-error`}>{error}</FieldError>
          </label>
          <div className="profile-kinds" role="radiogroup" aria-label="Tipo de perfil">
            {([["personal", "Personal", "Solo tú tienes acceso.", IconWallet], ["shared", "Compartido", "Los demás entran con una invitación.", IconHousingCategory]] as const).map(([value, label, detail, Icon]) => (
              <button key={value} type="button" role="radio" aria-checked={kind === value} className="profile-kind" onClick={() => setKind(value)}>
                <Icon aria-hidden="true" /><strong>{label}</strong><small>{detail}</small>
              </button>
            ))}
          </div>
          <HojaPie><button type="submit" className="button-primary">Crear perfil</button></HojaPie>
        </form>
      </DetailSheet>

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
    </DomainPanel>
  );
}
