import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  BarChart3,
  Download,
  History,
  Layers,
  PackageMinus,
  Search,
  ShoppingCart,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import { ExportablePayslip, ExportableProject } from '../utils/exporters';
import type {
  AuditTraceRecord,
  EmployeeRecord,
  PurchaseOrderRecord,
  StockMovementRecord,
} from './ErpModules';

export type ProjectBudgetCostEventKind = 'budget' | 'actual_cost';

export interface ProjectBudgetCostHistoryEntry {
  id: string;
  projectId: string;
  projectName: string;
  timestamp: string;
  eventKind: ProjectBudgetCostEventKind;
  sourceLabel: string;
  reference: string;
  previousValue: number;
  newValue: number;
  deltaAmount: number;
  actorName: string;
  actorRole: string;
  notes: string;
}

export interface CustomRubriqueCostRecord {
  id: string;
  projectId: string;
  rubriqueName: string;
  tradeCategory: string;
  initialQuoteSuppliesHT: number;
  initialQuoteLaborHT: number;
  actualSuppliesHT: number;
  actualLaborHT: number;
  notes: string;
  updatedAt: string;
  authorName?: string;
  authorRole?: string;
}

const PROJECT_SERIES_COLORS = [
  '#1D4ED8',
  '#059669',
  '#F97316',
  '#7C3AED',
  '#0284C7',
  '#DC2626',
  '#D97706',
  '#0D9488',
  '#4F46E5',
  '#BE185D',
];

export function getProjectBudgetCostHistoryStorageKey(tenantId: string): string {
  const safeTenant = (tenantId || 'default_tenant').trim() || 'default_tenant';
  return `mep_${safeTenant}_project_budget_cost_history_v1`;
}

export function loadProjectBudgetCostHistory(
  tenantId: string
): ProjectBudgetCostHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getProjectBudgetCostHistoryStorageKey(tenantId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProjectBudgetCostHistory(
  tenantId: string,
  entries: ProjectBudgetCostHistoryEntry[]
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      getProjectBudgetCostHistoryStorageKey(tenantId),
      JSON.stringify(entries.slice(0, 1000))
    );
  } catch {
    // ignore storage quota errors
  }
}

