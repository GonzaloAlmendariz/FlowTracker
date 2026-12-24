export type RouteId = "overview" | "movimientos" | "plan" | "tarjetas" | "cuentas" | "hogar" | "analisis" | "categorias" | "settings";

/* Identidad 4.1.0 (ADR-0011): la navegación es por TAREA. Cuatro destinos
 * diarios van en la barra —Inicio, Movimientos, Plan, Deudas— y lo ocasional
 * en el panel del avatar. `analisis` sigue siendo una ruta, pero ya no es un
 * destino: sus lecturas se reparten entre Inicio y los detalles (fase F7), y
 * mientras tanto se llega desde Inicio y desde Exportar. */
/* Análisis volvió a la barra el 2026-12-12 porque no había forma de llegar.
   El 2026-12-13 Gonzalo eligió «4 pestañas»: la barra vuelve a Inicio,
   Movimientos, Plan y Deudas, y Análisis vive en el panel lateral (grupo
   Ordenar) y en el riel de escritorio, así sigue teniendo camino. */
export const BAR_DESTINATIONS: readonly RouteId[] = ["overview", "movimientos", "plan", "tarjetas"];
/** El panel del avatar: lo ocasional. Casa y Exportar se agregan en la carcasa
 *  porque no son rutas de este perfil (Casa cambia de espacio; Exportar abre
 *  el reporte). */
/* Categorías es su propia sección (Gonzalo, 2026-09-26): como pestaña de
   Ajustes cortaba la franja en el teléfono, y es lo que arma el plan. */
export const DRAWER_DESTINATIONS: readonly RouteId[] = ["analisis", "cuentas", "categorias", "settings"];

/** Casa existe como ruta sólo mientras el perfil activo es compartido; desde un
 *  perfil personal se llega cambiando de espacio en el panel del avatar. */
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
 *  uno que se queda es uno cuya pregunta le pertenece. */
export interface SharedRouteShape {
  id: RouteId;
  /** Cuando la casa llama distinto a lo mismo. */
  label?: string;
  /** Subconjunto de pestañas, en este orden. Sin esto, van todas. */
  tabs?: readonly string[];
}

export const SHARED_NAVIGATION: readonly SharedRouteShape[] = [
  // Casa es su inicio; Aportes es una de sus pestañas que la barra promueve a
  // destino propio (ver SHARED_BAR).
  /* Casa guarda lo que es suyo: el resumen y los acuerdos. El plan del ciclo
     vive en Plan y los aportes son destino propio de la barra; repetirlos
     como pestañas de Casa duplicaba la barra (Gonzalo, 2026-09-22). */
  /* Rediseño del 2026-09-26: Casa es el CICLO —la línea de fechas, el abono
     de cada uno y las partidas—. Acuerdos se fundió en el Presupuesto (el
     reparto y el día del abono son parte de armar el ciclo). */
  { id: "hogar", label: "Ciclo", tabs: ["resumen"] },
  // La casa recibe aportes, no sueldo, pero sus movimientos son uno solo.
  { id: "movimientos", tabs: ["todos", "gastos", "ingresos", "reembolsos"] },
  // Sin Recurrentes ni Metas: en la casa lo que se repite es el ACUERDO, y vive
  // en Casa › Acuerdos. Dos editores para una misma cosa es lo que la identidad
  // prohíbe.
  /* El presupuesto es una sola pantalla con Partidas y Cuotas dentro;
     Categorías se abre desde ahí y no ocupa una pestaña. */
  { id: "plan", label: "Presupuesto", tabs: ["ciclo"] },
  // Una sola cuenta, nombrada por lo que es. Sin «Medios»: bajo ADR-0009 el Yape
  // o la tarjeta de quien paga viven en SU libro y la casa nunca los nombra.
  { id: "cuentas", label: "Cuenta común", tabs: ["resumen"] },
  { id: "categorias" },
  // Transitoria hasta F7: se llega por hash, no desde la barra.
  { id: "analisis", tabs: ["resumen", "gastos", "flujo", "presupuesto", "patrimonio", "informe"] },
  { id: "settings" }
];

