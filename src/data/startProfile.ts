/* Con qué perfil se abre la app (2026-12-21). */
import type { Registry } from "./model";
import { openableProfiles } from "./ownership";

/** ¿Hay que elegir perfil al abrir? Sólo si el último abierto no se puede abrir
 *  y hay otro. Con una casa, la app preguntaba en CADA arranque: un toque antes
 *  de poder anotar un gasto. Para cambiar está el menú de la foto. */
export const mustChooseProfile = (registry: Registry): boolean => {
  const openable = openableProfiles(registry);
  return openable.length > 0 && !openable.some((profile) => profile.id === registry.activeProfileId);
};
