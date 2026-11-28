import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import { ExportableProject } from '../utils/exporters';
import type { PurchaseOrderRecord, StockMovementRecord } from './ErpModules';

export interface MonthlyBudgetVsActualPayslipLike {
  id?: string;
  employeeId?: string;
  employeeName?: string;
  projectId?: string;
  period?: string;
  month?: string;
  payDate?: string;
  createdAt?: string;
  netSalary?: number;
  grossSalary?: number;
}

export interface MonthlyBudgetVsActualAreaChartWidgetProps {
  projects: ExportableProject[];
  stockMovements: StockMovementRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  payslips?: MonthlyBudgetVsActualPayslipLike[];
  currency: Currency;
  onNavigateProjects?: () => void;
}

type HorizonMonths = 6 | 12;
type DisplayMode = 'monthly' | 'cumulative';

interface MonthBucket {
  monthKey: string; // YYYY-MM
  label: string; // ex: janv. 26
  year: number;
  monthIndex: number; // 0-11
  allocatedBudget: number;
  actualExpenses: number;
  variance: number;
  executionRatePct: number;
  stockCost: number;
  poCost: number;
  payrollCost: number;
  directProjectSpent: number;
}

function parseDateToYearMonth(raw?: string | null): { year: number; month: number } | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const isoMatch = /^(\d{4})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    if (year >= 2000 && year <= 2100 && month >= 0 && month <= 11) {
      return { year, month };
    }
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return { year: parsed.getFullYear(), month: parsed.getMonth() };
  }
  return null;
}

function toMonthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

function monthIndexDistance(
  a: { year: number; month: number },
  b: { year: number; month: number }
): number {
  return (b.year - a.year) * 12 + (b.month - a.month);
}

function formatCompactAxisValue(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)} Md`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} M`;
  if (abs >= 1_000) return `${Math.round(value / 1_000)} k`;
  return String(Math.round(value));
}

export const MonthlyBudgetVsActualAreaChartWidget: React.FC<
  MonthlyBudgetVsActualAreaChartWidgetProps
