import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Columns2,
  Eye,
  EyeOff,
  GripVertical,
  LayoutGrid,
  Maximize2,
  Minimize2,
  RotateCcw,
  X,
} from 'lucide-react';

export type DashboardWidgetId =
  | 'cumulative_revenue_12m_area_chart'
  | 'proactive_cashflow_shortfall_alert_widget'
  | 'sector_profitability_analytics_dashboard'
  | 'yoy_revenue_trend_kpi_widget'
  | 'client_avg_payment_delay_12m_kpi'
  | 'liquidity_coverage_gauge_widget'
  | 'monthly_budget_vs_actual_area_chart'
  | 'kpi_overview_and_exports'
  | 'cashflow_forecast_12m_module'
  | 'project_gross_margin_percent_bar'
  | 'client_net_profitability_6m_stacked_bar'
  | 'project_physical_vs_financial_scatter'
  | 'project_costs_radar_comparison'
  | 'predictive_stock_rupture_analytics'
  | 'predictive_forecast_and_margin'
  | 'priority_widgets_and_top_clients'
  | 'push_notifications_and_cost_pivot'
  | 'collaborative_notes_and_twilio'
  | 'urgent_alerts_and_stock'
  | 'trade_budget_and_rubric_costs'
  | 'most_expensive_project_budget_variance'
  | 'monthly_project_expenses_stacked_bar'
  | 'monthly_expenses_and_revenue_charts'
  | 'project_performance_and_cashflow'
  | 'pie_distributions_and_workload';

export interface DashboardWidgetLayoutItem {
  id: DashboardWidgetId;
  title: string;
  category: string;
  colSpan: 'full' | 'half';
  visible: boolean;
  order: number;
}

