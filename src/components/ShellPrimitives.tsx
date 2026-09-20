import { useEffect, useId, useRef, useState } from "react";
import type { IconOverview } from "../visual-kit/icons";
import { IconAdd, IconClose, IconCollapseRail, IconExpandRail, IconMore, IconSearch } from "../visual-kit/icons";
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


export interface MobileTabBarProps<TId extends string = string> {
  /** Las mismas rutas que recibe el riel, ya filtradas por perfil. */
  items: readonly DesktopRailItem<TId>[];
  /** Los destinos diarios, en orden. El resto pasa al desbordamiento. */
  primaryIds: readonly TId[];
  activeId: TId;
  onNavigate: (id: TId) => void;
  /** Espécimen del Kit: se muestra a cualquier anchura y sin fijarse al visor. */
  preview?: boolean;
}

/** Barra táctil: la navegación del teléfono, donde el riel no cabe.
 *
 *  Identidad 3.2.0 la introduce y acota su alcance: cinco huecos como mucho,
 *  cuatro destinos diarios y UN dueño de desbordamiento que alcanza todo lo
 *  demás. No duplica el riel —no coexisten, el riel está oculto aquí— ni el
 *  nivel de las pestañas contextuales, ni ofrece registrar un movimiento, que
 *  sigue siendo del botón de añadir en la barra superior.
 *
 *  Antes de esto el teléfono no tenía NINGÚN destino alcanzable tocando: todo
 *  pasaba por un control rotulado «⌘K», un idioma de teclado en una pantalla
 *  sin teclado, que además levantaba el teclado virtual sobre la lista. */
export function MobileTabBar<TId extends string>({ items, primaryIds, activeId, onNavigate, preview = false }: MobileTabBarProps<TId>) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const sheetId = useId();

  const primary = primaryIds
    .map((id) => items.find((item) => item.id === id))
    .filter((item): item is DesktopRailItem<TId> => Boolean(item));
  const overflow = items.filter((item) => !primary.includes(item));
  const overflowHoldsActive = overflow.some((item) => item.id === activeId);

  /* Safari de iOS ancla `position: fixed` al visor de DISEÑO, no al que se ve.
   * Con la barra dinámica del navegador desplegada, o con el teclado abierto, el
   * visor visible es más bajo y la barra queda tapada —o flotando a media
   * pantalla, encima del contenido—. `visualViewport` dice cuánto se come el
   * navegador por abajo; la barra se apoya en ese borde real.
   *
   * Y con el teclado abierto la barra estorba: se retira mientras se escribe. */
  useEffect(() => {
    const viewport = window.visualViewport;
    if (preview || !viewport) return;
    const root = document.documentElement;
    const sync = () => {
      const hidden = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
      root.style.setProperty("--visual-bottom", `${hidden}px`);
      // Un recorte grande sólo lo produce el teclado; la barra del navegador es
      // mucho más baja que esto.
      root.dataset.keyboard = hidden > 150 ? "open" : "closed";
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      root.style.removeProperty("--visual-bottom");
      delete root.dataset.keyboard;
    };
  }, [preview]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setMoreOpen(false); };
    document.addEventListener("keydown", onKey);
    // El foco entra en la hoja para que quien navega con lector o teclado no
    // se quede detrás de ella.
    sheetRef.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const close = () => { setMoreOpen(false); moreButtonRef.current?.focus(); };

  const renderLink = (item: DesktopRailItem<TId>, inSheet: boolean) => {
    const Icon = item.icon;
    const current = item.id === activeId;
    return (
      <a
        key={item.id}
        href={item.href}
        className={current ? "current" : undefined}
        aria-current={current ? "page" : undefined}
        onClick={() => { onNavigate(item.id); if (inSheet) setMoreOpen(false); }}
      >
        <Icon aria-hidden="true" /><span>{item.label}</span>
      </a>
    );
  };

  return (
    <>
      <nav className={`bottom-nav ${preview ? "kit-touch-bar-preview" : ""}`.trim()} aria-label={preview ? "Espécimen de la barra táctil" : "Navegación del teléfono"}>
        {primary.map((item) => renderLink(item, false))}
        {overflow.length > 0 && (
          <button
            ref={moreButtonRef}
            type="button"
            className={`mobile-more ${overflowHoldsActive ? "current" : ""}`.trim()}
            aria-expanded={moreOpen}
            aria-controls={sheetId}
            onClick={() => setMoreOpen((open) => !open)}
          >
            <IconMore aria-hidden="true" /><span>Más</span>
          </button>
        )}
      </nav>
      {moreOpen && overflow.length > 0 && (
        <>
          {!preview && <button type="button" className="mobile-more-scrim" aria-label="Cerrar las demás secciones" onClick={close} />}
          <div
            id={sheetId}
            ref={sheetRef}
            className={`mobile-more-sheet ${preview ? "kit-touch-sheet-preview" : ""}`.trim()}
            role="dialog"
            aria-modal="true"
            aria-label="Las demás secciones"
            tabIndex={-1}
          >
            <div className="mobile-more-head">
              <p>Las demás secciones</p>
              <button type="button" className="icon-button" aria-label="Cerrar" onClick={close}><IconClose size={16} aria-hidden="true" /></button>
            </div>
            <div className="mobile-more-list">
              {overflow.map((item) => renderLink(item, true))}
            </div>
          </div>
        </>
      )}
    </>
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
