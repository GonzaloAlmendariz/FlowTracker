import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconAdd,
  IconBalance,
  IconClose,
  IconConfirmed,
  IconContinue,
  IconCustomCategory,
  IconDelete,
  IconDisclosure,
  IconEdit,
  IconExport,
  IconFilter,
  IconInflow,
  IconOffline,
  IconOutflow,
  IconOverview,
  IconPeriod,
  IconPlan,
  IconReports,
  IconRestore,
  IconSearch,
  IconSettings,
  IconTransactions,
  IconTune,
  IconWallet
} from "./lib/icons";
import { CatchMark, FlowSculpture } from "./components/Brand";
import { DonutChart, TrendChart } from "./components/Charts";
import { TransactionDialog } from "./components/TransactionDialog";
import { currency, dateLabel, defaultCategories, seedTransactions } from "./data";
import type { Category, MovementType, NewMovement, RouteId, Transaction } from "./types";

const navItems: Array<{ id: RouteId; label: string; icon: typeof IconOverview }> = [
  { id: "overview", label: "Resumen", icon: IconOverview },
  { id: "transactions", label: "Movimientos", icon: IconTransactions },
  { id: "plan", label: "Plan", icon: IconPlan },
  { id: "reports", label: "Reportes", icon: IconReports },
  { id: "settings", label: "Ajustes", icon: IconSettings }
];

const routeTitles: Record<RouteId, { eyebrow: string; title: string; subtitle: string }> = {
  overview: { eyebrow: "JULIO / 2026", title: "La forma del mes", subtitle: "Tu dinero está encontrando espacio." },
  transactions: { eyebrow: "REGISTRO", title: "Movimientos", subtitle: "Cada entrada y salida, en su lugar." },
  plan: { eyebrow: "PLAN MENSUAL", title: "Ritmo y límites", subtitle: "Lo fijo sostiene. Lo flexible respira." },
  reports: { eyebrow: "LECTURA", title: "Reportes", subtitle: "Mira la dirección, no sólo el total." },
  settings: { eyebrow: "PREFERENCIAS", title: "Ajustes", subtitle: "Tu manera de mirar el flujo." }
};

const identityVersion = "1.1.0";
const identityManifestHash = "sha256:7dc104fa814e7f4221fa3b21ea3804e21a384a7cf4e8b762c16c8ab2ce3ac9cf";

interface RestorePayload {
  transactions: Transaction[];
  categories: Category[];
  motion: boolean;
  compact: boolean;
  exportedAt: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

async function readBackupFile(file: File): Promise<RestorePayload> {
  if (file.size > 1_000_000) throw new Error("El respaldo supera el límite local de 1 MB.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("El archivo no contiene JSON válido.");
  }
  if (!isRecord(parsed) || parsed.schema !== "flow-catcher.local-backup" || parsed.schemaVersion !== 1 || !isRecord(parsed.data)) {
    throw new Error("El archivo no corresponde a un respaldo compatible de Flow Catcher.");
  }
  const rawTransactions = parsed.data.transactions;
  const rawCategories = parsed.data.categories;
  const preferences = parsed.data.preferences;
  if (!Array.isArray(rawTransactions) || rawTransactions.length > 10_000 || !Array.isArray(rawCategories) || rawCategories.length > 100 || !isRecord(preferences)) {
    throw new Error("El respaldo tiene una estructura o tamaño no permitido.");
  }

  const categoryRows = rawCategories.map((value) => {
    if (!isRecord(value) || typeof value.id !== "string" || typeof value.name !== "string" || !value.name.trim() || value.name.length > 60 || (value.budget !== undefined && (typeof value.budget !== "number" || !Number.isFinite(value.budget) || value.budget < 0))) {
      throw new Error("El respaldo contiene una categoría inválida.");
    }
    const base = defaultCategories.find((category) => category.id === value.id);
    if (!base && !value.id.startsWith("custom-")) throw new Error("El respaldo contiene una categoría no gobernada.");
    return { id: value.id, name: value.name.trim(), budget: value.budget as number | undefined };
  });
  if (new Set(categoryRows.map((category) => category.id)).size !== categoryRows.length) throw new Error("El respaldo contiene categorías duplicadas.");

  const categories = defaultCategories.map((base) => {
    const saved = categoryRows.find((category) => category.id === base.id);
    return saved ? { ...base, name: saved.name, budget: saved.budget } : base;
  });
  categoryRows.filter((category) => category.id.startsWith("custom-")).forEach((category) => categories.push({ ...category, color: "var(--color-accent-olive-bright)", icon: IconCustomCategory }));
  const categoryIds = new Set(categories.map((category) => category.id));

  const transactions = rawTransactions.map((value) => {
    if (!isRecord(value) || typeof value.id !== "string" || !value.id || typeof value.description !== "string" || !value.description.trim() || value.description.length > 72 || typeof value.amount !== "number" || !Number.isFinite(value.amount) || value.amount <= 0 || (value.type !== "income" && value.type !== "expense") || typeof value.categoryId !== "string" || !categoryIds.has(value.categoryId) || typeof value.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.date) || (value.note !== undefined && typeof value.note !== "string")) {
      throw new Error("El respaldo contiene un movimiento inválido.");
    }
    if (value.type === "expense" && value.behavior !== "fixed" && value.behavior !== "flexible") throw new Error("Una salida del respaldo no indica si es fija o flexible.");
    return {
      id: value.id,
      description: value.description.trim(),
      amount: value.amount,
      type: value.type,
      behavior: value.type === "expense" ? value.behavior : undefined,
      categoryId: value.categoryId,
      date: value.date,
      note: typeof value.note === "string" ? value.note.trim() : undefined
    } as Transaction;
  });
  if (new Set(transactions.map((transaction) => transaction.id)).size !== transactions.length) throw new Error("El respaldo contiene movimientos duplicados.");
  if (typeof preferences.motion !== "boolean" || typeof preferences.compact !== "boolean") throw new Error("El respaldo contiene preferencias inválidas.");