export const DEFAULT_DASHBOARD_WIDGET_LAYOUT: DashboardWidgetLayoutItem[] = [
  {
    id: 'cumulative_revenue_12m_area_chart',
    title: 'Évolution Mensuelle des Revenus Cumulés (12 Derniers Mois — AreaChart)',
    category: 'Revenus & Trajectoire',
    colSpan: 'full',
    visible: true,
    order: 0,
  },
  {
    id: 'proactive_cashflow_shortfall_alert_widget',
    title: 'Alerte Proactive Trésorerie — Solde Cumulé Projeté en Sous-Encaissement',
    category: 'Trésorerie & Alertes',
    colSpan: 'full',
    visible: true,
    order: 1,
  },
  {
    id: 'sector_profitability_analytics_dashboard',
    title: 'Analytique Rentabilité par Secteur d’Activité (CA Facturé vs Dépenses Réelles)',
    category: 'Rentabilité & Secteurs',
    colSpan: 'full',
    visible: true,
    order: 1,
  },
  {
    id: 'yoy_revenue_trend_kpi_widget',
    title: 'Tendance Financière — Variation du CA vs Même Période N-1 (YoY)',
    category: 'Synthèse Financière',
    colSpan: 'full',
    visible: true,
    order: 2,
  },
  {
    id: 'client_avg_payment_delay_12m_kpi',
    title: 'Délai Moyen de Paiement par Client (Jours — 12 Derniers Mois)',
    category: 'Clients & Encaissements',
    colSpan: 'full',
    visible: true,
    order: 1,
  },
  {
    id: 'liquidity_coverage_gauge_widget',
    title: 'Jauge Liquidité — Trésorerie Disponible vs Engagements Court Terme',
    category: 'Trésorerie & Liquidité',
    colSpan: 'full',
    visible: true,
    order: 1,
  },
  {
    id: 'monthly_budget_vs_actual_area_chart',
    title: 'Budget Alloué vs Dépenses Réelles — Tendance Mensuelle (AreaChart)',
    category: 'Budget & Dépenses',
    colSpan: 'full',
    visible: true,
    order: 1,
  },
  {
    id: 'cashflow_forecast_12m_module',
    title: 'Prévision de Trésorerie à 12 Mois (Factures & Encaissements)',
    category: 'Trésorerie & Prévisions',
    colSpan: 'full',
    visible: true,
    order: 2,
  },
  {
    id: 'project_gross_margin_percent_bar',
    title: 'Marge Brute par Projet (%) — Seuils >25% / 12–25% / <12%',
    category: 'Rentabilité Projets',
    colSpan: 'full',
    visible: true,
    order: 2,
  },
  {
    id: 'client_net_profitability_6m_stacked_bar',
    title: 'Rentabilité Nette par Client — 6 Derniers Mois (Barres Empilées)',
    category: 'Clients & Rentabilité',
    colSpan: 'full',
    visible: true,
    order: 2,
  },
  {
    id: 'project_physical_vs_financial_scatter',
    title: 'Corrélation Avancement Physique vs Avancement Financier (Dispersion)',
    category: 'Pilotage & Facturation',
    colSpan: 'full',
    visible: true,
    order: 3,
  },
  {
    id: 'project_costs_radar_comparison',
    title: 'Radar des Coûts Réels par Projet (Fournitures, MO, Achats PO, Transport)',
    category: 'Analytique Projets',
    colSpan: 'full',
    visible: true,
    order: 4,
  },
  {
    id: 'predictive_stock_rupture_analytics',
    title: 'Analyse Prédictive des Stocks — Dates de Rupture & Réapprovisionnement',
    category: 'Stocks & Supply Chain',
    colSpan: 'full',
    visible: true,
    order: 5,
  },
  {
    id: 'predictive_forecast_and_margin',
    title: 'Prévisions 12 Mois & Évolution Marge Nette',
    category: 'Prévisions & Rentabilité',
    colSpan: 'full',
    visible: true,
    order: 6,
  },
  {
    id: 'priority_widgets_and_top_clients',
    title: 'Widgets Prioritaires, Top 5 Clients & Marge 12 Mois',
    category: 'Clients & Priorités',
    colSpan: 'full',
    visible: true,
    order: 6,
  },
  {
    id: 'push_notifications_and_cost_pivot',
    title: 'Notifications Push, Réapprovisionnement & Pivot Coûts',
    category: 'Opérations & Stocks',
    colSpan: 'full',
    visible: true,
    order: 7,
  },
  {
    id: 'collaborative_notes_and_twilio',
    title: 'Notes Collaboratives Épinglées & Messagerie Twilio',
    category: 'Collaboration',
    colSpan: 'full',
    visible: true,
    order: 8,
  },
  {
    id: 'urgent_alerts_and_stock',
    title: 'Échéances < 3 Jours & Alertes Ruptures de Stock',
    category: 'Alertes & Relances',
    colSpan: 'full',
    visible: true,
    order: 9,
  },
  {
    id: 'kpi_overview_and_exports',
    title: 'Indicateurs Clés (KPI), Exports CSV & Synthèses PDF',
    category: 'Synthèse Financière',
    colSpan: 'full',
    visible: true,
    order: 10,
  },
  {
    id: 'trade_budget_and_rubric_costs',
    title: 'Budget par Corps de Métier & Coûts Réels vs Devis',
    category: 'Analytique Projets',
    colSpan: 'full',
    visible: true,
    order: 11,
  },
  {
    id: 'most_expensive_project_budget_variance',
    title: 'Comparatif Écart Budgétaire — Projet le Plus Coûteux',
    category: 'Analytique Projets',
    colSpan: 'full',
    visible: true,
    order: 12,
  },
  {
    id: 'monthly_project_expenses_stacked_bar',
    title: 'Dépenses Réelles Mensuelles par Projet (Stock & Achats Empilés)',
    category: 'Analytique Projets',
    colSpan: 'full',
    visible: true,
    order: 13,
  },
  {
    id: 'monthly_expenses_and_revenue_charts',
    title: 'Tendance Dépenses, Annuaire Entreprises & CA Mensuel',
    category: 'Tendances Financières',
    colSpan: 'full',
    visible: true,
    order: 14,
  },
  {
    id: 'project_performance_and_cashflow',
    title: 'Performance Projets, Documents & Prévision Trésorerie',
    category: 'Trésorerie & Facturation',
    colSpan: 'full',
    visible: true,
    order: 15,
  },
  {
    id: 'pie_distributions_and_workload',
    title: 'Répartitions Circulaires & Charge Collaborateurs (3 Mois)',
    category: 'Capacité & Statuts',
    colSpan: 'full',
    visible: true,
    order: 16,
  },
];

export function getDashboardLayoutStorageKey(tenantId: string): string {
  const safeTenant = (tenantId || 'default_tenant').trim() || 'default_tenant';
  return `mep_${safeTenant}_dashboard_widget_layout_v1`;
}

