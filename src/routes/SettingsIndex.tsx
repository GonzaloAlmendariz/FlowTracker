/* La lista de secciones de Ajustes (2026-12-22).
 *
 * Eran cinco pestañas sin dato y dentro de ellas vivían mezcladas otras cosas:
 * los avisos y el cerrojo en Apariencia, el iPhone en Cuenta, el tipo de cambio
 * dos veces. Ahora cada tema es una fila que dice cómo está HOY, así que muchas
 * veces basta con mirarla. En el teléfono es una pantalla; con más ancho va al
 * costado del detalle. */
import { IconBalance, IconDevice, IconOpen, IconPassword, IconRecurring, IconRestore, IconTheme, IconWallet } from "../visual-kit/icons";
import { serializeNavigation, tabsForRoute } from "../navigation";

/** Los grupos de la lista: tú, cómo lees y registras, y tus datos. */
export const SETTINGS_GROUPS: readonly (readonly string[])[] = [
  ["cuenta", "perfiles"],
  ["iphone", "moneda", "avisos", "apariencia"],
  ["datos-respaldo"]
];

const ICONS: Record<string, typeof IconBalance> = {
  cuenta: IconPassword,
  perfiles: IconWallet,
  iphone: IconDevice,
  moneda: IconBalance,
  avisos: IconRecurring,
  apariencia: IconTheme,
  "datos-respaldo": IconRestore
};

export const settingsLabel = (tab: string): string => tabsForRoute("settings").find((item) => item.id === tab)?.label ?? "Ajustes";

export function SettingsIndex({ current, details, onOpen }: { current?: string; details: Record<string, string>; onOpen: (tab: string) => void }) {
  return (
    <nav className="ajustes-indice" aria-label="Secciones de Ajustes">
      {SETTINGS_GROUPS.map((group) => (
        <ul key={group[0]} className="paper-section route-surface ajustes-grupo">
          {group.map((tab) => {
            const Icon = ICONS[tab];
            return (
              <li key={tab}>
                <a href={serializeNavigation("settings", tab)} className="ajustes-fila" aria-current={current === tab ? "page" : undefined}
                  onClick={(event) => { event.preventDefault(); onOpen(tab); }}>
                  <span className="setting-icon" aria-hidden="true"><Icon /></span>
                  <span className="ajustes-fila-texto"><strong>{settingsLabel(tab)}</strong><small>{details[tab]}</small></span>
                  <IconOpen className="ajustes-fila-ir" aria-hidden="true" />
                </a>
              </li>
            );
          })}
        </ul>
      ))}
    </nav>
  );
}
