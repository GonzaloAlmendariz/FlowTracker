/* La cara de un perfil y el cambio entre perfiles (2026-12-22).
 *
 * Una sola cara en la barra, el riel, el menú de la foto y la entrada: una
 * persona es un círculo con su color de la casa; una casa, las caras de
 * quienes viven en ella. Cambiar de perfil es un toque desde donde estés: en
 * la computadora abre un menú junto a la foto, sin salir de la pantalla. */
import { useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import * as Popover from "@radix-ui/react-popover";
import type { ProfileChoice, ProfilePerson } from "../state/profileChoices";
import { IconAdd, IconConfirmed, IconDisclosure, IconHousingCategory, IconSettings } from "../visual-kit/icons";
import { primeraLetra } from "../lib/letras";

export const iniciales = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(primeraLetra).join("").toLocaleUpperCase("es-PE") || "P";

function Persona({ person, corta = false }: { person: ProfilePerson; corta?: boolean }) {
  return (
    <span className="cara-persona" style={{ "--person": `var(--house-person-${person.tone % 4})` } as CSSProperties}>
      {person.avatar ? <img src={person.avatar} alt="" /> : corta ? primeraLetra(iniciales(person.name)) : iniciales(person.name)}
    </span>
  );
}

export function ProfileFace({ profile, label, className = "" }: { profile: Pick<ProfileChoice, "kind" | "avatar" | "people">; label?: string; className?: string }) {
  const casa = profile.kind === "shared";
  const forma = casa && (profile.avatar || profile.people.length < 2) ? "is-casa" : casa ? "is-grupo" : "is-persona";
  return (
    <span className={`cara ${forma} ${className}`.trim()} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      {casa && profile.avatar ? <img src={profile.avatar} alt="" />
        : forma === "is-casa" ? <IconHousingCategory aria-hidden="true" />
        : profile.people.slice(0, 2).map((person) => <Persona key={person.id} person={person} corta={casa} />)}
    </span>
  );
}

export function ProfileRow({ profile, active = false, onSelect, trailing }: { profile: ProfileChoice; active?: boolean; onSelect: () => void; trailing?: ReactNode }) {
  return (
    <button type="button" className="perfil-fila" aria-current={active ? "true" : undefined} aria-label={`${active ? "Continuar con" : "Abrir"} ${profile.name}. ${profile.detail}`} onClick={onSelect}>
      <ProfileFace profile={profile} />
      <span className="perfil-fila-texto"><strong>{profile.name}</strong><small>{profile.detail}</small></span>
      {active ? <IconConfirmed className="perfil-fila-marca" aria-hidden="true" /> : trailing}
    </button>
  );
}

/** El pie del riel: quién eres aquí, y el menú para pasar a otro perfil. */
export function RailProfileMenu({ profiles, active, collapsed, onSwitch, onManage, preview = false }: {
  profiles: readonly ProfileChoice[];
  active: ProfileChoice;
  collapsed: boolean;
  onSwitch: (id: string) => void;
  onManage: () => void;
  preview?: boolean;
}) {
  const [open, setOpen] = useState(false);
  /* Flechas entre filas, como en cualquier menú de la computadora. */
  const mover = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const filas = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
    const actual = filas.indexOf(document.activeElement as HTMLButtonElement);
    event.preventDefault();
    filas[(actual + (event.key === "ArrowDown" ? 1 : -1) + filas.length) % filas.length]?.focus();
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button id={preview ? undefined : "profile-hub-trigger"} type="button" className="riel-perfil" aria-label={`Cambiar de perfil. Abierto: ${active.name}`} title={collapsed ? active.name : undefined}>
          <ProfileFace key={active.id} className="cara-cambia" profile={active} label={`Perfil local ${active.name}`} />
          <span className="perfil-fila-texto" aria-hidden="true"><strong>{active.name}</strong><small>{active.detail}</small></span>
          <IconDisclosure className="riel-perfil-flecha" aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="perfil-menu" side={collapsed ? "right" : "top"} align={collapsed ? "end" : "start"} sideOffset={8} collisionPadding={12} aria-label="Cambiar de perfil" onKeyDown={mover}
          onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).querySelector<HTMLElement>('[aria-current="true"]')?.focus(); }}>
          <div className="perfil-menu-lista">
            {profiles.map((profile) => (
              <ProfileRow key={profile.id} profile={profile} active={profile.id === active.id} onSelect={() => { setOpen(false); if (profile.id !== active.id) onSwitch(profile.id); }} />
            ))}
          </div>
          <button type="button" className="perfil-menu-pie" onClick={() => { setOpen(false); onManage(); }}>
            {profiles.length > 1 ? <IconSettings aria-hidden="true" /> : <IconAdd aria-hidden="true" />}
            <span>{profiles.length > 1 ? "Administrar perfiles" : "Agregar un perfil"}</span>
          </button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