export function normalizeDashboardLayoutItems(
  rawItems: unknown
): DashboardWidgetLayoutItem[] {
  const defaultsMap = new Map<DashboardWidgetId, DashboardWidgetLayoutItem>(
    DEFAULT_DASHBOARD_WIDGET_LAYOUT.map((item) => [item.id, item])
  );

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return DEFAULT_DASHBOARD_WIDGET_LAYOUT.map((item) => ({ ...item }));
  }

  const normalized: DashboardWidgetLayoutItem[] = [];
  const seen = new Set<DashboardWidgetId>();

  rawItems.forEach((raw) => {
    if (!raw || typeof raw !== 'object') return;
    const candidate = raw as Partial<DashboardWidgetLayoutItem>;
    if (!candidate.id || !defaultsMap.has(candidate.id) || seen.has(candidate.id)) return;
    const base = defaultsMap.get(candidate.id)!;
    seen.add(candidate.id);
    normalized.push({
      ...base,
      colSpan: candidate.colSpan === 'half' ? 'half' : 'full',
      visible: typeof candidate.visible === 'boolean' ? candidate.visible : base.visible,
      order: typeof candidate.order === 'number' ? candidate.order : normalized.length,
    });
  });

  // Append any newly added default widgets so future modules never disappear
  DEFAULT_DASHBOARD_WIDGET_LAYOUT.forEach((def) => {
    if (!seen.has(def.id)) {
      normalized.push({
        ...def,
        order: normalized.length,
      });
    }
  });

  return normalized
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({ ...item, order: idx }));
}

export function loadTenantDashboardLayout(tenantId: string): DashboardWidgetLayoutItem[] {
  try {
    const raw = localStorage.getItem(getDashboardLayoutStorageKey(tenantId));
    if (raw) {
      return normalizeDashboardLayoutItems(JSON.parse(raw));
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_DASHBOARD_WIDGET_LAYOUT.map((item) => ({ ...item }));
}

export async function saveTenantDashboardLayout(
  tenantId: string,
  items: DashboardWidgetLayoutItem[],
  updatedBy?: string
): Promise<void> {
  const cleanTenant = (tenantId || 'default_tenant').trim() || 'default_tenant';
  const normalized = normalizeDashboardLayoutItems(items);
  try {
    localStorage.setItem(
      getDashboardLayoutStorageKey(cleanTenant),
      JSON.stringify(normalized)
    );
  } catch {
    // ignore storage quota errors
  }

  try {
    await fetch('/api/saas/dashboard-layout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenantId: cleanTenant,
        items: normalized,
        updatedBy: updatedBy || undefined,
      }),
    });
  } catch {
    // fallback already saved in localStorage
  }
}

export interface DashboardLayoutToolbarProps {
  tenantId?: string;
  tenantName: string;
  isEditMode: boolean;
  onToggleEditMode: () => void;
  layoutItems: DashboardWidgetLayoutItem[];
  onToggleWidgetVisibility: (id: DashboardWidgetId) => void;
  onReorderWidgets?: (nextItems: DashboardWidgetLayoutItem[]) => void;
  onToggleColSpan?: (id: DashboardWidgetId) => void;
  onResetDefault: () => void;
}