/** La barra de la casa: cuatro lugares, uno de ellos una pestaña de Casa. */
export const SHARED_BAR: readonly { route: RouteId; tab?: string; label: string }[] = [
  { route: "hogar", label: "Ciclo" },
  { route: "movimientos", label: "Movimientos" },
  { route: "plan", tab: "ciclo", label: "Presupuesto" },
  { route: "hogar", tab: "aportes", label: "Aportes" }
];
export const SHARED_DRAWER: readonly RouteId[] = ["cuentas", "categorias", "settings"];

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
      /* La lente: Inicio responde por categoría, primero cuánto se gasta y
         luego cuánto entra. Es una pestaña —y no un estado suelto— para que
         tenga hash y sobreviva a recargar. */
      /* Primero el Resumen (Gonzalo, 2026-09-22): el visor elige una tarjeta o
         cuenta y debajo se resume en gráficos. Gasto e Ingreso filtran con
         una fila de fichas en vez del visor. */
      /* Una sola página desde el 2026-12-12 (Gonzalo aprobó la investigación
         de distribución): Gasto e Ingreso contestaban lo mismo que
         Movimientos, y el Calendario pasó a Plan › Próximos. Los hashes
         viejos se redirigen (LEGACY_REDIRECTS). */
      { id: "resumen", label: "Resumen", aliases: ["tarjetas"] }
    ]
  },
  {
    id: "movimientos",
    label: "Movimientos",
    tabs: [
      { id: "todos", label: "Todos" },
      { id: "gastos", label: "Gastos" },
      { id: "ingresos", label: "Ingresos" },
      /* Sólo con alguno registrado: lo que te devolvieron de un gasto (Gonzalo, 2026-12-24). */
      { id: "reembolsos", label: "Reembolsos" },
      /* Lo que llegó del iPhone y espera confirmación (Gonzalo, 2026-12-22).
         Sólo en el perfil personal: la casa no tiene buzón. */
      { id: "por-anotar", label: "Por anotar" }
    ]
  },
  {
    id: "plan",
    label: "Plan",
    tabs: [
      /* Perfil personal (2026-09-26): Este ciclo · Próximos · Ahorro (antes Metas). Categorías
         vive en Ajustes y Fijos se abre desde Este ciclo; sus hashes siguen. */
      { id: "presupuesto", label: "Este ciclo", aliases: ["planes"] },
      { id: "proximos", label: "Próximos" },
      { id: "fijos", label: "Fijos", aliases: ["recurrentes", "recurrencias"] },
      { id: "metas", label: "Ahorro", aliases: ["ahorro", "ahorros"] },
      /* Sólo la casa (revamp F10): el plan del ciclo —partidas, abono y cierre—
         vivía como pestaña de Casa y la barra ya tenía «Plan»: dos plans. */
      { id: "ciclo", label: "Plan del ciclo" }
    ]
  },
  {
    id: "tarjetas",
    path: "deudas",
    label: "Deudas",
    aliases: ["credito"],
    tabs: [
      { id: "tarjetas", label: "Tarjetas", aliases: ["resumen"] },
      { id: "cuotas", label: "Cuotas", aliases: ["compromisos"] },
      { id: "prestamos", label: "Préstamos", aliases: ["deudas"] }
      /* Evolución (los gráficos de deuda) volvió a Análisis › Deudas: las
         lecturas viven juntas en Análisis (2026-12-12). */
    ]
  },
  {
    id: "cuentas",
    label: "Cuentas y medios",
    tabs: [
      { id: "resumen", label: "Cuentas" },
      { id: "medios", label: "Medios de pago", aliases: ["instrumentos"] }
    ]
  },
  {
    id: "hogar",
    path: "casa",
    label: "Casa",
    aliases: ["hogar"],
    tabs: [
      { id: "resumen", label: "Resumen", aliases: ["reparto"] },
      /* El plan vivía dentro de Acuerdos, tercera sección hacia abajo, y desde
         fuera la casa no parecía tener presupuesto: «necesitamos un presupuesto
         del ciclo que hogar como perfil compartido no tiene» (2026-09-22).
         Existía; no se encontraba. Va segundo porque es lo primero que se hace
         al abrir el ciclo: decidir qué entra, y de ahí sale el abono. */
      { id: "plan", label: "Plan" },
      { id: "aportes", label: "Aportes" },
      { id: "acuerdos", label: "Acuerdos" }
    ]
  },
  {
    id: "analisis",
    label: "Análisis",
    tabs: [
      /* Análisis vuelve a ser destino (Gonzalo, 2026-12-12): las lecturas
         que colgaban al final de cada pantalla viven aquí, una pregunta por
         pestaña. Los ids viejos quedan como alias. */
      /* Las conclusiones van primero (Gonzalo, 2026-12-23: «analítica real»). */
      { id: "resumen", label: "Resumen" },
      { id: "gastos", label: "Gastos", aliases: ["patrones-gasto", "patrones", "actividad-compras", "compras", "actividad", "ritmo-fechas", "ritmo"] },
      { id: "ingresos", label: "Ingresos", aliases: ["ingresos-margen"] },
      { id: "flujo", label: "Flujo", aliases: ["tendencias", "flujo-caja", "reportes"] },
      { id: "presupuesto", label: "Presupuesto", aliases: ["plan"] },
      { id: "patrimonio", label: "Patrimonio", aliases: ["indicadores", "lectura"] },
      { id: "deudas", label: "Deudas", aliases: ["credito-metas", "credito"] },
      { id: "metas", label: "Ahorro" },
      { id: "fechas", label: "Fechas", aliases: ["calendario"] },
      /* Fase 5: una página que se imprime o guarda como PDF. */
      { id: "informe", label: "Informe", aliases: ["informe-del-mes"] }
    ]
  },
  { id: "categorias", label: "Categorías" },
  {
    id: "settings",
    label: "Ajustes",
    tabs: [
      /* Una lista de secciones, no una franja de pestañas (2026-12-22): cada
         cosa en su sección y ninguna repetida. La cuenta va primera: es de
         donde cuelga todo lo demás desde ADR-0010. `menu` es la lista misma,
         que en el teléfono es una pantalla y en lo demás va al costado. */
      { id: "cuenta", label: "Cuenta", aliases: ["account"] },
      { id: "perfiles", label: "Perfiles" },
      { id: "iphone", label: "Anotar desde el iPhone", aliases: ["atajos"] },
      { id: "moneda", label: "Moneda y ciclo", aliases: ["tipo-de-cambio", "ciclo"] },
      { id: "avisos", label: "Avisos" },
      { id: "apariencia", label: "Apariencia" },
      { id: "datos-respaldo", label: "Respaldo", aliases: ["datos", "respaldo", "telefono"] },
      { id: "menu", label: "Ajustes" }
    ]
  }
] as const;

