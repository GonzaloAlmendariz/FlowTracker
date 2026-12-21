// ⌘K command palette — the global doorway to product routes, actions and the governed Visual Kit.

import { useState } from "react";
import { Command } from "cmdk";
import { parseQuickLine, type QuickLineContext } from "../lib/quickLine";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dayMonthLabel } from "../data/format";
import type { MovementDraft } from "./TransactionDialog";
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
  /** La línea rápida: con qué se reconocen cuentas, tarjetas, medios y categorías. */
  quickContext?: QuickLineContext;
  onDraft?: (draft: MovementDraft) => void;
  /** «Repetir el último»: el último gasto, listo para registrar otra vez hoy. */
  repeatLast?: { label: string; draft: MovementDraft };
  /** Ir a pagar una tarjeta (Tarjetas › Tarjetas). */
  onPayCards?: () => void;
  onShortcuts?: () => void;
}

export function CommandPalette({ open, onOpenChange, onNavigate, onAdd, onSearch, onExport, onOpenKit, onUndo, routes, quickContext, onDraft, repeatLast, onPayCards, onShortcuts }: Props) {
  const [search, setSearch] = useState("");
  /* La búsqueda se limpia al ABRIR, no al cerrar: al cerrar la paleta baja y
     se apaga (`data-state="closed"`, 16-microinteracciones), y si se vaciaba
     en ese momento la lista crecía con todas las opciones mientras se iba. */
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setSearch("");
  }
  const run = (fn: () => void) => { onOpenChange(false); fn(); };
  /* «taxi 12.50 yape»: si lo escrito trae un monto, la primera opción es
     registrarlo tal cual, con lo reconocido ya puesto. */
  const quick = quickContext && onDraft ? parseQuickLine(search, quickContext) : null;
  const quickLabel = quick ? [
    quick.type === "income" ? "Registrar ingreso" : "Registrar gasto",
    quick.description ? `«${quick.description}»` : "",
    quick.date ? dayMonthLabel(quick.date) : "",
    formatMoney(parseMoneyToMinor(quick.amount, "PEN") ?? 0, quick.cardCurrency ?? "PEN"),
    quickContext?.categories.find((c) => c.id === quick.categoryId)?.name,
    quickContext?.instruments.find((i) => i.value === quick.instrumentId)?.label
      ?? quickContext?.cards.find((c) => c.id === quick.cardId)?.name
      ?? quickContext?.accounts.find((a) => a.id === quick.accountId)?.name
  ].filter(Boolean).join(" · ") : "";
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
        <Command.Input className="cmdk-input" placeholder="Busca una sección, una acción o escribe «taxi 12.50 yape»…" autoFocus value={search} onValueChange={setSearch} />
      </div>
      <Command.List className="cmdk-list">
        {!quick && <Command.Empty className="cmdk-empty">Sin coincidencias.</Command.Empty>}
        {quick && onDraft && (
          <Command.Group heading="Registrar" className="cmdk-group" forceMount>
            <Command.Item forceMount value={`registrar ${search}`} className="cmdk-item cmdk-quick" onSelect={() => run(() => onDraft({ ...quick, description: quick.description || undefined }))}>
              {quick.type === "income" ? <IconInflow size={16} aria-hidden="true" /> : <IconOutflow size={16} aria-hidden="true" />}<span>{quickLabel}</span>
            </Command.Item>
          </Command.Group>
        )}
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
          {repeatLast && onDraft && <Command.Item value={`Repetir el último gasto otra vez ${repeatLast.label}`} className="cmdk-item" onSelect={() => run(() => onDraft(repeatLast.draft))}>
            <IconOutflow size={16} aria-hidden="true" /><span>Repetir el último: {repeatLast.label}</span>
          </Command.Item>}
          {onPayCards && <Command.Item value="Pagar tarjeta visa amex deuda estado de cuenta" className="cmdk-item" onSelect={() => run(onPayCards)}>
            <IconDebt size={16} aria-hidden="true" /><span>Pagar una tarjeta</span>
          </Command.Item>}
          {onShortcuts && <Command.Item value="Atajos de teclado ayuda teclas" className="cmdk-item" onSelect={() => run(onShortcuts)}>
            <IconKit size={16} aria-hidden="true" /><span>Atajos de teclado</span>
          </Command.Item>}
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
