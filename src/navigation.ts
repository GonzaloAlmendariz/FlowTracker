export type RouteId = "overview" | "hogar" | "ingresos" | "gastos" | "cuentas" | "tarjetas" | "metas" | "analisis" | "settings";

/** Identity 3.1.0: eight stable routes, plus one that exists only while a shared
 *  profile is active. On a personal profile the stable eight stay exactly eight. */
export const SHARED_PROFILE_ROUTES: readonly RouteId[] = ["hogar"];

/** Identidad 3.4.0: un perfil compartido NO hereda los destinos personales.
 *
 *  La casa llegó como una novena ruta colgada de una carcasa personal, y eso la
 *  convirtió en una persona con compañeros de piso: se le ofrecían fuentes de
 *  ingreso que no puede tener, tarjetas que son de sus miembros, medios de pago
 *  que el modelo le prohíbe y metas que nadie le pidió guardar. La capa de datos
 *  ya lo decía —`seedHouseholdDocument` nace sin cuentas, sin fuentes y sin
 *  medios—; la navegación no se había enterado.
 *
 *  Cada destino que se va es uno que la casa no puede contestar sin mentir. Cada
 *  uno que se queda es uno cuya pregunta le pertenece. El perfil personal no se
 *  toca: sus ocho siguen siendo ocho. */
export interface SharedRouteShape {
  id: RouteId;
  /** Cuando la casa llama distinto a lo mismo. */
  label?: string;
  /** Subconjunto de pestañas, en este orden. Sin esto, van todas. */
  tabs?: readonly string[];
}

export const SHARED_NAVIGATION: readonly SharedRouteShape[] = [
  { id: "hogar" },
  // Sin «Recurrentes»: en la casa lo que se repite es el ACUERDO, y vive en
  // Hogar › Acuerdos. Tenerlo en los dos sitios sería dos editores para una
  // misma cosa, que es justo lo que la identidad prohíbe.
  { id: "gastos", tabs: ["movimientos", "categorias", "presupuesto"] },
  // Una sola cuenta, nombrada por lo que es. Sin «Medios»: bajo ADR-0009 el Yape
  // o la tarjeta de quien paga viven en SU libro y la casa nunca los nombra.
  { id: "cuentas", label: "Cuenta común", tabs: ["resumen", "movimientos"] },
  // Recortado a lo que la casa tiene noción de contestar: fuera Ingresos (recibe
  // aportes, no sueldo), Compras, Crédito y metas, y Presupuesto —que vive en
  // Gastos y aquí sólo repetía el nombre de otro destino—.
  { id: "analisis", tabs: ["indicadores", "tendencias", "patrones-gasto", "ritmo-fechas", "reportes"] },
  { id: "settings" }
];

/** La casa abre en la casa. `overview` es el inicio de una persona. */
export const SHARED_HOME: RouteId = "hogar";

const sharedById = new Map<RouteId, SharedRouteShape>(SHARED_NAVIGATION.map((item) => [item.id, item]));

export const isSharedDestination = (route: RouteId): boolean => sharedById.has(route);

/** Cómo se llama un destino en la casa. */
export const sharedLabelFor = (route: RouteId, fallback: string): string => sharedById.get(route)?.label ?? fallback;

/** Qué pestañas ve la casa en un destino, en el orden que ella declara. */
export const sharedTabsFor = <T extends { id: string }>(route: RouteId, tabs: readonly T[]): readonly T[] => {
  const allowed = sharedById.get(route)?.tabs;
  if (!allowed) return tabs;
  return allowed.map((id) => tabs.find((tab) => tab.id === id)).filter((tab): tab is T => Boolean(tab));
};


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
      /* El plan vivía dentro de Acuerdos, tercera sección hacia abajo, y desde
         fuera la casa no parecía tener presupuesto: «necesitamos un presupuesto
         del ciclo que hogar como perfil compartido no tiene» (2026-09-22).
         Existía; no se encontraba. Va segundo porque es lo primero que se hace
         al abrir el ciclo: decidir qué entra, y de ahí sale el abono. */
      { id: "plan", label: "Plan" },
      { id: "reparto", label: "Reparto" },
      { id: "aportes", label: "Aportes" },
      { id: "acuerdos", label: "Acuerdos" }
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
      /* La cuenta va primera: es de donde cuelga todo lo demás desde
         ADR-0010, y es lo que alguien busca al abrir Ajustes en un
         navegador nuevo. */
      { id: "cuenta", label: "Cuenta", aliases: ["account"] },
      { id: "apariencia", label: "Apariencia" },
      { id: "perfiles", label: "Perfiles" },
      { id: "datos-respaldo", label: "Teléfono y respaldo", aliases: ["datos", "respaldo", "telefono"] }
    ]
  }
] as const;

/** Lo que la casa llama distinto. Lo que no está aquí se lee igual que en un
 *  perfil personal, porque la pregunta es la misma. */
export const SHARED_ROUTE_TITLES: Partial<Record<RouteId, { eyebrow: string; title: string; subtitle: string }>> = {
  cuentas: { eyebrow: "CUENTA COMÚN", title: "La cuenta de la casa", subtitle: "Saldo de la cuenta mancomunada y su caja." },
  gastos: { eyebrow: "GASTOS", title: "Gastos de la casa", subtitle: "Movimientos y categorías propias de la casa." },
  analisis: { eyebrow: "ANÁLISIS", title: "Análisis de la casa", subtitle: "En qué se fue y a qué ritmo." },
  settings: { eyebrow: "PREFERENCIAS", title: "Ajustes", subtitle: "Reparto, integrantes y respaldos." }
};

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
  /* La casa decía «Este mes» sin dejar mirar atrás, y el cierre de ciclo es
     justo cuando se quiere. Con un plan por ciclo deja de ser opcional: sin
     selector no hay forma de ver qué se planeó el ciclo pasado ni cómo cerró.

     Aportes estaba fuera «porque su propia pantalla ya la acota», y no la
     acotaba: mostraba «S/ 1,700.00» sin decir de cuándo, mientras el dato SÍ
     seguía al mes elegido en las otras pestañas —`householdContributions`
     recibe el mismo `monthKey`—. O sea que la cifra cambiaba al moverse de
     mes en otra pestaña y aquí no había ni fecha ni forma de cambiarla. Las
     cuatro pestañas del hogar hablan del mismo ciclo. */
  if (route === "hogar") return true;
  if (route === "ingresos") return subTab === "movimientos";
  if (route === "gastos") return subTab === "movimientos" || subTab === "presupuesto";
  if (route === "analisis") return true;
  return false;
}