  return { transactions, categories, motion: preferences.motion, compact: preferences.compact, exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : "fecha no disponible" };
}

const readRoute = (): RouteId => {
  const hash = window.location.hash.replace("#", "") as RouteId;
  return navItems.some((item) => item.id === hash) ? hash : "overview";
};

function usePersistedTransactions() {
  const [transactions, setTransactions] = useState<Transaction[]>(() => {
    try {
      const stored = localStorage.getItem("flow-catcher.transactions");
      return stored ? JSON.parse(stored) : seedTransactions;
    } catch {
      return seedTransactions;
    }
  });
  useEffect(() => localStorage.setItem("flow-catcher.transactions", JSON.stringify(transactions)), [transactions]);
  return [transactions, setTransactions] as const;
}

function usePersistedCategories() {
  const [categories, setCategories] = useState<Category[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("flow-catcher.categories.v1") || "[]") as Array<Partial<Category>>;
      const valid = stored
        .filter((item) => typeof item.id === "string" && item.id.startsWith("custom-") && typeof item.name === "string" && typeof item.budget === "number")
        .concat(stored.filter((item) => typeof item.id === "string" && defaultCategories.some((category) => category.id === item.id) && typeof item.name === "string" && typeof item.budget === "number"));
      const restoredDefaults = defaultCategories.map((base) => {
        const override = valid.find((item) => item.id === base.id);
        return override ? { ...base, name: override.name!.trim(), budget: override.budget, color: typeof override.color === "string" ? override.color : base.color } : base;
      });
      const custom = valid
        .filter((item) => item.id!.startsWith("custom-"))
        .map((item) => ({
          id: item.id!,
          name: item.name!.trim(),
          color: typeof item.color === "string" ? item.color : "var(--color-accent-olive-bright)",
          icon: IconCustomCategory,
          budget: item.budget
        }));
      return [...restoredDefaults, ...custom];
    } catch {
      return defaultCategories;
    }
  });
  useEffect(() => {
    const custom = categories
      .filter((category) => {
        const base = defaultCategories.find((item) => item.id === category.id);
        return !base || base.name !== category.name || base.budget !== category.budget || base.color !== category.color;
      })
      .map(({ id, name, color, budget }) => ({ id, name, color, budget }));
    localStorage.setItem("flow-catcher.categories.v1", JSON.stringify(custom));
  }, [categories]);
  return [categories, setCategories] as const;
}

function usePersistedPreferences() {
  const [motion, setMotion] = useState(() => localStorage.getItem("flow-catcher.motion") !== "off");
  const [compact, setCompact] = useState(() => localStorage.getItem("flow-catcher.density") === "compact");

  useEffect(() => {
    localStorage.setItem("flow-catcher.motion", motion ? "on" : "off");
    document.documentElement.dataset.motion = motion ? "on" : "off";
  }, [motion]);

  useEffect(() => {
    localStorage.setItem("flow-catcher.density", compact ? "compact" : "comfortable");
    document.documentElement.dataset.density = compact ? "compact" : "comfortable";
  }, [compact]);

  return { motion, setMotion, compact, setCompact };
}

function useLargeTextMode() {
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      const rootSize = Number.parseFloat(getComputedStyle(root).fontSize);
      if (rootSize >= 32) root.dataset.textZoom = "high";
      else delete root.dataset.textZoom;
    };
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", sync);
    sync();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", sync);
      delete root.dataset.textZoom;
    };
  }, []);
}

