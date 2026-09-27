// ⌘K command palette — the global doorway to product routes, actions and the governed Visual Kit.

import { Command } from "cmdk";
import { NAVIGATION, type RouteId } from "../navigation";
import {
  IconOverview, IconBalance, IconDebt, IconPlan, IconTransactions, IconInflow, IconOutflow,
  IconReports, IconSettings, IconSearch, IconKit, IconHousingCategory, IconExport, IconBack, IconFilter
} from "../visual-kit/icons";

export type CommandRoute = RouteId;

const ROUTE_ICONS: Record<RouteId, typeof IconOverview> = {
  overview: IconOverview,
  movimientos: IconTransactions,
  plan: IconPlan,
  tarjetas: IconDebt,
  cuentas: IconBalance,
  hogar: IconHousingCategory,
  analisis: IconReports,
  categorias: IconFilter,
  settings: IconSettings
};

const ROUTE_KEYWORDS: Record<RouteId, string> = {
  overview: "inicio resumen home dashboard categorias pagos deuda calendario ciclo",
  movimientos: "movimientos gastos ingresos compras sueldo expense income registro",
  plan: "plan presupuesto categorias fijos gastos fijos recurrentes metas ahorro ahorros goal budget",
  tarjetas: "deudas credito crédito tarjetas cuotas prestamos préstamos credit card",
  cuentas: "cuentas medios saldo banco accounts patrimonio yape plin",
  hogar: "hogar casa household compartido pareja reparto aporte quien pago",
  analisis: "reportes tendencias analytics lectura indicadores presupuesto patrones plan",
  categorias: "categorias grupos ordenar etiquetas reglas",
  settings: "preferencias settings perfil respaldo datos apariencia"
};

const ROUTES = NAVIGATION.map((route) => ({
  id: route.id,
  label: route.label,
  icon: ROUTE_ICONS[route.id],
  keywords: ROUTE_KEYWORDS[route.id]
}));

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (route: CommandRoute) => void;
  onAdd: (type: "income" | "expense") => void;
  onSearch: () => void;
  onExport?: () => void;
  onOpenKit: () => void;
  /** Las rutas que el perfil tiene (U8.4); sin esto, todas. */
  routes?: readonly RouteId[];
  /** Presente sólo cuando hay algo que deshacer. */
  onUndo?: () => void;
}

export function CommandPalette({ open, onOpenChange, onNavigate, onAdd, onSearch, onExport, onOpenKit, onUndo, routes }: Props) {
  const run = (fn: () => void) => { onOpenChange(false); fn(); };
  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Paleta de comandos"
      overlayClassName="cmdk-overlay"
      contentClassName="cmdk-content"
      loop
    >
      <div className="cmdk-inputwrap">
        <IconSearch size={17} aria-hidden="true" />
        <Command.Input className="cmdk-input" placeholder="Salta a una sección o ejecuta una acción…" autoFocus />
      </div>
      <Command.List className="cmdk-list">
        <Command.Empty className="cmdk-empty">Sin coincidencias.</Command.Empty>
        <Command.Group heading="Ir a" className="cmdk-group">
          {ROUTES.filter((r) => !routes || routes.includes(r.id)).map((r) => {
            const Icon = r.icon;
            return (
              <Command.Item key={r.id} value={`${r.label} ${r.keywords}`} className="cmdk-item" onSelect={() => run(() => onNavigate(r.id))}>
                <Icon size={16} aria-hidden="true" /><span>{r.label}</span>
              </Command.Item>
            );
          })}
        </Command.Group>
        <Command.Group heading="Acciones" className="cmdk-group">
          <Command.Item value="Añadir ingreso nuevo" className="cmdk-item" onSelect={() => run(() => onAdd("income"))}>
            <IconInflow size={16} aria-hidden="true" /><span>Añadir ingreso</span>
          </Command.Item>
          <Command.Item value="Añadir gasto nuevo" className="cmdk-item" onSelect={() => run(() => onAdd("expense"))}>
            <IconOutflow size={16} aria-hidden="true" /><span>Añadir gasto</span>
          </Command.Item>
          <Command.Item value="Buscar movimiento gasto ingreso compra" className="cmdk-item" onSelect={() => run(onSearch)}>
            <IconSearch size={16} aria-hidden="true" /><span>Buscar movimientos</span>
          </Command.Item>
          {onUndo && <Command.Item value="Deshacer el último cambio revertir volver atrás" className="cmdk-item" onSelect={() => run(onUndo)}>
            <IconBack size={16} aria-hidden="true" /><span>Deshacer el último cambio</span>
          </Command.Item>}
          {onExport && <Command.Item value="Exportar CSV del ciclo descargar reporte" className="cmdk-item" onSelect={() => run(onExport)}>
            <IconExport size={16} aria-hidden="true" /><span>Exportar CSV del ciclo</span>
          </Command.Item>}
          <Command.Item value="Abrir Kit Visual biblioteca componentes diseño revisar" className="cmdk-item" onSelect={() => run(onOpenKit)}>
            <IconKit size={16} aria-hidden="true" /><span>Abrir Kit Visual</span>
          </Command.Item>
        </Command.Group>
      </Command.List>
      <footer className="cmdk-foot" aria-hidden="true">
        <span><kbd>↑</kbd><kbd>↓</kbd> navegar</span>
        <span><kbd>↵</kbd> abrir</span>
        <span><kbd>esc</kbd> cerrar</span>
      </footer>
    </Command.Dialog>
  );
}
