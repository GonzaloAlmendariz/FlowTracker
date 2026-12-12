import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { GlassSlot, glassHost } from "./GlassSlot";
import { useMaterial } from "../lib/material";
import type { IconOverview } from "../visual-kit/icons";
import { IconAdd, IconCollapseRail, IconExpandRail, IconExport, IconSearch } from "../visual-kit/icons";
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
  /** La foto del espacio activo, si la hay. Sin ella queda la inicial. */
  profileAvatar?: string;
  onNavigate: (id: TId) => void;
  onTabChange: (tabId: string) => void;
  onToggle: () => void;
  onAdd: () => void;
  onSearch: () => void;
  /** Exportar vivía sólo en el cajón del teléfono: en escritorio no había
   *  forma de llegar al CSV del ciclo. */
  onExport?: () => void;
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
  profileAvatar,
  onNavigate,
  onTabChange,
  onToggle,
  onAdd,
  onSearch,
  onExport,
  onOpenProfiles,
  preview = false
}: DesktopRailProps<TId>) {
  const material = useMaterial();
  const settingsItem = items.find((item) => String(item.id) === "settings");
  const primaryItems = settingsItem ? items.filter((item) => item !== settingsItem) : items;
  /* Visual grouping only — the routes, their order and their hashes are unchanged.
     Labels render as siblings of .nav-item so top-level links stay direct children
     of <nav> for the navigation probes. */
  /* Identidad 4.1.0: los cuatro destinos diarios primero; lo que en el
     teléfono vive en el panel del avatar se lista aquí bajo «Más», sin
     esconderse, porque en escritorio sobra el sitio. */
  const RAIL_GROUPS: Record<string, string> = { cuentas: "Más" };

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
        <button {...glassHost(preview ? "actual" : material)} className="add-command sidebar-add" type="button" aria-label="Añadir movimiento" title={collapsed ? "Añadir movimiento" : undefined} onClick={onAdd}>{!preview && <GlassSlot accion />}<IconAdd size={16} aria-hidden="true" /><span>Añadir movimiento</span></button>
        <div className="sidebar-profile">
          <button className="icon-button sidebar-utility-action" type="button" aria-label="Buscar movimientos" data-rail-tooltip="Buscar movimientos" onClick={onSearch}><IconSearch size={17} aria-hidden="true" /></button>
          {onExport && <button className="icon-button sidebar-utility-action" type="button" aria-label="Exportar CSV del ciclo" data-rail-tooltip="Exportar CSV del ciclo" onClick={onExport}><IconExport size={17} aria-hidden="true" /></button>}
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
            <span className="avatar" role="img" aria-label={`Perfil local ${profileName}`}>{profileAvatar ? <img src={profileAvatar} alt="" /> : profileInitials}</span>
            <span className="sidebar-profile-name" aria-hidden="true"><span>ESPACIO ACTIVO</span><strong>{profileName}</strong></span>
          </button>
        </div>
      </div>
    </aside>
  );
}



/** El velo de un borde sólo tiene sentido cuando hay algo escondido detrás.
 *
 *  Aplicado siempre, recorta el primer elemento cuando la fila está al principio
 *  y el último cuando está al final, que es justo cuando no hay nada que velar.
 *  Publica `data-edge` con lo que de verdad sobresale, y el CSS elige. */
export function useEdgeFade(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const sync = () => {
      const max = node.scrollWidth - node.clientWidth;
      if (max <= 1) { node.dataset.edge = "none"; return; }
      const haciaLaIzquierda = node.scrollLeft > 1;
      const haciaLaDerecha = node.scrollLeft < max - 1;
      node.dataset.edge = haciaLaIzquierda && haciaLaDerecha ? "both" : haciaLaIzquierda ? "left" : "right";
    };
    sync();
    node.addEventListener("scroll", sync, { passive: true });
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => { node.removeEventListener("scroll", sync); observer.disconnect(); };
  }, [ref]);
}

export interface TouchBarItem {
  key: string;
  label: string;
  href: string;
  icon: typeof IconOverview;
  current: boolean;
  onSelect: () => void;
}

export interface MobileTabBarProps {
  /** Los cuatro destinos diarios (identidad 4.1.0), ya resueltos por perfil. */
  items: readonly TouchBarItem[];
  /** Espécimen del Kit: se muestra a cualquier anchura y sin fijarse al visor. */
  preview?: boolean;
}

