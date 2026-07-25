import type { IconOverview } from "../visual-kit/icons";
import { IconAdd, IconCollapseRail, IconExpandRail, IconSearch } from "../visual-kit/icons";
import { FtMark } from "./Brand";
import { SectionTabs, type SectionTabDefinition } from "./SectionTabs";

export interface DesktopRailItem<TId extends string = string> {
  id: TId;
  label: string;
  href: string;
  icon: typeof IconOverview;
  tabs?: readonly SectionTabDefinition[];
  panelId?: string;
}

export interface DesktopRailProps<TId extends string = string> {
  items: readonly DesktopRailItem<TId>[];
  activeId: TId;
  activeTab: string;
  collapsed: boolean;
  homeHref: string;
  profileName: string;
  profileInitials: string;
  onNavigate: (id: TId) => void;
  onTabChange: (tabId: string) => void;
  onToggle: () => void;
  onAdd: () => void;
  onSearch: () => void;
  onOpenProfiles: () => void;
  preview?: boolean;
}

/** Canonical desktop rail: identity, routes, contextual tabs and global actions. */
export function DesktopRail<TId extends string>({
  items,
  activeId,
  activeTab,
  collapsed,
  homeHref,
  profileName,
  profileInitials,
  onNavigate,
  onTabChange,
  onToggle,
  onAdd,
  onSearch,
  onOpenProfiles,
  preview = false
}: DesktopRailProps<TId>) {
  const settingsItem = items.find((item) => String(item.id) === "settings");
  const primaryItems = settingsItem ? items.filter((item) => item !== settingsItem) : items;
  /* Visual grouping only — the routes, their order and their hashes are unchanged.
     Labels render as siblings of .nav-item so top-level links stay direct children
     of <nav> for the navigation probes. */
  const RAIL_GROUPS: Record<string, string> = { ingresos: "Flujo", cuentas: "Patrimonio", analisis: "Lectura" };

  const renderRailItem = (item: DesktopRailItem<TId>, showContext = true) => {
    const Icon = item.icon;
    const current = item.id === activeId;
    const expanded = showContext && current && Boolean(item.tabs?.length);
    return (
      <div className={`nav-item ${expanded ? "expanded" : ""}`} key={item.id}>
        <a
          href={item.href}
          className={`${current ? "current" : ""} ${expanded ? "parent" : ""}`}
          aria-label={item.label}
          title={collapsed ? item.label : undefined}
          data-rail-tooltip={showContext ? undefined : item.label}
          aria-current={current ? "page" : undefined}
          onClick={() => onNavigate(item.id)}
        >
          <Icon aria-hidden="true" /><span>{item.label}</span>
        </a>
        {expanded && item.tabs && (
          <SectionTabs tabs={item.tabs} value={activeTab} onChange={onTabChange} panelId={item.panelId ?? `${item.id}-panel`} ariaLabel={`Vistas de ${item.label}`} variant="rail" />
        )}
      </div>
    );
  };

  return (
    <aside className={`sidebar desktop-rail ${preview ? "kit-desktop-rail-preview" : ""}`.trim()} aria-label={preview ? "Espécimen del riel desktop" : undefined}>
      <div className="sidebar-head">
        <a href={homeHref} className="brand-lockup" aria-label="FlowTracker, ir a Inicio" onClick={() => onNavigate(items[0].id)}>
          <FtMark className="brand-mark" />
          <span><strong>FLOW</strong><strong>TRACKER</strong></span>
        </a>
        <button
          type="button"
          className="rail-toggle"
          onClick={onToggle}
          aria-pressed={collapsed}
          aria-label={collapsed ? "Expandir el menú" : "Colapsar el menú"}
          title={collapsed ? "Expandir menú" : "Colapsar menú"}
        >
          {collapsed ? <IconExpandRail size={17} aria-hidden="true" /> : <IconCollapseRail size={17} aria-hidden="true" />}
        </button>
      </div>
      <nav className="sidebar-primary-nav" aria-label="Navegación principal">
        {primaryItems.map((item) => {
          const group = RAIL_GROUPS[String(item.id)];
          return group
            ? [<p className="nav-group-label" key={`${item.id}-group`} aria-hidden="true">{group}</p>, renderRailItem(item)]
            : renderRailItem(item);
        })}
      </nav>
      <div className="sidebar-foot">
        <button className="add-command sidebar-add" type="button" aria-label="Añadir movimiento" title={collapsed ? "Añadir movimiento" : undefined} onClick={onAdd}><IconAdd size={16} aria-hidden="true" /><span>Añadir movimiento</span></button>
        <div className="sidebar-profile">
          <button className="icon-button sidebar-utility-action" type="button" aria-label="Buscar gastos" data-rail-tooltip="Buscar gastos" onClick={onSearch}><IconSearch size={17} aria-hidden="true" /></button>
          {settingsItem && (
            <nav className="sidebar-settings-nav" aria-label="Preferencias">
              {renderRailItem(settingsItem, false)}
            </nav>
          )}
          <button
            id={preview ? undefined : "profile-hub-trigger"}
            className="sidebar-profile-switcher"
            type="button"
            onClick={onOpenProfiles}
            aria-label={`Cambiar espacio financiero. Activo: ${profileName}`}
            data-rail-tooltip={`Perfil: ${profileName}`}
          >
            <span className="avatar" role="img" aria-label={`Perfil local ${profileInitials}`}>{profileInitials}</span>
            <span className="sidebar-profile-name" aria-hidden="true"><span>ESPACIO ACTIVO</span><strong>{profileName}</strong></span>
          </button>
        </div>
      </div>
    </aside>
  );
}

export interface DesktopAccessibilityToolbarProps {
  profileInitials: string;
  profileName: string;
  onHome: () => void;
  onOpenCommand: () => void;
  onAdd: () => void;
  onOpenProfiles: () => void;
  preview?: boolean;
}

/** High-text desktop toolbar; hidden in the standard two-window composition. */
export function DesktopAccessibilityToolbar({ profileInitials, profileName, onHome, onOpenCommand, onAdd, onOpenProfiles, preview = false }: DesktopAccessibilityToolbarProps) {
  return (
    <header className={`topbar page-frame-toolbar ${preview ? "kit-toolbar-preview" : ""}`.trim()} aria-label={preview ? "Espécimen de herramientas de accesibilidad" : "Herramientas de accesibilidad"}>
      <button className="compact-brand" type="button" onClick={onHome} aria-label="Ir a Inicio"><FtMark /><span>FLOWTRACKER</span></button>
      <div className="top-actions command-actions">
        <button className="icon-button" type="button" aria-label="Abrir paleta de comandos (⌘K)" onClick={onOpenCommand}><IconSearch size={18} aria-hidden="true" /></button>
        <button className="command-add add-command" type="button" aria-label="Añadir movimiento" onClick={onAdd}><IconAdd size={16} aria-hidden="true" /><span>Añadir movimiento</span></button>
        <button className="avatar profile-avatar-button" type="button" onClick={onOpenProfiles} aria-label={`Cambiar espacio financiero. Activo: ${profileName}`}><span role="img" aria-label={`Perfil local ${profileInitials}`}>{profileInitials}</span></button>
      </div>
    </header>
  );
}