/* Los hashes de la navegación por tipo de dato (identidad ≤ 3.5) que ahora
 * viven en OTRA ruta. Los alias de arriba resuelven dentro de una misma ruta;
 * éstos cruzan de ruta, y sin ellos un enlace guardado —o la memoria del
 * navegador— aterrizaría en Inicio sin decir por qué. La condición de la
 * identidad pide conservarlos al menos una versión mayor. */
const LEGACY_REDIRECTS: Record<string, string> = {
  "ingresos": "movimientos/ingresos",
  "ingresos/movimientos": "movimientos/ingresos",
  "ingresos/categorias": "categorias",
  "ingresos/recurrentes": "plan/fijos",
  "ingresos/recurrencias": "plan/fijos",
  "gastos": "movimientos/gastos",
  "gastos/movimientos": "movimientos/gastos",
  "gastos/categorias": "categorias",
  "gastos/categorias-planes": "categorias",
  "gastos/categorias-y-planes": "categorias",
  "gastos/presupuesto": "plan/presupuesto",
  "gastos/plan": "plan/presupuesto",
  "gastos/planes": "plan/presupuesto",
  "gastos/recurrentes": "plan/fijos",
  "gastos/recurrencias": "plan/fijos",
  "cuentas/movimientos": "movimientos/todos",
  "plan/categorias": "categorias",
  "plan/categorias-planes": "categorias",
  "plan/categorias-y-planes": "categorias",
  "settings/categorias": "categorias",
  "metas": "plan/metas",
  "ahorro": "plan/metas",
  "ahorros": "plan/metas",
  "tarjetas": "deudas/tarjetas",
  "tarjetas/resumen": "deudas/tarjetas",
  "tarjetas/compromisos": "deudas/cuotas",
  "tarjetas/cuotas": "deudas/cuotas",
  "tarjetas/prestamos": "deudas/prestamos",
  "overview": "inicio/resumen",
  /* Revamp F7: Análisis dejó de ser una sección; cada lectura vive en la
     pantalla de su pregunta. */
  "casa/plan": "plan/ciclo",
  /* Los Acuerdos se fundieron en el Presupuesto (su hoja «Reparto» tiene el
     reparto y el día del abono de cada uno): el enlace viejo ya no abre la
     pantalla de antes, con su estilo anterior (2026-09-26). */
  "casa/acuerdos": "plan/ciclo",
  "hogar/acuerdos": "plan/ciclo",
  "hogar/plan": "plan/ciclo",
  /* Inicio de una sola página (2026-12-12). */
  "inicio/gasto": "inicio/resumen",
  "inicio/ingreso": "movimientos/ingresos",
  "inicio/calendario": "plan/proximos",
  "overview/gasto": "inicio/resumen",
  "overview/ingreso": "movimientos/ingresos",
  "overview/calendario": "plan/proximos",
  /* Las lecturas de deuda vuelven a Análisis. */
  "deudas/evolucion": "analisis/deudas",
  "tarjetas/evolucion": "analisis/deudas",
  "credito/evolucion": "analisis/deudas"
};

