// Governed icon boundary. Product code consumes icon semantics from the Kit;
// the Lucide-backed implementation remains an internal library detail.
import * as IconLibrary from "../lib/icons";

export * from "../lib/icons";

export const KIT_ICON_ROLES = [
  { key: "overview", label: "Inicio", family: "Navegación", icon: IconLibrary.IconOverview },
  { key: "inflow", label: "Ingreso", family: "Flujo", icon: IconLibrary.IconInflow },
  { key: "outflow", label: "Gasto", family: "Flujo", icon: IconLibrary.IconOutflow },
  { key: "balance", label: "Balance", family: "Finanzas", icon: IconLibrary.IconBalance },
  { key: "card", label: "Tarjetas", family: "Finanzas", icon: IconLibrary.IconCard },
  { key: "debt", label: "Crédito y deuda", family: "Finanzas", icon: IconLibrary.IconDebt },
  { key: "wallet", label: "Billetera", family: "Finanzas", icon: IconLibrary.IconWallet },
  { key: "plan", label: "Meta / presupuesto", family: "Finanzas", icon: IconLibrary.IconPlan },
  { key: "transactions", label: "Movimientos", family: "Finanzas", icon: IconLibrary.IconTransactions },
  { key: "reports", label: "Análisis", family: "Navegación", icon: IconLibrary.IconReports },
  { key: "settings", label: "Ajustes", family: "Navegación", icon: IconLibrary.IconSettings },
  { key: "period", label: "Periodo", family: "Tiempo", icon: IconLibrary.IconPeriod },
  { key: "recurring", label: "Recurrente", family: "Tiempo", icon: IconLibrary.IconRecurring },
  { key: "search", label: "Buscar", family: "Acciones", icon: IconLibrary.IconSearch },
  { key: "no-results", label: "Sin resultados", family: "Estado", icon: IconLibrary.IconNoResults },
  { key: "filter", label: "Filtrar", family: "Acciones", icon: IconLibrary.IconFilter },
  { key: "tune", label: "Configurar", family: "Acciones", icon: IconLibrary.IconTune },
  { key: "add", label: "Añadir", family: "Acciones", icon: IconLibrary.IconAdd },
  { key: "edit", label: "Editar", family: "Acciones", icon: IconLibrary.IconEdit },
  { key: "delete", label: "Retirar", family: "Acciones", icon: IconLibrary.IconDelete },
  { key: "confirmed", label: "Confirmado", family: "Estado", icon: IconLibrary.IconConfirmed },
  { key: "close", label: "Cerrar", family: "Acciones", icon: IconLibrary.IconClose },
  { key: "continue", label: "Continuar", family: "Navegación", icon: IconLibrary.IconContinue },
  { key: "disclosure", label: "Desplegar", family: "Navegación", icon: IconLibrary.IconDisclosure },
  { key: "collapse-rail", label: "Colapsar riel", family: "Navegación", icon: IconLibrary.IconCollapseRail },
  { key: "expand-rail", label: "Expandir riel", family: "Navegación", icon: IconLibrary.IconExpandRail },
  { key: "offline", label: "Sin conexión", family: "Estado", icon: IconLibrary.IconOffline },
  { key: "variable", label: "Gasto variable", family: "Estado", icon: IconLibrary.IconVariable },
  { key: "export", label: "Exportar", family: "Archivos", icon: IconLibrary.IconExport },
  { key: "restore", label: "Restaurar", family: "Archivos", icon: IconLibrary.IconRestore },
  { key: "kit", label: "Kit Visual", family: "Navegación", icon: IconLibrary.IconKit },
  { key: "income-category", label: "Categoría ingreso", family: "Categorías", icon: IconLibrary.IconIncomeCategory },
  { key: "housing-category", label: "Vivienda", family: "Categorías", icon: IconLibrary.IconHousingCategory },
  { key: "food-category", label: "Alimentación", family: "Categorías", icon: IconLibrary.IconFoodCategory },
  { key: "transport-category", label: "Transporte", family: "Categorías", icon: IconLibrary.IconTransportCategory },
  { key: "health-category", label: "Salud", family: "Categorías", icon: IconLibrary.IconHealthCategory },
  { key: "leisure-category", label: "Tiempo libre", family: "Categorías", icon: IconLibrary.IconLeisureCategory },
  { key: "education-category", label: "Educación", family: "Categorías", icon: IconLibrary.IconEducationCategory },
  { key: "other-category", label: "Otros", family: "Categorías", icon: IconLibrary.IconOtherCategory },
  { key: "custom-category", label: "Personalizada", family: "Categorías", icon: IconLibrary.IconCustomCategory }
] as const;
