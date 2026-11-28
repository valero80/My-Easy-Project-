import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';

export interface ProjectMarginChartPoint {
  monthKey: string;
  monthLabel: string;
  billedRevenue: number;
  actualCosts: number;
  monthlyGrossMargin: number;
  cumulativeGrossMargin: number;
  monthlyForecastBudget: number;
  cumulativeForecastBudget: number;
  marginRatePct: number;
}

export interface ProjectMonthlyGrossMarginLineChartProps {
  project: {
    id: string;
    name: string;
    budget?: number;
    billedAmount?: number;
    paidAmount?: number;
    spent?: number;
    progress?: number;
    dueDate?: string;
    startDate?: string;
    createdAt?: string;
    currency?: Currency | string;
  };
  documents: Array<{
    id: string;
    projectId?: string;
    projectName?: string;
    docType?: string;
    status?: string;
    issueDate?: string;
    subtotal?: number;
    totalAmount?: number;
  }>;
  stockMovements?: Array<{
    movementType?: string;
    date?: string;
    totalValue?: number;
    quantity?: number;
    unitCost?: number;
    unitCostHT?: number;
    projectId?: string;
    projectName?: string;
  }>;
  purchaseOrders?: Array<{
    status?: string;
    orderDate?: string;
    date?: string;
    createdAt?: string;
    totalTTC?: number;
    totalHT?: number;
    projectId?: string;
    projectName?: string;
  }>;
  currency: Currency;
}

function toMonthKey(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const fr = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (fr) return `${fr[3]}-${fr[2]}`;
  const d = new Date(trimmed);
  if (!Number.isNaN(d.getTime())) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  return null;
}

function monthKeyToDate(key: string): Date {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, 1);
}

function dateToMonthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(key: string): string {
  const d = monthKeyToDate(key);
  return d
    .toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' })
    .replace('.', '');
}

function formatCompactMoney(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}Md`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${sign}${Math.round(abs)}`;
}

export const ProjectMonthlyGrossMarginLineChart: React.FC<
  ProjectMonthlyGrossMarginLineChartProps
