export type VisualKitFamily =
  | "Fundaciones"
  | "Acciones y campos"
  | "Navegación y capas"
  | "Datos y análisis"
  | "Superficies de producto"
  | "Estados y feedback"
  | "Movimiento";

export type VisualKitKind = "fundación" | "primitivo" | "compuesto" | "instrumento" | "sistema";

export interface VisualKitEntry {
  id: string;
  label: string;
  family: VisualKitFamily;
  kind: VisualKitKind;
  source: string;
  specimen: string;
  appUse: string;
}

export type VisualKitLiveTarget =
  | "inicio/resumen"
  | "plan/proximos"
  | "analisis/gastos"
  | "analisis/flujo"
  | "analisis/patrimonio"
  | "analisis/presupuesto"
  | "analisis/deudas"
  | "movimientos"
  | "plan/presupuesto"
  | "categorias"
  | "plan/metas"
  | "cuentas"
  | "deudas"
  | "movimientos/todos"
  | "movimientos/gastos"
  | "movimientos/ingresos"
  | "settings";

const VISUAL_KIT_LIVE_OVERRIDES: Readonly<Partial<Record<string, VisualKitLiveTarget>>> = {
  /* 2026-12-12: Inicio es una sola página, el Calendario vive en Plan ›
     Próximos y las lecturas en Análisis (una pestaña por pregunta). Cada
     receta apunta a la pantalla donde vive hoy, no a una redirección. */
  calendar: "plan/proximos",
  /* El visor de tarjetas salió de Inicio: su consumidor es el kit. */
  carousel: "inicio/resumen",
  "section-tabs": "movimientos/todos",
  "analysis-tabs": "analisis/flujo",
  horizon: "analisis/flujo",
  heatmap: "analisis/gastos",
  lines: "analisis/flujo",
  "detail-table": "analisis/flujo",
  "insight-band": "analisis/patrimonio",
  "analysis-reading": "analisis/patrimonio",
  "analysis-disclosure": "analisis/patrimonio",
  "analysis-journey": "analisis/flujo",
  "analysis-semester-year": "analisis/flujo",
  "analysis-budget": "analisis/presupuesto",
  "analysis-fixed": "analisis/presupuesto",
  "analysis-patterns": "analisis/gastos",
  "analysis-purchases": "analisis/gastos",
  "analysis-export": "analisis/flujo",
  "analysis-report-preview": "analisis/flujo",
  "flow-taxonomy": "categorias",
  "category-board": "categorias",
  "cards-overview": "deudas",
  "house-account": "cuentas",
  "expense-budget-cascade": "plan/presupuesto",
  "chart-loading": "analisis/flujo",
  "task-block": "inicio/resumen",
  "category-row": "inicio/resumen",
  "payment-row": "inicio/resumen",
  "debt-band": "inicio/resumen",
  "detail-sheet": "inicio/resumen"
};

/** Real product surface used as the second checkpoint for every Kit recipe. */
export function visualKitLiveTarget(entry: VisualKitEntry): VisualKitLiveTarget {
  const override = VISUAL_KIT_LIVE_OVERRIDES[entry.id];
  if (override) return override;
  if (entry.appUse.includes("Ajustes")) return "settings";
  if (entry.appUse.includes("Crédito") || entry.appUse.includes("Deudas")) return "deudas";
  if (entry.appUse.includes("Metas")) return "plan/metas";
  if (entry.appUse.includes("Cuentas")) return "cuentas";
  if (entry.appUse.includes("Ingresos") || entry.appUse.includes("Gastos") || entry.appUse.includes("Movimientos")) return "movimientos";
  if (entry.appUse.includes("Análisis")) return "movimientos/todos";
  return "inicio/resumen";
}

export function visualKitLiveLabel(target: VisualKitLiveTarget): string {
  const [route, tab] = target.split("/");
  const routeLabel: Record<string, string> = {
    inicio: "Inicio", movimientos: "Movimientos", plan: "Plan", cuentas: "Cuentas y medios",
    deudas: "Deudas", categorias: "Categorías", settings: "Ajustes"
  };
  const tabLabel: Record<string, string> = {
    gasto: "Gasto", calendario: "Calendario", categorias: "Categorías", presupuesto: "Presupuesto", metas: "Metas", todos: "Todos", gastos: "Gastos", ingresos: "Ingresos", evolucion: "Evolución"
  };
  return tab ? `${routeLabel[route]} · ${tabLabel[tab]}` : routeLabel[route];
}

