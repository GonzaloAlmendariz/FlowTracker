/* El buscador de la app (⌘K, la lupa del teléfono y «Buscar» del riel).
 *
 * Encuentra tres cosas en un solo sitio (2026-12-22): tus movimientos, las
 * secciones —también las de Ajustes— y las acciones. Antes «contraseña» no
 * encontraba nada y un movimiento obligaba a ir a otra pantalla y volver a
 * escribirlo. El filtro es propio y no el de `cmdk`: busca palabra por palabra
 * y sin tildes, igual que Movimientos. */

import { useMemo, useState, type ReactNode } from "react";
import { Command } from "cmdk";
import { parseQuickLine, type QuickLineContext } from "../lib/quickLine";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dayMonthLabel } from "../data/format";
import type { MovementDraft } from "./TransactionDialog";
import type { Destino, RouteId } from "../navigation";
import type { DisplayCategory, DisplayTx } from "../state/display";
import { movementMatcher, normalizeSearch } from "../state/movementSearch";
import {
  IconOverview, IconBalance, IconDebt, IconPlan, IconTransactions, IconInflow, IconOutflow,
  IconReports, IconSettings, IconSearch, IconKit, IconHousingCategory, IconExport, IconBack, IconFilter
} from "../visual-kit/icons";
import { Glifo } from "./Glifo";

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

/** Cómo le dice cada quien a cada lugar. Con pestaña, `ruta/pestaña`. */
const KEYWORDS: Record<string, string> = {
  overview: "resumen home dashboard pagos calendario ciclo",
  movimientos: "gastos ingresos compras sueldo registro lista",
  plan: "presupuesto categorias fijos recurrentes metas ahorro",
  tarjetas: "credito tarjetas cuotas prestamos banco",
  cuentas: "saldo banco patrimonio yape plin efectivo",
  hogar: "casa compartido pareja reparto aporte",
  analisis: "reportes tendencias graficos indicadores",
  categorias: "grupos subcategorias ordenar etiquetas reglas limites emoji",
  settings: "preferencias configuracion opciones",
  "plan/proximos": "calendario pagos vencimientos fechas",
  "plan/fijos": "recurrentes alquiler suscripciones sueldo mensual",
  "plan/metas": "metas meta ahorros objetivo fondo apartado",
  "cuentas/medios": "yape plin llave billetera",
  "settings/cuenta": "contrasena clave correo cerrar sesion salir sincronizar aparatos dispositivos face id huella cerrojo bloqueo borrar cuenta",
  "settings/perfiles": "foto nombre casa invitar invitacion pareja compartir renombrar",
  "settings/iphone": "atajos shortcuts apple pay wallet yape automatico",
  "settings/moneda": "tipo de cambio dolares soles tasa inicio dia mes empezar de cero",
  "settings/avisos": "notificaciones recordatorios alertas vencimientos",
  "settings/apariencia": "tema oscuro claro modo noche transparencia",
  "settings/datos-respaldo": "copia exportar restaurar archivo fotos vouchers dia anterior csv excel telefono qr"
};

/** Cada palabra escrita empieza alguna palabra del nombre o de sus sinónimos.
 *  0: no coincide. 2: el nombre empieza así. 1: coincide por otro lado. */
export const coincide = (query: string, label: string, keywords = ""): 0 | 1 | 2 => {
  const buscado = normalizeSearch(query);
  if (!buscado) return 1;
  const nombre = normalizeSearch(label);
  const palabras = `${nombre} ${normalizeSearch(keywords)}`.split(/[^\p{L}\p{N}]+/u);
  if (!buscado.split(/\s+/).every((parte) => palabras.some((palabra) => palabra.startsWith(parte)))) return 0;
  return nombre.startsWith(buscado) ? 2 : 1;
};

const MOVIMIENTOS_A_LA_VISTA = 5;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (route: CommandRoute, tab?: string) => void;
  onAdd: (type: "income" | "expense") => void;
  onSearch: () => void;
  onExport?: () => void;
  onOpenKit: () => void;
  /** Los lugares que el perfil tiene (U8.4). */
  destinations: readonly Destino[];
  /** Los movimientos del libro abierto, para encontrarlos sin salir de aquí. */
  transactions?: readonly DisplayTx[];
  categories?: readonly DisplayCategory[];
  onOpenMovement?: (transaction: DisplayTx) => void;
  /** Todos los que coinciden, en Movimientos. */
  onSeeMovements?: (query: string) => void;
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

