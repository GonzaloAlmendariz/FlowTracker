export type RouteId = "overview" | "hogar" | "ingresos" | "gastos" | "cuentas" | "tarjetas" | "metas" | "analisis" | "settings";

/** Identity 3.1.0: eight stable routes, plus one that exists only while a shared
 *  profile is active. On a personal profile the stable eight stay exactly eight. */
export const SHARED_PROFILE_ROUTES: readonly RouteId[] = ["hogar"];

/** Identidad 3.2.0: por debajo de 760px el riel no se oculta, se SUSTITUYE.
 *  Estos son los destinos diarios que la barra táctil expone directamente —los
 *  que se tocan para registrar y para entender—; el resto vive tras un único
 *  dueño de desbordamiento. `hogar` sólo aparece con perfil compartido, igual
 *  que en el riel, así que en un perfil personal la barra trae cuatro huecos. */
export const TOUCH_PRIMARY_ROUTES: readonly RouteId[] = ["overview", "hogar", "gastos", "analisis"];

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
    id: "hogar",
    label: "Hogar",
    tabs: [
      { id: "resumen", label: "Resumen" },
      { id: "reparto", label: "Reparto" },
      { id: "aportes", label: "Aportes" }
    ]
  },
  {
    id: "ingresos",
    label: "Ingresos",
    tabs: [
      { id: "movimientos", label: "Movimientos" },
      { id: "categorias", label: "Categorías" },
      { id: "recurrentes", label: "Recurrentes", aliases: ["recurrencias"] }
    ]
  },
  {
    id: "gastos",
    label: "Gastos",
    tabs: [
      { id: "movimientos", label: "Movimientos" },
      { id: "categorias", label: "Categorías", aliases: ["categorias-planes", "categorias-y-planes"] },
      { id: "presupuesto", label: "Presupuesto", aliases: ["plan", "planes"] },
      { id: "recurrentes", label: "Recurrentes", aliases: ["recurrencias"] }
    ]
  },
  {
    id: "cuentas",
    label: "Cuentas",
    tabs: [
      { id: "resumen", label: "Resumen" },
      { id: "movimientos", label: "Movimientos" },
      { id: "medios", label: "Medios", aliases: ["instrumentos"] }
    ]
  },
  {
    id: "tarjetas",
    path: "credito",
    label: "Crédito",
    tabs: [
      { id: "resumen", label: "Resumen", aliases: ["tarjetas"] },
      { id: "compromisos", label: "Compromisos", aliases: ["cuotas"] },
      { id: "prestamos", label: "Préstamos", aliases: ["deudas"] }
    ]
  },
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
  overview: { eyebrow: "INICIO", title: "Resumen del mes", subtitle: "Tarjetas, saldos y calendario del mes." },
  hogar: { eyebrow: "HOGAR", title: "La casa", subtitle: "Qué costó la casa, quién la puso y si está cubierta." },
  ingresos: { eyebrow: "INGRESOS", title: "Ingresos", subtitle: "Movimientos, categorías y fuentes del mes." },
  gastos: { eyebrow: "GASTOS", title: "Gastos", subtitle: "Movimientos, categorías y presupuesto mensual." },
  cuentas: { eyebrow: "CUENTAS", title: "Cuentas", subtitle: "Saldos, disponible real y patrimonio neto." }, // un perfil compartido lo reencuadra en la propia vista
  tarjetas: { eyebrow: "CRÉDITO", title: "Crédito", subtitle: "Deuda, utilización, cuotas y pagos, sin duplicar el gasto." },
  metas: { eyebrow: "METAS", title: "Metas", subtitle: "Dinero reservado y apartado por objetivo." },
  analisis: { eyebrow: "ANÁLISIS", title: "Análisis", subtitle: "Tendencias, composición y proyección." },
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
