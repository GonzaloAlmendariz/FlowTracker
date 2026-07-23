export type RouteId = "overview" | "ingresos" | "gastos" | "cuentas" | "tarjetas" | "metas" | "analisis" | "settings";

export interface NavigationTab {
  id: string;
  label: string;
  aliases?: readonly string[];
}

export interface RouteDefinition {
  id: RouteId;
  /** Public canonical hash segment. Internal route ids stay stable for data and identity compatibility. */
  path?: string;
  label: string;
  aliases?: readonly string[];
  tabs?: readonly NavigationTab[];
}

export const NAVIGATION: readonly RouteDefinition[] = [
  {
    id: "overview",
    path: "inicio",
    label: "Inicio",
    tabs: [
      { id: "tarjetas", label: "Tarjetas" },
      { id: "calendario", label: "Calendario" }
    ]
  },
  {
    id: "ingresos",
    label: "Ingresos",
    tabs: [
      { id: "movimientos", label: "Movimientos" },
      { id: "categorias", label: "Categorías" }
    ]
  },
  {
    id: "gastos",
    label: "Gastos",
    tabs: [
      { id: "movimientos", label: "Movimientos" },
      { id: "categorias", label: "Categorías", aliases: ["categorias-planes", "categorias-y-planes"] },
      { id: "presupuesto", label: "Presupuesto", aliases: ["plan", "planes"] }
    ]
  },
  {
    id: "cuentas",
    label: "Cuentas",
    tabs: [
      { id: "resumen", label: "Resumen" },
      { id: "movimientos", label: "Movimientos" }
    ]
  },
  { id: "tarjetas", path: "credito", label: "Crédito" },
  { id: "metas", label: "Metas", aliases: ["ahorros"] },
  {
    id: "analisis",
    label: "Análisis",
    tabs: [
      { id: "indicadores", label: "Panorama", aliases: ["lectura"] },
      { id: "tendencias", label: "Flujo de caja", aliases: ["flujo", "flujo-caja"] },
      { id: "ingresos-margen", label: "Ingresos", aliases: ["ingresos"] },
      { id: "patrones-gasto", label: "Gastos", aliases: ["patrones", "gastos"] },
      { id: "actividad-compras", label: "Compras", aliases: ["compras", "actividad"] },
      { id: "ritmo-fechas", label: "Ritmo y fechas", aliases: ["ritmo", "fechas"] },
      { id: "credito-metas", label: "Crédito y metas", aliases: ["credito", "metas"] },
      { id: "plan", label: "Presupuesto", aliases: ["presupuesto"] },
      { id: "reportes", label: "Reportes" }
    ]
  },
  {
    id: "settings",
    label: "Ajustes",
    tabs: [
      { id: "apariencia", label: "Apariencia" },
      { id: "perfiles", label: "Perfiles" },
      { id: "datos-respaldo", label: "Teléfono y respaldo", aliases: ["datos", "respaldo", "telefono"] }
    ]
  }
] as const;

export const ROUTE_TITLES: Record<RouteId, { eyebrow: string; title: string; subtitle: string }> = {
  overview: { eyebrow: "INICIO", title: "Tu mes, a primera vista", subtitle: "Tarjetas y calendario financiero en un solo punto de partida." },
  ingresos: { eyebrow: "INGRESOS", title: "Tus ingresos", subtitle: "Movimientos, categorías y fuentes del mes." },
  gastos: { eyebrow: "GASTOS", title: "Tus gastos", subtitle: "Movimientos, categorías y presupuesto mensual." },
  cuentas: { eyebrow: "CUENTAS", title: "Dónde vive tu dinero", subtitle: "Saldos, disponible real y patrimonio neto." },
  tarjetas: { eyebrow: "CRÉDITO", title: "Tu crédito", subtitle: "Deuda, utilización y pagos, sin duplicar el gasto." },
  metas: { eyebrow: "METAS", title: "Tus metas", subtitle: "Reserva o aparta dinero hacia algo concreto." },
  analisis: { eyebrow: "ANÁLISIS", title: "Análisis", subtitle: "Mira la dirección, no solo el total." },
  settings: { eyebrow: "PREFERENCIAS", title: "Ajustes", subtitle: "Apariencia, perfiles, teléfono y respaldos." }
};

const routeById = new Map<RouteId, RouteDefinition>(NAVIGATION.map((route) => [route.id, route]));
const routeByToken = new Map<string, RouteDefinition>();
for (const route of NAVIGATION) {
  routeByToken.set(route.path ?? route.id, route);
  routeByToken.set(route.id, route);
  route.aliases?.forEach((alias) => routeByToken.set(alias, route));
}

const tabForToken = (route: RouteDefinition, token?: string): NavigationTab | undefined => {
  if (!route.tabs?.length) return undefined;
  if (!token) return route.tabs[0];
  return route.tabs.find((tab) => tab.id === token || tab.aliases?.includes(token)) ?? route.tabs[0];
};

export interface NavigationLocation {
  route: RouteId;
  subTab: string;
  canonicalHash: string;
  isAlias: boolean;
}

export function serializeNavigation(route: RouteId, subTab?: string): string {
  const definition = routeById.get(route);
  if (!definition) return "#inicio/tarjetas";
  const tab = tabForToken(definition, subTab);
  const routePath = definition.path ?? definition.id;
  return tab ? `#${routePath}/${tab.id}` : `#${routePath}`;
}

export function parseNavigationHash(hash: string): NavigationLocation {
  const normalized = hash.trim().replace(/^#/, "");
  const [routeToken = "", subTabToken] = normalized.split("/");
  const definition = routeByToken.get(routeToken) ?? routeById.get("overview")!;
  const tab = tabForToken(definition, subTabToken);
  const canonicalHash = serializeNavigation(definition.id, tab?.id);
  const incomingHash = normalized ? `#${normalized}` : "#inicio/tarjetas";
  return {
    route: definition.id,
    subTab: tab?.id ?? "",
    canonicalHash,
    isAlias: incomingHash !== canonicalHash
  };
}

export function tabsForRoute(route: RouteId): readonly NavigationTab[] {
  return routeById.get(route)?.tabs ?? [];
}

export function defaultTabForRoute(route: RouteId): string {
  return tabsForRoute(route)[0]?.id ?? "";
}

export function isMonthScoped(route: RouteId, subTab: string): boolean {
  if (route === "overview") return true;
  if (route === "ingresos") return subTab === "movimientos";
  if (route === "gastos") return subTab === "movimientos" || subTab === "presupuesto";
  if (route === "analisis") return true;
  return false;
}
