#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const catalog = read("src/visual-kit/catalog.ts");
const gallery = read("src/components/Gallery.tsx");
const styles = read("src/styles.css");
const publicBoundary = read("src/visual-kit/components.ts");
const app = read("src/App.tsx");
const productPrimitives = read("src/components/ProductPrimitives.tsx");
const feedbackPrimitives = read("src/components/FeedbackPrimitives.tsx");
const analysisPrimitives = read("src/components/AnalysisPrimitives.tsx");
const financialCalendar = read("src/components/OverviewCalendar.tsx");
const overviewPrimitives = read("src/components/OverviewPrimitives.tsx");
const settingsPrimitives = read("src/components/SettingsPrimitives.tsx");
const shellPrimitives = read("src/components/ShellPrimitives.tsx");
const commandPalette = read("src/components/CommandPalette.tsx");
const navigation = read("src/navigation.ts");
const foundations = read("src/visual-kit/foundations.ts");
const viteConfig = read("vite.config.ts");
const identityManifest = JSON.parse(read("identity.json"));
const panelConsumers = ["src/App.tsx", "src/components/Domains.tsx", "src/components/Flows.tsx", "src/components/Gallery.tsx"];
const implementationFiles = [
  "Motion.tsx", "ChartKit.tsx", "CardCarousel.tsx", "OverviewCalendar.tsx"
];