function normalizeTextKey(val?: string): string {
  return (val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function extractMonthKey(rawDate?: string): string | null {
  if (!rawDate) return null;
  const trimmed = rawDate.trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}`;
  const frMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (frMatch) return `${frMatch[3]}-${frMatch[2]}`;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
  }
  return null;
}

function extractIsoDateKey(rawDate?: string): string {
  if (!rawDate) return new Date().toISOString().slice(0, 10);
  const trimmed = rawDate.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const frMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (frMatch) return `${frMatch[3]}-${frMatch[2]}-${frMatch[1]}`;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function formatMonthShortLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 0 || m > 11) return monthKey;
  const d = new Date(y, m, 1);
  return d
    .toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' })
    .replace('.', '');
}

function computeStockMovementCost(m: StockMovementRecord): number {
  const explicitTotal = Number(m.totalValue);
  if (Number.isFinite(explicitTotal) && explicitTotal > 0) return explicitTotal;
  const qty = Math.max(0, Number(m.quantity) || 0);
  const unitCost = Math.max(0, Number(m.unitCostHT ?? m.unitCost) || 0);
  return qty * unitCost;
}

function computePurchaseOrderCost(po: PurchaseOrderRecord): number {
  const ttc = Number(po.totalTTC);
  if (Number.isFinite(ttc) && ttc > 0) return ttc;
  const ht = Number(po.totalHT);
  if (Number.isFinite(ht) && ht > 0) return ht;
  const fallbackAmt = Number((po as unknown as { totalAmount?: number; amount?: number }).totalAmount ?? (po as unknown as { amount?: number }).amount ?? 0);
  if (Number.isFinite(fallbackAmt) && fallbackAmt > 0) return fallbackAmt;
  if (Array.isArray(po.lines) && po.lines.length > 0) {
    return po.lines.reduce(
      (sum, l) =>
        sum +
        (Number(l.qtyOrdered ?? l.qty ?? 0) || 0) *
          (Number(l.unitPriceHT ?? l.unitPrice ?? 0) || 0),
      0
    );
  }
  if (Array.isArray(po.items) && po.items.length > 0) {
    return po.items.reduce(
      (sum, it) => sum + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0),
      0
    );
  }
  return 0;
}

/* ============================================================================
   1. WIDGET GRAPHIQUE EN BARRES EMPILÉES : DÉPENSES RÉELLES PAR PROJET MOIS/MOIS
   (Utilisant stockMovements [OUT] + purchaseOrders)
   ============================================================================ */
export interface MonthlyProjectExpensesStackedBarWidgetProps {
  projects: ExportableProject[];
  allProjectsCount?: number;
  stockMovements: StockMovementRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  currency: Currency;
  dateStart?: string;
  dateEnd?: string;
  selectedProjectFilter?: string;
  onSelectProjectFilter?: (projectId: string) => void;
  onNavigateWarehouse?: () => void;
}

export const MonthlyProjectExpensesStackedBarWidget: React.FC<
  MonthlyProjectExpensesStackedBarWidgetProps
> = ({
  projects,
  stockMovements,
  purchaseOrders,
  currency,
  dateStart,
  dateEnd,
  selectedProjectFilter = 'all',
  onSelectProjectFilter,
  onNavigateWarehouse,
}) => {
  const [sourceMode, setSourceMode] = useState<'all' | 'stock' | 'purchase_orders'>('all');
  const [horizonMonths, setHorizonMonths] = useState<6 | 12>(6);

  const analytics = useMemo(() => {
    const projectById = new Map<string, ExportableProject>();
    const projectByName = new Map<string, ExportableProject>();
    projects.forEach((p) => {
      projectById.set(p.id, p);
      projectByName.set(normalizeTextKey(p.name), p);
    });

    const isRestrictedToVisibleProjects =
      projects.length > 0 && selectedProjectFilter !== 'all';

    const resolveTargetProject = (
      rawProjId?: string,
      rawProjName?: string
    ): { key: string; name: string; projectId?: string } | null => {
      if (rawProjId && projectById.has(rawProjId)) {
        const matched = projectById.get(rawProjId)!;
        return { key: `proj_${matched.id}`, name: matched.name, projectId: matched.id };
      }
      const normName = normalizeTextKey(rawProjName);
      if (normName && projectByName.has(normName)) {
        const matched = projectByName.get(normName)!;
        return { key: `proj_${matched.id}`, name: matched.name, projectId: matched.id };
      }
      // When dashboard project/client filters are active, ignore unrelated transactions
      if (isRestrictedToVisibleProjects || projects.length === 0) {
        if (isRestrictedToVisibleProjects) return null;
      }
      if (rawProjName && rawProjName.trim()) {
        // If user filtered by date or client and project list is a subset, skip non-matching projects only if filter narrowed projects
        return {
          key: `ext_${normalizeTextKey(rawProjName).replace(/\s+/g, '_')}`,
          name: rawProjName.trim(),
        };
      }
      return {
        key: 'general_ops',
        name: 'Frais Généraux / Magasin Central',
      };
    };

    const startMonth = dateStart ? extractMonthKey(dateStart) : null;
    const endMonth = dateEnd ? extractMonthKey(dateEnd) : null;

    interface MonthlyProjectAccumulator {
      monthKey: string;
      stockTotal: number;
      poTotal: number;
      bySeries: Record<string, number>;
    }

    const monthBucketsMap = new Map<string, MonthlyProjectAccumulator>();
    const seriesTotals = new Map<
      string,
      { key: string; name: string; projectId?: string; total: number }
    >();

    const registerExpense = (
      rawDate: string | undefined,
      rawProjId: string | undefined,
      rawProjName: string | undefined,
      amount: number,
      kind: 'stock' | 'po'
    ) => {
      if (amount <= 0) return;
      const isoDate = extractIsoDateKey(rawDate);
      if (dateStart && isoDate < dateStart) return;
      if (dateEnd && isoDate > dateEnd) return;

      const mKey = extractMonthKey(isoDate);
      if (!mKey) return;
      if (startMonth && mKey < startMonth) return;
      if (endMonth && mKey > endMonth) return;

      const target = resolveTargetProject(rawProjId, rawProjName);
      if (!target) return;

      let acc = monthBucketsMap.get(mKey);
      if (!acc) {
        acc = { monthKey: mKey, stockTotal: 0, poTotal: 0, bySeries: {} };
        monthBucketsMap.set(mKey, acc);
      }

      if (kind === 'stock') {
        acc.stockTotal += amount;
      } else {
        acc.poTotal += amount;
      }
      acc.bySeries[target.key] = (acc.bySeries[target.key] || 0) + amount;

      const existingSeries = seriesTotals.get(target.key);
      if (existingSeries) {
        existingSeries.total += amount;
      } else {
        seriesTotals.set(target.key, {
          key: target.key,
          name: target.name,
          projectId: target.projectId,
          total: amount,
        });
      }
    };

    if (sourceMode === 'all' || sourceMode === 'stock') {
      stockMovements.forEach((mov) => {
        if (mov.movementType !== 'OUT') return;
        const cost = computeStockMovementCost(mov);
        registerExpense(mov.date, mov.projectId, mov.projectName, cost, 'stock');
      });
    }

    if (sourceMode === 'all' || sourceMode === 'purchase_orders') {
      purchaseOrders.forEach((po) => {
        if (po.status === 'cancelled') return;
        const cost = computePurchaseOrderCost(po);
        registerExpense(
          po.date || po.orderDate || po.issueDate,
          po.projectId,
          po.projectName,
          cost,
          'po'
        );
      });
    }

    // Build continuous month timeline covering last horizonMonths (or active date range)
    const timelineKeys: string[] = [];
    if (startMonth && endMonth && startMonth <= endMonth) {
      const [sy, sm] = startMonth.split('-').map(Number);
      const [ey, em] = endMonth.split('-').map(Number);
      let cy = sy;
      let cm = sm;
      let guard = 0;
      while ((cy < ey || (cy === ey && cm <= em)) && guard < 24) {
        timelineKeys.push(`${cy}-${String(cm).padStart(2, '0')}`);
        cm += 1;
        if (cm > 12) {
          cm = 1;
          cy += 1;
        }
        guard += 1;
      }
    } else {
      const now = new Date();
      for (let i = horizonMonths - 1; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        timelineKeys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      }
      // Include any historical/future months present in the filtered data if timeline has gaps
      Array.from(monthBucketsMap.keys()).forEach((k) => {
        if (!timelineKeys.includes(k)) {
          timelineKeys.push(k);
        }
      });
      timelineKeys.sort();
      if (timelineKeys.length > horizonMonths) {
        timelineKeys.splice(0, timelineKeys.length - horizonMonths);
      }
    }

    // Keep top 7 distinct projects cleanly stacked + group rare tail into "Autres projets" if needed
    const sortedSeries = Array.from(seriesTotals.values()).sort((a, b) => b.total - a.total);
    const maxSeries = 7;
    const primarySeries = sortedSeries.slice(0, maxSeries).map((s, idx) => ({
      ...s,
      color: PROJECT_SERIES_COLORS[idx % PROJECT_SERIES_COLORS.length],
    }));
    const overflowSeries = sortedSeries.slice(maxSeries);
    const hasOverflow = overflowSeries.length > 0;
    const overflowKey = 'other_projects_grouped';

    const activeSeriesList = hasOverflow
      ? [
          ...primarySeries,
          {
            key: overflowKey,
            name: `Autres projets (${overflowSeries.length})`,
            projectId: undefined,
            total: overflowSeries.reduce((sum, x) => sum + x.total, 0),
            color: '#64748B',
          },
        ]
      : primarySeries;

    let totalStockOut = 0;
    let totalPurchaseOrders = 0;
    let grandTotal = 0;

    const chartData = timelineKeys.map((mKey) => {
      const acc = monthBucketsMap.get(mKey);
      const row: Record<string, string | number> = {
        monthKey: mKey,
        monthLabel: formatMonthShortLabel(mKey),
        monthTotal: 0,
      };
      let rowSum = 0;
      activeSeriesList.forEach((s) => {
        let val = 0;
        if (s.key === overflowKey) {
          val = overflowSeries.reduce((sum, ov) => sum + (acc?.bySeries[ov.key] || 0), 0);
        } else {
          val = acc?.bySeries[s.key] || 0;
        }
        const rounded = Math.round(val);
        row[s.key] = rounded;
        rowSum += rounded;
      });
      row.monthTotal = rowSum;
      if (acc) {
        totalStockOut += acc.stockTotal;
        totalPurchaseOrders += acc.poTotal;
      }
      grandTotal += rowSum;
      return row;
    });

    const topSpender = sortedSeries[0] || null;

    return {
      chartData,
      series: activeSeriesList,
      totalStockOut,
      totalPurchaseOrders,
      grandTotal,
      topSpender,
    };
  }, [projects, stockMovements, purchaseOrders, sourceMode, horizonMonths, dateStart, dateEnd, selectedProjectFilter]);

  const hasAnyExpense = analytics.grandTotal > 0 && analytics.series.length > 0;

  return (
    <section
      data-testid="monthly-project-expenses-stacked-bar-widget"
      className="dashboard-widget-card surface-card-fluid rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 transition-all duration-200 ease-out hover:translate-y-[-4px] hover:shadow-lg motion-reduce:hover:translate-y-0"
    >
      {/* En-tête + Contrôles interactifs */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Sorties de Stock &amp; Bons de Commande</span>
              <span aria-hidden="true">·</span>
              <span>Ventilation Empilée Mensuelle</span>
              {(dateStart || dateEnd) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                    {dateStart || '...'} → {dateEnd || '...'}
                  </span>
                </>
              )}
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
              Dépenses Réelles Mensuelles Comparées par Projet (Barres Empilées)
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Sélecteur de source de données */}
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'all', label: 'Tout (Stock + Achats)' },
                { id: 'stock', label: 'Sorties Stock' },
                { id: 'purchase_orders', label: 'Bons de Commande' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSourceMode(opt.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  sourceMode === opt.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Sélecteur d'horizon si aucune plage fixe n'est appliquée */}
          {!dateStart && !dateEnd && (
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              {([6, 12] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setHorizonMonths(m)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    horizonMonths === m
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {m} mois
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bandeau KPI chiffré en police tabulaire */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Total Dépenses Réelles</span>
            <Wallet className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(analytics.grandTotal, currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {analytics.series.length} projet(s) imputé(s)
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Sorties Stock (OUT)</span>
            <PackageMinus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(analytics.totalStockOut, currency)}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {analytics.grandTotal > 0
              ? `${Math.round((analytics.totalStockOut / analytics.grandTotal) * 100)}% du total`
              : '0% du total'}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Achats Fournisseurs (BC)</span>
            <ShoppingCart className="w-3.5 h-3.5 text-orange-500" />
          </div>
          <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-orange-600 dark:text-orange-400">
            {formatCurrency(analytics.totalPurchaseOrders, currency)}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {analytics.grandTotal > 0
              ? `${Math.round((analytics.totalPurchaseOrders / analytics.grandTotal) * 100)}% du total`
              : '0% du total'}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Projet le Plus Dépensier</span>
            <TrendingUp className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white truncate">
            {analytics.topSpender ? analytics.topSpender.name : 'Aucune donnée'}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
            {analytics.topSpender
              ? formatCurrency(analytics.topSpender.total, currency)
              : formatCurrency(0, currency)}
          </div>
        </div>
      </div>

      {/* Corps du Graphique Recharts BarChart empilé */}
      {hasAnyExpense ? (
        <div className="space-y-3">
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.chartData}
                margin={{ top: 12, right: 16, left: 4, bottom: 6 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" opacity={0.22} />
                <XAxis
                  dataKey="monthLabel"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickFormatter={(v) =>
                    v >= 1000000
                      ? `${(v / 1000000).toFixed(1)}M`
                      : v >= 1000
                      ? `${Math.round(v / 1000)}k`
                      : String(v)
                  }
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatCurrency(Number(value) || 0, currency),
                    String(name || ''),
                  ]}
                  labelFormatter={(label, payload) => {
                    const row = payload?.[0]?.payload as { monthTotal?: number } | undefined;
                    const monthTot = Number(row?.monthTotal || 0);
                    return `${String(label)} — Total mois : ${formatCurrency(monthTot, currency)}`;
                  }}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '10px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }}
                  onClick={(entry) => {
                    if (!onSelectProjectFilter) return;
                    const matchedSeries = analytics.series.find(
                      (s) => s.name === entry.value || s.key === entry.dataKey
                    );
                    if (matchedSeries?.projectId) {
                      onSelectProjectFilter(
                        selectedProjectFilter === matchedSeries.projectId
                          ? 'all'
                          : matchedSeries.projectId
                      );
                    }
                  }}
                />
                {analytics.series.map((series, sIdx) => (
                  <Bar
                    key={series.key}
                    dataKey={series.key}
                    name={series.name}
                    stackId="projectExpenses"
                    fill={series.color}
                    radius={sIdx === analytics.series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                    className={series.projectId && onSelectProjectFilter ? 'cursor-pointer' : ''}
                    onClick={() => {
                      if (series.projectId && onSelectProjectFilter) {
                        onSelectProjectFilter(
                          selectedProjectFilter === series.projectId ? 'all' : series.projectId
                        );
                      }
                    }}
                    isAnimationActive={true}
                    animationDuration={650}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Sources consolidées : {stockMovements.filter((m) => m.movementType === 'OUT').length}{' '}
              sortie(s) de stock et {purchaseOrders.filter((p) => p.status !== 'cancelled').length}{' '}
              bon(s) de commande fournisseur actifs.
            </span>
            {onSelectProjectFilter && (
              <span>Cliquez sur une barre ou un nom en légende pour isoler un projet.</span>
            )}
          </div>
        </div>
      ) : (
        <div className="py-12 px-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex flex-col items-center justify-center text-center space-y-2.5">
          <BarChart3 className="w-8 h-8 text-slate-400" />
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Aucune dépense réelle enregistrée sur cette période
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
            Les sorties de magasin (Bons de Sortie / BCI) et Bons de Commande associés à vos projets apparaîtront automatiquement ici mois par mois.
          </p>
          {onNavigateWarehouse && (
            <button
              type="button"
              onClick={onNavigateWarehouse}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Ouvrir Magasin &amp; Commandes
            </button>
          )}
        </div>
      )}
    </section>
  );
};

/* ============================================================================
   2. MODAL : HISTORIQUE COMPLET BUDGET ALLOUÉ & COÛTS RÉELS IMPUTÉS D'UN PROJET
   ============================================================================ */
export interface ProjectBudgetAndCostHistoryModalProps {
  project: ExportableProject | null;
  onClose: () => void;
  currency: Currency;
  storedHistoryEntries: ProjectBudgetCostHistoryEntry[];
  stockMovements: StockMovementRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  payslips: ExportablePayslip[];
  employees: EmployeeRecord[];
  customRubriqueCostEntries: CustomRubriqueCostRecord[];
  auditTraces: AuditTraceRecord[];
  onTriggerToast?: (msg: string) => void;
}

interface TimelineRow {
  id: string;
  timestamp: string;
  sortMs: number;
  eventKind: ProjectBudgetCostEventKind;
  sourceLabel: string;
  reference: string;
  previousValue: number | null;
  newValue: number;
  deltaAmount: number;
  actorName: string;
  actorRole: string;
  notes: string;
  runningBudgetAfter: number;
  runningActualCostAfter: number;
}

export const ProjectBudgetAndCostHistoryModal: React.FC<
  ProjectBudgetAndCostHistoryModalProps
> = ({
  project,
  onClose,
  currency,
  storedHistoryEntries,
  stockMovements,
  purchaseOrders,
  payslips,
  employees,
  customRubriqueCostEntries,
  auditTraces,
  onTriggerToast,
}) => {
  const [filterKind, setFilterKind] = useState<'all' | 'budget' | 'actual_cost'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (!project) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [project, onClose]);

  const timelineAnalysis = useMemo(() => {
    if (!project) {
      return {
        rows: [] as TimelineRow[],
        initialBudget: 0,
        currentBudget: 0,
        totalActualCosts: 0,
        budgetCount: 0,
        actualCostCount: 0,
        variance: 0,
      };
    }

    const pNormName = normalizeTextKey(project.name);
    const matchesProject = (id?: string, name?: string) =>
      (id && id === project.id) || (name && normalizeTextKey(name) === pNormName);

    const rawEvents: Array<Omit<TimelineRow, 'runningBudgetAfter' | 'runningActualCostAfter'>> = [];

    // A. Modifications explicitement tracées du budget alloué & ajustements manuels des coûts
    const explicitForProject = storedHistoryEntries.filter((e) =>
      matchesProject(e.projectId, e.projectName)
    );
    explicitForProject.forEach((e) => {
      const ms = new Date(e.timestamp).getTime();
      rawEvents.push({
        id: e.id,
        timestamp: e.timestamp,
        sortMs: Number.isFinite(ms) ? ms : 0,
        eventKind: e.eventKind,
        sourceLabel: e.sourceLabel,
        reference: e.reference,
        previousValue: e.previousValue,
        newValue: e.newValue,
        deltaAmount: e.deltaAmount,
        actorName: e.actorName,
        actorRole: e.actorRole,
        notes: e.notes,
      });
    });

    // Si aucune entrée explicite de création budgétaire n'existe encore (projet créé antérieurement),
    // reconstituer le point initial à partir des traces d'audit ou du budget actuel du projet
    const hasInitialBudgetEntry = explicitForProject.some((e) => e.eventKind === 'budget');
    if (!hasInitialBudgetEntry) {
      const matchingAudit = auditTraces.find(
        (tr) =>
          tr.module === 'PROJET' &&
          normalizeTextKey(tr.reference) === pNormName &&
          (tr.action.includes('CRÉATION') || tr.action.includes('MODIFICATION'))
      );
      const fallbackDate =
        matchingAudit?.timestamp ||
        (project.startDate ? `${project.startDate}T09:00:00.000Z` : new Date().toISOString());
      const ms = new Date(fallbackDate).getTime();
      rawEvents.push({
        id: `init_budget_${project.id}`,
        timestamp: fallbackDate,
        sortMs: Number.isFinite(ms) ? ms : 0,
        eventKind: 'budget',
        sourceLabel: 'Budget Alloué Initial',
        reference: `PRJ-${project.id.slice(-6).toUpperCase()}`,
        previousValue: 0,
        newValue: Number(project.budget) || 0,
        deltaAmount: Number(project.budget) || 0,
        actorName: project.projectManagerName || matchingAudit?.operator || 'Direction Générale',
        actorRole: matchingAudit ? 'Audit / Direction' : 'Responsable Projet',
        notes: `Dotation budgétaire initiale du projet « ${project.name} »`,
      });
    }

    // B. Sorties de stock réelles (OUT) imputées au projet
    stockMovements
      .filter((m) => m.movementType === 'OUT' && matchesProject(m.projectId, m.projectName))
      .forEach((m) => {
        const cost = computeStockMovementCost(m);
        if (cost <= 0) return;
        const ts = m.date.length === 10 ? `${m.date}T10:00:00.000Z` : m.date;
        const ms = new Date(ts).getTime();
        rawEvents.push({
          id: `stk_${m.id}`,
          timestamp: ts,
          sortMs: Number.isFinite(ms) ? ms : Date.now(),
          eventKind: 'actual_cost',
          sourceLabel: 'Sortie Stock (OUT)',
          reference: m.voucherNumber || m.id.slice(-8).toUpperCase(),
          previousValue: null,
          newValue: cost,
          deltaAmount: cost,
          actorName: m.warehouseManagerName || m.operatorName || 'Magasinier',
          actorRole: m.tradeName || 'Magasin & Logistique',
          notes: `${m.productName} (${m.quantity} ${m.unit}) — ${m.reason || 'Consommation chantier'}`,
        });
      });

    // C. Bons de commande fournisseurs imputés au projet
    purchaseOrders
      .filter((po) => po.status !== 'cancelled' && matchesProject(po.projectId, po.projectName))
      .forEach((po) => {
        const cost = computePurchaseOrderCost(po);
        if (cost <= 0) return;
        const rawDate = po.date || po.orderDate || po.issueDate || new Date().toISOString().slice(0, 10);
        const ts = rawDate.length === 10 ? `${rawDate}T11:30:00.000Z` : rawDate;
        const ms = new Date(ts).getTime();
        rawEvents.push({
          id: `po_${po.id}`,
          timestamp: ts,
          sortMs: Number.isFinite(ms) ? ms : Date.now(),
          eventKind: 'actual_cost',
          sourceLabel: 'Bon de Commande Fournisseur',
          reference: po.poNumber || po.orderNumber || po.id.slice(-8).toUpperCase(),
          previousValue: null,
          newValue: cost,
          deltaAmount: cost,
          actorName: po.supplierName || 'Fournisseur Agréé',
          actorRole: `Statut : ${po.status.toUpperCase()}`,
          notes: po.notes || `Approvisionnement magasin ${po.warehouseName || ''}`.trim(),
        });
      });

    // D. Coûts de paie du personnel affecté au projet
    const assignedEmpIds = new Set(
      employees
        .filter((e) => matchesProject(e.assignedProjectId, e.assignedProjectName))
        .map((e) => e.id)
    );
    payslips
      .filter((ps) => {
        const psObj = ps as unknown as { employeeId?: string };
        return (
          (psObj.employeeId && assignedEmpIds.has(psObj.employeeId)) ||
          (ps.projectName && normalizeTextKey(ps.projectName) === pNormName)
        );
      })
      .forEach((ps) => {
        const cost = Number(ps.netSalary) || Number(ps.grossSalary) || 0;
        if (cost <= 0) return;
        const rawDate = ps.paidDate || ps.paymentDate || new Date().toISOString().slice(0, 10);
        const ts = rawDate.length === 10 ? `${rawDate}T16:00:00.000Z` : rawDate;
        const ms = new Date(ts).getTime();
        rawEvents.push({
          id: `pay_${ps.id}`,
          timestamp: ts,
          sortMs: Number.isFinite(ms) ? ms : Date.now(),
          eventKind: 'actual_cost',
          sourceLabel: 'Main-d’Œuvre & Paie',
          reference: ps.payslipNumber || ps.id.slice(-8).toUpperCase(),
          previousValue: null,
          newValue: cost,
          deltaAmount: cost,
          actorName: ps.employeeName,
          actorRole: ps.employeePosition || 'Personnel Affecté',
          notes: `Bulletin ${ps.period || ps.periodMonth || ''} (${ps.status})`.trim(),
        });
      });

    // E. Saisies directes par rubrique affectées à ce projet
    customRubriqueCostEntries
      .filter((rub) => rub.projectId === project.id)
      .forEach((rub) => {
        const cost = (Number(rub.actualSuppliesHT) || 0) + (Number(rub.actualLaborHT) || 0);
        if (cost <= 0) return;
        const ms = new Date(rub.updatedAt).getTime();
        rawEvents.push({
          id: `rub_${rub.id}`,
          timestamp: rub.updatedAt,
          sortMs: Number.isFinite(ms) ? ms : Date.now(),
          eventKind: 'actual_cost',
          sourceLabel: 'Imputation Rubrique Directe',
          reference: rub.rubriqueName,
          previousValue: null,
          newValue: cost,
          deltaAmount: cost,
          actorName: rub.authorName || 'Contrôle de Gestion',
          actorRole: rub.authorRole || 'Direction Technique',
          notes:
            rub.notes ||
            `Fournitures : ${formatCurrency(rub.actualSuppliesHT, currency)} · MO : ${formatCurrency(rub.actualLaborHT, currency)}`,
        });
      });

    // Trier par ordre chronologique ascendant pour calculer les cumuls courants, puis afficher du plus récent au plus ancien
    rawEvents.sort((a, b) => a.sortMs - b.sortMs);

    let runningBudget = 0;
    let runningActual = 0;
    const chronologicalRows: TimelineRow[] = rawEvents.map((ev) => {
      if (ev.eventKind === 'budget') {
        runningBudget = ev.newValue;
      } else {
        runningActual += ev.deltaAmount;
      }
      return {
        ...ev,
        runningBudgetAfter: runningBudget,
        runningActualCostAfter: runningActual,
      };
    });

    const firstBudgetEvent = chronologicalRows.find((r) => r.eventKind === 'budget');
    const initialBudget = firstBudgetEvent ? firstBudgetEvent.newValue : Number(project.budget) || 0;
    const currentBudget = Number(project.budget) || runningBudget;
    const totalActualCosts = Math.max(Number(project.spent) || 0, runningActual);

    return {
      rows: [...chronologicalRows].reverse(),
      initialBudget,
      currentBudget,
      totalActualCosts,
      budgetCount: chronologicalRows.filter((r) => r.eventKind === 'budget').length,
      actualCostCount: chronologicalRows.filter((r) => r.eventKind === 'actual_cost').length,
      variance: currentBudget - totalActualCosts,
    };
  }, [
    project,
    storedHistoryEntries,
    stockMovements,
    purchaseOrders,
    payslips,
    employees,
    customRubriqueCostEntries,
    auditTraces,
    currency,
  ]);

  const filteredRows = useMemo(() => {
    const q = normalizeTextKey(searchTerm);
    return timelineAnalysis.rows.filter((row) => {
      if (filterKind !== 'all' && row.eventKind !== filterKind) return false;
      if (!q) return true;
      return (
        normalizeTextKey(row.sourceLabel).includes(q) ||
        normalizeTextKey(row.reference).includes(q) ||
        normalizeTextKey(row.actorName).includes(q) ||
        normalizeTextKey(row.notes).includes(q)
      );
    });
  }, [timelineAnalysis.rows, filterKind, searchTerm]);

  const handleExportCsv = () => {
    if (!project) return;
    const headers = [
      'Date',
      'Type',
      'Source',
      'Reference',
      'Auteur / Tiers',
      'Avant',
      'Montant / Apres',
      'Variation',
      'Budget Alloue Cumule',
      'Couts Reels Cumules',
      'Details',
    ];
    const escapeCsv = (v: string | number | null) =>
      `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      headers.map(escapeCsv).join(';'),
      ...filteredRows.map((r) =>
        [
          new Date(r.timestamp).toLocaleString('fr-FR'),
          r.eventKind === 'budget' ? 'Budget Alloue' : 'Cout Reel Impute',
          r.sourceLabel,
          r.reference,
          `${r.actorName} (${r.actorRole})`,
          r.previousValue === null ? '' : r.previousValue,
          r.newValue,
          r.deltaAmount,
          r.runningBudgetAfter,
          r.runningActualCostAfter,
          r.notes,
        ]
          .map(escapeCsv)
          .join(';')
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Historique_Budget_Couts_${project.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onTriggerToast?.(`Historique Budget & Coûts de « ${project.name} » exporté en CSV.`);
  };

  if (!project) return null;

  const budgetDeltaTotal = timelineAnalysis.currentBudget - timelineAnalysis.initialBudget;

  return (
    <div
      data-testid="project-budget-cost-history-modal"
      className="fixed inset-0 z-[135] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête modal */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-blue-600/25 border border-blue-500/40 text-blue-300 shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                <span>Piste d&apos;Audit Budgétaire &amp; Financière</span>
                <span aria-hidden="true">·</span>
                <span>{project.clientName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{timelineAnalysis.rows.length} événement(s)</span>
              </div>
              <h3 className="text-base font-bold text-white truncate mt-0.5">
                Historique Budget Alloué &amp; Coûts Réels — {project.name}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exporter CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer l'historique budgétaire"
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>Fermer</span>
            </button>
          </div>
        </div>

        {/* Contenu scrollable */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {/* Strip KPI de synthèse */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Budget Alloué Actuel
              </div>
              <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatCurrency(timelineAnalysis.currentBudget, currency)}
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Initial : {formatCurrency(timelineAnalysis.initialBudget, currency)} (
                {budgetDeltaTotal >= 0 ? '+' : ''}
                {formatCurrency(budgetDeltaTotal, currency)})
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Coûts Réels Imputés Cumulés
              </div>
              <div className="mt-1 text-base font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">
                {formatCurrency(timelineAnalysis.totalActualCosts, currency)}
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {timelineAnalysis.currentBudget > 0
                  ? `${Math.round((timelineAnalysis.totalActualCosts / timelineAnalysis.currentBudget) * 100)}% du budget consommé`
                  : 'Sans plafond budgétaire'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Écart Budgétaire Restant
              </div>
              <div
                className={`mt-1 text-base font-bold font-mono tabular-nums ${
                  timelineAnalysis.variance >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {timelineAnalysis.variance >= 0 ? '+' : ''}
                {formatCurrency(timelineAnalysis.variance, currency)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {timelineAnalysis.variance >= 0 ? 'Sous plafond budgétaire' : 'Dépassement détecté'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Mouvements Enregistrés
              </div>
              <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {timelineAnalysis.rows.length} opération(s)
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {timelineAnalysis.budgetCount} budget · {timelineAnalysis.actualCostCount} coût(s)
              </div>
            </div>
          </div>

          {/* Barre de filtres & recherche */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 self-start">
              {(
                [
                  { id: 'all', label: `Tout (${timelineAnalysis.rows.length})` },
                  { id: 'budget', label: `Budget Alloué (${timelineAnalysis.budgetCount})` },
                  { id: 'actual_cost', label: `Coûts Réels Imputés (${timelineAnalysis.actualCostCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterKind(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    filterKind === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filtrer par référence, auteur, détail..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Tableau chronologique */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 text-[10px] font-bold uppercase tracking-wider border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2.5 px-3">Date &amp; Heure</th>
                    <th className="py-2.5 px-3">Nature</th>
                    <th className="py-2.5 px-3">Source &amp; Référence</th>
                    <th className="py-2.5 px-3">Auteur / Opérateur</th>
                    <th className="py-2.5 px-3 text-right">Avant → Montant / Après</th>
                    <th className="py-2.5 px-3 text-right">Variation (+/-)</th>
                    <th className="py-2.5 px-3 text-right">Cumuls Projet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                        Aucune écriture budgétaire ou d&apos;imputation de coût ne correspond à ce filtre.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => (
                      <tr
                        key={row.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {new Date(row.timestamp).toLocaleString('fr-FR', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`text-[11px] font-bold ${
                              row.eventKind === 'budget'
                                ? 'text-indigo-700 dark:text-indigo-400'
                                : 'text-blue-700 dark:text-blue-400'
                            }`}
                          >
                            {row.eventKind === 'budget' ? 'Budget Alloué' : 'Coût Réel Imputé'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 max-w-[260px]">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {row.sourceLabel} · <span className="font-mono">{row.reference}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {row.notes}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {row.actorName}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {row.actorRole}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {row.previousValue !== null ? (
                            <span>
                              <span className="text-slate-400">
                                {formatCurrency(row.previousValue, currency)}
                              </span>
                              <span className="mx-1 text-slate-400">→</span>
                              <strong className="text-slate-900 dark:text-white">
                                {formatCurrency(row.newValue, currency)}
                              </strong>
                            </span>
                          ) : (
                            <strong className="text-slate-900 dark:text-white">
                              {formatCurrency(row.newValue, currency)}
                            </strong>
                          )}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                            row.eventKind === 'budget'
                              ? row.deltaAmount >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {row.deltaAmount >= 0 ? '+' : ''}
                          {formatCurrency(row.deltaAmount, currency)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px] whitespace-nowrap">
                          <div className="text-slate-700 dark:text-slate-300">
                            Budg: {formatCurrency(row.runningBudgetAfter, currency)}
                          </div>
                          <div className="text-blue-600 dark:text-blue-400">
                            Coût: {formatCurrency(row.runningActualCostAfter, currency)}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