export default function App() {
  useLargeTextMode();
  const [route, setRoute] = useState<RouteId>(readRoute);
  const [transactions, setTransactions] = usePersistedTransactions();
  const [categories, setCategories] = usePersistedCategories();
  const { motion, setMotion, compact, setCompact } = usePersistedPreferences();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogType, setDialogType] = useState<MovementType>("expense");
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const queryState = new URLSearchParams(window.location.search).get("state");
  const visibleTransactions = queryState === "empty" ? [] : transactions;
  const isLoading = queryState === "loading";

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const openMovement = useCallback((type: MovementType = "expense") => {
    setEditingTransaction(null);
    setDialogType(type);
    setDialogOpen(true);
  }, []);

  const editMovement = useCallback((transaction: Transaction) => {
    setEditingTransaction(transaction);
    setDialogType(transaction.type);
    setDialogOpen(true);
  }, []);

  const closeMovement = useCallback(() => {
    setDialogOpen(false);
    setEditingTransaction(null);
  }, []);

  const addMovement = useCallback((movement: NewMovement) => {
    if (editingTransaction) {
      setTransactions((current) => current.map((item) => item.id === editingTransaction.id ? { ...movement, id: editingTransaction.id } : item));
      setDialogOpen(false);
      setEditingTransaction(null);
      setToast("Movimiento actualizado. El balance y los reportes ya reflejan el cambio.");
      return;
    }
    const transaction: Transaction = { ...movement, id: `t-${Date.now()}` };
    setTransactions((current) => [transaction, ...current]);
    setDialogOpen(false);
    setToast(`${movement.type === "income" ? "Entrada" : "Salida"} agregada. Tu vista de julio está actualizada.`);
  }, [editingTransaction, setTransactions]);

  const deleteMovement = useCallback((id: string) => {
    setTransactions((current) => current.filter((item) => item.id !== id));
    setToast("Movimiento eliminado. El balance y los reportes fueron recalculados.");
  }, [setTransactions]);

  const exportBackup = useCallback(() => {
    const backup = {
      schema: "flow-catcher.local-backup",
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      identity: { version: identityVersion, manifestHash: identityManifestHash },
      data: {
        transactions,
        categories: categories.map(({ id, name, budget }) => ({ id, name, budget })),
        preferences: { motion, compact }
      }
    };
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(backup, null, 2)}\n`], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "flow-catcher-respaldo-2026-07-16.json";
    link.click();
    URL.revokeObjectURL(url);
  }, [categories, compact, motion, transactions]);

  const restoreBackup = useCallback((payload: RestorePayload) => {
    setTransactions(payload.transactions);
    setCategories(payload.categories);
    setMotion(payload.motion);
    setCompact(payload.compact);
    setToast(`Respaldo restaurado: ${payload.transactions.length} movimientos y ${payload.categories.length} categorías.`);
  }, [setCategories, setCompact, setMotion, setTransactions]);

  const totals = useMemo(() => {
    const income = visibleTransactions.filter((item) => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
    const expense = visibleTransactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amount, 0);
    const fixed = visibleTransactions.filter((item) => item.type === "expense" && item.behavior === "fixed").reduce((sum, item) => sum + item.amount, 0);
    return { income, expense, fixed, flexible: expense - fixed, balance: income - expense };
  }, [visibleTransactions]);

  const navigate = (id: RouteId) => {
    window.location.hash = id;
    setRoute(id);
  };

  const openSearch = () => {
    navigate("transactions");
    window.setTimeout(() => document.getElementById("transaction-search")?.focus(), 0);
  };

  const recoverFromFixtureError = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("state");
    window.location.assign(url.toString());
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a href="#overview" className="brand-lockup" aria-label="Flow Catcher, ir al resumen" onClick={() => navigate("overview")}>
          <CatchMark className="brand-mark" />
          <span><strong>FLOW</strong><strong>CATCHER</strong></span>
        </a>
        <nav aria-label="Navegación principal">
          {navItems.map((item, index) => {
            const Icon = item.icon;
            const current = item.id === route;
            return (
              <a key={item.id} href={`#${item.id}`} className={current ? "current" : ""} aria-current={current ? "page" : undefined} onClick={() => navigate(item.id)}>
                <span className="nav-index">0{index + 1}</span><Icon aria-hidden="true" /><span>{item.label}</span>
              </a>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <div className="month-progress" aria-label="Han transcurrido 16 de 31 días de julio">
            <span style={{ width: "52%" }} />
          </div>
          <p><span>DÍA 16 / 31</span><strong>Julio en curso</strong></p>
        </div>
      </aside>

      <header className="topbar page-frame-toolbar">
        <button className="compact-brand" onClick={() => navigate("overview")} aria-label="Ir al resumen"><CatchMark /><span>FLOW CATCHER</span></button>
        <div className="command-context" aria-label="Contexto del periodo">
          <span>PERIODO ACTIVO</span>
          <strong>16 de 31 días</strong>
        </div>
        <nav className="period-pillbar" aria-label="Seleccionar periodo">
          <button className="period-pill" disabled aria-label="Junio 2026, no disponible">Jun</button>
          <button className="period-pill current" onClick={() => setMonthOpen(!monthOpen)} aria-expanded={monthOpen} aria-current="date">
            <IconPeriod size={15} /> Julio 2026 <IconDisclosure size={14} />
          </button>
          <button className="period-pill" disabled aria-label="Agosto 2026, no disponible">Ago</button>
        </nav>
        <div className="top-actions command-actions">
          <button className="icon-button" aria-label="Buscar movimientos" onClick={openSearch}><IconSearch size={18} /></button>
          <button className="command-add add-command" onClick={() => openMovement("expense")}><IconAdd size={16} /><span>Añadir movimiento</span></button>
          <span className="avatar" aria-label="Perfil local GA">GA</span>
        </div>
        {monthOpen && (
          <div className="month-menu" role="menu">
            <button role="menuitem" disabled aria-label="Junio 2026, no disponible en esta versión">Junio 2026</button>
            <button role="menuitem" className="selected" onClick={() => setMonthOpen(false)}><IconConfirmed size={14} /> Julio 2026</button>
            <button role="menuitem" disabled>Agosto 2026</button>
          </div>
        )}
      </header>

      <main className="main-content" id="main-content">
        {queryState === "offline" && <div className="status-banner info" role="status"><IconOffline size={17} /> Sin conexión. Estás viendo los datos guardados en este navegador.</div>}
        {queryState === "error" && <div className="status-banner error" role="alert"><IconClose size={17} /> No pudimos actualizar una fuente. Tus datos guardados siguen disponibles. <button onClick={recoverFromFixtureError}>Reintentar</button></div>}
        <PageIntro route={route} />
        {isLoading ? <LoadingView /> : (
          <div className="page-frame-body" key={route}>
            {route === "overview" && <Overview transactions={visibleTransactions} categories={categories} totals={totals} onAdd={openMovement} onNavigate={navigate} />}
            {route === "transactions" && <TransactionsView transactions={visibleTransactions} categories={categories} onAdd={openMovement} onEdit={editMovement} onDelete={deleteMovement} />}
            {route === "plan" && <PlanView transactions={visibleTransactions} categories={categories} setCategories={setCategories} />}
            {route === "reports" && <ReportsView transactions={visibleTransactions} categories={categories} totals={totals} />}
            {route === "settings" && <SettingsView motion={motion} compact={compact} setMotion={setMotion} setCompact={setCompact} onExport={exportBackup} onRestore={restoreBackup} onReset={() => { setTransactions(seedTransactions); setCategories(defaultCategories); setMotion(true); setCompact(false); setToast("Datos y preferencias restablecidos al conjunto demostrativo."); }} />}
          </div>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Navegación compacta">
        {navItems.map((item) => {
          const Icon = item.icon;
          const current = item.id === route;
          return <a key={item.id} href={`#${item.id}`} className={current ? "current" : ""} aria-current={current ? "page" : undefined} onClick={() => navigate(item.id)}><Icon /><span>{item.label}</span></a>;
        })}
        <button className="mobile-add" onClick={() => openMovement("expense")} aria-label="Añadir movimiento"><IconAdd /></button>
      </nav>

      <TransactionDialog open={dialogOpen} categories={categories} initialType={dialogType} initialMovement={editingTransaction} onClose={closeMovement} onSubmit={addMovement} />
      {toast && <div className="toast" role="status"><span className="toast-mark"><IconConfirmed size={15} /></span><span>{toast}</span><button onClick={() => setToast(null)} aria-label="Cerrar confirmación"><IconClose size={15} /></button></div>}
    </div>
  );
}

function PageIntro({ route }: { route: RouteId }) {
  const content = routeTitles[route];
  return (
    <header className="page-intro page-frame-header">
      <div><span className="eyebrow">{content.eyebrow}</span><h1>{content.title}</h1></div>
      <p>{content.subtitle}</p>
    </header>
  );
}

function LoadingView() {
  return (
    <div className="loading-layout" aria-busy="true" aria-label="Cargando el flujo del mes">
      <div className="skeleton skeleton-hero" />
      <div className="skeleton-grid"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>
      <span className="sr-only">Cargando el flujo del mes</span>
    </div>
  );
}

interface Totals { income: number; expense: number; fixed: number; flexible: number; balance: number }

function Overview({ transactions, categories, totals, onAdd, onNavigate }: { transactions: Transaction[]; categories: Category[]; totals: Totals; onAdd: (type: MovementType) => void; onNavigate: (route: RouteId) => void }) {
  return (
    <div className="overview-grid">
      <section className="balance-field signature-surface">
        <FlowSculpture className="balance-flow" />
        <div className="balance-copy">
          <span className="eyebrow light">BALANCE DISPONIBLE</span>
          <strong>{currency.format(totals.balance)}</strong>
          {totals.income > 0 || totals.expense > 0
            ? <p><IconInflow size={16} /> <b>+12.4%</b> frente al cierre de junio</p>
            : <p className="balance-empty-note"><IconBalance size={16} /> El mes está listo para tu primer movimiento.</p>}
        </div>
        <div className="balance-actions">
          <button onClick={() => onAdd("income")}><IconInflow /> Registrar entrada</button>
          <button onClick={() => onAdd("expense")}><IconOutflow /> Registrar salida</button>
        </div>
        <span className="balance-seq">FC / 07—26</span>
      </section>

      <section className="metrics-strip" aria-label="Resumen del mes">
        <Metric label="Entró" value={totals.income} direction="up" detail={totals.income ? "2 fuentes" : "sin fuentes todavía"} />
        <Metric label="Salió" value={totals.expense} direction="down" detail={totals.expense ? `${Math.round((totals.expense / Math.max(totals.income, 1)) * 100)}% de lo que entró` : "sin salidas todavía"} />
        <Metric label="Fijo" value={totals.fixed} detail={totals.expense ? `${Math.round((totals.fixed / Math.max(totals.expense, 1)) * 100)}% del gasto` : "sin compromisos"} />
        <Metric label="Flexible" value={totals.flexible} detail={totals.flexible ? "aún en movimiento" : "sin gasto flexible"} />
      </section>

      <section className="paper-section recent-section">
        <SectionHeading eyebrow="ÚLTIMOS MOVIMIENTOS" title="El pulso reciente" action="Ver todos" onAction={() => onNavigate("transactions")} />
        <TransactionList transactions={transactions.slice(0, 6)} categories={categories} emptyAction={() => onAdd("expense")} />
      </section>

      <aside className="analysis-stack">
        <section className="paper-section spend-section">
          <SectionHeading eyebrow="COMPOSICIÓN" title="En qué se fue" />
          <DonutChart transactions={transactions} categories={categories} />
        </section>
        <BudgetPulse transactions={transactions} categories={categories} />
        <section className="insight-note">
          <span className="note-index">OBS—01</span>
          {transactions.length
            ? <><p>Tu gasto fijo está <strong>9 puntos por debajo</strong> del promedio de los últimos tres meses.</p><button onClick={() => onNavigate("reports")}>Abrir lectura <IconContinue size={15} /></button></>
            : <><p>Tu primera lectura aparecerá cuando registres una entrada o una salida.</p><button onClick={() => onAdd("expense")}>Añadir movimiento <IconContinue size={15} /></button></>}
        </section>
      </aside>
    </div>
  );
}

function Metric({ label, value, direction, detail }: { label: string; value: number; direction?: "up" | "down"; detail: string }) {
  return (
    <article className={`metric ${direction ?? ""}`}>
      <div><span>{label}</span>{direction === "up" ? <IconInflow /> : direction === "down" ? <IconOutflow /> : <span className="metric-rule" />}</div>
      <strong>{currency.format(value)}</strong>
      <small>{detail}</small>
    </article>
  );
}

function SectionHeading({ eyebrow, title, action, onAction }: { eyebrow: string; title: string; action?: string; onAction?: () => void }) {
  return (
    <header className="section-heading">
      <div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>
      {action && <button onClick={onAction}>{action} <IconContinue size={15} /></button>}
    </header>
  );
}

function TransactionList({ transactions, categories, emptyAction, showDate = true, onEdit, onDelete }: { transactions: Transaction[]; categories: Category[]; emptyAction?: () => void; showDate?: boolean; onEdit?: (transaction: Transaction) => void; onDelete?: (id: string) => void }) {
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const cancelDelete = (id: string) => {
    setPendingDeleteId(null);
    window.requestAnimationFrame(() => document.getElementById(`delete-${id}`)?.focus());
  };
  const confirmDelete = (id: string) => {
    onDelete?.(id);
    setPendingDeleteId(null);
    window.requestAnimationFrame(() => document.getElementById("transaction-search")?.focus());
  };
  if (!transactions.length) {
    return (
      <div className="empty-state">
        <div className="empty-flow" aria-hidden="true"><IconInflow /><IconOutflow /></div>
        <h3>Aún no hay movimientos</h3>
        <p>Registra una entrada o salida para empezar a ver la forma del mes.</p>
        {emptyAction && <button className="button-primary" onClick={emptyAction}><IconAdd size={16} /> Añadir movimiento</button>}
      </div>
    );
  }
  return (
    <div className="transaction-list">
      {transactions.map((transaction) => {
        const category = categories.find((item) => item.id === transaction.categoryId) ?? categories.at(-1)!;
        const Icon = category.icon;
        const pendingDelete = pendingDeleteId === transaction.id;
        const actionable = Boolean(onEdit && onDelete);
        return (
          <div className="transaction-group" key={transaction.id}>
            <article className={`transaction-row ${actionable ? "actionable" : ""}`}>
              {showDate && <time dateTime={transaction.date}>{dateLabel.format(new Date(`${transaction.date}T12:00:00`))}</time>}
              <span className="transaction-icon" style={{ color: category.color }}><Icon aria-hidden="true" /></span>
              <div className="transaction-copy"><strong>{transaction.description}</strong><span>{category.name} {transaction.behavior && <>· <em>{transaction.behavior === "fixed" ? "Fijo" : "Flexible"}</em></>}</span></div>
              <strong className={`signed-amount ${transaction.type}`}>{transaction.type === "income" ? "+" : "−"}{currency.format(transaction.amount).replace("-", "")}</strong>
              {actionable && (
                <div className="transaction-actions" aria-label={`Acciones para ${transaction.description}`}>
                  <button className="row-action" onClick={() => onEdit?.(transaction)} aria-label={`Editar ${transaction.description}`}><IconEdit /></button>
                  <button id={`delete-${transaction.id}`} className="row-action danger" onClick={() => setPendingDeleteId(pendingDelete ? null : transaction.id)} aria-label={`Eliminar ${transaction.description}`} aria-expanded={pendingDelete}><IconDelete /></button>
                </div>
              )}
            </article>
            {pendingDelete && (
              <div className="transaction-delete-confirm" role="group" aria-label={`Confirmar eliminación de ${transaction.description}`}>
                <p><strong>¿Retirar este movimiento?</strong><span>Se recalcularán balance, categorías y reportes.</span></p>
                <button className="button-secondary" autoFocus onClick={() => cancelDelete(transaction.id)}>Conservar</button>
                <button className="button-danger confirm" onClick={() => confirmDelete(transaction.id)}>Confirmar eliminación</button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function BudgetPulse({ transactions, categories }: { transactions: Transaction[]; categories: Category[] }) {
  const budgetCategories = categories.filter((item) => item.budget).slice(0, 3);
  return (
    <section className="paper-section budget-pulse">
      <SectionHeading eyebrow="PLAN" title="Pulso del presupuesto" />
      <div className="budget-items">
        {budgetCategories.map((category) => {
          const used = transactions.filter((item) => item.type === "expense" && item.categoryId === category.id).reduce((sum, item) => sum + item.amount, 0);
          const percent = Math.round((used / (category.budget ?? 1)) * 100);
          return (
            <div className="budget-item" key={category.id}>
              <div><strong>{category.name}</strong><span>{currency.format(used)} / {currency.format(category.budget ?? 0)}</span></div>
              <div className="budget-track" aria-label={`${category.name}: ${percent} por ciento utilizado`}><span style={{ width: `${Math.min(percent, 100)}%`, background: category.color }} /></div>
              <small>{percent >= 100 ? "Sobre el plan" : `${currency.format((category.budget ?? 0) - used)} restantes`}</small>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function TransactionsView({ transactions, categories, onAdd, onEdit, onDelete }: { transactions: Transaction[]; categories: Category[]; onAdd: (type: MovementType) => void; onEdit: (transaction: Transaction) => void; onDelete: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | MovementType>("all");
  const filtered = transactions.filter((item) => (filter === "all" || item.type === filter) && item.description.toLowerCase().includes(query.toLowerCase()));
  return (
    <section className="paper-section route-surface transactions-route">
      <div className="command-row">
        <label className="search-field"><IconSearch /><span className="sr-only">Buscar movimientos</span><input id="transaction-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por descripción" /></label>
        <div className="filter-tabs" aria-label="Filtrar por tipo">
          {(["all", "income", "expense"] as const).map((value) => <button key={value} className={filter === value ? "selected" : ""} onClick={() => setFilter(value)} aria-pressed={filter === value}>{value === "all" ? "Todos" : value === "income" ? "Entradas" : "Salidas"}</button>)}
        </div>
        <button className="button-primary" onClick={() => onAdd("expense")}><IconAdd /> Añadir</button>
      </div>
      <div className="table-labels" aria-hidden="true"><span>Fecha</span><span>Movimiento</span><span>Monto</span></div>
      <TransactionList transactions={filtered} categories={categories} emptyAction={() => onAdd("expense")} onEdit={onEdit} onDelete={onDelete} />
    </section>
  );
}

function PlanView({ transactions, categories, setCategories }: { transactions: Transaction[]; categories: Category[]; setCategories: React.Dispatch<React.SetStateAction<Category[]>> }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [budget, setBudget] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editBudget, setEditBudget] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const addCategory = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || Number(budget) <= 0) return;
    setCategories((current) => [...current, { id: `custom-${Date.now()}`, name: name.trim(), color: "var(--color-accent-olive-bright)", icon: IconCustomCategory, budget: Number(budget) }]);
    setName(""); setBudget(""); setAdding(false);
  };
  const beginEdit = (category: Category) => {
    setAdding(false);
    setEditingId(category.id);
    setEditName(category.name);
    setEditBudget(String(category.budget ?? 0));
    setConfirmDelete(false);
  };
  const cancelEdit = () => {
    setEditingId(null);
    setConfirmDelete(false);
  };
  const saveEdit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingId || !editName.trim() || Number(editBudget) <= 0) return;
    setCategories((current) => current.map((category) => category.id === editingId ? { ...category, name: editName.trim(), budget: Number(editBudget) } : category));
    cancelEdit();
  };
  const deleteCustomCategory = () => {
    if (!editingId?.startsWith("custom-") || transactions.some((transaction) => transaction.categoryId === editingId)) return;
    setCategories((current) => current.filter((category) => category.id !== editingId));
    cancelEdit();
  };
  return (
    <div className="plan-grid">
      <section className="paper-section route-surface">
        <SectionHeading eyebrow="CATEGORÍAS" title="Tu mapa de gasto" action={adding ? "Cerrar" : "Nueva categoría"} onAction={() => setAdding(!adding)} />
        {adding && <form className="inline-category-form" onSubmit={addCategory}><label className="field"><span>Nombre</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Mascotas" /></label><label className="field"><span>Plan mensual</span><span className="input-affix"><b>S/</b><input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="0" /></span></label><button className="button-primary" type="submit">Crear categoría</button></form>}
        <div className="category-plan-list">
          {categories.filter((category) => category.id !== "income").map((category) => {
            const spent = transactions.filter((item) => item.type === "expense" && item.categoryId === category.id).reduce((sum, item) => sum + item.amount, 0);
            const planned = category.budget ?? 0;
            const percentage = planned ? Math.round((spent / planned) * 100) : 0;
            const Icon = category.icon;
            const custom = category.id.startsWith("custom-");
            const inUse = transactions.some((transaction) => transaction.categoryId === category.id);
            return (
              <div className="category-plan-group" key={category.id}>
                <article className="category-plan-row">
                  <span className="transaction-icon" style={{ color: category.color }}><Icon /></span>
                  <div><strong>{category.name}</strong><span>{percentage}% utilizado</span></div>
                  <div className="budget-track"><span style={{ width: `${Math.min(percentage, 100)}%`, background: category.color }} /></div>
                  <strong>{currency.format(spent)} <small>/ {currency.format(planned)}</small></strong>
                  <button className="row-action" onClick={() => beginEdit(category)} aria-label={`Editar ${category.name}`} aria-expanded={editingId === category.id}><IconTune /></button>
                </article>
                {editingId === category.id && (
                  <form className="category-edit-form" onSubmit={saveEdit}>
                    <label className="field"><span>Nombre</span><input value={editName} onChange={(event) => setEditName(event.target.value)} aria-label={`Nombre de ${category.name}`} autoFocus /></label>
                    <label className="field"><span>Plan mensual</span><span className="input-affix"><b>S/</b><input value={editBudget} onChange={(event) => setEditBudget(event.target.value)} inputMode="decimal" aria-label={`Plan mensual para ${category.name}`} /></span></label>
                    <div className="category-edit-actions">
                      <button className="button-secondary" type="button" onClick={cancelEdit}>Cancelar</button>
                      <button className="button-primary" type="submit">Guardar cambios</button>
                      {custom && <button className="button-danger" type="button" onClick={() => setConfirmDelete(true)} disabled={inUse} aria-describedby={inUse ? `category-used-${category.id}` : undefined}><IconDelete /> Retirar</button>}
                    </div>
                    {custom && inUse && <p className="category-edit-note" id={`category-used-${category.id}`}>Esta categoría tiene movimientos. Reasígnalos antes de retirarla.</p>}
                    {confirmDelete && !inUse && (
                      <div className="category-delete-confirm" role="alert">
                        <p><strong>¿Retirar {category.name}?</strong><span>Desaparecerá de tu lista de categorías.</span></p>
                        <button type="button" className="button-secondary" onClick={() => setConfirmDelete(false)}>Conservar</button>
                        <button type="button" className="button-danger confirm" onClick={deleteCustomCategory}>Confirmar retiro</button>
                      </div>
                    )}
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <aside className="plan-aside">
        <section className="fixed-flex-field">
          <span className="eyebrow light">ESTRUCTURA ACTUAL</span>
          <h2>Lo fijo sostiene.<br />Lo flexible respira.</h2>
          <div className="structure-bars"><div><span>Fijo</span><strong>{currency.format(transactions.filter((t) => t.behavior === "fixed").reduce((s, t) => s + t.amount, 0))}</strong><i style={{ width: "68%" }} /></div><div><span>Flexible</span><strong>{currency.format(transactions.filter((t) => t.behavior === "flexible").reduce((s, t) => s + t.amount, 0))}</strong><i style={{ width: "37%" }} /></div></div>
        </section>
        <section className="insight-note"><span className="note-index">REGLA</span><p>Un plan no es una prohibición. Es una línea visible antes de decidir.</p></section>
      </aside>
    </div>
  );
}

function ReportsView({ transactions, categories, totals }: { transactions: Transaction[]; categories: Category[]; totals: Totals }) {
  const exportCsv = () => {
    const header = ["fecha", "descripcion", "tipo", "categoria", "comportamiento", "monto"];
    const rows = transactions.map((transaction) => [
      transaction.date,
      transaction.description,
      transaction.type,
      categories.find((category) => category.id === transaction.categoryId)?.name ?? "Otros",
      transaction.behavior ?? "",
      transaction.amount.toFixed(2)
    ]);
    const csv = [header, ...rows].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "flow-catcher-julio-2026.csv";
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="reports-grid">
      <section className="paper-section trend-section"><SectionHeading eyebrow="6 MESES" title="Entrada y salida" /><TrendChart /><p className="chart-summary"><IconInflow /> En julio entraron <strong>{currency.format(totals.income)}</strong> y salieron <strong>{currency.format(totals.expense)}</strong>. El margen actual es {currency.format(totals.balance)}.</p></section>
      <section className="paper-section report-composition"><SectionHeading eyebrow="JULIO" title="Composición" /><DonutChart transactions={transactions} categories={categories} /></section>
      <section className="report-observations">
        <article><span>01</span><p>Vivienda concentra la mayor parte del gasto, pero se mantiene dentro del plan.</p></article>
        <article><span>02</span><p>Las salidas flexibles bajaron 14% frente al mismo punto de junio.</p></article>
        <article><span>03</span><p>Dos fuentes de ingreso sostienen un margen positivo este mes.</p></article>
      </section>
      <button className="export-report" onClick={exportCsv}><IconExport /><span><strong>Exportar lectura mensual</strong><small>CSV · datos de julio</small></span><IconContinue /></button>
    </div>
  );
}

function SettingsView({ motion, compact, setMotion, setCompact, onExport, onRestore, onReset }: { motion: boolean; compact: boolean; setMotion: (value: boolean) => void; setCompact: (value: boolean) => void; onExport: () => void; onRestore: (payload: RestorePayload) => void; onReset: () => void }) {
  const importInput = useRef<HTMLInputElement>(null);
  const importTrigger = useRef<HTMLButtonElement>(null);
  const [pendingBackup, setPendingBackup] = useState<RestorePayload | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const inspectBackup = async (file?: File) => {
    if (!file) return;
    try {
      const payload = await readBackupFile(file);
      setPendingBackup(payload);
      setImportError(null);
    } catch (error) {
      setPendingBackup(null);
      setImportError(error instanceof Error ? error.message : "No pudimos leer el respaldo.");
    } finally {
      if (importInput.current) importInput.current.value = "";
    }
  };
  const cancelRestore = () => {
    setPendingBackup(null);
    window.requestAnimationFrame(() => importTrigger.current?.focus());
  };
  const confirmRestore = () => {
    if (!pendingBackup) return;
    onRestore(pendingBackup);
    setPendingBackup(null);
    setImportError(null);
    window.requestAnimationFrame(() => importTrigger.current?.focus());
  };
  return (
    <div className="settings-grid">
      <div className="settings-main">
        <section className="paper-section route-surface settings-section">
          <SectionHeading eyebrow="EXPERIENCIA" title="Vista y movimiento" />
          <SettingRow icon={IconBalance} title="Moneda" detail="Sol peruano (PEN)"><span className="setting-value">PEN</span></SettingRow>
          <SettingRow icon={IconWallet} title="Inicio del mes" detail="El balance se organiza desde este día"><span className="setting-value">Día 01</span></SettingRow>
          <SettingRow icon={IconCustomCategory} title="Movimiento funcional" detail="Reduce trazos y transiciones si lo necesitas"><Toggle checked={motion} onChange={setMotion} label="Activar movimiento" /></SettingRow>
          <SettingRow icon={IconFilter} title="Densidad compacta" detail="Muestra más movimientos por pantalla"><Toggle checked={compact} onChange={setCompact} label="Activar vista compacta" /></SettingRow>
        </section>
        <section className="paper-section route-surface backup-section">
          <SectionHeading eyebrow="RESGUARDO LOCAL" title="Lleva tu flujo contigo" />
          <p className="backup-copy">Exporta una copia completa o restaura un respaldo compatible. Nada se envía fuera de este navegador.</p>
          <div className="backup-actions">
            <button className="button-secondary" onClick={onExport}><IconExport /> Exportar respaldo</button>
            <input ref={importInput} className="sr-only" type="file" accept="application/json,.json" onChange={(event) => inspectBackup(event.target.files?.[0])} aria-label="Seleccionar respaldo JSON" />
            <button id="backup-import-trigger" ref={importTrigger} className="button-primary" onClick={() => importInput.current?.click()}><IconRestore /> Restaurar respaldo</button>
          </div>
          <p className="backup-note">Formato JSON versionado · incluye movimientos, categorías y preferencias.</p>
          {importError && <div className="backup-error" role="alert"><strong>No pudimos preparar el respaldo.</strong><span>{importError}</span><button onClick={() => { setImportError(null); importTrigger.current?.focus(); }}>Cerrar aviso</button></div>}
          {pendingBackup && (
            <div className="backup-confirm" role="group" aria-label="Confirmar restauración del respaldo">
              <p><strong>Respaldo listo para restaurar</strong><span>{pendingBackup.transactions.length} movimientos · {pendingBackup.categories.length} categorías · reemplazará los datos actuales.</span></p>
              <button className="button-secondary" autoFocus onClick={cancelRestore}>Conservar datos actuales</button>
              <button className="button-primary expense" onClick={confirmRestore}>Restaurar datos</button>
            </div>
          )}
        </section>
      </div>
      <aside className="settings-aside">
        <section className="identity-card"><CatchMark /><span className="eyebrow light">IDENTIDAD / 1.1.0 PREVIEW</span><h2>Flow Catcher</h2><p>Evolución macOS-like gobernada por App Identity OS. El freeze 1.1.0 queda reservado a revisión humana.</p></section>
        <button className="danger-row" onClick={onReset}><IconDelete /><span><strong>Restablecer datos locales</strong><small>Vuelve al conjunto demostrativo</small></span></button>
      </aside>
    </div>
  );
}

function SettingRow({ icon: Icon, title, detail, children }: { icon: typeof IconSettings; title: string; detail: string; children: React.ReactNode }) {
  return <div className="setting-row"><span className="setting-icon"><Icon /></span><div><strong>{title}</strong><span>{detail}</span></div>{children}</div>;
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return <button className={`toggle ${checked ? "on" : ""}`} role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}><span /></button>;
}