export const DashboardLayoutToolbar: React.FC<DashboardLayoutToolbarProps> = ({
  tenantId,
  tenantName,
  isEditMode,
  onToggleEditMode,
  layoutItems,
  onToggleWidgetVisibility,
  onReorderWidgets,
  onToggleColSpan,
  onResetDefault,
}) => {
  const [toolbarDragId, setToolbarDragId] = React.useState<DashboardWidgetId | null>(null);
  const [toolbarDragOverId, setToolbarDragOverId] = React.useState<DashboardWidgetId | null>(null);

  const sortedItems = React.useMemo(
    () => [...layoutItems].sort((a, b) => a.order - b.order),
    [layoutItems]
  );
  const visibleCount = sortedItems.filter((i) => i.visible).length;
  const hiddenItems = sortedItems.filter((i) => !i.visible);

  const handleToolbarReorderDrop = (targetId: DashboardWidgetId, e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    let transferId = '';
    try {
      transferId = e.dataTransfer.getData('text/plain') || '';
    } catch {
      // ignore
    }
    const sourceId = (toolbarDragId || transferId) as DashboardWidgetId;
    setToolbarDragId(null);
    setToolbarDragOverId(null);
    if (!sourceId || sourceId === targetId || !onReorderWidgets) return;
    const list = [...sortedItems];
    const fromIdx = list.findIndex((it) => it.id === sourceId);
    const toIdx = list.findIndex((it) => it.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    onReorderWidgets(list.map((it, idx) => ({ ...it, order: idx })));
  };

  const handleMoveItemStep = (id: DashboardWidgetId, direction: 'up' | 'down') => {
    if (!onReorderWidgets) return;
    const list = [...sortedItems];
    const idx = list.findIndex((it) => it.id === id);
    if (idx === -1) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(idx, 1);
    list.splice(targetIdx, 0, moved);
    onReorderWidgets(list.map((it, i) => ({ ...it, order: i })));
  };

  return (
    <div
      className={`rounded-xl border p-3.5 transition-colors ${
        isEditMode
          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 dark:border-blue-600'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`p-2 rounded-lg shrink-0 ${
              isEditMode
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-slate-900 dark:text-white">
                Configurateur de Disposition du Tableau de Bord
              </span>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {visibleCount}/{sortedItems.length} widgets affichés
              </span>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span
                className="text-slate-500 dark:text-slate-400 truncate max-w-[260px]"
                title={tenantId ? `Clé LocalStorage : mep_${tenantId}_dashboard_widget_layout_v1` : undefined}
              >
                Entreprise : {tenantName}
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                Sauvegarde auto LocalStorage
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isEditMode
                ? 'Glissez-déposez les widgets dans la liste ci-dessous ou directement sur la grille, masquez/affichez les blocs et ajustez leur largeur (100% ou 50%). Chaque modification est sauvegardée automatiquement pour cette entreprise.'
                : 'Personnalisez l’ordre et l’affichage des widgets de votre tableau de bord par glisser-déposer (sauvegarde automatique par entreprise).'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isEditMode && (
            <button
              type="button"
              onClick={onResetDefault}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Réinitialiser par défaut</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleEditMode}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              isEditMode
                ? 'bg-blue-600 hover:bg-blue-500 text-white'
                : 'border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100'
            }`}
          >
            {isEditMode ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Terminer la configuration</span>
              </>
            ) : (
              <>
                <GripVertical className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Configurer la disposition</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isEditMode && (
        <div className="mt-3 pt-3 border-t border-blue-200/80 dark:border-blue-800/70 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              Ordre &amp; Visibilité des Widgets (glisser-déposer pour réorganiser) :
            </span>
            {hiddenItems.length > 0 && (
              <span className="font-medium text-amber-700 dark:text-amber-300">
                {hiddenItems.length} widget(s) masqué(s)
              </span>
            )}
          </div>

          <LayoutGroup id="dashboard-toolbar-widget-order-list">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {sortedItems.map((widget, idx) => {
                const isToolbarTarget =
                  toolbarDragOverId === widget.id && toolbarDragId !== widget.id;
                return (
                  <motion.div
                    key={widget.id}
                    layout="position"
                    transition={{
                      layout: {
                        type: 'spring',
                        stiffness: 420,
                        damping: 34,
                        mass: 0.75,
                      },
                    }}
                    data-testid={`toolbar-layout-widget-row-${widget.id}`}
                  >
                    <div
                      draggable={Boolean(onReorderWidgets)}
                      onDragStart={(e) => {
                        setToolbarDragId(widget.id);
                        try {
                          e.dataTransfer.setData('text/plain', widget.id);
                          e.dataTransfer.effectAllowed = 'move';
                        } catch {
                          // ignore
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (toolbarDragOverId !== widget.id) {
                          setToolbarDragOverId(widget.id);
                        }
                      }}
                      onDragLeave={() => {
                        if (toolbarDragOverId === widget.id) {
                          setToolbarDragOverId(null);
                        }
                      }}
                      onDrop={(e) => handleToolbarReorderDrop(widget.id, e)}
                      onDragEnd={() => {
                        setToolbarDragId(null);
                        setToolbarDragOverId(null);
                      }}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                        isToolbarTarget
                          ? 'border-blue-600 bg-blue-100/70 dark:bg-blue-900/50 ring-1 ring-blue-500'
                          : widget.visible
                          ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                          : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-950/60 opacity-75'
                      }`}
                    >
                  <div className="flex items-center gap-2 min-w-0 cursor-grab active:cursor-grabbing">
                    <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-mono text-[10px] font-bold text-blue-600 dark:text-blue-400 w-5 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {widget.title}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {widget.category}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {onReorderWidgets && (
                      <>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveItemStep(widget.id, 'up')}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 text-slate-600 dark:text-slate-300 cursor-pointer"
                          title="Monter ce widget"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx >= sortedItems.length - 1}
                          onClick={() => handleMoveItemStep(widget.id, 'down')}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 text-slate-600 dark:text-slate-300 cursor-pointer"
                          title="Descendre ce widget"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </>
                    )}
                    {onToggleColSpan && (
                      <button
                        type="button"
                        onClick={() => onToggleColSpan(widget.id)}
                        className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10px] font-mono text-slate-700 dark:text-slate-200 cursor-pointer"
                        title="Basculer largeur 100% / 50%"
                      >
                        {widget.colSpan === 'half' ? '50%' : '100%'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleWidgetVisibility(widget.id)}
                      className={`px-2 py-1 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        widget.visible
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300'
                          : 'bg-blue-600 hover:bg-blue-500 text-white'
                      }`}
                      title={widget.visible ? 'Masquer ce widget' : 'Afficher ce widget'}
                    >
                      {widget.visible ? (
                        <>
                          <Eye className="w-3 h-3" />
                          <span>Visible</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3 h-3" />
                          <span>Masqué</span>
                        </>
                      )}
                    </button>
                  </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </LayoutGroup>
        </div>
      )}
    </div>
  );
};

