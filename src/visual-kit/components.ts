// Public component boundary. Product shells import visual behavior from here;
// files under components/ are the implementation detail of this library.
export * from "./foundations";
// El catálogo del Kit (./catalog) NO se reexporta aquí: sólo lo usa la galería
// (#lab), que es carga diferida, y por este barril viajaba en el paquete de la app.
export { FtMark } from "../components/Brand";
export { ErrorBoundary } from "../components/ErrorBoundary";
export { KpiTile, Sparkline, ProgressRing, HourHeatMap } from "../components/KpiTile";
export { Select } from "../components/Select";
export { DateField } from "../components/DateField";
export { TimeField } from "../components/TimeField";
export { EmojiField } from "../components/EmojiField";
export { TransactionList } from "../components/TransactionList";
export { Reveal, Stagger, staggerItem, AnimatedNumber, motion, MotionConfig, EASE_OUT, EASE_PRODUCTIVE, MOTION_DURATION, useMotionReduced } from "../components/Motion";
export { MonthSelector } from "../components/MonthSelector";
export { TrendRangeControl } from "../components/TrendRangeControl";
export { FlowSearch } from "../components/FlowSearch";
export { FieldError, focusFirstInvalid } from "../components/FormFeedback";
export { AnalysisTabs, ANALYSIS_TABS } from "../components/AnalysisTabs";
export type { AnalysisTabId } from "../components/AnalysisTabs";
export { SectionTabs } from "../components/SectionTabs";
export type { SectionTabDefinition, SectionTabsProps, SectionTabsVariant } from "../components/SectionTabs";
export { InlineDeleteConfirmation } from "../components/InlineDeleteConfirmation";
export { ProgressTrack } from "../components/ProgressTrack";
export { CardCarousel } from "../components/CardCarousel";
export { FinancialCalendar, FinancialCalendarInstrument, type CalendarEvent } from "../components/OverviewCalendar";
export { HouseholdBand, HouseholdCardChannels, HouseholdComposition, HouseholdDeposits, UpcomingDues, PersonalMarginBand, HouseholdContributions, HouseholdSplit, OverviewBudgetInstrument, OverviewRecentActivity } from "../components/OverviewPrimitives";
export type { OverviewBudgetRow } from "../components/OverviewPrimitives";
export { CommandPalette } from "../components/CommandPalette";
export type { CommandRoute } from "../components/CommandPalette";
export { DesktopRail, DesktopAccessibilityToolbar, MobileTabBar } from "../components/ShellPrimitives";
export { HouseholdAgreements } from "../components/HouseholdAgreements";
export { HouseAportes, HouseBudget, HouseCycleHome, CycleTimeline } from "../components/HouseCycle";
export { HouseholdPlanSurface, cycleClose } from "../components/HouseholdPlan";
export type { DesktopRailItem, DesktopRailProps, DesktopAccessibilityToolbarProps, MobileTabBarProps } from "../components/ShellPrimitives";
export { TransactionDialog } from "../components/TransactionDialog";
export { HouseAdvanceSheet } from "../components/HouseAdvanceSheet";
export { AccountsView, CreditView, SavingsView } from "../components/Domains";
export { IncomeView, ExpensesView } from "../components/Flows";
export { Planner, ExpenseCategories, ExpenseBudgetPlanner, FlowTaxonomyWorkspace } from "../components/Planner";
export { PageIntro, LoadingView, MoneyMetric, SectionHeading, DomainPanel, PanelHeading, SettingRow, Toggle } from "../components/ProductPrimitives";
export type { PageIntroProps, MoneyMetricProps } from "../components/ProductPrimitives";
export { StatusBanner, ToastNotice, ChartLoading } from "../components/FeedbackPrimitives";
export type { StatusBannerProps, ToastNoticeProps } from "../components/FeedbackPrimitives";
export { ProfileSelectionHub, ProfilesInstrument, DataResilienceWorkspace } from "../components/SettingsPrimitives";
export type { ProfileHubItem, ProfileSelectionHubProps, ProfileInstrumentItem, ProfilesInstrumentProps, BackupInspection, DataResilienceWorkspaceProps } from "../components/SettingsPrimitives";
export { AnalysisInsightBand, AnalysisExactTable, AnalysisFinancialHealthInstrument, AnalysisIncomeMarginInstrument, AnalysisIncomeStructurePanel, AnalysisDebtSavingsInstrument, AnalysisCashLowInstrument, AnalysisExpenseActivityInstrument, AnalysisCommitmentBurdenPanel, AnalysisKpiWorkspace, AnalysisIndicatorsInstrument, AnalysisTrendsInstrument, AnalysisBudgetInstrument, AnalysisFixedCommitments, AnalysisPatternsInstrument, AnalysisTemporalPressureInstrument, AnalysisReportPreview, AnalysisReportInstrument, AnalysisGuidance, GuidanceDisclosure } from "../components/AnalysisPrimitives";
export type { AnalysisDebtHealthRow, AnalysisForecastEventRow, AnalysisInsightItem, AnalysisExactRow, AnalysisTrendsInstrumentProps, AnalysisBudgetRow, AnalysisFixedCommitmentRow, AnalysisReportRow, AnalysisGuidanceItem, AnalysisIndicatorsSnapshot } from "../components/AnalysisPrimitives";
/* Navegación por tarea (identidad 4.1.0): la app consume Inicio, Movimientos,
   la carcasa nueva y Recurrentes por esta frontera, como todo lo demás. */
export { Home } from "../components/Home";
export { HomeSummary, TrendArea, ScopeChips } from "../components/HomeSummary";
export { PlanBudget } from "../components/PlanBudget";
export { PlanCycle, PlanUpcoming, type UpcomingCycleRow } from "../components/PersonalPlan";
export { PersonalCycleTop } from "../components/PersonalCycle";
export { CategoryBoard } from "../components/CategoryBoard";
export { CardsOverview } from "../components/CardsOverview";
export { HouseAccount } from "../components/HouseCycle";
export { MovementsView } from "../components/Movements";
export { NavDrawer, FloatingAdd, type TouchBarItem, type DrawerItem } from "../components/ShellPrimitives";
export { RecurrencesView } from "../components/Recurrences";
export { Block, CategoryRow, PaymentRow, DebtBand, DetailSheet } from "../components/TaskPrimitives";
// Superficies que App importaba saltándose el límite del Kit (qa:kit, 2026-09-24).
export { ExportSheet } from "../components/ExportSheet";
export { ProfilesPanel } from "../components/ProfilesPanel";
export { HouseholdContributionsView, HouseholdSummary, memberNames } from "../components/HouseholdHome";
export type { HouseMember } from "../components/HouseholdHome";
export { AccountReadings, BudgetReadings, CalendarReadings, DebtReadings, GoalReadings, MovementReadings, useReadingContext } from "../components/Readings";
export { AnalysisSummaryView } from "../components/AnalysisSummary";
