/* Las etiquetas de la casa en el libro personal, al día (Gonzalo, 2026-09-26).
 *
 * Un gasto de la casa pagado con plata propia deja en el libro PERSONAL una
 * pierna que guarda el NOMBRE de la categoría de la casa (`forHousehold.
 * categoryLabel`), no su id: el id vive en el libro compartido y aquí no se
 * resuelve. El precio era que renombrar la categoría en la casa dejaba la
 * etiqueta vieja en el libro personal —el balón de gas seguía diciendo «Luz,
 * agua e internet» cuando la casa ya lo llamaba «Servicios de la casa»—.
 *
 * Aquí se vuelve a leer el nombre desde el gasto de la casa con el mismo
 * `linkId`, que sí sabe su categoría. Devuelve el documento corregido, o
 * `null` si no había nada que corregir (así el que llama no escribe en vano). */
import type { ProfileDocument } from "./model";

export const refreshHouseholdLabels = (personal: ProfileDocument, house: ProfileDocument, at: number): ProfileDocument | null => {
  const categories = new Map(house.categories.filter((category) => category.deletedAt == null).map((category) => [category.id, category]));
  const houseCategoryByLink = new Map<string, { name: string; emoji?: string }>();
  for (const movement of house.movements) {
    if (movement.deletedAt != null || movement.kind !== "expense" || !movement.linkId) continue;
    const category = categories.get(movement.categoryId);
    if (category) houseCategoryByLink.set(movement.linkId, { name: category.name, emoji: category.emoji });
  }
  let changed = false;
  const movements = personal.movements.map((movement) => {
    const leg = movement.forHousehold;
    if (movement.deletedAt != null || !leg || leg.profileId !== house.profileId || !movement.linkId) return movement;
    const current = houseCategoryByLink.get(movement.linkId);
    if (!current || (current.name === leg.categoryLabel && (current.emoji ?? leg.categoryEmoji) === leg.categoryEmoji)) return movement;
    changed = true;
    return { ...movement, forHousehold: { ...leg, categoryLabel: current.name, categoryEmoji: current.emoji ?? leg.categoryEmoji }, updatedAt: at };
  });
  return changed ? { ...personal, movements } : null;
};
