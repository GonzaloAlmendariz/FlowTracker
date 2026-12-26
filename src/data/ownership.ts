/* De quién es este aparato (Gonzalo, 2026-09-22: «me deja entrar a la cuenta
 * personal de Rocco; eso no debería pasar, en ambos lados»).
 *
 * Un perfil de otra persona de la casa llega marcado `remote` cuando entra por
 * la invitación. Pero si se creó a mano —para armar la casa mientras la
 * invitación no funcionaba— queda como un perfil local más y los selectores
 * lo ofrecían como un libro que se puede abrir. La regla: el aparato tiene un
 * DUEÑO (su perfil personal), y el perfil personal de otra persona de SU casa
 * no se abre desde aquí, viva o no en este aparato. */
import type { Profile, Registry } from "./model";

const personalLocal = (profile: Profile) => profile.kind === "personal" && !profile.remote;

/** El perfil personal de quien usa este aparato: el declarado, o el primero creado. */
export const deviceOwnerId = (registry: Registry): string | undefined => {
  const declared = registry.ownerProfileId ? registry.profiles.find((p) => p.id === registry.ownerProfileId && personalLocal(p)) : undefined;
  if (declared) return declared.id;
  return [...registry.profiles].filter(personalLocal).sort((a, b) => a.createdAt - b.createdAt)[0]?.id;
};

/** La casa en la que participa este perfil personal. Una de la que ya no forma
 *  parte no cuenta: ni su abono baja lo disponible, ni se le anotan gastos. */
export const houseOf = (registry: Registry, personalId: string): Profile | undefined =>
  registry.profiles.find((profile) => profile.kind === "shared" && profile.detachedAt == null && (profile.linkedProfileIds ?? []).includes(personalId));

/** Los perfiles personales de las OTRAS personas de las casas del dueño. */
export const housemateIds = (registry: Registry): Set<string> => {
  const owner = deviceOwnerId(registry);
  const out = new Set<string>();
  if (!owner) return out;
  for (const house of registry.profiles.filter((p) => p.kind === "shared" && (p.linkedProfileIds ?? []).includes(owner))) {
    for (const id of house.linkedProfileIds ?? []) if (id !== owner) out.add(id);
  }
  return out;
};

/** Lo que un selector de espacios puede ofrecer abrir. */
export const openableProfiles = (registry: Registry): Profile[] => {
  const mates = housemateIds(registry);
  return registry.profiles.filter((profile) => !profile.remote && !mates.has(profile.id));
};

/** Los nombres se comparan sin distinguir mayúsculas ni espacios de más. */
export const sameName = (a: string, b: string): boolean =>
  a.trim().toLocaleLowerCase("es-PE") === b.trim().toLocaleLowerCase("es-PE");

/** Los contactos de un perfil personal: con quienes comparte la casa. */
export const contactsOf = (registry: Registry, personalId: string): { id: string; name: string }[] =>
  (houseOf(registry, personalId)?.linkedProfileIds ?? []).flatMap((id) => {
    const name = id === personalId ? "" : registry.profiles.find((candidate) => candidate.id === id)?.name.trim();
    return name ? [{ id, name }] : [];
  });
