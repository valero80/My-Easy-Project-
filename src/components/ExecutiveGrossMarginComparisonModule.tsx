import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Scale,
  Search,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  ExportableDocument,
  ExportableProject,
  parseDocumentRubriquesFromSummary,
} from '../utils/exporters';
import { Currency, formatCurrency } from '../utils/i18n';
import type {
  PayslipRecord,
  PurchaseOrderRecord,
  StockMovementRecord,
} from './ErpModules';

export interface ExecutiveGrossMarginComparisonModuleProps {
  projects: ExportableProject[];
  documents: Array<ExportableDocument & { projectId?: string }>;
  stockMovements: StockMovementRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  payslips: PayslipRecord[];
  currency: Currency;
}

type MarginVarianceStatus = 'outperforming' | 'on_track' | 'drift';
type StatusFilter = 'all' | MarginVarianceStatus;
type RevenueMode = 'contract_or_billed' | 'strict_invoiced';
type SortColumn = 'variancePct' | 'actualMarginPct' | 'forecastMarginPct' | 'varianceAmount';

interface ProjectMarginComparisonRow {
  projectId: string;
  projectName: string;
  shortName: string;
  clientName: string;
  projectStatus: string;
  progressPct: number;
  // Prévisionnel initial
  forecastRevenue: number;
  forecastCost: number;
  forecastMarginAmount: number;
  forecastMarginPct: number;
  forecastSourceLabel: string;
  // Réel temps réel
  actualRevenue: number;
  actualCost: number;
  actualMarginAmount: number;
  actualMarginPct: number;
  // Écarts
  varianceAmount: number;
  variancePctPoints: number;
  status: MarginVarianceStatus;
  statusLabel: string;
  barColor: string;
}