/** Barra táctil: la navegación del teléfono, donde el riel no cabe.
 *
 *  Identidad 4.1.0 (contrato §V3.18). Cuatro destinos diarios —Inicio,
 *  Movimientos, Plan, Deudas—, sólo con ícono como en las apps que Gonzalo tomó
 *  de referencia; el nombre va en `aria-label` y el activo se distingue por
 *  FORMA (indicador y trazo más grueso), nunca sólo por color. Lo ocasional
 *  vive en el panel del avatar y Añadir es un botón flotante: la barra no
 *  duplica ninguno de los dos.
 *
 *  Historia: la barra de 3.3 tenía cinco huecos con «Más» y se cambió por una
 *  fila deslizable con todas las rutas; con cuatro destinos ya no hay nada
 *  diario que desbordar. */
export function MobileTabBar({ items, preview = false }: MobileTabBarProps) {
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

  /* Gonzalo, 2026-09-25: «lo de arriba como lo de abajo desaparece si
   * arrastras hacia abajo, y aparece de forma leve si me deslizo hacia
   * arriba». Al bajar con el dedo se retiran las dos barras; al subir, al
   * volver arriba del todo o al cambiar de ruta, vuelven. Sólo cuenta el
   * desplazamiento que hace la PERSONA (dedo, rueda, teclas): el que hace la
   * app —enfocar un campo, `scrollIntoView`— no esconde nada. */
  useEffect(() => {
    if (preview) return;
    const root = document.documentElement;
    const show = () => { root.dataset.chrome = "shown"; };
    let lastY = window.scrollY;
    let userAt = 0;
    let frame = 0;
    const byUser = () => { userAt = performance.now(); };
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = Math.max(0, window.scrollY);
        const delta = y - lastY;
        if (Math.abs(delta) < 6) return;
        lastY = y;
        if (y < 64 || delta < 0) show();
        else if (performance.now() - userAt < 700 && root.dataset.keyboard !== "open") root.dataset.chrome = "hidden";
      });
    };
    const onKey = (event: KeyboardEvent) => { if (["ArrowDown", "PageDown", " ", "End"].includes(event.key)) byUser(); };
    show();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("touchmove", byUser, { passive: true });
    window.addEventListener("wheel", byUser, { passive: true });
    window.addEventListener("keydown", onKey);
    window.addEventListener("hashchange", show);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("touchmove", byUser);
      window.removeEventListener("wheel", byUser);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("hashchange", show);
      delete root.dataset.chrome;
    };
  }, [preview]);

  const activeIndex = items.findIndex((item) => item.current);
  return (
    <nav className={`bottom-nav touch-nav ${preview ? "kit-touch-bar-preview" : ""}`.trim()} aria-label={preview ? "Espécimen de la barra táctil" : "Navegación del teléfono"}
      role={preview ? undefined : "tablist"}
      onFocus={preview ? undefined : () => { document.documentElement.dataset.chrome = "shown"; }}
      data-active={activeIndex < 0 ? "none" : undefined} style={{ "--nav-index": Math.max(activeIndex, 0) } as CSSProperties}>
      {/* Sin motor: el motor pinta vidrio teñido y OPACO, y la barra debe dejar
          ver lo que pasa debajo (Gonzalo, 2026-12-11: «no se ve glassy ni
          bien, no está bien medida la translucidez»). Es vidrio CSS. */}
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <a key={item.key} href={item.href} className={item.current ? "current" : undefined} aria-current={item.current ? "page" : undefined} aria-label={item.label} title={item.label} onClick={item.onSelect}
            /* La barra es una barra de pestañas (como la del iPhone): con el
               rol, el lente de la librería (GlassLensAuto) viaja entre ellas. */
            role={preview ? undefined : "tab"} aria-selected={preview ? undefined : item.current}>
            <span className="touch-nav-indicator" aria-hidden="true"><Icon strokeWidth={item.current ? 2 : 1.5} /></span>
            {/* El activo dice su nombre (Gonzalo, 2026-09-26): la píldora se
                ensancha y el rótulo entra deslizándose. El nombre accesible
                sigue siendo el aria-label del enlace. */}
            <span className="touch-nav-label" aria-hidden="true">{item.label}</span>
          </a>
        );
      })}
    </nav>
  );
}

export interface DrawerItem {
  key: string;
  label: string;
  icon: typeof IconOverview;
  detail?: string;
  href?: string;
  current?: boolean;
  onSelect: () => void;
}