export interface DashboardDraggableWidgetFrameProps {
  item: DashboardWidgetLayoutItem;
  displayIndex: number;
  totalVisibleCount: number;
  isEditMode: boolean;
  isDragging: boolean;
  isDragTarget: boolean;
  onDragStart: (id: DashboardWidgetId, e: React.DragEvent<HTMLDivElement>) => void;
  onDragOver: (id: DashboardWidgetId, e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave: (id: DashboardWidgetId) => void;
  onDrop: (targetId: DashboardWidgetId, e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  onMoveDirection: (id: DashboardWidgetId, direction: 'up' | 'down') => void;
  onToggleColSpan: (id: DashboardWidgetId) => void;
  onToggleVisibility: (id: DashboardWidgetId) => void;
  children: React.ReactNode;
}

export const DashboardDraggableWidgetFrame: React.FC<DashboardDraggableWidgetFrameProps> = ({
  item,
  displayIndex,
  totalVisibleCount,
  isEditMode,
  isDragging,
  isDragTarget,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onMoveDirection,
  onToggleColSpan,
  onToggleVisibility,
  children,
}) => {
  const colClass = item.colSpan === 'half' ? 'xl:col-span-6' : 'xl:col-span-12';
  const prefersReducedMotion = useReducedMotion();
  const [isFullscreen, setIsFullscreen] = useState(false);

  const staggerDelaySeconds = prefersReducedMotion
    ? 0
    : Math.min(0.06 + displayIndex * 0.05, 0.7);

  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsFullscreen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen]);

