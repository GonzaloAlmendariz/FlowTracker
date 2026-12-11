#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const catalog = read("src/visual-kit/catalog.ts");
const gallery = read("src/components/Gallery.tsx");
// src/styles.css importa sus partes en orden (src/styles/): se leen juntas.
const styles = read("src/styles.css").replace(/^@import "\.\/([^"]+)";$/gm, (_, file) => read(`src/${file}`));
const publicBoundary = read("src/visual-kit/components.ts");
/* La superficie de la app es App.tsx más sus rutas (`src/routes/`): las rutas
   salieron de App para que no creciera sin fin, y rinden cuentas igual que App. */
const routeFiles = fs.readdirSync(path.join(root, "src/routes")).filter((file) => /\.tsx?$/.test(file)).map((file) => `src/routes/${file}`);
const app = [read("src/App.tsx"), ...routeFiles.map(read)].join("\n");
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
const panelConsumers = ["src/App.tsx", ...routeFiles, "src/components/Domains.tsx", "src/components/Flows.tsx", "src/components/Gallery.tsx"];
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

/* 93 desde el 2026-09-24: nueve superficies del Revamp F6-F10 (Inicio,
   Movimientos, Presupuesto, Fijos, Lecturas, Exportar, Perfiles, Casa) ganaron ficha. 84 desde el 2026-09-22 (revamp F2): bloque, filas de categoría y de pago,
   banda de deuda y detalle. Antes, 79: el plan del ciclo pasó a superficie propia. El
   número es un candado a propósito —un componente público sin ficha se cuela
   en silencio— así que subirlo es parte de publicar uno. */
/* 97 desde el 2026-09-26: el rediseño de la casa suma cuatro superficies
   (Ciclo, línea del ciclo, Presupuesto y Aportes). */
/* 100 desde el mismo día: el perfil personal suma el ciclo de Inicio, el
   reparto y los próximos ciclos de Plan. */
/* 104 desde el 2026-09-27: «Fallo de una sección» (ErrorBoundary con alcance de
   ruta, U6) se publica por la frontera del Kit, así que gana su ficha. */
record("catalog-size", entryIds.length === 104, { entries: entryIds.length, governedBaseline: 104 });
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
  && !app.includes('from "../components/')
  && !app.includes('from "./lib/icons"')
  && !app.includes('from "../lib/icons"'), "App.tsx and its routes consume components, product surfaces, icons, charts and the living workbench only through governed Visual Kit boundaries.");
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
/* Tras el Revamp: Inicio tiene Resumen · Gasto · Ingreso · Calendario (el
   viejo «tarjetas» es alias de Resumen) y la deuda vive en Tarjetas (antes
   «Deudas»; renombrada el 2026-09-26 como la barra). */
record("home-credit-navigation-canonical", navigation.includes('path: "inicio"')
  && navigation.includes('label: "Inicio"')
  && navigation.includes('{ id: "resumen", label: "Resumen", aliases: ["tarjetas"] }')
  && navigation.includes('{ id: "calendario", label: "Calendario" }')
  && navigation.includes('path: "deudas"')
  && navigation.includes('label: "Tarjetas"')
  && navigation.includes('return "#inicio/resumen"'), "Inicio owns Resumen/Gasto/Ingreso/Calendario with the old Tarjetas id as an alias; Deudas is the canonical debt destination.");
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
  && /onOpenKit(?:, \w+)* \}: Props/.test(commandPalette)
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
/* Ajustes › Perfiles usa ProfilesPanel desde el Revamp; ProfilesInstrument
   queda como espécimen heredado del Kit (deuda anotada: el espécimen debería
   mostrar ProfilesPanel). Se exige lo que la app usa hoy. */
record("profile-selection-surfaces-centralized", publicBoundary.includes("ProfileSelectionHub")
  && publicBoundary.includes("ProfilesPanel")
  && catalog.includes('source: "SettingsPrimitives.tsx · ProfileSelectionHub"')
  && catalog.includes('source: "ProfilesPanel.tsx · ProfilesPanel"')
  && catalog.includes('appUse: "Ajustes · Perfiles"')
  && settingsPrimitives.includes("export function ProfileSelectionHub")
  && settingsPrimitives.includes("Selecciona un perfil")
  && app.includes("<ProfilesPanel"), "Local-space entry, selection and profile management are governed Kit surfaces shared by the app shell and Settings.");
record("data-resilience-workspace-centralized", publicBoundary.includes("DataResilienceWorkspace")
  && catalog.includes('source: "SettingsPrimitives.tsx · DataResilienceWorkspace"')
  && catalog.includes('specimen: "settings-data"')
  && catalog.includes('appUse: "Ajustes · Respaldo"')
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
/* RETIRADAS (2026-09-24): seis comprobaciones de los instrumentos de la ruta
   Análisis (Indicadores, bandas KPI, Reportes, Plan, Patrones, Tendencias).
   La ruta dejó de existir en el Revamp F7: sus lecturas viven como paneles en
   Movimientos, Cuentas, Deudas, Plan e Inicio. Lo que se protege ahora es eso:
   que las lecturas pasen por el límite del Kit, tengan ficha y la app las use. */
record("readings-replace-analysis", ["MovementReadings", "AccountReadings", "DebtReadings", "BudgetReadings", "GoalReadings", "useReadingContext"].every((name) => publicBoundary.includes(name) && app.includes(name))
  && catalog.includes('source: "Readings.tsx · *Readings + useReadingContext"')
  && !app.includes('from "./components/Readings"'), "Chart readings are governed Kit surfaces consumed by every route that used to be Análisis.");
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
  // Los enlaces vivos apuntan a la ruta canónica de HOY (las lecturas de Análisis viven en Movimientos).
  && catalog.includes('"analysis-patterns": "movimientos/gastos"')
  && catalog.includes('"analysis-purchases": "movimientos/gastos"'), "Visual Kit consumer links open the exact canonical tab where each reading lives today, not only the route shell.");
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