export interface NavDrawerProps {
  open: boolean;
  onClose: () => void;
  profileName: string;
  profileInitials: string;
  profileAvatar?: string;
  /** Los espacios entre los que se cambia: Personal / Casa. */
  spaces: readonly { id: string; name: string; active: boolean }[];
  onSwitchSpace: (id: string) => void;
  onManageSpaces: () => void;
  /** En una casa: quién vive en ella («Tú y Renzo»), con sus caras. */
  people?: { names: string; faces: readonly { id: string; name: string; avatar?: string; tone?: number }[] };
  /** Grupos con título, como el panel de X: lo que es tu plata, lo que la
   *  ordena y lo que sale de la app. */
  groups: readonly { title?: string; items: readonly DrawerItem[] }[];
  footer: readonly DrawerItem[];
  /** Dos o tres cifras bajo el nombre («S/ 619.28 en cuentas»). */
  stats?: readonly { value: string; label: string }[];
  theme?: { value: "light" | "dark"; onChange: (value: "light" | "dark") => void };
}

const DRAWER_FOCUSABLE = 'button:not([disabled]), a[href], [tabindex="0"]';

/** El panel del avatar (identidad 4.1.0, contrato §V3.18): lo ocasional, con el
 *  perfil y el cambio de espacio arriba —que es lo que el avatar abría antes— y
 *  Ajustes al pie. Se cierra al elegir, con el velo, con Esc o con «atrás». */