/** Lo que la casa llama distinto. Lo que no está aquí se lee igual que en un
 *  perfil personal, porque la pregunta es la misma. */
export const SHARED_ROUTE_TITLES: Partial<Record<RouteId, { eyebrow: string; title: string; subtitle: string }>> = {
  cuentas: { eyebrow: "CUENTA COMÚN", title: "Cuenta común", subtitle: "" },
  movimientos: { eyebrow: "MOVIMIENTOS", title: "Movimientos", subtitle: "Gastos y aportes de la casa en un solo registro." },
  plan: { eyebrow: "PRESUPUESTO", title: "Presupuesto", subtitle: "Partidas del ciclo y su reparto." },
  hogar: { eyebrow: "CICLO", title: "Ciclo", subtitle: "Saldo de las partidas, aportes y próximos pagos." },
  analisis: { eyebrow: "ANÁLISIS", title: "Análisis", subtitle: "Gastos, saldos y presupuesto por ciclo." },
  categorias: { eyebrow: "CATEGORÍAS", title: "Categorías", subtitle: "" },
  settings: { eyebrow: "PREFERENCIAS", title: "Ajustes", subtitle: "" }
};

export const ROUTE_TITLES: Record<RouteId, { eyebrow: string; title: string; subtitle: string }> = {
  overview: { eyebrow: "INICIO", title: "Tu ciclo mensual", subtitle: "Gasto por categoría, próximos pagos y deuda." },
  movimientos: { eyebrow: "MOVIMIENTOS", title: "Movimientos", subtitle: "Ingresos, gastos y transferencias en un solo registro." },
  plan: { eyebrow: "PLAN", title: "Plan", subtitle: "Presupuesto, categorías, gastos fijos y ahorro." },
  tarjetas: { eyebrow: "DEUDAS", title: "Deudas", subtitle: "Tarjetas, cuotas y préstamos." },
  cuentas: { eyebrow: "CUENTAS", title: "Cuentas y medios", subtitle: "Saldos de tus cuentas y medios de pago." }, // un perfil compartido lo reencuadra en la propia vista
  hogar: { eyebrow: "CASA", title: "La casa", subtitle: "Gastos y aportes de la casa." },
  analisis: { eyebrow: "ANÁLISIS", title: "Análisis", subtitle: "Tendencias, composición y proyección." },
  categorias: { eyebrow: "CATEGORÍAS", title: "Categorías", subtitle: "Subcategorías y límites." },
  settings: { eyebrow: "PREFERENCIAS", title: "Ajustes", subtitle: "" }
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
  if (!definition) return "#inicio/resumen";
  const tab = tabForToken(definition, subTab);
  const routePath = definition.path ?? definition.id;
  return tab ? `#${routePath}/${tab.id}` : `#${routePath}`;
}