/** Canonical ownership ledger for every visual recipe rendered by the product. */
export const VISUAL_KIT_CATALOG: readonly VisualKitEntry[] = [
  { id: "color", label: "Roles de color", family: "Fundaciones", kind: "fundación", source: "identity.json → tokens.css", specimen: "palette", appUse: "dominios, estados y series" },
  { id: "type", label: "Escala tipográfica", family: "Fundaciones", kind: "fundación", source: "identity.json → tokens.css", specimen: "typography", appUse: "toda la interfaz" },
  { id: "space", label: "Espaciado modular", family: "Fundaciones", kind: "fundación", source: "identity.json → tokens.css", specimen: "geometry", appUse: "toda composición" },
  { id: "radius", label: "Radios semánticos", family: "Fundaciones", kind: "fundación", source: "identity.json → tokens.css", specimen: "geometry", appUse: "controles, tarjetas y capas" },
  { id: "elevation", label: "Elevación", family: "Fundaciones", kind: "fundación", source: "identity.json → tokens.css", specimen: "geometry", appUse: "chrome, popovers y diálogos" },
  { id: "motion", label: "Movimiento y easing", family: "Movimiento", kind: "sistema", source: "visual-kit/foundations.ts + Motion.tsx", specimen: "motion", appUse: "rutas, cifras, listas y gráficos" },
  { id: "brand", label: "Marca FT", family: "Fundaciones", kind: "primitivo", source: "Brand.tsx", specimen: "brand", appUse: "riel, tarjetas e identidad" },
  { id: "icons", label: "Iconografía semántica", family: "Fundaciones", kind: "sistema", source: "visual-kit/icons.ts + categoryVisual.ts", specimen: "icons", appUse: "toda la interfaz" },
  { id: "buttons", label: "Botones y acciones", family: "Acciones y campos", kind: "primitivo", source: "styles.css · button recipes", specimen: "actions", appUse: "comandos globales y locales" },
  { id: "field", label: "Campo y validación", family: "Acciones y campos", kind: "primitivo", source: "FormFeedback.tsx", specimen: "fields", appUse: "todos los formularios" },
  { id: "select", label: "Select", family: "Acciones y campos", kind: "compuesto", source: "Select.tsx", specimen: "composite-inputs", appUse: "movimientos, cuentas y metas" },
  { id: "date", label: "Fecha y calendario", family: "Acciones y campos", kind: "compuesto", source: "DateField.tsx", specimen: "composite-inputs", appUse: "movimientos y metas" },
  { id: "time", label: "Hora", family: "Acciones y campos", kind: "compuesto", source: "TimeField.tsx", specimen: "composite-inputs", appUse: "movimientos" },
  { id: "emoji", label: "Selector de íconos", family: "Acciones y campos", kind: "compuesto", source: "IconField.tsx", specimen: "composite-inputs", appUse: "categorías y grupos" },
  { id: "search", label: "Búsqueda de gastos", family: "Acciones y campos", kind: "instrumento", source: "FlowSearch.tsx", specimen: "composite-inputs", appUse: "Gastos y ⌘K" },
  { id: "selection", label: "Switch y checkbox", family: "Acciones y campos", kind: "primitivo", source: "ProductPrimitives.tsx + styles.css", specimen: "selection", appUse: "Ajustes y formularios" },
  { id: "shell", label: "Shell desktop", family: "Navegación y capas", kind: "sistema", source: "ShellPrimitives.tsx · DesktopRail + DesktopAccessibilityToolbar", specimen: "navigation", appUse: "todas las rutas" },
  { id: "rail", label: "Riel y selección", family: "Navegación y capas", kind: "compuesto", source: "ShellPrimitives.tsx · DesktopRail", specimen: "navigation", appUse: "navegación principal" },
  { id: "command", label: "Paleta ⌘K", family: "Navegación y capas", kind: "compuesto", source: "CommandPalette.tsx", specimen: "command", appUse: "navegación y acciones globales" },
  { id: "month", label: "Selector de mes", family: "Navegación y capas", kind: "compuesto", source: "MonthSelector.tsx", specimen: "temporal", appUse: "Inicio, flujos y Análisis" },
  { id: "section-tabs", label: "Pestañas de sección", family: "Navegación y capas", kind: "primitivo", source: "SectionTabs.tsx", specimen: "temporal", appUse: "Inicio, Ingresos, Gastos, Análisis y Ajustes" },
  { id: "analysis-tabs", label: "Pestañas de Análisis", family: "Navegación y capas", kind: "compuesto", source: "AnalysisTabs.tsx", specimen: "temporal", appUse: "Análisis" },
  { id: "horizon", label: "Mes · Semestre · Año", family: "Navegación y capas", kind: "compuesto", source: "TrendRangeControl.tsx", specimen: "temporal", appUse: "Análisis" },
  { id: "dialog", label: "Diálogo de movimiento", family: "Navegación y capas", kind: "sistema", source: "TransactionDialog.tsx", specimen: "dialog", appUse: "captura y edición" },
  { id: "house-advance", label: "Gasto de la casa (edición)", family: "Navegación y capas", kind: "compuesto", source: "HouseAdvanceSheet.tsx", specimen: "task-navigation", appUse: "editar un adelanto a la casa en sus tres piernas" },
  { id: "task-block", label: "Bloque con referencia", family: "Datos y análisis", kind: "compuesto", source: "TaskPrimitives.tsx · Block", specimen: "task-navigation", appUse: "Inicio y cabeceras de sección" },
  { id: "category-row", label: "Fila por categoría", family: "Datos y análisis", kind: "compuesto", source: "TaskPrimitives.tsx · CategoryRow", specimen: "task-navigation", appUse: "Inicio · Por categoría · Plan" },
  { id: "payment-row", label: "Fila de próximo pago", family: "Datos y análisis", kind: "compuesto", source: "TaskPrimitives.tsx · PaymentRow", specimen: "task-navigation", appUse: "Inicio · Próximos pagos" },
  { id: "debt-band", label: "Banda de deuda", family: "Datos y análisis", kind: "instrumento", source: "TaskPrimitives.tsx · DebtBand", specimen: "task-navigation", appUse: "Inicio · Cuánto debes" },
  { id: "detail-sheet", label: "Detalle (hoja y panel)", family: "Navegación y capas", kind: "sistema", source: "TaskPrimitives.tsx · DetailSheet", specimen: "task-navigation", appUse: "todo toque que abre un detalle" },
  { id: "kpi", label: "KPI financiero", family: "Datos y análisis", kind: "instrumento", source: "KpiTile.tsx", specimen: "micro-data", appUse: "todas las rutas financieras" },
  { id: "progress", label: "Progreso financiero", family: "Datos y análisis", kind: "instrumento", source: "ProgressTrack.tsx", specimen: "micro-data", appUse: "presupuesto, crédito y ahorro" },
  { id: "heatmap", label: "Mapa horario", family: "Datos y análisis", kind: "instrumento", source: "KpiTile.tsx", specimen: "micro-data", appUse: "Análisis · Patrones" },
  { id: "area", label: "Área suave/escalonada", family: "Datos y análisis", kind: "instrumento", source: "ChartKit.tsx", specimen: "charts", appUse: "saldo, patrimonio y tendencia" },
  { id: "bars", label: "Barras simples/comparativas", family: "Datos y análisis", kind: "instrumento", source: "ChartKit.tsx", specimen: "charts", appUse: "presupuesto y medios" },
  { id: "lines", label: "Líneas duales", family: "Datos y análisis", kind: "instrumento", source: "ChartKit.tsx", specimen: "charts", appUse: "Mes, Semestre y Año" },
  { id: "donut", label: "Composición interactiva", family: "Datos y análisis", kind: "instrumento", source: "ChartKit.tsx", specimen: "charts", appUse: "composición del gasto" },
  { id: "calendar", label: "Calendario financiero", family: "Datos y análisis", kind: "instrumento", source: "OverviewCalendar.tsx · FinancialCalendarInstrument", specimen: "calendar", appUse: "Inicio · Calendario" },
  { id: "carousel", label: "Carrusel de dinero", family: "Datos y análisis", kind: "sistema", source: "CardCarousel.tsx", specimen: "carousel", appUse: "Inicio · Tarjetas" },
  { id: "detail-table", label: "Tabla exacta", family: "Datos y análisis", kind: "instrumento", source: "AnalysisPrimitives.tsx · AnalysisExactTable", specimen: "analysis", appUse: "Análisis · Tendencias" },
  { id: "insight-band", label: "Banda de hallazgos", family: "Datos y análisis", kind: "instrumento", source: "AnalysisPrimitives.tsx · AnalysisInsightBand", specimen: "analysis", appUse: "todas las pestañas de Análisis" },
  { id: "transactions", label: "Lista de movimientos", family: "Estados y feedback", kind: "compuesto", source: "TransactionList.tsx", specimen: "feedback", appUse: "Inicio, Ingresos y Gastos" },
  { id: "empty", label: "Estado vacío", family: "Estados y feedback", kind: "sistema", source: "TransactionList.tsx + styles.css", specimen: "feedback", appUse: "listas y paneles" },
  { id: "loading", label: "Carga skeleton", family: "Estados y feedback", kind: "sistema", source: "ProductPrimitives.tsx + styles.css", specimen: "product-primitives", appUse: "rutas" },
  { id: "confirmation", label: "Confirmación destructiva", family: "Estados y feedback", kind: "compuesto", source: "InlineDeleteConfirmation.tsx", specimen: "feedback", appUse: "movimientos, categorías y metas" },
  { id: "toast", label: "Toast", family: "Estados y feedback", kind: "sistema", source: "FeedbackPrimitives.tsx · ToastNotice", specimen: "feedback", appUse: "confirmaciones globales" },
  { id: "banner", label: "Banner de estado", family: "Estados y feedback", kind: "sistema", source: "FeedbackPrimitives.tsx · StatusBanner", specimen: "feedback", appUse: "offline, error y almacenamiento" },
  { id: "route-crash", label: "Fallo de una sección", family: "Estados y feedback", kind: "sistema", source: "ErrorBoundary.tsx · ErrorBoundary (alcance ruta)", specimen: "feedback", appUse: "cada ruta: el fallo se queda en su pantalla" },
  { id: "chart-loading", label: "Carga de gráfico", family: "Estados y feedback", kind: "sistema", source: "FeedbackPrimitives.tsx · ChartLoading", specimen: "feedback", appUse: "Análisis · instrumentos diferidos" },

  { id: "page-intro", label: "Cabecera de ruta", family: "Superficies de producto", kind: "sistema", source: "ProductPrimitives.tsx · PageIntro", specimen: "product-primitives", appUse: "todas las rutas" },
  { id: "money-metric", label: "Métrica monetaria", family: "Superficies de producto", kind: "instrumento", source: "ProductPrimitives.tsx · MoneyMetric", specimen: "product-primitives", appUse: "Inicio · Calendario" },
  { id: "section-heading", label: "Cabecera de sección", family: "Superficies de producto", kind: "primitivo", source: "ProductPrimitives.tsx · SectionHeading", specimen: "product-primitives", appUse: "paneles y Ajustes" },
  { id: "domain-panel", label: "Panel financiero", family: "Superficies de producto", kind: "sistema", source: "ProductPrimitives.tsx · DomainPanel", specimen: "analysis", appUse: "dominios y Análisis" },
  { id: "panel-heading", label: "Cabecera de panel", family: "Superficies de producto", kind: "primitivo", source: "ProductPrimitives.tsx · PanelHeading", specimen: "analysis", appUse: "dominios y Análisis" },
  { id: "household-agreements", label: "El acuerdo de la casa", family: "Superficies de producto", kind: "compuesto", source: "HouseholdAgreements.tsx · HouseholdAgreements", specimen: "domain-workspaces", appUse: "Hogar · Acuerdos" },
  { id: "household-plan", label: "El plan del ciclo", family: "Superficies de producto", kind: "compuesto", source: "HouseholdPlan.tsx · HouseholdPlanSurface", specimen: "domain-workspaces", appUse: "Hogar · Plan" },
  { id: "house-cycle", label: "El ciclo de la casa", family: "Superficies de producto", kind: "compuesto", source: "HouseCycle.tsx · HouseCycleHome", specimen: "domain-workspaces", appUse: "Casa · Ciclo" },
  { id: "cycle-timeline", label: "Línea del ciclo", family: "Superficies de producto", kind: "instrumento", source: "HouseCycle.tsx · CycleTimeline", specimen: "domain-workspaces", appUse: "Casa · Ciclo" },
  { id: "house-budget", label: "Presupuesto de la casa", family: "Superficies de producto", kind: "compuesto", source: "HouseCycle.tsx · HouseBudget", specimen: "domain-workspaces", appUse: "Casa · Presupuesto" },
  { id: "personal-cycle", label: "Disponible y ciclo personal", family: "Superficies de producto", kind: "instrumento", source: "PersonalCycle.tsx · PersonalCycleTop", specimen: "overview", appUse: "Inicio · Resumen" },
  { id: "plan-cycle", label: "Reparto del ciclo", family: "Superficies de producto", kind: "compuesto", source: "PersonalPlan.tsx · PlanCycle", specimen: "domain-workspaces", appUse: "Plan · Este ciclo" },
  { id: "house-account", label: "Cuenta común de la casa", family: "Superficies de producto", kind: "compuesto", source: "HouseCycle.tsx · HouseAccount", specimen: "domain-workspaces", appUse: "Cuenta común" },
  { id: "cards-overview", label: "Tarjetas: a pagar y por tarjeta", family: "Superficies de producto", kind: "compuesto", source: "CardsOverview.tsx · CardsOverview", specimen: "domain-workspaces", appUse: "Tarjetas" },
  { id: "category-board", label: "Categorías por grupo", family: "Superficies de producto", kind: "compuesto", source: "CategoryBoard.tsx · CategoryBoard", specimen: "domain-workspaces", appUse: "Categorías" },
  { id: "plan-upcoming", label: "Próximos ciclos", family: "Superficies de producto", kind: "instrumento", source: "PersonalPlan.tsx · PlanUpcoming", specimen: "domain-workspaces", appUse: "Plan · Próximos" },
  { id: "house-aportes", label: "Aportes de la casa", family: "Superficies de producto", kind: "compuesto", source: "HouseCycle.tsx · HouseAportes", specimen: "domain-workspaces", appUse: "Casa · Aportes" },
  { id: "overview-budget", label: "Consumo del mes", family: "Superficies de producto", kind: "instrumento", source: "OverviewPrimitives.tsx · OverviewBudgetInstrument", specimen: "overview", appUse: "Inicio · Tarjetas" },
  { id: "overview-recent", label: "Actividad reciente", family: "Superficies de producto", kind: "compuesto", source: "OverviewPrimitives.tsx · OverviewRecentActivity", specimen: "overview", appUse: "Inicio · Tarjetas" },
  { id: "income-sources", label: "Desglose de ingresos", family: "Superficies de producto", kind: "instrumento", source: "Flows.tsx · IncomeView", specimen: "domain-workspaces", appUse: "Ingresos" },
  { id: "income-source-editor", label: "Editor de fuentes", family: "Superficies de producto", kind: "compuesto", source: "Flows.tsx · IncomeView", specimen: "domain-workspaces", appUse: "Ingresos" },
  { id: "expense-groups", label: "Fijo y variable", family: "Superficies de producto", kind: "compuesto", source: "Flows.tsx · ExpensesView", specimen: "domain-workspaces", appUse: "Gastos" },
  { id: "flow-taxonomy", label: "Taxonomía de flujos", family: "Superficies de producto", kind: "compuesto", source: "Planner.tsx · FlowTaxonomyWorkspace", specimen: "flow-domains", appUse: "Ingresos · Categorías y Gastos · Categorías" },
  { id: "expense-budget-cascade", label: "Presupuesto por niveles", family: "Superficies de producto", kind: "instrumento", source: "Planner.tsx · ExpenseBudgetPlanner", specimen: "flow-domains", appUse: "Gastos · Presupuesto" },
  { id: "account-ledger", label: "Libro de cuentas", family: "Superficies de producto", kind: "instrumento", source: "Domains.tsx · AccountsView", specimen: "domain-workspaces", appUse: "Cuentas" },
  { id: "account-transfer", label: "Transferencia entre cuentas", family: "Superficies de producto", kind: "compuesto", source: "Domains.tsx · AccountsView", specimen: "domain-workspaces", appUse: "Cuentas" },
  { id: "account-liquidity", label: "Liquidez por moneda", family: "Superficies de producto", kind: "instrumento", source: "Domains.tsx · AccountsView", specimen: "domain-workspaces", appUse: "Cuentas" },
  { id: "credit-ledger", label: "Resumen de tarjetas", family: "Superficies de producto", kind: "instrumento", source: "Domains.tsx · CreditView", specimen: "domain-workspaces", appUse: "Crédito" },
  { id: "credit-utilization", label: "Utilización de crédito", family: "Superficies de producto", kind: "instrumento", source: "Domains.tsx · ProgressTrack", specimen: "micro-data", appUse: "Crédito" },
  { id: "credit-payment", label: "Pago de tarjeta", family: "Superficies de producto", kind: "compuesto", source: "Domains.tsx · CreditView", specimen: "domain-workspaces", appUse: "Crédito" },
  { id: "saving-goal", label: "Meta de ahorro", family: "Superficies de producto", kind: "instrumento", source: "Domains.tsx · SavingsView", specimen: "domain-workspaces", appUse: "Metas" },
  { id: "saving-summary", label: "Síntesis de metas", family: "Superficies de producto", kind: "instrumento", source: "Domains.tsx · SavingsView", specimen: "domain-workspaces", appUse: "Metas" },
  { id: "saving-contribution", label: "Aporte a meta", family: "Superficies de producto", kind: "compuesto", source: "Domains.tsx · SavingsView", specimen: "domain-workspaces", appUse: "Metas" },
  // Superficies del Revamp F7-F10 que se publicaron sin ficha (qa:kit, 2026-09-24).
  { id: "home-summary", label: "Inicio · Resumen", family: "Superficies de producto", kind: "sistema", source: "HomeSummary.tsx · HomeSummary", specimen: "domain-workspaces", appUse: "Inicio · Resumen" },
  { id: "home-lens", label: "Inicio · Gasto e Ingreso", family: "Superficies de producto", kind: "sistema", source: "Home.tsx · Home", specimen: "domain-workspaces", appUse: "Inicio · Gasto e Ingreso" },
  { id: "movements-list", label: "Movimientos", family: "Superficies de producto", kind: "sistema", source: "Movements.tsx · MovementsView", specimen: "domain-workspaces", appUse: "Movimientos · Todos, Gastos e Ingresos" },
  { id: "plan-budget", label: "Presupuesto del ciclo", family: "Superficies de producto", kind: "instrumento", source: "PlanBudget.tsx · PlanBudget", specimen: "domain-workspaces", appUse: "Plan · Presupuesto" },
  { id: "fixed-rules", label: "Gastos e ingresos fijos", family: "Superficies de producto", kind: "compuesto", source: "Recurrences.tsx · RecurrencesView + RuleForm", specimen: "domain-workspaces", appUse: "Plan · Fijos" },
  { id: "readings", label: "Lecturas con gráfico", family: "Superficies de producto", kind: "sistema", source: "Readings.tsx · *Readings + useReadingContext", specimen: "domain-workspaces", appUse: "Movimientos, Cuentas, Deudas, Plan e Inicio" },
  { id: "export-sheet", label: "Exportar", family: "Superficies de producto", kind: "compuesto", source: "ExportSheet.tsx · ExportSheet", specimen: "domain-workspaces", appUse: "Tus datos · Exportar (cajón, riel y paleta)" },
  { id: "profiles-panel", label: "Perfiles", family: "Superficies de producto", kind: "compuesto", source: "ProfilesPanel.tsx · ProfilesPanel", specimen: "domain-workspaces", appUse: "Ajustes · Perfiles" },
  { id: "household-home", label: "Casa · Resumen y aportes", family: "Superficies de producto", kind: "sistema", source: "HouseholdHome.tsx · HouseholdSummary + HouseholdContributionsView", specimen: "domain-workspaces", appUse: "Casa · Resumen y Aportes" },
  { id: "analysis-reading", label: "Indicadores financieros", family: "Superficies de producto", kind: "instrumento", source: "AnalysisPrimitives.tsx · AnalysisIndicatorsInstrument", specimen: "analysis-guidance", appUse: "Análisis · Indicadores" },
  { id: "analysis-disclosure", label: "Cálculo verificable", family: "Superficies de producto", kind: "compuesto", source: "AnalysisPrimitives.tsx · GuidanceDisclosure", specimen: "analysis-guidance", appUse: "Análisis · Indicadores" },
  { id: "analysis-journey", label: "Recorrido sueldo → saldo", family: "Superficies de producto", kind: "instrumento", source: "AnalysisPrimitives.tsx · AnalysisTrendsInstrument", specimen: "analysis-trends", appUse: "Análisis · Tendencias · Mes" },
  { id: "analysis-semester-year", label: "Semestre y Año", family: "Superficies de producto", kind: "instrumento", source: "AnalysisPrimitives.tsx · AnalysisTrendsInstrument", specimen: "analysis-trends", appUse: "Análisis · Tendencias" },
  { id: "analysis-budget", label: "Lectura de presupuesto", family: "Superficies de producto", kind: "instrumento", source: "AnalysisPrimitives.tsx · AnalysisKpiWorkspace + AnalysisBudgetInstrument", specimen: "analysis-plan", appUse: "Análisis · Presupuesto" },
  { id: "analysis-fixed", label: "Compromisos fijos", family: "Superficies de producto", kind: "instrumento", source: "AnalysisPrimitives.tsx · AnalysisKpiWorkspace + AnalysisFixedCommitments", specimen: "analysis-plan", appUse: "Análisis · Presupuesto" },
  { id: "analysis-patterns", label: "Patrones por hora y medio", family: "Superficies de producto", kind: "instrumento", source: "AnalysisPrimitives.tsx · AnalysisKpiWorkspace + AnalysisPatternsInstrument", specimen: "analysis-patterns", appUse: "Análisis · Patrones de gasto" },
  { id: "analysis-purchases", label: "Actividad e importe de compras", family: "Superficies de producto", kind: "instrumento", source: "AnalysisPrimitives.tsx · AnalysisKpiWorkspace + AnalysisExpenseActivityInstrument", specimen: "analysis-purchases", appUse: "Análisis · Compras" },
  { id: "analysis-export", label: "Reporte y exportación", family: "Superficies de producto", kind: "compuesto", source: "AnalysisPrimitives.tsx · AnalysisKpiWorkspace + AnalysisReportInstrument", specimen: "analysis-report", appUse: "Análisis · Reportes" },
  { id: "settings-preference", label: "Preferencia dinámica", family: "Superficies de producto", kind: "compuesto", source: "ProductPrimitives.tsx · SettingRow + Toggle", specimen: "product-primitives", appUse: "Ajustes" },
  { id: "settings-profiles", label: "Perfiles locales", family: "Superficies de producto", kind: "compuesto", source: "SettingsPrimitives.tsx · ProfilesInstrument", specimen: "settings-profiles", appUse: "Kit · espécimen heredado (Ajustes usa ProfilesPanel)" },
  { id: "profile-selection-hub", label: "Selector de espacios financieros", family: "Superficies de producto", kind: "sistema", source: "SettingsPrimitives.tsx · ProfileSelectionHub", specimen: "settings-profiles", appUse: "Entrada y riel · Selección" },
  { id: "analysis-report-preview", label: "Vista previa de reporte", family: "Superficies de producto", kind: "instrumento", source: "AnalysisPrimitives.tsx · AnalysisReportPreview", specimen: "analysis-report", appUse: "Análisis · Reportes" },
  { id: "settings-backup", label: "Respaldo y restauración", family: "Superficies de producto", kind: "sistema", source: "SettingsPrimitives.tsx · DataResilienceWorkspace", specimen: "settings-data", appUse: "Ajustes · Respaldo" }
] as const;

export const VISUAL_KIT_FAMILIES = [...new Set(VISUAL_KIT_CATALOG.map((entry) => entry.family))];