function truncateName(value: string, maxLen = 18): string {
  const clean = (value || '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function classifyMarginVariance(
  forecastPct: number,
  actualPct: number
): { status: MarginVarianceStatus; label: string; color: string } {
  const diff = actualPct - forecastPct;
  if (actualPct < 12 || diff <= -5) {
    return {
      status: 'drift',
      label: 'Dérive marge',
      color: '#DC2626',
    };
  }
  if (diff >= 2) {
    return {
      status: 'outperforming',
      label: 'Surperformance',
      color: '#16A34A',
    };
  }
  return {
    status: 'on_track',
    label: 'Conforme',
    color: '#2563EB',
  };
}

export const ExecutiveGrossMarginComparisonModule: React.FC<
  ExecutiveGrossMarginComparisonModuleProps
> = ({
  projects,
  documents,
  stockMovements,
  purchaseOrders,
  payslips,
  currency,
}) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [revenueMode, setRevenueMode] = useState<RevenueMode>('contract_or_billed');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortColumn, setSortColumn] = useState<SortColumn>('variancePct');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const rows = useMemo<ProjectMarginComparisonRow[]>(() => {
    return projects.map((proj) => {
      const pId = proj.id;
      const pNameLower = (proj.name || '').trim().toLowerCase();

      const matchesProject = (candidateId?: string, candidateName?: string): boolean => {
        if (candidateId && candidateId === pId) return true;
        if (candidateName && pNameLower && candidateName.trim().toLowerCase() === pNameLower) {
          return true;
        }
        return false;
      };

      const contractBudget = Math.max(0, Number(proj.budget) || 0);

      // 1. Calcul de la Marge Brute Prévisionnelle Initiale
      // Priorité A : Coûts unitaires estimés saisis dans le cahier des charges (structuredSteps)
      const steps = Array.isArray(proj.structuredSteps) ? proj.structuredSteps : [];
      const stepsEstimatedTotalCost = steps.reduce((sum, step) => {
        const unitCost = Math.max(0, Number(step.estimatedUnitCost) || 0);
        const unitLabor = Math.max(0, Number(step.estimatedUnitLabor) || 0);
        return sum + unitCost + unitLabor;
      }, 0);

      // Priorité B : Devis initial associé au projet
      const linkedQuotes = documents.filter(
        (d) =>
          d &&
          d.status !== 'cancelled' &&
          d.docType === 'quote' &&
          matchesProject(d.projectId, d.projectName)
      );
      const initialQuote = linkedQuotes[0];
      const forecastRevenue = Math.max(
        contractBudget,
        initialQuote ? Math.max(0, Number(initialQuote.subtotal || initialQuote.totalAmount) || 0) : 0
      );

      let forecastCost = 0;
      let forecastSourceLabel = 'Ratio cible contrat (30%)';

      if (stepsEstimatedTotalCost > 0) {
        forecastCost = Math.round(stepsEstimatedTotalCost);
        forecastSourceLabel = 'Cahier des charges';
      } else if (initialQuote) {
        const parsed = parseDocumentRubriquesFromSummary(
          initialQuote.itemsSummary || '',
          initialQuote.subtotal || forecastRevenue
        );
        // Coût direct estimé issu des fournitures & main-d'œuvre du devis initial (base 72% fournitures + 65% MO)
        const estimatedFromQuote = Math.round(
          parsed.totalMaterialSubtotal * 0.72 + parsed.totalLaborSubtotal * 0.65
        );
        if (estimatedFromQuote > 0) {
          forecastCost = estimatedFromQuote;
          forecastSourceLabel = `Devis ${initialQuote.docNumber || 'initial'}`;
        } else {
          forecastCost = Math.round(forecastRevenue * 0.7);
          forecastSourceLabel = 'Devis initial (cible 30%)';
        }
      } else {
        forecastCost = Math.round(forecastRevenue * 0.7);
      }

      const forecastMarginAmount = Math.round(forecastRevenue - forecastCost);
      const forecastMarginPct =
        forecastRevenue > 0
          ? Number(
              Math.max(-100, Math.min(100, (forecastMarginAmount / forecastRevenue) * 100)).toFixed(
                1
              )
            )
          : 0;

      // 2. Calcul de la Marge Brute Réelle en Temps Réel
      const invoicedRevenueHT = documents
        .filter(
          (d) =>
            d &&
            d.status !== 'cancelled' &&
            d.status !== 'draft' &&
            (d.docType === 'invoice' || d.docType === 'proforma') &&
            matchesProject(d.projectId, d.projectName)
        )
        .reduce((sum, d) => sum + Math.max(0, Number(d.subtotal || d.totalAmount) || 0), 0);

      const billedAmount = Math.max(0, Number(proj.billedAmount || proj.invoicedAmount) || 0);
      const actualRevenue =
        revenueMode === 'strict_invoiced'
          ? Math.round(Math.max(invoicedRevenueHT, billedAmount))
          : Math.round(Math.max(invoicedRevenueHT, billedAmount, contractBudget));

      const stockOutCost = stockMovements
        .filter((m) => m.movementType === 'OUT' && matchesProject(m.projectId, m.projectName))
        .reduce(
          (sum, m) =>
            sum +
            Math.max(
              0,
              Number(m.totalValue) || (Number(m.quantity) || 0) * (Number(m.unitCost) || 0)
            ),
          0
        );

      const poDirectCost = purchaseOrders
        .filter(
          (po) => po.status !== 'cancelled' && matchesProject(po.projectId, po.projectName)
        )
        .reduce((sum, po) => sum + Math.max(0, Number(po.totalHT || po.totalTTC) || 0), 0);

      const payrollProjectCost = payslips
        .filter((ps) => matchesProject(undefined, ps.projectName))
        .reduce(
          (sum, ps) =>
            sum +
            Math.max(
              0,
              (Number(ps.grossSalary) || 0) + (Number(ps.employerCharges) || 0)
            ),
          0
        );

      const recordedSpent = Math.max(0, Number(proj.spent) || 0);
      const actualCost = Math.round(
        Math.max(recordedSpent, stockOutCost + poDirectCost + payrollProjectCost)
      );

      const actualMarginAmount = Math.round(actualRevenue - actualCost);
      const actualMarginPct =
        actualRevenue > 0
          ? Number(
              Math.max(-100, Math.min(100, (actualMarginAmount / actualRevenue) * 100)).toFixed(1)
            )
          : 0;

      const varianceAmount = Math.round(actualMarginAmount - forecastMarginAmount);
      const variancePctPoints = Number((actualMarginPct - forecastMarginPct).toFixed(1));
      const classification = classifyMarginVariance(forecastMarginPct, actualMarginPct);

      return {
        projectId: proj.id,
        projectName: proj.name || 'Projet sans nom',
        shortName: truncateName(proj.name || 'Projet', 18),
        clientName: proj.clientName || 'Client',
        projectStatus: proj.status || 'active',
        progressPct: Math.max(0, Math.min(100, Math.round(Number(proj.progress) || 0))),
        forecastRevenue: Math.round(forecastRevenue),
        forecastCost,
        forecastMarginAmount,
        forecastMarginPct,
        forecastSourceLabel,
        actualRevenue,
        actualCost,
        actualMarginAmount,
        actualMarginPct,
        varianceAmount,
        variancePctPoints,
        status: classification.status,
        statusLabel: classification.label,
        barColor: classification.color,
      };
    });
  }, [projects, documents, stockMovements, purchaseOrders, payslips, revenueMode]);

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (
        q &&
        !row.projectName.toLowerCase().includes(q) &&
        !row.clientName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const factor = sortDir === 'asc' ? 1 : -1;
      switch (sortColumn) {
        case 'actualMarginPct':
          return (a.actualMarginPct - b.actualMarginPct) * factor;
        case 'forecastMarginPct':
          return (a.forecastMarginPct - b.forecastMarginPct) * factor;
        case 'varianceAmount':
          return (a.varianceAmount - b.varianceAmount) * factor;
        case 'variancePct':
        default:
          return (a.variancePctPoints - b.variancePctPoints) * factor;
      }
    });
  }, [rows, statusFilter, searchQuery, sortColumn, sortDir]);

  const kpis = useMemo(() => {
    const totalForecastRev = rows.reduce((s, r) => s + r.forecastRevenue, 0);
    const totalForecastMargin = rows.reduce((s, r) => s + r.forecastMarginAmount, 0);
    const totalActualRev = rows.reduce((s, r) => s + r.actualRevenue, 0);
    const totalActualMargin = rows.reduce((s, r) => s + r.actualMarginAmount, 0);

    const avgForecastPct =
      totalForecastRev > 0 ? Number(((totalForecastMargin / totalForecastRev) * 100).toFixed(1)) : 0;
    const avgActualPct =
      totalActualRev > 0 ? Number(((totalActualMargin / totalActualRev) * 100).toFixed(1)) : 0;
    const globalVariancePts = Number((avgActualPct - avgForecastPct).toFixed(1));
    const globalVarianceAmount = Math.round(totalActualMargin - totalForecastMargin);

    const driftCount = rows.filter((r) => r.status === 'drift').length;
    const outperformingCount = rows.filter((r) => r.status === 'outperforming').length;

    return {
      avgForecastPct,
      avgActualPct,
      globalVariancePts,
      globalVarianceAmount,
      totalForecastMargin,
      totalActualMargin,
      driftCount,
      outperformingCount,
    };
  }, [rows]);

  const handleToggleSort = (col: SortColumn) => {
    if (sortColumn === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColumn(col);
      setSortDir(col === 'variancePct' ? 'asc' : 'desc');
    }
  };

  return (
    <section
      data-testid="executive-gross-margin-comparison-module"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-6"
    >
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Scale className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Marge Brute Prévisionnelle Initiale vs Marge Brute Réelle (Temps Réel)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Comparaison consolidée par projet entre la marge initiale budgétée (cahier des charges / devis) et la marge réelle calculée en direct à partir des factures, sorties de stock, achats et paie.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setRevenueMode('contract_or_billed')}
              className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                revenueMode === 'contract_or_billed'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Base Contrat / Facturé
            </button>
            <button
              type="button"
              onClick={() => setRevenueMode('strict_invoiced')}
              className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                revenueMode === 'strict_invoiced'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Facturation réelle stricte
            </button>
          </div>
        </div>
      </div>

      {/* Bandeau 4 KPI unboxed séparés par filets */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-4 border-y border-slate-200 dark:border-slate-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="pt-2 lg:pt-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Marge prévisionnelle pondérée
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {kpis.avgForecastPct.toFixed(1)}%
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            {formatCurrency(kpis.totalForecastMargin, currency)}
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Marge réelle temps réel
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {kpis.avgActualPct.toFixed(1)}%
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            {formatCurrency(kpis.totalActualMargin, currency)}
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Écart global (Réel vs Prévu)
          </div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 inline-flex items-center gap-1.5 ${
              kpis.globalVariancePts >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {kpis.globalVariancePts >= 0 ? (
              <TrendingUp className="w-5 h-5 shrink-0" />
            ) : (
              <TrendingDown className="w-5 h-5 shrink-0" />
            )}
            <span>
              {kpis.globalVariancePts >= 0 ? '+' : ''}
              {kpis.globalVariancePts.toFixed(1)} pts
            </span>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            {kpis.globalVarianceAmount >= 0 ? '+' : ''}
            {formatCurrency(kpis.globalVarianceAmount, currency)}
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Santé du portefeuille ({rows.length} projets)
          </div>
          <div className="flex items-baseline gap-4 mt-1 font-mono tabular-nums">
            <div>
              <span className="text-2xl font-bold text-rose-600 dark:text-rose-400">
                {kpis.driftCount}
              </span>
              <span className="text-xs font-sans text-slate-500 dark:text-slate-400 ml-1">
                en dérive
              </span>
            </div>
            <div>
              <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {kpis.outperformingCount}
              </span>
              <span className="text-xs font-sans text-slate-500 dark:text-slate-400 ml-1">
                en avance
              </span>
            </div>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Seuil d&apos;alerte : écart ≤ -5 pts ou marge &lt; 12%
          </div>
        </div>
      </div>

      {/* Filtres & recherche */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Tous (${rows.length})` },
              {
                id: 'drift',
                label: `En dérive (${rows.filter((r) => r.status === 'drift').length})`,
              },
              {
                id: 'on_track',
                label: `Conformes (${rows.filter((r) => r.status === 'on_track').length})`,
              },
              {
                id: 'outperforming',
                label: `Surperformance (${rows.filter((r) => r.status === 'outperforming').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === tab.id
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrer par projet ou client..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </div>
      </div>

      {/* Graphique Recharts comparatif Prévisionnel vs Réel */}
      {filteredAndSortedRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Aucun projet ne correspond aux filtres sélectionnés.
        </div>
      ) : (
        <>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={filteredAndSortedRows.slice(0, 14)}
                margin={{ top: 12, right: 16, left: 0, bottom: 28 }}
                barGap={4}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#94A3B8"
                  strokeOpacity={0.22}
                />
                <XAxis
                  dataKey="shortName"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  interval={0}
                  angle={-18}
                  textAnchor="end"
                  height={52}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) => `${v}%`}
                  width={46}
                />
                <ReferenceLine y={0} stroke="#64748B" strokeWidth={1} />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0].payload as ProjectMarginComparisonRow;
                    return (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-3 text-xs space-y-1.5 min-w-[240px]">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {row.projectName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.clientName} · {row.statusLabel}
                        </div>
                        <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1 font-mono tabular-nums">
                          <div className="flex justify-between gap-4">
                            <span className="font-sans text-slate-500 dark:text-slate-400">
                              Marge prévisionnelle :
                            </span>
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              {row.forecastMarginPct.toFixed(1)}% (
                              {formatCurrency(row.forecastMarginAmount, currency)})
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="font-sans text-slate-500 dark:text-slate-400">
                              Marge réelle :
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {row.actualMarginPct.toFixed(1)}% (
                              {formatCurrency(row.actualMarginAmount, currency)})
                            </span>
                          </div>
                          <div className="flex justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
                            <span className="font-sans text-slate-500 dark:text-slate-400">
                              Écart :
                            </span>
                            <span
                              className={`font-bold ${
                                row.variancePctPoints >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {row.variancePctPoints >= 0 ? '+' : ''}
                              {row.variancePctPoints.toFixed(1)} pts (
                              {row.varianceAmount >= 0 ? '+' : ''}
                              {formatCurrency(row.varianceAmount, currency)})
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px', paddingTop: '4px' }}
                  formatter={(value) =>
                    value === 'forecastMarginPct'
                      ? 'Marge prévisionnelle initiale (%)'
                      : 'Marge réelle temps réel (%)'
                  }
                />
                <Bar
                  dataKey="forecastMarginPct"
                  name="forecastMarginPct"
                  fill="#94A3B8"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={26}
                />
                <Bar
                  dataKey="actualMarginPct"
                  name="actualMarginPct"
                  fill="#2563EB"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={26}
                >
                  {filteredAndSortedRows.slice(0, 14).map((entry) => (
                    <Cell key={entry.projectId} fill={entry.barColor} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Tableau comparatif détaillé par projet */}
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                  <th className="py-2.5 px-3">Projet &amp; Client</th>
                  <th className="py-2.5 px-3 text-right">Source Prévision</th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('forecastMarginPct')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <span>Marge Prévue</span>
                      {sortColumn === 'forecastMarginPct' &&
                        (sortDir === 'asc' ? (
                          <ArrowUpNarrowWide className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownWideNarrow className="w-3.5 h-3.5" />
                        ))}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('actualMarginPct')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <span>Marge Réelle</span>
                      {sortColumn === 'actualMarginPct' &&
                        (sortDir === 'asc' ? (
                          <ArrowUpNarrowWide className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownWideNarrow className="w-3.5 h-3.5" />
                        ))}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('variancePct')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <span>Écart (pts)</span>
                      {sortColumn === 'variancePct' &&
                        (sortDir === 'asc' ? (
                          <ArrowUpNarrowWide className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownWideNarrow className="w-3.5 h-3.5" />
                        ))}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('varianceAmount')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <span>Écart Valeur</span>
                      {sortColumn === 'varianceAmount' &&
                        (sortDir === 'asc' ? (
                          <ArrowUpNarrowWide className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownWideNarrow className="w-3.5 h-3.5" />
                        ))}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredAndSortedRows.map((row) => (
                  <tr
                    key={row.projectId}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {row.projectName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {row.clientName} · Avancement {row.progressPct}%
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right text-[11px] text-slate-500 dark:text-slate-400">
                      <div>{row.forecastSourceLabel}</div>
                      <div className="font-mono tabular-nums text-[10px]">
                        Coût est. {formatCurrency(row.forecastCost, currency)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-700 dark:text-slate-200">
                        {row.forecastMarginPct.toFixed(1)}%
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatCurrency(row.forecastMarginAmount, currency)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {row.actualMarginPct.toFixed(1)}%
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatCurrency(row.actualMarginAmount, currency)}
                      </div>
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                        row.variancePctPoints >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {row.variancePctPoints >= 0 ? '+' : ''}
                      {row.variancePctPoints.toFixed(1)} pts
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                        row.varianceAmount >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {row.varianceAmount >= 0 ? '+' : ''}
                      {formatCurrency(row.varianceAmount, currency)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <span
                        className={`text-xs font-semibold whitespace-nowrap ${
                          row.status === 'drift'
                            ? 'text-rose-600 dark:text-rose-400'
                            : row.status === 'outperforming'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-blue-600 dark:text-blue-400'
                        }`}
                      >
                        {row.statusLabel}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};