> = ({ project, documents, stockMovements = [], purchaseOrders = [], currency }) => {
  const [mode, setMode] = useState<'monthly' | 'cumulative'>('monthly');
  const effectiveCurrency = (project.currency || currency) as Currency;

  const series = useMemo<ProjectMarginChartPoint[]>(() => {
    const budgetTotal = Math.max(0, Number(project.budget) || 0);
    const revenueByMonth = new Map<string, number>();
    const costByMonth = new Map<string, number>();
    const observedKeys: string[] = [];

    const projNameNorm = (project.name || '').trim().toLowerCase();

    (documents || []).forEach((doc) => {
      if (!doc || doc.status === 'cancelled' || doc.status === 'draft') return;
      if (doc.docType !== 'invoice' && doc.docType !== 'proforma') return;
      const matches =
        doc.projectId === project.id ||
        (projNameNorm && (doc.projectName || '').trim().toLowerCase() === projNameNorm);
      if (!matches) return;
      const mk = toMonthKey(doc.issueDate) || dateToMonthKey(new Date());
      const amount = Math.max(0, Number(doc.subtotal) || Number(doc.totalAmount) || 0);
      revenueByMonth.set(mk, (revenueByMonth.get(mk) || 0) + amount);
      observedKeys.push(mk);
    });

    (stockMovements || []).forEach((mv) => {
      if (!mv || mv.movementType !== 'OUT') return;
      const matches =
        mv.projectId === project.id ||
        (projNameNorm && (mv.projectName || '').trim().toLowerCase() === projNameNorm);
      if (!matches) return;
      const mk = toMonthKey(mv.date) || dateToMonthKey(new Date());
      const cost = Math.max(
        0,
        Number(mv.totalValue) ||
          (Number(mv.quantity) || 0) * (Number(mv.unitCostHT ?? mv.unitCost) || 0)
      );
      if (cost > 0) {
        costByMonth.set(mk, (costByMonth.get(mk) || 0) + cost);
        observedKeys.push(mk);
      }
    });

    (purchaseOrders || []).forEach((po) => {
      if (!po || po.status === 'cancelled') return;
      const matches =
        po.projectId === project.id ||
        (projNameNorm && (po.projectName || '').trim().toLowerCase() === projNameNorm);
      if (!matches) return;
      const mk = toMonthKey(po.orderDate || po.date || po.createdAt) || dateToMonthKey(new Date());
      const cost = Math.max(0, Number(po.totalHT) || Number(po.totalTTC) || 0);
      if (cost > 0) {
        costByMonth.set(mk, (costByMonth.get(mk) || 0) + cost);
        observedKeys.push(mk);
      }
    });

    const now = new Date();
    const currentMonthDate = new Date(now.getFullYear(), now.getMonth(), 1);
    const startMk = toMonthKey(project.startDate || project.createdAt);
    const dueMk = toMonthKey(project.dueDate);

    if (startMk) observedKeys.push(startMk);
    if (dueMk) observedKeys.push(dueMk);
    observedKeys.push(dateToMonthKey(currentMonthDate));

    observedKeys.sort();
    let startDate = monthKeyToDate(observedKeys[0]);
    let endDate = monthKeyToDate(observedKeys[observedKeys.length - 1]);

    // Garantir une fenêtre lisible sur toute la durée du projet (min 6 mois, max 24 mois)
    const monthsDiff =
      (endDate.getFullYear() - startDate.getFullYear()) * 12 +
      (endDate.getMonth() - startDate.getMonth()) +
      1;

    if (monthsDiff < 6) {
      startDate = new Date(endDate.getFullYear(), endDate.getMonth() - 5, 1);
    } else if (monthsDiff > 24) {
      startDate = new Date(endDate.getFullYear(), endDate.getMonth() - 23, 1);
    }

    const monthKeys: string[] = [];
    const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
    while (cursor <= endDate && monthKeys.length < 24) {
      monthKeys.push(dateToMonthKey(cursor));
      cursor.setMonth(cursor.getMonth() + 1);
    }

    const totalMonths = Math.max(1, monthKeys.length);
    const monthlyForecastBudget = budgetTotal > 0 ? Math.round(budgetTotal / totalMonths) : 0;

    // Si aucun document ou mouvement n'est encore daté par mois mais que le projet a un CA facturé ou des dépenses réelles globales,
    // répartir de façon réaliste selon l'avancement courant jusqu'au mois actuel
    const totalDatedRevenue = Array.from(revenueByMonth.values()).reduce((s, v) => s + v, 0);
    const totalDatedCost = Array.from(costByMonth.values()).reduce((s, v) => s + v, 0);
    const fallbackBilled = Math.max(0, Number(project.billedAmount) || 0);
    const fallbackSpent = Math.max(0, Number(project.spent) || 0);

    const activeMonthKeys = monthKeys.filter(
      (mk) => mk <= dateToMonthKey(currentMonthDate)
    );
    const distributionKeys = activeMonthKeys.length > 0 ? activeMonthKeys : [monthKeys[0]];
    const weights = distributionKeys.map((_, idx) => idx + 1);
    const weightSum = weights.reduce((s, w) => s + w, 0) || 1;

    let runningMargin = 0;
    let runningForecast = 0;

    return monthKeys.map((mk) => {
      let billedRevenue = revenueByMonth.get(mk) || 0;
      let actualCosts = costByMonth.get(mk) || 0;

      if (totalDatedRevenue === 0 && fallbackBilled > 0) {
        const idx = distributionKeys.indexOf(mk);
        if (idx >= 0) {
          billedRevenue = Math.round((fallbackBilled * weights[idx]) / weightSum);
        }
      }
      if (totalDatedCost === 0 && fallbackSpent > 0) {
        const idx = distributionKeys.indexOf(mk);
        if (idx >= 0) {
          actualCosts = Math.round((fallbackSpent * weights[idx]) / weightSum);
        }
      }

      const monthlyGrossMargin = Math.round(billedRevenue - actualCosts);
      runningMargin += monthlyGrossMargin;
      runningForecast += monthlyForecastBudget;

      const marginRatePct =
        billedRevenue > 0
          ? Math.round((monthlyGrossMargin / billedRevenue) * 1000) / 10
          : 0;

      return {
        monthKey: mk,
        monthLabel: formatMonthLabel(mk),
        billedRevenue,
        actualCosts,
        monthlyGrossMargin,
        cumulativeGrossMargin: runningMargin,
        monthlyForecastBudget,
        cumulativeForecastBudget: runningForecast,
        marginRatePct,
      };
    });
  }, [project, documents, stockMovements, purchaseOrders]);

  const kpis = useMemo(() => {
    const totalBudget = Math.max(0, Number(project.budget) || 0);
    const totalBilled = series.reduce((s, pt) => s + pt.billedRevenue, 0);
    const totalCosts = series.reduce((s, pt) => s + pt.actualCosts, 0);
    const cumulativeGrossMargin = totalBilled - totalCosts;
    const avgMonthlyMargin =
      series.length > 0 ? Math.round(cumulativeGrossMargin / series.length) : 0;
    const marginPct =
      totalBilled > 0 ? Math.round((cumulativeGrossMargin / totalBilled) * 1000) / 10 : 0;
    const budgetCoveragePct =
      totalBudget > 0 ? Math.round((cumulativeGrossMargin / totalBudget) * 1000) / 10 : 0;

    return {
      totalBudget,
      totalBilled,
      totalCosts,
      cumulativeGrossMargin,
      avgMonthlyMargin,
      marginPct,
      budgetCoveragePct,
    };
  }, [series, project.budget]);

  return (
    <section
      data-testid={`project-monthly-gross-margin-chart-${project.id}`}
      aria-label={`Historique de la marge brute mensuelle comparée au budget prévisionnel — ${project.name}`}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 sm:p-5 space-y-4"
    >
      {/* En-tête + sélecteur Mensuel / Cumulé */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Historique de la marge brute mensuelle vs Budget prévisionnel
            </h4>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Comparaison sur toute la durée du projet ({series.length} mois :{' '}
            {series[0]?.monthLabel} → {series[series.length - 1]?.monthLabel})
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Mode d'affichage du graphique de marge brute"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'monthly'}
            onClick={() => setMode('monthly')}
            className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'monthly'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Mensuel
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'cumulative'}
            onClick={() => setMode('cumulative')}
            className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'cumulative'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Cumulé
          </button>
        </div>
      </div>

      {/* Synthèse KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Budget prévisionnel</div>
          <div className="font-mono font-bold tabular-nums text-sm text-slate-900 dark:text-white mt-0.5 truncate">
            {formatCurrency(kpis.totalBudget, effectiveCurrency)}
          </div>
        </div>
        <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Marge brute cumulée</div>
          <div
            className={`font-mono font-bold tabular-nums text-sm mt-0.5 truncate ${
              kpis.cumulativeGrossMargin >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatCurrency(kpis.cumulativeGrossMargin, effectiveCurrency)}
          </div>
        </div>
        <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Marge mensuelle moyenne
          </div>
          <div className="font-mono font-bold tabular-nums text-sm text-blue-600 dark:text-sky-400 mt-0.5 truncate">
            {formatCurrency(kpis.avgMonthlyMargin, effectiveCurrency)}
          </div>
        </div>
        <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Taux de marge / Budget
          </div>
          <div className="font-mono font-bold tabular-nums text-sm text-slate-900 dark:text-white mt-0.5">
            {kpis.marginPct}% · {kpis.budgetCoveragePct}% budg.
          </div>
        </div>
      </div>

      {/* Graphique LineChart Recharts */}
      <div className="w-full h-64 sm:h-72">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series} margin={{ top: 10, right: 16, left: 6, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.22)" />
            <XAxis
              dataKey="monthLabel"
              tick={{ fontSize: 11, fill: '#64748B' }}
              axisLine={{ stroke: 'rgba(148, 163, 184, 0.3)' }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={formatCompactMoney}
              tick={{ fontSize: 11, fill: '#64748B' }}
              axisLine={false}
              tickLine={false}
              width={56}
            />
            <ReferenceLine y={0} stroke="rgba(148, 163, 184, 0.45)" />
            <Tooltip
              content={({ active, payload, label }) => {
                if (!active || !payload || payload.length === 0) return null;
                const pt = payload[0]?.payload as ProjectMarginChartPoint | undefined;
                if (!pt) return null;
                return (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-lg text-xs space-y-1.5 min-w-[210px]">
                    <div className="font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-1">
                      {label} ({pt.monthKey})
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        {mode === 'monthly' ? 'Marge brute mensuelle' : 'Marge brute cumulée'}
                      </span>
                      <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(
                          mode === 'monthly' ? pt.monthlyGrossMargin : pt.cumulativeGrossMargin,
                          effectiveCurrency
                        )}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-blue-600 dark:text-sky-400 font-medium">
                        {mode === 'monthly'
                          ? 'Budget prévisionnel / mois'
                          : 'Budget prévisionnel cumulé'}
                      </span>
                      <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(
                          mode === 'monthly'
                            ? pt.monthlyForecastBudget
                            : pt.cumulativeForecastBudget,
                          effectiveCurrency
                        )}
                      </span>
                    </div>
                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5 font-mono tabular-nums">
                      <div className="flex justify-between gap-3">
                        <span>CA facturé :</span>
                        <span>{formatCurrency(pt.billedRevenue, effectiveCurrency)}</span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span>Coûts réels :</span>
                        <span>{formatCurrency(pt.actualCosts, effectiveCurrency)}</span>
                      </div>
                    </div>
                  </div>
                );
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
              iconType="plainline"
            />
            <Line
              type="monotone"
              dataKey={mode === 'monthly' ? 'monthlyGrossMargin' : 'cumulativeGrossMargin'}
              name={mode === 'monthly' ? 'Marge brute mensuelle' : 'Marge brute cumulée'}
              stroke="#10B981"
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: '#10B981', strokeWidth: 0 }}
              activeDot={{ r: 5.5 }}
            />
            <Line
              type="monotone"
              dataKey={mode === 'monthly' ? 'monthlyForecastBudget' : 'cumulativeForecastBudget'}
              name={
                mode === 'monthly'
                  ? 'Budget prévisionnel mensuel'
                  : 'Budget prévisionnel cumulé'
              }
              stroke="#2563EB"
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={{ r: 3, fill: '#2563EB', strokeWidth: 0 }}
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
};