export function parseNavigationHash(hash: string): NavigationLocation {
  const raw = hash.trim().replace(/^#/, "");
  const [rawRoute = "", rawTab] = raw.split("/");
  /* Lo viejo que cambió de ruta. Se busca primero con su pestaña y luego sin
     ella, así `#gastos/categorias` va a Plan y `#gastos` a Movimientos. */
  const redirect = (rawTab ? LEGACY_REDIRECTS[`${rawRoute}/${rawTab}`] : undefined) ?? LEGACY_REDIRECTS[rawRoute];
  const normalized = redirect ?? raw;
  const [routeToken = "", subTabToken] = normalized.split("/");
  const definition = routeByToken.get(routeToken) ?? routeById.get("overview")!;
  const tab = tabForToken(definition, subTabToken);
  const canonicalHash = serializeNavigation(definition.id, tab?.id);
  const incomingHash = raw ? `#${raw}` : "#inicio/resumen";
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
     justo cuando se quiere. Las cuatro pestañas del hogar hablan del mismo
     ciclo (ver la historia en git: Aportes mostraba una cifra sin fecha). */
  if (route === "hogar") return true;
  /* Lo que espera del iPhone no es de un ciclo: el selector no filtraría nada. */
  if (route === "movimientos") return subTab !== "por-anotar";
  /* El plan del ciclo de la casa se arma ANTES del abono del 30, para el
     ciclo que viene: sin selector no se podía mirar el siguiente. */
  /* Y Próximos: su calendario seguía el mes elegido en otra pantalla sin decir
     cuál era ni dejar pasar al que viene. */
  if (route === "plan") return subTab === "presupuesto" || subTab === "proximos" || subTab === "ciclo";
  if (route === "analisis") return true;
  return false;
}

/* U8.4: las rutas que un perfil TIENE (no sólo las del menú). Un perfil
   personal no tiene Hogar —la casa es un perfil compartido—; Análisis sí,
   aunque ya no sea un destino del menú. */
/* Las mismas reglas que la guardia de rutas de App: lo que ésta redirige no
   se ofrece (antes se ofrecía y, al elegirlo, se volvía sin decir nada). */
export const rutasDelPerfil = (compartido: boolean): readonly RouteId[] =>
  NAVIGATION.map((route) => route.id).filter((id) => compartido ? isSharedDestination(id) : !SHARED_PROFILE_ROUTES.includes(id));

export interface Destino { route: RouteId; tab?: string; label: string; /** Dónde está, cuando el nombre solo no basta. */ within?: string }

/** Todo lo que el buscador puede abrir en un perfil: cada ruta y cada pestaña
 *  con nombre propio. «Cuotas» o «Respaldo» no se encontraban porque sólo se
 *  buscaba entre las rutas. */
export const destinosDelPerfil = (compartido: boolean): readonly Destino[] => rutasDelPerfil(compartido).flatMap((id) => {
  const route = routeById.get(id)!;
  const label = compartido ? sharedLabelFor(id, route.label) : route.label;
  const tabs = compartido ? sharedTabsFor(id, tabsForRoute(id)) : tabsForRoute(id);
  const propias = tabs.filter((tab) => tab.label !== label && tab.id !== "todos" && tab.id !== "resumen" && !(id === "plan" && tab.id === "ciclo"));
  return [{ route: id, label }, ...propias.map((tab) => ({ route: id, tab: tab.id, label: tab.label, within: label }))];
});