export function NavDrawer({ open, onClose, profileName, profileInitials, profileAvatar, spaces, onSwitchSpace, onManageSpaces, groups, footer, stats = [], theme, people }: NavDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLHeadingElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => nameRef.current?.focus());
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== "Tab") return;
      const focusable = panelRef.current?.querySelectorAll<HTMLElement>(DRAWER_FOCUSABLE);
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === nameRef.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    /* Cualquier cambio de ruta lo cierra, no sólo las filas del panel: con el
       «atrás» del navegador o un enlace, el panel se quedaba abierto encima
       de la pantalla nueva y su velo se comía cada toque. */
    const onRoute = () => closeRef.current();
    window.addEventListener("hashchange", onRoute);
    return () => { cancelAnimationFrame(frame); document.removeEventListener("keydown", onKey); window.removeEventListener("hashchange", onRoute); previous?.focus?.(); };
  }, [open]);

  /* Cada fila entra un poco después que la anterior (`--i`): el panel se
     arma de arriba abajo en vez de aparecer de golpe. */
  let order = 0;
  const row = (item: DrawerItem) => {
    const Icon = item.icon;
    const style = { "--i": order++ } as CSSProperties;
    const content = <><Icon aria-hidden="true" /><span><strong>{item.label}</strong>{item.detail && <small>{item.detail}</small>}</span></>;
    return item.href
      ? <a key={item.key} href={item.href} style={style} className={`drawer-row ${item.current ? "current" : ""}`.trim()} aria-current={item.current ? "page" : undefined} onClick={() => { item.onSelect(); onClose(); }}>{content}</a>
      : <button key={item.key} type="button" style={style} className="drawer-row" onClick={() => { item.onSelect(); onClose(); }}>{content}</button>;
  };

  return (
    <div className={`nav-drawer-layer ${open ? "is-open" : ""}`.trim()} aria-hidden={!open} inert={!open ? true : undefined}>
      <div className="nav-drawer-scrim" onClick={onClose} />
      <div ref={panelRef} className="nav-drawer" role={open ? "dialog" : undefined} aria-modal={open ? true : undefined} aria-labelledby="nav-drawer-name">
        <header className="nav-drawer-head">
          <span className="avatar nav-drawer-avatar" aria-hidden="true">{profileAvatar ? <img src={profileAvatar} alt="" /> : profileInitials}</span>
          <div className="nav-drawer-who">
            <h2 id="nav-drawer-name" ref={nameRef} tabIndex={-1}>{profileName}</h2>
            {people && people.faces.length > 0 && (
              <p className="nav-drawer-people">
                <span className="house-people-stack" aria-hidden="true">
                  {people.faces.slice(0, 4).map((face) => <span key={face.id} className="member-initials" data-tone={face.tone != null ? face.tone % 4 : undefined}>{face.avatar ? <img src={face.avatar} alt="" /> : face.name.trim().charAt(0).toLocaleUpperCase("es-PE")}</span>)}
                </span>
                <span>{people.names}</span>
              </p>
            )}
            {stats.length > 0 && (
              <p className="nav-drawer-stats">{stats.map((stat) => <span key={stat.label}><strong>{stat.value}</strong> {stat.label}</span>)}</p>
            )}
          </div>
          {spaces.length > 1 && (
            <div className="nav-drawer-spaces" role="group" aria-label="Espacio financiero">
              {spaces.map((space) => (
                <button key={space.id} type="button" className={space.active ? "is-on" : undefined} aria-pressed={space.active} onClick={() => { if (!space.active) onSwitchSpace(space.id); onClose(); }}>{space.name}</button>
              ))}
            </div>
          )}
          <button type="button" className="nav-drawer-manage" onClick={() => { onClose(); onManageSpaces(); }}>Ver todos los espacios</button>
        </header>
        <nav className="nav-drawer-items" aria-label="Más secciones">
          {groups.filter((group) => group.items.length).map((group, index) => (
            <section key={group.title ?? index} className="nav-drawer-group" aria-label={group.title}>
              {group.title && <h3>{group.title}</h3>}
              {group.items.map(row)}
            </section>
          ))}
        </nav>
        <div className="nav-drawer-foot">
          {footer.map(row)}
          {theme && (
            <div className="nav-drawer-theme" role="group" aria-label="Tema">
              {(["light", "dark"] as const).map((value) => (
                <button key={value} type="button" aria-pressed={theme.value === value} className={theme.value === value ? "is-on" : undefined} onClick={() => theme.onChange(value)}>{value === "light" ? "Claro" : "Oscuro"}</button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Añadir movimiento como botón flotante (identidad 4.1.0): lo que más se hace
 *  en el teléfono, al alcance del pulgar. Sólo existe por debajo de 760 px. */
export function FloatingAdd({ onAdd }: { onAdd: () => void }) {
  const material = useMaterial();
  return (
    <button {...glassHost(material)} type="button" className="command-add add-command floating-add" aria-label="Añadir movimiento" onClick={onAdd}>
      <GlassSlot accion />
      <IconAdd size={24} aria-hidden="true" />
    </button>
  );
}

export interface DesktopAccessibilityToolbarProps {
  /** Los destinos, en el hueco central. En el teléfono es donde viven ahora;
   *  en escritorio el hueco sigue vacío porque los tiene el riel. */
  destinations?: ReactNode;
  profileInitials: string;
  /** La foto del espacio activo, si la hay. Sin ella queda la inicial. */
  profileAvatar?: string;
  profileName: string;
  onHome: () => void;
  onOpenCommand: () => void;
  onAdd: () => void;
  onOpenProfiles: () => void;
  /** En el teléfono el avatar abre el panel lateral (identidad 4.1.0). */
  onOpenMenu?: () => void;
  preview?: boolean;
  /** En una casa sin foto propia: las caras de quienes viven en ella. */
  faces?: readonly { id: string; name: string; avatar?: string; tone?: number }[];
}

/** High-text desktop toolbar; hidden in the standard two-window composition. */
export function DesktopAccessibilityToolbar({ destinations, profileInitials, profileAvatar, profileName, onHome, onOpenCommand, onAdd, onOpenProfiles, onOpenMenu, preview = false, faces = [] }: DesktopAccessibilityToolbarProps) {
  /* Una casa sin foto se reconocía por sus iniciales en un cuadrado («LC»):
     ahora la cara de la casa son las de su gente, como un chat de grupo. */
  const group = !profileAvatar && faces.length > 1;
  return (
    <header className={`topbar page-frame-toolbar ${preview ? "kit-toolbar-preview" : ""}`.trim()} aria-label={preview ? "Espécimen de herramientas de accesibilidad" : "Herramientas de accesibilidad"}>
      <button className="compact-brand" type="button" onClick={onHome} aria-label="Ir a Inicio"><FtMark /><span>FLOWTRACKER</span></button>
      {destinations}
      <div className="top-actions command-actions">
        <button className="icon-button" type="button" aria-label="Abrir paleta de comandos (⌘K)" onClick={onOpenCommand}><IconSearch size={18} aria-hidden="true" /></button>
        <button className="command-add add-command" type="button" aria-label="Añadir movimiento" onClick={onAdd}><IconAdd size={16} aria-hidden="true" /><span>Añadir movimiento</span></button>
        <button className="avatar profile-avatar-button" type="button" onClick={onOpenMenu ?? onOpenProfiles} aria-haspopup={onOpenMenu ? "dialog" : undefined} aria-label={onOpenMenu ? `Abrir menú. Espacio activo: ${profileName}` : `Cambiar espacio financiero. Activo: ${profileName}`}><span role="img" aria-label={`Perfil local ${profileName}`} className={group ? "avatar-group" : undefined}>{profileAvatar ? <img src={profileAvatar} alt="" />
          : group ? faces.slice(0, 2).map((face) => <span key={face.id} className="member-initials" data-tone={face.tone != null ? face.tone % 4 : undefined}>{face.avatar ? <img src={face.avatar} alt="" /> : face.name.trim().charAt(0).toLocaleUpperCase("es-PE")}</span>)
          : profileInitials}</span></button>
      </div>
    </header>
  );
}