> = ({
  projects,
  stockMovements,
  purchaseOrders,
  payslips = [],
  currency,
  onNavigateProjects,
}) => {
  const [horizon, setHorizon] = useState<HorizonMonths>(12);
  const [displayMode, setDisplayMode] = useState<DisplayMode>('monthly');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');

  const scopedProjects = useMemo(() => {
    if (selectedProjectId === 'all') return projects;
    return projects.filter((p) => p.id === selectedProjectId);
  }, [projects, selectedProjectId]);

  const series = useMemo<MonthBucket[]>(() => {
    const now = new Date();
    const anchorYear = now.getFullYear();
    const anchorMonth = now.getMonth();

    const buckets: MonthBucket[] = [];
    const bucketMap = new Map<string, MonthBucket>();

    for (let offset = horizon - 1; offset >= 0; offset--) {
      const d = new Date(anchorYear, anchorMonth - offset, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const key = toMonthKey(y, m);
      const rawLabel = d.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
      const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
      const bucket: MonthBucket = {
        monthKey: key,
        label,
        year: y,
        monthIndex: m,
        allocatedBudget: 0,
        actualExpenses: 0,
        variance: 0,
        executionRatePct: 0,
        stockCost: 0,
        poCost: 0,
        payrollCost: 0,
        directProjectSpent: 0,
      };
      buckets.push(bucket);
      bucketMap.set(key, bucket);
    }

    if (scopedProjects.length === 0) {
      return buckets;
    }

    const scopedProjectIds = new Set(scopedProjects.map((p) => p.id));
    const scopedProjectNames = new Set(
      scopedProjects.map((p) => (p.name || '').trim().toLowerCase()).filter(Boolean)
    );

    const matchesScopedProject = (projectId?: string, projectName?: string): boolean => {
      if (selectedProjectId === 'all' && !projectId && !projectName) return true;
      if (projectId && scopedProjectIds.has(projectId)) return true;
      if (projectName && scopedProjectNames.has(projectName.trim().toLowerCase())) return true;
      return false;
    };

    // Track dated operational costs per project to prevent double-counting project.spent
    const datedCostByProjectId = new Map<string, number>();

    const registerProjectCost = (projectId: string | undefined, projectName: string | undefined, amount: number) => {
      if (amount <= 0) return;
      const target = scopedProjects.find(
        (p) =>
          (projectId && p.id === projectId) ||
          (projectName && (p.name || '').trim().toLowerCase() === projectName.trim().toLowerCase())
      );
      if (target) {
        datedCostByProjectId.set(target.id, (datedCostByProjectId.get(target.id) || 0) + amount);
      }
    };

    // 1. Outbound stock movements
    for (const mv of stockMovements || []) {
      const mvAny = mv as StockMovementRecord & {
        type?: string;
        unitPrice?: number;
        createdAt?: string;
      };
      const isOutbound =
        String(mvAny.movementType || mvAny.type || '').toUpperCase() === 'OUT';
      if (!isOutbound) continue;
      if (!matchesScopedProject(mvAny.projectId, mvAny.projectName)) continue;

      const parsedDate = parseDateToYearMonth(mvAny.date || mvAny.createdAt);
      if (!parsedDate) continue;
      const key = toMonthKey(parsedDate.year, parsedDate.month);
      const bucket = bucketMap.get(key);
      if (!bucket) continue;

      const cost =
        Number(mvAny.totalValue) ||
        Math.max(0, Number(mvAny.quantity) || 0) *
          Math.max(0, Number(mvAny.unitCost ?? mvAny.unitPrice) || 0);
      if (cost > 0) {
        bucket.stockCost += cost;
        registerProjectCost(mvAny.projectId, mvAny.projectName, cost);
      }
    }

    // 2. Purchase orders
    for (const po of purchaseOrders || []) {
      const poAny = po as PurchaseOrderRecord & {
        orderDate?: string;
        date?: string;
        issueDate?: string;
        createdAt?: string;
        amount?: number;
        totalAmount?: number;
      };
      if (poAny.status === 'cancelled') continue;
      if (!matchesScopedProject(poAny.projectId, poAny.projectName)) continue;

      const parsedDate = parseDateToYearMonth(
        poAny.issueDate || poAny.orderDate || poAny.date || poAny.createdAt
      );
      if (!parsedDate) continue;
      const key = toMonthKey(parsedDate.year, parsedDate.month);
      const bucket = bucketMap.get(key);
      if (!bucket) continue;

      const cost = Math.max(
        0,
        Number(poAny.totalHT ?? poAny.totalTTC ?? poAny.totalAmount ?? poAny.amount) || 0
      );
      if (cost > 0) {
        bucket.poCost += cost;
        registerProjectCost(poAny.projectId, poAny.projectName, cost);
      }
    }

    // 3. Payslips (when dated within horizon)
    const projectWeightRatio =
      projects.length > 0 ? scopedProjects.length / projects.length : 1;
    for (const slip of payslips || []) {
      const parsedDate = parseDateToYearMonth(slip.period || slip.month || slip.payDate || slip.createdAt);
      if (!parsedDate) continue;
      const key = toMonthKey(parsedDate.year, parsedDate.month);
      const bucket = bucketMap.get(key);
      if (!bucket) continue;

      const gross = Math.max(0, Number(slip.grossSalary ?? slip.netSalary) || 0);
      if (gross <= 0) continue;

      if (slip.projectId) {
        if (!scopedProjectIds.has(slip.projectId)) continue;
        bucket.payrollCost += gross;
        registerProjectCost(slip.projectId, undefined, gross);
      } else if (selectedProjectId === 'all') {
        bucket.payrollCost += gross;
      } else {
        bucket.payrollCost += Math.round(gross * projectWeightRatio);
      }
    }

    // 4. Allocate each project's monthly budget and residual project.spent across its active months
    const windowStart = { year: buckets[0].year, month: buckets[0].monthIndex };
    const windowEnd = {
      year: buckets[buckets.length - 1].year,
      month: buckets[buckets.length - 1].monthIndex,
    };

    for (const proj of scopedProjects) {
      const projAny = proj as ExportableProject & {
        startDate?: string;
        endDate?: string;
        deadline?: string;
        createdAt?: string;
      };
      const totalBudget = Math.max(0, Number(proj.budget) || 0);
      const totalSpent = Math.max(0, Number(proj.spent) || 0);
      const alreadyDated = datedCostByProjectId.get(proj.id) || 0;
      const residualSpent = Math.max(0, totalSpent - alreadyDated);

      if (totalBudget <= 0 && residualSpent <= 0) continue;

      const parsedStart = parseDateToYearMonth(projAny.startDate || projAny.createdAt);
      const parsedEnd = parseDateToYearMonth(projAny.deadline || projAny.endDate);

      let activeStart: { year: number; month: number };
      let activeEnd: { year: number; month: number };

      if (parsedStart && parsedEnd) {
        activeStart =
          monthIndexDistance(parsedStart, parsedEnd) >= 0 ? parsedStart : parsedEnd;
        activeEnd =
          monthIndexDistance(parsedStart, parsedEnd) >= 0 ? parsedEnd : parsedStart;
      } else if (parsedEnd) {
        const endDateObj = new Date(parsedEnd.year, parsedEnd.month, 1);
        const startDateObj = new Date(endDateObj.getFullYear(), endDateObj.getMonth() - 5, 1);
        activeStart = { year: startDateObj.getFullYear(), month: startDateObj.getMonth() };
        activeEnd = parsedEnd;
      } else if (parsedStart) {
        const startDateObj = new Date(parsedStart.year, parsedStart.month, 1);
        const endDateObj = new Date(startDateObj.getFullYear(), startDateObj.getMonth() + 5, 1);
        activeStart = parsedStart;
        activeEnd = { year: endDateObj.getFullYear(), month: endDateObj.getMonth() };
      } else {
        activeStart = windowStart;
        activeEnd = windowEnd;
      }

      const spanMonths = Math.max(1, monthIndexDistance(activeStart, activeEnd) + 1);
      const monthlyBudgetSlice = totalBudget / spanMonths;

      const overlappingBuckets = buckets.filter((b) => {
        const pos = { year: b.year, month: b.monthIndex };
        return (
          monthIndexDistance(activeStart, pos) >= 0 &&
          monthIndexDistance(pos, activeEnd) >= 0
        );
      });

      const targetBuckets =
        overlappingBuckets.length > 0 ? overlappingBuckets : buckets;
      const effectiveMonthlyBudget =
        overlappingBuckets.length > 0
          ? monthlyBudgetSlice
          : totalBudget / Math.max(1, buckets.length);

      // Weight residual spent slightly toward recent/active execution months (realistic S-curve burn)
      const weightSum = targetBuckets.reduce((acc, _b, idx) => acc + (idx + 1), 0) || 1;

      targetBuckets.forEach((b, idx) => {
        b.allocatedBudget += effectiveMonthlyBudget;
        if (residualSpent > 0) {
          const share = (residualSpent * (idx + 1)) / weightSum;
          b.directProjectSpent += share;
        }
      });
    }

    // Finalize monthly or cumulative figures
    let runningBudget = 0;
    let runningExpenses = 0;

    return buckets.map((b) => {
      const monthlyBudget = Math.round(b.allocatedBudget);
      const monthlyExpenses = Math.round(
        b.stockCost + b.poCost + b.payrollCost + b.directProjectSpent
      );

      runningBudget += monthlyBudget;
      runningExpenses += monthlyExpenses;

      const finalBudget = displayMode === 'cumulative' ? runningBudget : monthlyBudget;
      const finalExpenses = displayMode === 'cumulative' ? runningExpenses : monthlyExpenses;
      const variance = finalBudget - finalExpenses;
      const executionRatePct =
        finalBudget > 0 ? Number(((finalExpenses / finalBudget) * 100).toFixed(1)) : 0;

      return {
        ...b,
        allocatedBudget: finalBudget,
        actualExpenses: finalExpenses,
        variance,
        executionRatePct,
      };
    });
  }, [scopedProjects, projects.length, stockMovements, purchaseOrders, payslips, horizon, displayMode, selectedProjectId]);

  const summary = useMemo(() => {
    if (series.length === 0) {
      return {
        totalAllocated: 0,
        totalActual: 0,
        netVariance: 0,
        executionRatePct: 0,
        avgMonthlyBudget: 0,
        overrunMonthsCount: 0,
      };
    }

    const totalAllocated =
      displayMode === 'cumulative'
        ? series[series.length - 1].allocatedBudget
        : series.reduce((sum, item) => sum + item.allocatedBudget, 0);
    const totalActual =
      displayMode === 'cumulative'
        ? series[series.length - 1].actualExpenses
        : series.reduce((sum, item) => sum + item.actualExpenses, 0);
    const netVariance = totalAllocated - totalActual;
    const executionRatePct =
      totalAllocated > 0 ? Number(((totalActual / totalAllocated) * 100).toFixed(1)) : 0;
    const avgMonthlyBudget =
      displayMode === 'monthly'
        ? Math.round(totalAllocated / Math.max(1, series.length))
        : 0;
    const overrunMonthsCount = series.filter(
      (item) => item.actualExpenses > item.allocatedBudget && item.allocatedBudget > 0
    ).length;

    return {
      totalAllocated,
      totalActual,
      netVariance,
      executionRatePct,
      avgMonthlyBudget,
      overrunMonthsCount,
    };
  }, [series, displayMode]);

  const hasData = summary.totalAllocated > 0 || summary.totalActual > 0;
  const isOverBudget = summary.netVariance < 0;

  return (
    <section
      data-testid="monthly-budget-vs-actual-area-chart-widget"
      aria-label="Tendance mensuelle du budget alloué par rapport aux dépenses réelles"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 transition-shadow duration-200 hover:shadow-lg"
    >
      {/* Header row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div className="min-w-0">
          <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Budget alloué vs Dépenses réelles (Tendance mensuelle)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-1.5">
            <span>Courbe comparative en aires</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{scopedProjects.length} projet(s) analysé(s)</span>
            <span aria-hidden="true">·</span>
            <span>
              {displayMode === 'cumulative' ? 'Trajectoire cumulée' : 'Ventilation mois par mois'}
            </span>
          </p>
        </div>

        {/* Interactive controls (single-line, segmented) */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            aria-label="Filtrer la tendance budgétaire par projet"
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-200 max-w-[220px] truncate cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <option value="all">Tous les projets ({projects.length})</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label="Mode d'affichage des montants"
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
          >
            <button
              type="button"
              onClick={() => setDisplayMode('monthly')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                displayMode === 'monthly'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Mensuel
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('cumulative')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                displayMode === 'cumulative'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Cumulé
            </button>
          </div>

          <div
            role="group"
            aria-label="Horizon temporel"
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
          >
            <button
              type="button"
              onClick={() => setHorizon(6)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                horizon === 6
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              6 mois
            </button>
            <button
              type="button"
              onClick={() => setHorizon(12)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                horizon === 12
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              12 mois
            </button>
          </div>
        </div>
      </div>

      {/* Unboxed 4-column KPI strip separated by hairline dividers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800 py-4">
        <div className="py-2 sm:py-0 sm:pr-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Budget alloué ({horizon} mois)
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-sky-400 truncate">
            {formatCurrency(summary.totalAllocated, currency)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Moy. {formatCurrency(Math.round(summary.totalAllocated / horizon), currency)} / mois
          </div>
        </div>

        <div className="py-2 sm:py-0 sm:px-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Dépenses réelles ({horizon} mois)
          </div>
          <div className="mt-1 text-xl sm:text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 truncate">
            {formatCurrency(summary.totalActual, currency)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Moy. {formatCurrency(Math.round(summary.totalActual / horizon), currency)} / mois
          </div>
        </div>

        <div className="py-2 sm:py-0 sm:px-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Écart budgétaire net
          </div>
          <div
            className={`mt-1 text-xl sm:text-2xl font-bold font-mono tabular-nums truncate ${
              isOverBudget
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {summary.netVariance >= 0 ? '+' : ''}
            {formatCurrency(summary.netVariance, currency)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
            {isOverBudget ? (
              <>
                <TrendingDown className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span>Dépassement budgétaire</span>
              </>
            ) : (
              <>
                <TrendingUp className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Marge budgétaire disponible</span>
              </>
            )}
          </div>
        </div>

        <div className="py-2 sm:py-0 sm:pl-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Taux d&apos;exécution global
          </div>
          <div
            className={`mt-1 text-xl sm:text-2xl font-bold font-mono tabular-nums ${
              summary.executionRatePct > 100
                ? 'text-rose-600 dark:text-rose-400'
                : summary.executionRatePct >= 85
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-900 dark:text-white'
            }`}
          >
            {summary.executionRatePct.toFixed(1)}%
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {summary.overrunMonthsCount > 0
              ? `${summary.overrunMonthsCount} mois en dépassement`
              : 'Aucun dépassement mensuel'}
          </div>
        </div>
      </div>

      {/* AreaChart viewport or clean empty state */}
      {!hasData ? (
        <div className="py-12 px-4 text-center border-t border-slate-200/80 dark:border-slate-800 space-y-3">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Aucune donnée budgétaire ou dépense enregistrée sur les {horizon} derniers mois.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Ajoutez un budget à vos projets ou enregistrez des mouvements de stock, bons de commande ou bulletins de paie pour visualiser la courbe mensuelle.
          </p>
          {onNavigateProjects && (
            <button
              type="button"
              onClick={onNavigateProjects}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              Configurer les budgets projets
            </button>
          )}
        </div>
      ) : (
        <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800">
          {/* Legend inline */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-5">
              <span className="inline-flex items-center gap-2 font-medium">
                <span className="w-3 h-0.5 bg-blue-600 dark:bg-sky-400 inline-block" />
                <span>Budget alloué</span>
              </span>
              <span className="inline-flex items-center gap-2 font-medium">
                <span className="w-3 h-0.5 bg-rose-600 dark:bg-rose-400 inline-block" />
                <span>Dépenses réelles (stocks, achats PO, paie &amp; chantier)</span>
              </span>
            </div>
            {displayMode === 'monthly' && summary.avgMonthlyBudget > 0 && (
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Ligne repère : Moyenne budgétaire ({formatCurrency(summary.avgMonthlyBudget, currency)})
              </span>
            )}
          </div>

          <div className="w-full h-[320px] sm:h-[350px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={series}
                margin={{ top: 12, right: 16, left: 6, bottom: 8 }}
              >
                <defs>
                  <linearGradient id="mepAllocatedBudgetAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.03} />
                  </linearGradient>
                  <linearGradient id="mepActualExpensesAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#fb7185" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#e11d48" stopOpacity={0.04} />
                  </linearGradient>
                </defs>

                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#94a3b8"
                  strokeOpacity={0.22}
                  vertical={false}
                />

                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#94a3b8', fontWeight: 500 }}
                  axisLine={{ stroke: '#64748b', strokeOpacity: 0.3 }}
                  tickLine={false}
                  dy={6}
                />

                <YAxis
                  tickFormatter={formatCompactAxisValue}
                  tick={{ fontSize: 11, fill: '#94a3b8', fontFamily: 'monospace' }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />

                {displayMode === 'monthly' && summary.avgMonthlyBudget > 0 && (
                  <ReferenceLine
                    y={summary.avgMonthlyBudget}
                    stroke="#38bdf8"
                    strokeDasharray="4 4"
                    strokeOpacity={0.55}
                  />
                )}

                <Tooltip
                  cursor={{ stroke: '#64748b', strokeWidth: 1, strokeDasharray: '4 4' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0]?.payload as MonthBucket | undefined;
                    if (!row) return null;
                    const rowOverrun = row.actualExpenses > row.allocatedBudget;

                    return (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-3 shadow-lg text-xs min-w-[230px]">
                        <div className="flex items-center justify-between gap-3 pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {row.label}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                            Exécution {row.executionRatePct.toFixed(1)}%
                          </span>
                        </div>

                        <div className="space-y-1.5 font-mono tabular-nums">
                          <div className="flex items-center justify-between gap-4">
                            <span className="font-sans text-slate-600 dark:text-slate-300">
                              Budget alloué
                            </span>
                            <span className="font-bold text-blue-600 dark:text-sky-400">
                              {formatCurrency(row.allocatedBudget, currency)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="font-sans text-slate-600 dark:text-slate-300">
                              Dépenses réelles
                            </span>
                            <span className="font-bold text-rose-600 dark:text-rose-400">
                              {formatCurrency(row.actualExpenses, currency)}
                            </span>
                          </div>
                          <div className="pt-1.5 mt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
                            <span className="font-sans text-slate-500 dark:text-slate-400">
                              {rowOverrun ? 'Dépassement' : 'Solde disponible'}
                            </span>
                            <span
                              className={`font-bold ${
                                rowOverrun
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {row.variance >= 0 ? '+' : ''}
                              {formatCurrency(row.variance, currency)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />

                <Area
                  type="monotone"
                  dataKey="allocatedBudget"
                  name="Budget alloué"
                  stroke="#38bdf8"
                  strokeWidth={2.5}
                  fill="url(#mepAllocatedBudgetAreaGrad)"
                  activeDot={{ r: 5, strokeWidth: 2, stroke: '#ffffff', fill: '#0284c7' }}
                />

                <Area
                  type="monotone"
                  dataKey="actualExpenses"
                  name="Dépenses réelles"
                  stroke="#f43f5e"
                  strokeWidth={2.5}
                  fill="url(#mepActualExpensesAreaGrad)"
                  activeDot={{ r: 5, strokeWidth: 2, stroke: '#ffffff', fill: '#e11d48' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </section>
  );
};
