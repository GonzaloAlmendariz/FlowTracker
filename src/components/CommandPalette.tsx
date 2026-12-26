/* El buscador de la app (⌘K, la lupa del teléfono y «Buscar» del riel).
 *
 * Encuentra en un solo sitio tus movimientos, tus cuentas, tarjetas, fijos y
 * ahorros, las secciones —también las de Ajustes— y las acciones. Antes «contraseña» no
 * encontraba nada y un movimiento obligaba a ir a otra pantalla y volver a
 * escribirlo. El filtro es propio y no el de `cmdk`: busca palabra por palabra
 * y sin tildes, igual que Movimientos. */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { parseQuickLine, type QuickLineContext } from "../lib/quickLine";
import { useAtras } from "../lib/atras";
import { useSalida } from "../lib/salida";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dayMonthLabel } from "../data/format";
import type { MovementDraft } from "./TransactionDialog";
import type { Destino, RouteId } from "../navigation";
import type { DisplayCategory, DisplayTx } from "../state/display";
import { movementMatcher, normalizeSearch } from "../state/movementSearch";
import type { ConNombre } from "../state/conNombre";
import { parecido } from "../lib/parecido";
import {
  IconOverview, IconBalance, IconDebt, IconPlan, IconTransactions, IconInflow, IconOutflow,
  IconReports, IconSettings, IconSearch, IconKit, IconHousingCategory, IconExport, IconBack, IconFilter, IconTransfer,
  IconRefund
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
  plan: "presupuesto categorias fijos recurrentes metas ahorro limite gasto",
  tarjetas: "credito tarjetas cuotas prestamos banco",
  cuentas: "saldo banco patrimonio yape plin efectivo",
  hogar: "casa compartido pareja reparto aporte",
  analisis: "reportes tendencias graficos indicadores",
  categorias: "grupos subcategorias ordenar etiquetas reglas limites emoji",
  settings: "preferencias configuracion opciones",
  "plan/proximos": "calendario pagos vencimientos fechas",
  "plan/fijos": "pagos gastos recurrentes alquiler suscripciones sueldo mensual",
  "plan/metas": "metas meta ahorros objetivo fondo apartado",
  "cuentas/medios": "yape plin llave billetera",
  "settings/cuenta": "contrasena clave correo cerrar sesion salir sincronizar aparatos dispositivos face id huella cerrojo bloqueo borrar cuenta",
  "settings/perfiles": "foto nombre casa invitar invitacion pareja compartir renombrar",
  "settings/iphone": "atajos shortcuts apple pay wallet yape automatico",
  "settings/moneda": "tipo de cambio dolares soles tasa inicio dia mes empezar de cero",
  "settings/avisos": "notificaciones recordatorios alertas vencimientos",
  "settings/apariencia": "tema oscuro claro modo noche transparencia",
  "settings/datos-respaldo": "copia respaldar backup exportar restaurar archivo fotos vouchers dia anterior csv excel telefono qr"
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
const CON_NOMBRE_A_LA_VISTA = 3;
const ICONO_CON_NOMBRE: Record<ConNombre["kind"], typeof IconOverview> = { cuenta: IconBalance, tarjeta: IconDebt, fijo: IconPlan, ahorro: IconPlan };
const NADA: readonly ConNombre[] = [];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (route: CommandRoute, tab?: string) => void;
  onAdd: (type: "income" | "expense" | "refund") => void;
  onSearch: () => void;
  onExport?: () => void;
  onOpenKit: () => void;
  /** Los lugares que el perfil tiene (U8.4). */
  destinations: readonly Destino[];
  /** Los movimientos del libro abierto, para encontrarlos sin salir de aquí. */
  transactions?: readonly DisplayTx[];
  categories?: readonly DisplayCategory[];
  onOpenMovement?: (transaction: DisplayTx) => void;
  /** Cuentas, tarjetas, fijos y ahorros del libro abierto (INT-09). Se leen
   *  sólo al buscar: recorren todos los movimientos. */
  conNombre?: () => readonly ConNombre[];
  /** «En tu perfil» o «En La casa». */
  tituloConNombre?: string;
  onOpenConNombre?: (item: ConNombre) => void;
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

export function CommandPalette({ open, onOpenChange, onNavigate, onAdd, onSearch, onExport, onOpenKit, onUndo, destinations, transactions = [], categories = [], onOpenMovement, conNombre, tituloConNombre = "En tu perfil", onOpenConNombre, onSeeMovements, quickContext, onDraft, repeatLast, onPayCards, onShortcuts }: Props) {
  const [search, setSearch] = useState("");
  /* La búsqueda se limpia al ABRIR, no al cerrar: al cerrar la paleta baja y
     se apaga (`data-state="closed"`, 16-microinteracciones), y si se vaciaba
     en ese momento la lista crecía con todas las opciones mientras se iba. */
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setSearch("");
  }
  useAtras(open, () => onOpenChange(false));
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
    /* Primero lo que se llama así; después, lo que sólo comparte la cuenta o la
       tarjeta: «sueldo» mostraba antes los menús pagados con la Cuenta sueldo. */
    const buscado = normalizeSearch(query);
    const seLlama = new Map(transactions.map((tx) => [tx.id, normalizeSearch(tx.description).includes(buscado)]));
    return transactions.filter(movementMatcher(query, categories))
      .sort((a, b) => Number(seLlama.get(b.id)) - Number(seLlama.get(a.id)) || b.date.localeCompare(a.date));
  }, [query, transactions, categories, onOpenMovement]);
  const emojiOf = (tx: DisplayTx) => categories.find((category) => category.id === tx.categoryId)?.emoji;

  /* Sin escribir nada, sólo las rutas: las pestañas llenarían la lista. */
  const claves = (place: Destino) => KEYWORDS[place.tab ? `${place.route}/${place.tab}` : place.route] ?? "";
  const exactos = destinations
    .map((place) => ({ place, score: query ? coincide(query, place.label, claves(place)) : place.tab ? 0 : 1 }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
  const parecidos = (conErrores: boolean) => destinations
    .map((place) => ({ place, puntos: parecido(query, place.label, claves(place), conErrores) }))
    .filter(({ puntos }) => puntos > 0).sort((a, b) => b.puntos - a.puntos).slice(0, 3)
    .map(({ place }) => ({ place, score: 1 as const }));
  const sinEnlaces = query && !exactos.length ? parecidos(false) : [];
  /* Un monto escrito es un registro, no el nombre de una cuenta. */
  const buscaNombre = query.length >= 2 && !quick && Boolean(onOpenConNombre);
  const nombrados = useMemo(() => (buscaNombre && conNombre ? conNombre() : NADA), [buscaNombre, conNombre]);
  const conEseNombre = (conErrores: boolean) => nombrados
    /* Una cuenta que se llama igual que su sección saldría dos veces. */
    .filter((item) => !destinations.some((place) => place.label === item.nombre))
    .map((item) => ({ item, puntos: parecido(query, item.nombre, item.claves, conErrores) }))
    .filter(({ puntos }) => puntos > 0).sort((a, b) => b.puntos - a.puntos).slice(0, CON_NOMBRE_A_LA_VISTA)
    .map(({ item }) => item);
  const justos = conEseNombre(false);
  /* Con una letra equivocada sólo se busca si no apareció nada: «trajeta». */
  const conErrores = query.length > 0 && !quick && !exactos.length && !sinEnlaces.length && !justos.length && !found.length;
  const hallados = conErrores ? conEseNombre(true) : justos;
  const places = exactos.length ? exactos : conErrores ? parecidos(true) : sinEnlaces;
  const actions: { key: string; label: string; keywords: string; icon: typeof IconOverview; run: () => void }[] = [
    { key: "gasto", label: "Añadir gasto", keywords: "nuevo registrar compra", icon: IconOutflow, run: () => onAdd("expense") },
    { key: "ingreso", label: "Añadir ingreso", keywords: "nuevo registrar sueldo", icon: IconInflow, run: () => onAdd("income") },
    { key: "reembolso", label: "Añadir reembolso", keywords: "nuevo registrar devolucion", icon: IconRefund, run: () => onAdd("refund") },
    ...(repeatLast && onDraft ? [{ key: "repetir", label: `Repetir el último: ${repeatLast.label}`, keywords: "gasto otra vez", icon: IconOutflow, run: () => onDraft(repeatLast.draft) }] : []),
    ...(onPayCards ? [{ key: "pagar", label: "Pagar una tarjeta", keywords: "visa amex deuda estado de cuenta", icon: IconDebt, run: onPayCards }] : []),
    { key: "buscar", label: "Buscar movimientos", keywords: "gasto ingreso compra filtrar", icon: IconSearch, run: onSearch },
    ...(onUndo ? [{ key: "deshacer", label: "Deshacer el último cambio", keywords: "revertir volver atras", icon: IconBack, run: onUndo }] : []),
    ...(onExport ? [{ key: "exportar", label: "Exportar CSV del ciclo", keywords: "descargar reporte excel", icon: IconExport, run: onExport }] : []),
    ...(onShortcuts ? [{ key: "teclas", label: "Atajos de teclado", keywords: "ayuda teclas", icon: IconKit, run: onShortcuts }] : []),
    { key: "kit", label: "Abrir kit visual", keywords: "biblioteca componentes diseno", icon: IconKit, run: onOpenKit }
  ].filter((action) => coincide(query, action.label, action.keywords) > 0);

  const conNombreGroup = hallados.length > 0 && onOpenConNombre && (
    <Command.Group key="con-nombre" heading={tituloConNombre} className="cmdk-group">
      {hallados.map((item) => {
        const Icon = ICONO_CON_NOMBRE[item.kind];
        return (
          <Command.Item key={item.id} value={`nombre ${item.id}`} className="cmdk-item cmdk-nombre" onSelect={() => run(() => onOpenConNombre(item))}>
            <Icon size={16} aria-hidden="true" /><span>{item.nombre}</span><small>{item.detalle}</small>{item.monto && <b>{item.monto}</b>}
          </Command.Item>
        );
      })}
    </Command.Group>
  );
  const placesGroup = places.length > 0 && (
    <Command.Group key="ir" heading={conErrores ? "Coincidencias parecidas" : "Ir a"} className="cmdk-group">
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
          <Emoji>{tx.type === "transfer" ? <IconTransfer aria-hidden="true" /> : <Glifo emoji={emojiOf(tx)} fallback="•" />}</Emoji><span>{tx.description}</span><small>{dayMonthLabel(tx.date)}</small>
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
  /* Si ningún movimiento se llama así y sólo comparten la cuenta, van al final:
     «común» es la Cuenta común, no todo lo que se pagó con ella. */
  const movimientosAlFinal = found.length > 0 && !normalizeSearch(found[0]!.description).includes(normalizeSearch(query));
  /* Enter abre lo primero de la lista, y la lista cambia de orden al escribir:
     la marca va siempre al primero, no al que estaba primero antes. */
  const primero = quick ? "registrar"
    : !seccionPrimero && hallados.length ? `nombre ${hallados[0]!.id}`
    : !seccionPrimero && found.length && !(movimientosAlFinal && places.length) ? `mov ${found[0].id}`
    : places.length ? `ir ${places[0].place.route}/${places[0].place.tab ?? ""}`
    : actions.length ? `accion ${actions[0].key}` : "";
  const [marcado, setMarcado] = useState({ search: "", value: "" });
  const value = marcado.search === search && marcado.value ? marcado.value : primero;
  return (
    <Ventana open={open} onOpenChange={onOpenChange}>
    <Command value={value} onValueChange={(next) => setMarcado({ search, value: next })} label="Buscar" shouldFilter={false} loop>
      <div className="cmdk-inputwrap">
        <IconSearch size={17} aria-hidden="true" />
        <Command.Input className="cmdk-input" placeholder="Buscar en toda la app" autoFocus value={search} onValueChange={setSearch} />
        <button type="button" className="cmdk-cerrar" onClick={() => onOpenChange(false)}>Cerrar</button>
      </div>
      <Command.List key={query} className="cmdk-list">
        {!quick && <Command.Empty className="cmdk-empty">Sin coincidencias. Prueba con otro nombre, monto o sección.</Command.Empty>}
        {quick && onDraft && (
          <Command.Group heading={quick.type === "income" ? "Registrar ingreso" : "Registrar gasto"} className="cmdk-group">
            <Command.Item value="registrar" className="cmdk-item cmdk-quick" onSelect={() => run(() => onDraft({ ...quick, description: quick.description || undefined }))}>
              {quick.type === "income" ? <IconInflow size={16} aria-hidden="true" /> : <IconOutflow size={16} aria-hidden="true" />}<span>{quick.description || (quick.type === "income" ? "Ingreso" : "Gasto")}</span>
              {quickDetail && <small>{quickDetail}</small>}<b>{formatMoney(parseMoneyToMinor(quick.amount, "PEN") ?? 0, quick.cardCurrency ?? "PEN")}</b>
            </Command.Item>
          </Command.Group>
        )}
        {seccionPrimero ? [placesGroup, conNombreGroup, movementsGroup]
          : movimientosAlFinal ? [conNombreGroup, placesGroup, movementsGroup] : [conNombreGroup, movementsGroup, placesGroup]}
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
    </Command>
    </Ventana>
  );
}

/* La ventana de `cmdk` apaga los toques, el desplazamiento y la lectura de todo lo de
   atrás cambiando `body`, y con eso el navegador vuelve a calcular el estilo de la página
   entera al abrir y al cerrar. Aquí el velo cubre la pantalla y detiene los toques y la
   rueda; el foco se queda adentro y `aria-modal` aparta lo demás del lector de pantalla. */
function Ventana({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  const { shown, leaving } = useSalida(open, 150);
  const velo = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const quieta = (event: Event) => {
      /* Con dos dedos se amplía la pantalla, no se desplaza. */
      if ("touches" in event && (event as TouchEvent).touches.length > 1) return;
      const lista = event.target instanceof Element ? event.target.closest(".cmdk-list") : null;
      if (!lista || lista.scrollHeight <= lista.clientHeight) event.preventDefault();
    };
    const capas = [velo.current, panel.current];
    for (const capa of capas) for (const tipo of ["wheel", "touchmove"]) capa?.addEventListener(tipo, quieta, { passive: false });
    return () => { for (const capa of capas) for (const tipo of ["wheel", "touchmove"]) capa?.removeEventListener(tipo, quieta); };
  }, [open]);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <Dialog.Portal forceMount>
        {shown && <div ref={velo} className="cmdk-overlay" data-state={leaving ? "closed" : "open"} aria-hidden="true" />}
      </Dialog.Portal>
      <Dialog.Portal>
        <Dialog.Content ref={panel} className="cmdk-content" aria-label="Buscar" aria-modal="true" aria-describedby={undefined}
          onKeyDown={(event) => { if (event.key === "PageDown" || event.key === "PageUp") event.preventDefault(); }}
          onFocusOutside={(event) => event.preventDefault()}>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const Emoji = ({ children }: { children: ReactNode }) => <i className="cmdk-emoji" aria-hidden="true">{children ?? "•"}</i>;