const entryIds = [...catalog.matchAll(/\{ id: "([^"]+)"/g)].map((match) => match[1]);
const specimenIds = [...catalog.matchAll(/specimen: "([^"]+)"/g)].map((match) => match[1]);
const sources = [...catalog.matchAll(/source: "([^"]+)"/g)].map((match) => match[1]);
const exportedComponentFiles = [...publicBoundary.matchAll(/from "\.\.\/components\/([^"]+)"/g)].map((match) => `${match[1]}.tsx`);
const galleryFamilyIds = [...gallery.matchAll(/<Family id="([^"]+)"/g)].map((match) => match[1]);

const checks = [];
const record = (id, passed, evidence) => checks.push({ id, passed: Boolean(passed), evidence });

/* 84 desde el 2026-09-22 (revamp F2): bloque, filas de categoría y de pago,
   banda de deuda y detalle. Antes, 79: el plan del ciclo pasó a superficie propia. El
   número es un candado a propósito —un componente público sin ficha se cuela
   en silencio— así que subirlo es parte de publicar uno. */
record("catalog-size", entryIds.length === 84, { entries: entryIds.length, governedBaseline: 84 });
record("catalog-ids-unique", new Set(entryIds).size === entryIds.length, { unique: new Set(entryIds).size, entries: entryIds.length });
record("catalog-specimens-exist", specimenIds.every((id) => galleryFamilyIds.includes(id)), {
  specimenIds: [...new Set(specimenIds)],
  galleryFamilyIds
});
record("public-components-catalogued", [...new Set(exportedComponentFiles)].every((file) => sources.some((source) => source.includes(file))), {
  publicComponentFiles: [...new Set(exportedComponentFiles)],
  cataloguedSourceFiles: [...new Set(sources.filter((source) => source.includes(".tsx")))]
});
record("app-uses-kit-boundary", app.includes('from "./visual-kit/components"')
  && app.includes('from "./visual-kit/icons"')
  && app.includes('import("./visual-kit/gallery")')
  && !app.includes('from "./components/')
  && !app.includes('from "./lib/icons"'), "App.tsx consumes components, product surfaces, icons, charts and the living workbench only through governed Visual Kit boundaries.");
record("identity-version-single-source", viteConfig.includes('import identityManifest from "./identity.json"')
  && viteConfig.includes("__FLOWTRACKER_IDENTITY_VERSION__")
  && viteConfig.includes("__FLOWTRACKER_IDENTITY_HASH__")
  && foundations.includes("export const KIT_IDENTITY_VERSION = __FLOWTRACKER_IDENTITY_VERSION__")
  && foundations.includes("export const KIT_IDENTITY_HASH = __FLOWTRACKER_IDENTITY_HASH__")
  && gallery.includes("data-identity-version={KIT_IDENTITY_VERSION}")
  && gallery.includes("v{KIT_IDENTITY_VERSION}")
  && app.includes("data-identity-version={KIT_IDENTITY_VERSION}")
  && app.includes("IDENTIDAD {KIT_IDENTITY_VERSION} ACTIVA")
  && !gallery.includes("v2.2.0"), {
    canonicalVersion: identityManifest.identity.version,
    canonicalHash: identityManifest.identity.manifest_hash,
    source: "identity.json → Vite compile constants → Visual Kit foundations → living Gallery"
  });
record("navigation-selection-shading-only", gallery.includes("<DesktopRail")
  && shellPrimitives.includes('current ? "current"')
  && shellPrimitives.includes('expanded ? "parent"')
  && styles.includes("Expanded parent: the shaded surface is the only active indicator")
  && !/\.nav-subtabs\s*\{[^}]*border-inline-start:/s.test(styles)
  && /\.sidebar nav a\.current::after\s*\{[^}]*content:\s*none;[^}]*display:\s*none;[^}]*\}/s.test(styles)
  && !/\.nav-subtabs::before\s*\{[^}]*content:\s*["']/s.test(styles)
  && !/\.nav-subtab\.current::before\s*\{[^}]*content:\s*["']/s.test(styles), "Parent and child navigation selection are represented only by their governed shaded surfaces; no dot, connector, hairline or active accent is generated.");
record("desktop-shell-primitives-centralized", publicBoundary.includes('from "../components/ShellPrimitives"')
  && publicBoundary.includes("DesktopRail")
  && publicBoundary.includes("DesktopAccessibilityToolbar")
  && catalog.includes('source: "ShellPrimitives.tsx · DesktopRail + DesktopAccessibilityToolbar"')
  && catalog.includes('source: "ShellPrimitives.tsx · DesktopRail"')
  && shellPrimitives.includes("export function DesktopRail")
  && shellPrimitives.includes("export function DesktopAccessibilityToolbar")
  && app.includes("<DesktopRail")
  && app.includes("<DesktopAccessibilityToolbar")
  && gallery.includes("<DesktopRail")
  && gallery.includes("<DesktopAccessibilityToolbar")
  && !/className="sidebar"|className="topbar page-frame-toolbar"|className="sidebar-head"|className="sidebar-foot"/.test(app)
  && !/className="sidebar"|className="topbar page-frame-toolbar"|className="sidebar-head"|className="sidebar-foot"/.test(gallery), "The full desktop rail and high-text toolbar are exact Kit shell primitives; App supplies routes, current state, identity labels and callbacks only.");
record("home-credit-navigation-canonical", navigation.includes('path: "inicio"')
  && navigation.includes('label: "Inicio"')
  && navigation.includes('{ id: "tarjetas", label: "Tarjetas" }')
  && navigation.includes('{ id: "calendario", label: "Calendario" }')
  && navigation.includes('path: "credito"')
  && navigation.includes('label: "Crédito"')
  && navigation.includes('return "#inicio/tarjetas"')
  && app.includes('overview: withIcons("overview", [IconCard, IconPeriod])')
  && app.includes('tarjetas: IconDebt')
  && app.includes('id="home-panel"')
  && app.includes('aria-label={`${active === "calendario" ? "Calendario" : "Tarjetas"} de Inicio`}'), "Inicio owns synchronized Tarjetas/Calendario subtabs; Crédito is the canonical public destination while legacy ids remain internal aliases.");
record("financial-calendar-instrument-centralized", publicBoundary.includes("FinancialCalendarInstrument")
  && catalog.includes('source: "OverviewCalendar.tsx · FinancialCalendarInstrument"')
  && catalog.includes('appUse: "Inicio · Calendario"')
  && financialCalendar.includes("export function FinancialCalendarInstrument")
  && financialCalendar.includes("export function FinancialCalendar")
  && app.includes("<FinancialCalendarInstrument")
  && gallery.includes("<FinancialCalendarInstrument")
  && !app.includes("<FinancialCalendar ")
  && !gallery.includes("<FinancialCalendar "), "The expanded financial calendar is one exact Visual Kit instrument shared by Inicio · Calendario and its dedicated specimen.");
record("overview-instruments-centralized", publicBoundary.includes("OverviewBudgetInstrument")
  && publicBoundary.includes("OverviewRecentActivity")
  && catalog.includes('source: "OverviewPrimitives.tsx · OverviewBudgetInstrument"')
  && catalog.includes('source: "OverviewPrimitives.tsx · OverviewRecentActivity"')
  && catalog.includes('specimen: "overview"')
  && overviewPrimitives.includes("export function OverviewBudgetInstrument")
  && overviewPrimitives.includes("export function OverviewRecentActivity")
  && app.includes("<OverviewBudgetInstrument")
  && app.includes("<OverviewRecentActivity")
  && gallery.includes("<OverviewBudgetInstrument")
  && gallery.includes("<OverviewRecentActivity")
  && !/className="paper-section budget-pulse"|className="paper-section recent-section"/.test(app)
  && !/className="paper-section budget-pulse"|className="paper-section recent-section"/.test(gallery), "Inicio's budget pulse and recent activity are exact Visual Kit instruments shared by their specimen and real consumer.");
record("command-k-opens-visual-kit", commandPalette.includes("onOpenKit: () => void")
  && commandPalette.includes("onOpenKit }: Props")
  && commandPalette.includes("Abrir Kit Visual biblioteca componentes diseño revisar")
  && commandPalette.includes("<span>Abrir Kit Visual</span>")
  && app.includes('onOpenKit={() => { window.location.hash = "lab"; }}')
  && gallery.includes("onOpenKit={() => setPaletteDemoOpen(false)}")
  && app.includes('if (labHash.startsWith("#lab"))')
  && app.includes("<Gallery doc={doc} />"), "The owner's governed Visual Kit is searchable from Command-K, opens the canonical #lab route and remains represented by the exact Gallery specimen.");
record("product-primitives-centralized", publicBoundary.includes('from "../components/ProductPrimitives"')
  && catalog.includes('source: "ProductPrimitives.tsx')
  && productPrimitives.includes("export function PageIntro")
  && productPrimitives.includes("export function MoneyMetric")
  && productPrimitives.includes("export function SettingRow")
  && !app.includes("function PageIntro(")
  && !app.includes("function MoneyMetric(")
  && !app.includes("function SettingRow(")
  && !app.includes("function Toggle("), "Generic route, metric and preference recipes live once behind the Visual Kit boundary and are exercised by both the Gallery and product surfaces.");
record("profile-selection-surfaces-centralized", publicBoundary.includes('from "../components/SettingsPrimitives"')
  && publicBoundary.includes("ProfileSelectionHub")
  && publicBoundary.includes("ProfilesInstrument")
  && catalog.includes('source: "SettingsPrimitives.tsx · ProfileSelectionHub"')
  && catalog.includes('appUse: "Entrada y riel · Selección"')
  && !settingsPrimitives.includes("onCreate, onExit, preview")
  && settingsPrimitives.includes('className="profile-create-popover"')
  && catalog.includes('source: "SettingsPrimitives.tsx · ProfilesInstrument"')
  && catalog.includes('specimen: "settings-profiles"')
  && catalog.includes('appUse: "Ajustes · Perfiles"')
  && settingsPrimitives.includes("export function ProfileSelectionHub")
  && settingsPrimitives.includes("export function ProfilesInstrument")
  && settingsPrimitives.includes("Selecciona un perfil")
  && !settingsPrimitives.includes("profile-hub-index")
  && !settingsPrimitives.includes("profile-hub-count")
  && app.includes("<ProfileSelectionHub")
  && settingsPrimitives.includes('className={`paper-section route-surface profiles-section profiles-instrument')
  && app.includes("<ProfilesInstrument")
  && gallery.includes("<ProfileSelectionHub")
  && gallery.includes("<ProfilesInstrument")
  && !app.includes("function ProfilesPanel(")
  && !/className="profile-list"|className="profile-row"|className="profile-rename"/.test(app)
  && !/className="profile-list"|className="profile-row"|className="profile-rename"/.test(gallery), "Local-space entry, selection and profile management are governed Kit surfaces shared by the app shell, Settings and their exact specimen.");
record("data-resilience-workspace-centralized", publicBoundary.includes("DataResilienceWorkspace")
  && catalog.includes('source: "SettingsPrimitives.tsx · DataResilienceWorkspace"')
  && catalog.includes('specimen: "settings-data"')
  && catalog.includes('appUse: "Ajustes · Teléfono y respaldo"')
  && settingsPrimitives.includes("export function DataResilienceWorkspace")
  && settingsPrimitives.includes('className="data-resilience-workspace"')
  && app.includes("<DataResilienceWorkspace")
  && gallery.includes("<DataResilienceWorkspace")
  && !/className="paper-section route-surface backup-section"|className="backup-actions"|className="backup-error"|className="backup-confirm"|className="danger-row"/.test(app)
  && !/className="paper-section route-surface backup-section"|className="backup-actions"|className="backup-error"|className="backup-confirm"|className="danger-row"/.test(gallery), "Export, inspected restore, recoverable errors and safe local reset are one complete Kit workspace shared by Settings and its dedicated specimen.");
record("domain-panels-centralized", productPrimitives.includes("export function DomainPanel")
  && productPrimitives.includes("export function PanelHeading")
  && catalog.includes('source: "ProductPrimitives.tsx · DomainPanel"')
  && catalog.includes('source: "ProductPrimitives.tsx · PanelHeading"')
  && panelConsumers.every((file) => !/<section className="domain-panel|<header className="panel-head/.test(read(file))), panelConsumers);
record("analysis-primitives-centralized", publicBoundary.includes('from "../components/AnalysisPrimitives"')
  && catalog.includes('source: "AnalysisPrimitives.tsx · AnalysisExactTable"')
  && catalog.includes('source: "AnalysisPrimitives.tsx · AnalysisInsightBand"')
  && analysisPrimitives.includes("export function AnalysisInsightBand")
  && analysisPrimitives.includes("export function AnalysisExactTable")
  && analysisPrimitives.includes("export function AnalysisGuidance")
  && analysisPrimitives.includes("export function GuidanceDisclosure")
  && !/<div className="trend-insights|className="panel-body pad-0 trend-detail-rows|className="trend-detail-row/.test(app)
  && !/<div className="trend-insights|className="panel-body pad-0 trend-detail-rows|className="trend-detail-row|<div className="guidance-items|<article className="guidance-item|<details className="guidance-calc/.test(app)
  && !/<div className="trend-insights|className="panel-body pad-0 trend-detail-rows|className="trend-detail-row|<div className="guidance-items|<article className="guidance-item|<details className="guidance-calc/.test(gallery), "The monthly story and factual-reading instruments are executable Kit primitives in their specimens and real Analysis surfaces.");
record("analysis-indicators-instrument-centralized", publicBoundary.includes("AnalysisIndicatorsInstrument")
  && catalog.includes('source: "AnalysisPrimitives.tsx · AnalysisIndicatorsInstrument"')
  && catalog.includes('specimen: "analysis-guidance"')
  && analysisPrimitives.includes("export function AnalysisIndicatorsInstrument")
  && analysisPrimitives.includes('className="analysis-guidance-panel"')
  && app.includes("<AnalysisIndicatorsInstrument")
  && gallery.includes("<AnalysisIndicatorsInstrument")
  && !app.includes("<AnalysisGuidance")
  && !app.includes("<DomainPanel")
  && !app.includes("<PanelHeading"), "Analysis · Indicators is one exact Visual Kit workspace joining summary KPIs and their auditable factual reading.");
record("analysis-kpi-workspaces-centralized", publicBoundary.includes("AnalysisKpiWorkspace")
  && analysisPrimitives.includes("export function AnalysisKpiWorkspace")
  && analysisPrimitives.includes('className="domain-kpis"')
  && catalog.includes("AnalysisKpiWorkspace + AnalysisBudgetInstrument")
  && catalog.includes("AnalysisKpiWorkspace + AnalysisFixedCommitments")
  && catalog.includes("AnalysisKpiWorkspace + AnalysisPatternsInstrument")
  && catalog.includes("AnalysisKpiWorkspace + AnalysisReportInstrument")
  && app.includes('className="analysis-plan-workspace"')
  && app.includes('className="analysis-patterns-workspace"')
  && app.includes('className="analysis-report-workspace"')
  && gallery.includes('className="analysis-plan-workspace lab-full"')
  && gallery.includes('className="analysis-patterns-workspace lab-full"')
  && gallery.includes('className="analysis-report-workspace lab-full"')
  && !app.includes('<div className="domain-kpis">')
  && !gallery.includes('<div className="domain-kpis">'), "Analysis summary bands and their instruments are exact Kit workspaces across Indicators, Plan, Patterns and Reports.");
record("analysis-report-preview-centralized", publicBoundary.includes("AnalysisReportPreview")
  && publicBoundary.includes("AnalysisReportInstrument")
  && catalog.includes('source: "AnalysisPrimitives.tsx · AnalysisReportPreview"')
  && catalog.includes('source: "AnalysisPrimitives.tsx · AnalysisKpiWorkspace + AnalysisReportInstrument"')
  && analysisPrimitives.includes("export function AnalysisReportPreview")
  && analysisPrimitives.includes("export function AnalysisReportInstrument")
  && app.includes("<AnalysisReportInstrument")
  && gallery.includes("<AnalysisReportInstrument")
  && analysisPrimitives.includes("<AnalysisReportPreview")
  && !/<DomainPanel className="report-panel|className="report-download"/.test(app)
  && !/<DomainPanel className="report-panel|className="report-download"/.test(gallery)
  && !/className="report-table-wrap"|<table className="report-table"/.test(app)
  && !/className="report-table-wrap"|<table className="report-table"/.test(gallery), "The report preview and its empty state are one executable Analysis primitive shared by the Kit and Reportes.");
record("analysis-plan-instruments-centralized", publicBoundary.includes("AnalysisBudgetInstrument")
  && publicBoundary.includes("AnalysisFixedCommitments")
  && catalog.includes('source: "AnalysisPrimitives.tsx · AnalysisKpiWorkspace + AnalysisBudgetInstrument"')
  && catalog.includes('source: "AnalysisPrimitives.tsx · AnalysisKpiWorkspace + AnalysisFixedCommitments"')
  && catalog.includes('specimen: "analysis-plan"')
  && analysisPrimitives.includes("export function AnalysisBudgetInstrument")
  && analysisPrimitives.includes("export function AnalysisFixedCommitments")
  && app.includes("<AnalysisBudgetInstrument")
  && app.includes("<AnalysisFixedCommitments")
  && gallery.includes("<AnalysisBudgetInstrument")
  && gallery.includes("<AnalysisFixedCommitments")
  && !/className="budget-analysis-chart"|className="group-budget-list"|className="fixed-audit"|className="fixed-row"/.test(app)
  && !/className="budget-analysis-chart"|className="group-budget-list"|className="fixed-audit"|className="fixed-row"/.test(gallery), "Plan comparison and fixed commitments are executable Kit instruments shared by their dedicated specimen and Analysis · Plan consumer.");
record("analysis-patterns-instrument-centralized", publicBoundary.includes("AnalysisPatternsInstrument")
  && catalog.includes('source: "AnalysisPrimitives.tsx · AnalysisKpiWorkspace + AnalysisPatternsInstrument"')
  && catalog.includes('specimen: "analysis-patterns"')
  && analysisPrimitives.includes("export function AnalysisPatternsInstrument")
  && app.includes("<AnalysisPatternsInstrument")
  && gallery.includes("<AnalysisPatternsInstrument")
  && !/className="pattern-hour-body"|className="pattern-medium-body"/.test(app)
  && !/className="pattern-hour-body"|className="pattern-medium-body"/.test(gallery), "Hourly rhythm, 24-hour heat map, payment-medium composition and their empty/note states are one executable Kit instrument shared by Analysis · Patterns.");
record("analysis-trends-instrument-centralized", publicBoundary.includes("AnalysisTrendsInstrument")
  && catalog.includes('source: "AnalysisPrimitives.tsx · AnalysisTrendsInstrument"')
  && catalog.includes('specimen: "analysis-trends"')
  && analysisPrimitives.includes("export function AnalysisTrendsInstrument")
  && app.includes("<AnalysisTrendsInstrument")
  && gallery.includes("<AnalysisTrendsInstrument")
  && !/className="domain-cols with-rail trend-layout"|className="trend-panel-head"|className="trend-panel-body"/.test(app)
  && !/className="domain-cols with-rail trend-layout"|className="trend-panel-head"|className="trend-panel-body"/.test(gallery), "Month salary-to-balance journey and semester/year horizons are one executable Trends instrument shared by the Kit and Analysis.");
record("feedback-primitives-centralized", publicBoundary.includes('from "../components/FeedbackPrimitives"')
  && catalog.includes('source: "FeedbackPrimitives.tsx')
  && feedbackPrimitives.includes("export function StatusBanner")
  && feedbackPrimitives.includes("export function ToastNotice")
  && feedbackPrimitives.includes("export function ChartLoading")
  && !app.includes('className="toast"')
  && !app.includes('className="status-banner')
  && !app.includes('className="chart-loading"')
  && !read("src/components/Domains.tsx").includes('className="status-banner'), "Global route feedback, toast confirmation and deferred-chart loading live once behind the Visual Kit boundary.");
record("dual-checkpoint-links", catalog.includes("visualKitLiveTarget")
  && gallery.includes("visualKitLiveTarget(entry)")
  && gallery.includes("kit-catalog-specimen")
  && gallery.includes("kit-catalog-live"), "Every catalog recipe exposes both its Kit specimen and a consuming product surface.");
record("analysis-live-deep-links", app.includes("parseNavigationHash")
  && app.includes("serializeNavigation(route, id)")
  && catalog.includes('"analysis-patterns": "analisis/patrones-gasto"')
  && catalog.includes('"analysis-purchases": "analisis/actividad-compras"'), "Visual Kit consumer links can open the exact canonical Analysis tab, not only the route shell.");
const directIconConsumers = fs.readdirSync(path.join(root, "src/components"))
  .filter((name) => name.endsWith(".tsx") && read(`src/components/${name}`).includes('../lib/icons'));
record("icons-use-kit-boundary", directIconConsumers.length === 0
  && !app.includes('./lib/icons')
  && !read("src/lib/categoryVisual.ts").includes('from "./icons"'), directIconConsumers);
const semanticVisualConsumers = ["src/components/Planner.tsx", "src/components/Flows.tsx", "src/state/views.ts", "src/state/display.ts"];
record("semantic-visual-resolution-in-kit", semanticVisualConsumers.every((file) => read(file).includes("visual-kit/categoryVisual"))
  && read("src/visual-kit/categoryVisual.ts").includes("KIT_CATEGORY_ICONS")
  && read("src/visual-kit/categoryVisual.ts").includes("KIT_CATEGORY_COLORS"), semanticVisualConsumers);
record("desktop-only-render-tree", !app.includes('className="bottom-nav"') && !app.includes('className="mobile-add"') && shellPrimitives.includes('"Herramientas de accesibilidad"'), "Mobile chrome is retired; the hidden toolbar remains solely for desktop high-text accessibility reflow.");
record("runtime-foundations-centralized", implementationFiles.every((file) => read(`src/components/${file}`).includes("visual-kit/foundations")), implementationFiles);

const rawHexInRuntime = [];
for (const file of fs.readdirSync(path.join(root, "src/components")).filter((name) => name.endsWith(".tsx"))) {
  const matches = read(`src/components/${file}`).match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
  if (matches.length) rawHexInRuntime.push({ file, matches: [...new Set(matches)] });
}
record("no-raw-hex-in-components", rawHexInRuntime.length === 0, rawHexInRuntime);

const result = checks.every((check) => check.passed) ? "passed" : "failed";
const report = { result, checks };
fs.mkdirSync(path.join(root, ".identity-build/qa"), { recursive: true });
fs.writeFileSync(path.join(root, ".identity-build/qa/visual-kit-qa-report.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (result !== "passed") process.exitCode = 1;
