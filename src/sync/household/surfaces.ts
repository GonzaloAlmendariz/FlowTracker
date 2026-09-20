/* La frontera de esta función, igual que la del sync personal.
 *
 * `App.tsx` no importa de `./components/` —lo pinea `visual-kit-qa` y es una
 * regla del Kit—, así que la pantalla de la casa compartida se expone desde su
 * propio módulo, exactamente como `sync/personal/surfaces.ts`. */
export { HouseholdSyncSettings } from "../../components/HouseholdSyncSettings";