export function CommandPalette({ open, onOpenChange, onNavigate, onAdd, onSearch, onExport, onOpenKit, onUndo, destinations, transactions = [], categories = [], onOpenMovement, onSeeMovements, quickContext, onDraft, repeatLast, onPayCards, onShortcuts }: Props) {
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
  const quickDetail = quick ? [
    quick.date ? dayMonthLabel(quick.date) : "",
    quickContext?.categories.find((c) => c.id === quick.categoryId)?.name,
    quickContext?.instruments.find((i) => i.value === quick.instrumentId)?.label
      ?? quickContext?.cards.find((c) => c.id === quick.cardId)?.name
      ?? quickContext?.accounts.find((a) => a.id === quick.accountId)?.name
  ].filter(Boolean).join(", ") : "";
  const query = search.trim();
  const found = useMemo(() => {
    if (query.length < 2 || !onOpenMovement) return [];
    return transactions.filter(movementMatcher(query, categories)).sort((a, b) => b.date.localeCompare(a.date));
  }, [query, transactions, categories, onOpenMovement]);
  const emojiOf = (tx: DisplayTx) => categories.find((category) => category.id === tx.categoryId)?.emoji;

  /* Sin escribir nada, sólo las rutas: las pestañas llenarían la lista. */
  const places = destinations
    .map((place) => ({ place, score: query ? coincide(query, place.label, KEYWORDS[place.tab ? `${place.route}/${place.tab}` : place.route]) : place.tab ? 0 : 1 }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
  const actions: { key: string; label: string; keywords: string; icon: typeof IconOverview; run: () => void }[] = [
    { key: "gasto", label: "Añadir gasto", keywords: "nuevo registrar compra", icon: IconOutflow, run: () => onAdd("expense") },
    { key: "ingreso", label: "Añadir ingreso", keywords: "nuevo registrar sueldo", icon: IconInflow, run: () => onAdd("income") },
    ...(repeatLast && onDraft ? [{ key: "repetir", label: `Repetir el último: ${repeatLast.label}`, keywords: "gasto otra vez", icon: IconOutflow, run: () => onDraft(repeatLast.draft) }] : []),
    ...(onPayCards ? [{ key: "pagar", label: "Pagar una tarjeta", keywords: "visa amex deuda estado de cuenta", icon: IconDebt, run: onPayCards }] : []),
    { key: "buscar", label: "Buscar movimientos", keywords: "gasto ingreso compra filtrar", icon: IconSearch, run: onSearch },
    ...(onUndo ? [{ key: "deshacer", label: "Deshacer el último cambio", keywords: "revertir volver atras", icon: IconBack, run: onUndo }] : []),
    ...(onExport ? [{ key: "exportar", label: "Exportar CSV del ciclo", keywords: "descargar reporte excel", icon: IconExport, run: onExport }] : []),
    ...(onShortcuts ? [{ key: "teclas", label: "Atajos de teclado", keywords: "ayuda teclas", icon: IconKit, run: onShortcuts }] : []),
    { key: "kit", label: "Abrir Kit Visual", keywords: "biblioteca componentes diseno", icon: IconKit, run: onOpenKit }
  ].filter((action) => coincide(query, action.label, action.keywords) > 0);

  const placesGroup = places.length > 0 && (
    <Command.Group key="ir" heading="Ir a" className="cmdk-group">
      {places.map(({ place }) => {
        const Icon = ROUTE_ICONS[place.route];
        const key = `${place.route}/${place.tab ?? ""}`;
        return (
          <Command.Item key={key} value={`ir ${key}`} className="cmdk-item" onSelect={() => run(() => onNavigate(place.route, place.tab))}>
            <Icon size={16} aria-hidden="true" /><span>{place.label}</span>{place.within && <small>{place.within}</small>}
          </Command.Item>
        );
      })}
    </Command.Group>
  );
  const movementsGroup = found.length > 0 && (
    <Command.Group key="mov" heading="Movimientos" className="cmdk-group">
      {found.slice(0, MOVIMIENTOS_A_LA_VISTA).map((tx) => (
        <Command.Item key={tx.id} value={`mov ${tx.id}`} className="cmdk-item cmdk-mov" onSelect={() => run(() => onOpenMovement!(tx))}>
          <Emoji><Glifo emoji={emojiOf(tx)} fallback="•" /></Emoji><span>{tx.description}</span><small>{dayMonthLabel(tx.date)}</small>
          <b>{tx.type === "income" ? "+" : ""}{formatMoney(Math.round(tx.amount * 100), tx.currency)}</b>
        </Command.Item>
      ))}
      {found.length > MOVIMIENTOS_A_LA_VISTA && onSeeMovements && (
        <Command.Item value="mov todos" className="cmdk-item" onSelect={() => run(() => onSeeMovements(query))}>
          <IconTransactions size={16} aria-hidden="true" /><span>Ver los {found.length} movimientos</span>
        </Command.Item>
      )}
    </Command.Group>
  );
  /* Primero lo que se llama justo así; si no, el movimiento que se busca. */
  const seccionPrimero = places.some(({ score }) => score === 2);
  /* Enter abre lo primero de la lista, y la lista cambia de orden al escribir:
     la marca va siempre al primero, no al que estaba primero antes. */
  const primero = quick ? "registrar"
    : !seccionPrimero && found.length ? `mov ${found[0].id}`
    : places.length ? `ir ${places[0].place.route}/${places[0].place.tab ?? ""}`
    : actions.length ? `accion ${actions[0].key}` : "";
  const [marcado, setMarcado] = useState({ search: "", value: "" });
  const value = marcado.search === search && marcado.value ? marcado.value : primero;
  return (
    <Command.Dialog
      value={value}
      onValueChange={(next) => setMarcado({ search, value: next })}
      open={open}
      onOpenChange={onOpenChange}
      label="Buscar"
      overlayClassName="cmdk-overlay"
      contentClassName="cmdk-content"
      shouldFilter={false}
      loop
    >
      <div className="cmdk-inputwrap">
        <IconSearch size={17} aria-hidden="true" />
        <Command.Input className="cmdk-input" placeholder="Buscar en toda la app" autoFocus value={search} onValueChange={setSearch} />
        <button type="button" className="cmdk-cerrar" onClick={() => onOpenChange(false)}>Cerrar</button>
      </div>
      <Command.List key={query} className="cmdk-list">
        {!quick && <Command.Empty className="cmdk-empty">Sin coincidencias.</Command.Empty>}
        {quick && onDraft && (
          <Command.Group heading={quick.type === "income" ? "Registrar ingreso" : "Registrar gasto"} className="cmdk-group">
            <Command.Item value="registrar" className="cmdk-item cmdk-quick" onSelect={() => run(() => onDraft({ ...quick, description: quick.description || undefined }))}>
              {quick.type === "income" ? <IconInflow size={16} aria-hidden="true" /> : <IconOutflow size={16} aria-hidden="true" />}<span>{quick.description || (quick.type === "income" ? "Ingreso" : "Gasto")}</span>
              {quickDetail && <small>{quickDetail}</small>}<b>{formatMoney(parseMoneyToMinor(quick.amount, "PEN") ?? 0, quick.cardCurrency ?? "PEN")}</b>
            </Command.Item>
          </Command.Group>
        )}
        {seccionPrimero ? [placesGroup, movementsGroup] : [movementsGroup, placesGroup]}
        {actions.length > 0 && (
          <Command.Group heading="Acciones" className="cmdk-group">
            {actions.map(({ key, label, icon: Icon, run: act }) => (
              <Command.Item key={key} value={`accion ${key}`} className="cmdk-item" onSelect={() => run(act)}>
                <Icon size={16} aria-hidden="true" /><span>{label}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
      </Command.List>
      <footer className="cmdk-foot">
        {onDraft && <span>Registro rápido: <b>taxi 12.50 yape</b></span>}
        <span className="cmdk-teclas" aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> navegar <kbd>↵</kbd> abrir <kbd>esc</kbd> cerrar</span>
      </footer>
    </Command.Dialog>
  );
}

const Emoji = ({ children }: { children: ReactNode }) => <i className="cmdk-emoji" aria-hidden="true">{children ?? "•"}</i>;