  const fullscreenPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {isFullscreen && (
              <motion.div
                key={`frame-fullscreen-backdrop-${item.id}`}
                data-testid={`dashboard-widget-fullscreen-overlay-${item.id}`}
                role="dialog"
                aria-modal="true"
                aria-label={`Mode plein écran : ${item.title}`}
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: 'easeOut' }}
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    setIsFullscreen(false);
                  }
                }}
                className="fixed inset-0 z-[9990] bg-slate-950/75 backdrop-blur-xs p-3 sm:p-6 flex flex-col"
              >
                <motion.div
                  initial={
                    prefersReducedMotion
                      ? false
                      : { opacity: 0, y: 20, scale: 0.985 }
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: 14, scale: 0.985 }
                  }
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.24,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="w-full h-full max-w-[1680px] mx-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shadow-2xl flex flex-col overflow-hidden"
                >
                  <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 shrink-0">
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                        {item.title}
                      </h2>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                        <span className="truncate">{item.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>Affichage agrandi plein écran</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">Échap pour quitter</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        data-testid={`dashboard-widget-exit-fullscreen-btn-${item.id}`}
                        onClick={() => setIsFullscreen(false)}
                        className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>Réduire</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsFullscreen(false)}
                        aria-label="Fermer le mode plein écran"
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
                    {children}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <>
      <motion.div
        layout={prefersReducedMotion ? false : true}
        initial={prefersReducedMotion ? false : { opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
        transition={{
          layout: prefersReducedMotion
            ? { duration: 0 }
            : { type: 'spring', stiffness: 360, damping: 32, mass: 0.85 },
          opacity: { duration: prefersReducedMotion ? 0 : 0.36, delay: staggerDelaySeconds },
          y: {
            duration: prefersReducedMotion ? 0 : 0.42,
            delay: staggerDelaySeconds,
            ease: [0.22, 1, 0.36, 1],
          },
        }}
        data-dashboard-widget-id={item.id}
        data-dashboard-widget-stagger={displayIndex}
        data-motion-layout-widget={item.id}
        className={`col-span-1 ${colClass} min-w-0`}
      >
        <div
          draggable={isEditMode}
          onDragStart={(e) => {
            if (!isEditMode) return;
            onDragStart(item.id, e);
          }}
          onDragOver={(e) => {
            if (!isEditMode) return;
            onDragOver(item.id, e);
          }}
          onDragLeave={() => {
            if (!isEditMode) return;
            onDragLeave(item.id);
          }}
          onDrop={(e) => {
            if (!isEditMode) return;
            onDrop(item.id, e);
          }}
          onDragEnd={onDragEnd}
          className={`min-w-0 transition-colors duration-200 ${
            isEditMode
              ? `rounded-xl p-2 border-2 border-dashed ${
                  isDragTarget
                    ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30 ring-2 ring-blue-500/30'
                    : isDragging
                    ? 'opacity-45 border-slate-400 dark:border-slate-600'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-950/40 hover:border-blue-400'
                }`
              : ''
          }`}
        >
          <motion.div
            layout={prefersReducedMotion ? false : 'position'}
            data-dashboard-slideup-widget={item.id}
            className="space-y-2"
          >
          {isEditMode ? (
            <div className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white flex flex-wrap items-center justify-between gap-2 cursor-grab active:cursor-grabbing select-none">
              <div className="flex items-center gap-2 min-w-0">
                <GripVertical className="w-4 h-4 text-blue-400 shrink-0" />
                <span className="font-mono tabular-nums text-[11px] font-bold text-blue-300 shrink-0">
                  {String(displayIndex + 1).padStart(2, '0')}
                </span>
                <span className="text-xs font-semibold truncate">{item.title}</span>
                <span className="hidden sm:inline text-[11px] text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="hidden sm:inline text-[11px] text-slate-400 truncate">
                  {item.category}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid={`dashboard-widget-fullscreen-btn-${item.id}`}
                  onClick={() => setIsFullscreen(true)}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 dark:bg-slate-900 dark:hover:bg-slate-700 border border-slate-700 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  title={`Agrandir « ${item.title} » en plein écran`}
                >
                  <Maximize2 className="w-3 h-3 text-sky-400" />
                  <span>Plein écran</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleColSpan(item.id)}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 dark:bg-slate-900 dark:hover:bg-slate-700 border border-slate-700 text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  title="Basculer entre pleine largeur (100%) et demi-largeur (2 colonnes)"
                >
                  {item.colSpan === 'half' ? (
                    <>
                      <Columns2 className="w-3 h-3 text-indigo-400" />
                      <span>50%</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3 h-3 text-emerald-400" />
                      <span>100%</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={displayIndex === 0}
                  onClick={() => onMoveDirection(item.id, 'up')}
                  className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
                  title="Déplacer vers le haut"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={displayIndex >= totalVisibleCount - 1}
                  onClick={() => onMoveDirection(item.id, 'down')}
                  className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer"
                  title="Déplacer vers le bas"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleVisibility(item.id)}
                  className="p-1.5 rounded bg-slate-800 hover:bg-rose-600 text-slate-200 cursor-pointer"
                  title="Masquer ce widget"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="px-0.5 flex items-center justify-between gap-2 print:hidden">
              <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-600 dark:text-slate-300 truncate">
                  {item.title}
                </span>
                <span aria-hidden="true" className="hidden sm:inline text-slate-400">
                  ·
                </span>
                <span className="hidden sm:inline truncate">{item.category}</span>
              </div>

              <button
                type="button"
                data-testid={`dashboard-widget-fullscreen-btn-${item.id}`}
                onClick={() => setIsFullscreen(true)}
                aria-label={`Afficher en plein écran : ${item.title}`}
                title={`Agrandir « ${item.title} » en plein écran`}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <Maximize2 className="w-3 h-3 shrink-0" />
                <span>Plein écran</span>
              </button>
            </div>
          )}

          {isFullscreen ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 px-5 py-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-2 min-w-0">
                <Maximize2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="truncate font-medium">
                  « {item.title} » est actuellement affiché en mode plein écran.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Restaurer ici</span>
              </button>
            </div>
          ) : (
            <div className="space-y-6">{children}</div>
          )}
          </motion.div>
        </div>
      </motion.div>

      {fullscreenPortal}
    </>
  );
};
