/* Los perfiles que este aparato puede abrir, listos para pintar (2026-12-22).
 *
 * El menú de la foto, el del riel y la pantalla de entrada enseñan lo mismo:
 * una cara, un nombre y con quién se comparte. Antes cada uno lo armaba por su
 * cuenta y la casa salía con tres caras distintas ("LC", dos círculos, "Casa"). */
import type { Profile, Registry } from "../data/model";
import { deviceOwnerId, housemateIds, houseOf, openableProfiles } from "../data/ownership";

export interface ProfilePerson { id: string; name: string; avatar?: string; tone: number }

export interface ProfileChoice {
  id: string;
  name: string;
  kind: Profile["kind"];
  avatar?: string;
  /** Una persona: ella misma. Una casa: quienes viven en ella, tú primero. */
  people: ProfilePerson[];
  /** "Personal", "Con Rocco", "Solo tú"… Nunca lo mismo que el nombre. */
  detail: string;
}

const enumerar = (nombres: string[]) => nombres.length <= 1 ? nombres[0] ?? "" : `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}`;

/** Un perfil que todavía se llama «Personal» no repite la palabra debajo. */
const detallePersonal = (name: string) => name.toLocaleLowerCase("es-PE") === "personal" ? "Solo tú" : "Personal";

export function profileChoices(registry: Registry): ProfileChoice[] {
  const yo = deviceOwnerId(registry);
  const nombre = (profile: Profile) => profile.name.trim() || (profile.kind === "shared" ? "Casa" : "Personal");
  /* El color de una persona es el de su lugar en la casa: el mismo de los
     repartos y los gráficos de esa casa. */
  const persona = (profile: Profile, casa?: Profile): ProfilePerson =>
    ({ id: profile.id, name: nombre(profile), avatar: profile.avatar, tone: Math.max(0, (casa?.linkedProfileIds ?? []).indexOf(profile.id)) });
  return openableProfiles(registry).map((profile) => {
    if (profile.kind !== "shared") {
      return { id: profile.id, name: nombre(profile), kind: profile.kind, avatar: profile.avatar, people: [persona(profile, houseOf(registry, profile.id))], detail: detallePersonal(nombre(profile)) };
    }
    const people = (profile.linkedProfileIds ?? [])
      .flatMap((id) => registry.profiles.filter((candidate) => candidate.id === id))
      .map((member) => persona(member, profile))
      .sort((a, b) => Number(b.id === yo) - Number(a.id === yo));
    const otros = people.filter((person) => person.id !== yo).map((person) => person.name);
    const detail = profile.detachedAt != null ? "Ya no participas" : otros.length ? `Con ${enumerar(otros)}` : "Solo tú";
    return { id: profile.id, name: nombre(profile), kind: profile.kind, avatar: profile.avatar, people, detail };
  });
}

/** El perfil abierto, aunque no esté entre los que se pueden abrir. */
export function activeChoice(registry: Registry, choices: readonly ProfileChoice[]): ProfileChoice {
  const found = choices.find((choice) => choice.id === registry.activeProfileId);
  if (found) return found;
  const profile = registry.profiles.find((candidate) => candidate.id === registry.activeProfileId);
  const name = profile?.name.trim() || "Personal";
  const id = registry.activeProfileId;
  return { id, name, kind: profile?.kind ?? "personal", avatar: profile?.avatar, people: [{ id, name, avatar: profile?.avatar, tone: housemateIds(registry).has(id) ? 1 : 0 }], detail: detallePersonal(name) };
}
