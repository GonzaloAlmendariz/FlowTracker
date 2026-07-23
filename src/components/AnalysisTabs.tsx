import { tabsForRoute } from "../navigation";
import { SectionTabs, type SectionTabDefinition } from "./SectionTabs";

export type AnalysisTabId = "indicadores" | "tendencias" | "ingresos-margen" | "patrones-gasto" | "actividad-compras" | "ritmo-fechas" | "credito-metas" | "plan" | "reportes";

export const ANALYSIS_TABS: readonly SectionTabDefinition<AnalysisTabId>[] = tabsForRoute("analisis").map((tab) => {
  const id = tab.id as AnalysisTabId;
  return { id, label: tab.label };
});

interface AnalysisTabsProps {
  value: string;
  onChange: (value: AnalysisTabId) => void;
  preview?: boolean;
  variant?: "compact" | "rail";
}

export function AnalysisTabs({ value, onChange, preview = false, variant = "compact" }: AnalysisTabsProps) {
  return (
    <SectionTabs
      tabs={ANALYSIS_TABS}
      value={value}
      onChange={onChange}
      panelId="analysis-panel"
      ariaLabel="Vistas de Análisis"
      preview={preview}
      variant={variant}
    />
  );
}
