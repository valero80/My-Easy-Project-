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
  ArrowDownUp,
  Briefcase,
  Download,
  Search,
  TrendingUp,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import type { ExportableDocument, ExportableProject } from '../utils/exporters';
import type { PayslipRecord, PurchaseOrderRecord, StockMovementRecord } from './ErpModules';

export interface SectorProfitabilityRow {
  sectorName: string;
  shortName: string;
  projectCount: number;
  budgetAllocated: number;
  invoicedRevenue: number;
  actualExpenses: number;
  netMargin: number;
  profitabilityPct: number;
  performanceBand: 'high' | 'balanced' | 'pressure';
  performanceLabel: string;
  barColor: string;
}

export interface SectorProfitabilityAnalyticsWidgetProps {
  projects: Array<
    ExportableProject & {
      sectorActivity?: string;
      projectCategory?: string;
    }
  >;
  documents: ExportableDocument[];
  stockMovements: StockMovementRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  payslips: PayslipRecord[];
  currency: Currency;
  onNavigateProjects?: () => void;
  onTriggerToast?: (msg: string) => void;
}

type SectorSortKey = 'margin_pct_desc' | 'margin_desc' | 'revenue_desc' | 'expenses_desc';

function formatCompactMoney(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}Md`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${Math.round(val / 1_000)}k`;
  return String(Math.round(val));
}

function truncateSector(label: string, maxLen = 20): string {
  const clean = (label || 'Autre Secteur').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export const SectorProfitabilityAnalyticsWidget: React.FC<
  SectorProfitabilityAnalyticsWidgetProps
> = ({
  projects,
  documents,
  stockMovements,
  purchaseOrders,
  payslips,
  currency,
  onNavigateProjects,
  onTriggerToast,
}) => {
  const [sortKey, setSortKey] = useState<SectorSortKey>('margin_pct_desc');
  const [searchQuery, setSearchQuery] = useState('');
  const [chartView, setChartView] = useState<'revenue_vs_cost' | 'margin_pct'>('revenue_vs_cost');

  const { sectorRows, summary } = useMemo(() => {
    const map = new Map<
      string,
      {
        sectorName: string;
        projectCount: number;
        budgetAllocated: number;
        invoicedRevenue: number;
        actualExpenses: number;
      }
    >();

    const activeDocs = documents.filter(
      (d) =>
        d &&
        (d.docType === 'invoice' || d.docType === 'proforma') &&
        d.status !== 'draft' &&
        d.status !== 'cancelled'
    );

    const outMovements = stockMovements.filter((m) => m && m.movementType === 'OUT');

    // Répartition proportionnelle des bulletins de paie non affectés à un projet précis
    const totalPayrollGross = payslips.reduce(
      (s, p) => s + (Number((p as unknown as { grossSalary?: number }).grossSalary) || Number(p.netSalary) || 0),
      0
    );
    const totalProjectsBudget = projects.reduce((s, p) => s + Math.max(0, Number(p.budget) || 0), 0);

    for (const proj of projects) {
      if (!proj) continue;
      const sectorName = (
        proj.sectorActivity ||
        proj.sectorLabel ||
        proj.projectCategory ||
        proj.projectType ||
        'Ingénierie & Services'
      ).trim();
      const key = sectorName.toLowerCase();

      const projNameLower = proj.name.trim().toLowerCase();

      // CA facturé réel du projet
      const docsRevenue = activeDocs
        .filter((d) => {
          const anyDoc = d as ExportableDocument & { projectId?: string };
          return (
            anyDoc.projectId === proj.id ||
            (d.projectName || '').trim().toLowerCase() === projNameLower
          );
        })
        .reduce((s, d) => s + Math.max(0, Number(d.totalAmount) || 0), 0);

      const invoicedRevenue = Math.max(
        docsRevenue,
        Number(proj.invoicedAmount) || 0,
        Number(proj.billedAmount) || 0
      );

      // Dépenses réelles : sorties stock + achats PO + quote-part paie ou spent
      const stockCost = outMovements
        .filter((m) => {
          const anyM = m as StockMovementRecord & { projectId?: string; projectName?: string };
          return (
            anyM.projectId === proj.id ||
            (anyM.projectName || '').trim().toLowerCase() === projNameLower
          );
        })
        .reduce(
          (s, m) =>
            s +
            Math.max(
              0,
              Number(m.totalValue) || (Number(m.quantity) || 0) * (Number(m.unitCost) || 0)
            ),
          0
        );

      const poCost = purchaseOrders
        .filter((po) => {
          if (!po || po.status === 'cancelled') return false;
          const anyPo = po as PurchaseOrderRecord & { projectId?: string; projectName?: string };
          return (
            anyPo.projectId === proj.id ||
            (anyPo.projectName || '').trim().toLowerCase() === projNameLower
          );
        })
        .reduce(
          (s, po) =>
            s +
            Math.max(
              0,
              Number(po.totalTTC) || Number(po.totalHT) || 0
            ),
          0
        );

      const budgetShare =
        totalProjectsBudget > 0 && totalPayrollGross > 0
          ? (Math.max(0, Number(proj.budget) || 0) / totalProjectsBudget) * totalPayrollGross
          : 0;

      const computedActualCost = stockCost + poCost + budgetShare;
      const actualExpenses = Math.max(computedActualCost, Number(proj.spent) || 0);

      let entry = map.get(key);
      if (!entry) {
        entry = {
          sectorName,
          projectCount: 0,
          budgetAllocated: 0,
          invoicedRevenue: 0,
          actualExpenses: 0,
        };
        map.set(key, entry);
      }

      entry.projectCount += 1;
      entry.budgetAllocated += Math.max(0, Number(proj.budget) || 0);
      entry.invoicedRevenue += invoicedRevenue;
      entry.actualExpenses += actualExpenses;
    }

    const rows: SectorProfitabilityRow[] = Array.from(map.values()).map((e) => {
      const invoicedRevenue = Math.round(e.invoicedRevenue);
      const actualExpenses = Math.round(e.actualExpenses);
      const netMargin = invoicedRevenue - actualExpenses;
      const profitabilityPct =
        invoicedRevenue > 0
          ? Math.round((netMargin / invoicedRevenue) * 1000) / 10
          : actualExpenses > 0
          ? -100
          : 0;

      let performanceBand: SectorProfitabilityRow['performanceBand'] = 'balanced';
      let performanceLabel = 'Équilibré (12–25%)';
      let barColor = '#F59E0B';

      if (profitabilityPct >= 25) {
        performanceBand = 'high';
        performanceLabel = 'Très performant (≥ 25%)';
        barColor = '#10B981';
      } else if (profitabilityPct < 12) {
        performanceBand = 'pressure';
        performanceLabel = 'Sous pression (< 12%)';
        barColor = '#E11D48';
      }

      return {
        sectorName: e.sectorName,
        shortName: truncateSector(e.sectorName, 18),
        projectCount: e.projectCount,
        budgetAllocated: Math.round(e.budgetAllocated),
        invoicedRevenue,
        actualExpenses,
        netMargin,
        profitabilityPct,
        performanceBand,
        performanceLabel,
        barColor,
      };
    });

    const totalRevenue = rows.reduce((s, r) => s + r.invoicedRevenue, 0);
    const totalExpenses = rows.reduce((s, r) => s + r.actualExpenses, 0);
    const totalMargin = totalRevenue - totalExpenses;
    const globalMarginPct =
      totalRevenue > 0 ? Math.round((totalMargin / totalRevenue) * 1000) / 10 : 0;
    const topSector =
      [...rows].sort((a, b) => b.profitabilityPct - a.profitabilityPct)[0] || null;

    return {
      sectorRows: rows,
      summary: {
        sectorCount: rows.length,
        totalRevenue,
        totalExpenses,
        totalMargin,
        globalMarginPct,
        topSector,
      },
    };
  }, [projects, documents, stockMovements, purchaseOrders, payslips]);

  const filteredSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? sectorRows.filter((r) => r.sectorName.toLowerCase().includes(q))
      : [...sectorRows];
    list.sort((a, b) => {
      if (sortKey === 'margin_pct_desc') return b.profitabilityPct - a.profitabilityPct;
      if (sortKey === 'margin_desc') return b.netMargin - a.netMargin;
      if (sortKey === 'revenue_desc') return b.invoicedRevenue - a.invoicedRevenue;
      return b.actualExpenses - a.actualExpenses;
    });
    return list;
  }, [sectorRows, searchQuery, sortKey]);

  const handleExportCsv = () => {
    if (filteredSortedRows.length === 0) {
      onTriggerToast?.('Aucun secteur d’activité à exporter.');
      return;
    }
    const headers = [
      'Secteur Activité',
      'Nb Projets',
      'Budget Alloué',
      'CA Facturé',
      'Dépenses Réelles',
      'Marge Réelle',
      'Rentabilité (%)',
      'Performance',
    ];
    const lines = filteredSortedRows.map((r) =>
      [
        `"${r.sectorName.replace(/"/g, '""')}"`,
        r.projectCount,
        r.budgetAllocated,
        r.invoicedRevenue,
        r.actualExpenses,
        r.netMargin,
        `${r.profitabilityPct.toFixed(1)}%`,
        `"${r.performanceLabel}"`,
      ].join(';')
    );
    const blob = new Blob([`\uFEFF${[headers.join(';'), ...lines].join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Rentabilite_Par_Secteur_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onTriggerToast?.(
      `Tableau analytique de rentabilité par secteur exporté (${filteredSortedRows.length} secteur(s)).`
    );
  };

  return (
    <section
      data-testid="sector-profitability-analytics-widget"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 transition-all duration-200 hover:shadow-md"
    >
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Analytique de Rentabilité par Secteur d&apos;Activité
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Identification des domaines les plus performants par confrontation directe du CA facturé aux dépenses réelles (stocks, achats PO &amp; main-d&apos;œuvre).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setChartView('revenue_vs_cost')}
              className={`px-2.5 py-1.5 rounded-md font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                chartView === 'revenue_vs_cost'
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              CA vs Dépenses
            </button>
            <button
              type="button"
              onClick={() => setChartView('margin_pct')}
              className={`px-2.5 py-1.5 rounded-md font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                chartView === 'margin_pct'
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Taux Rentabilité %
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>CSV Secteurs</span>
          </button>

          {onNavigateProjects && (
            <button
              type="button"
              onClick={onNavigateProjects}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
              <span>Projets</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 KPI unboxed */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3.5 border-y border-slate-200 dark:border-slate-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="pt-1 lg:pt-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Domaine le plus performant
          </div>
          <div className="text-base font-bold text-slate-900 dark:text-white mt-1 truncate">
            {summary.topSector ? summary.topSector.sectorName : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
            {summary.topSector
              ? `${summary.topSector.profitabilityPct.toFixed(1).replace('.', ',')}% de marge`
              : 'Aucun projet'}
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            CA Facturé Consolidé
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatCurrency(summary.totalRevenue, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {summary.sectorCount} secteur(s) actif(s)
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Dépenses Réelles Totales
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-700 dark:text-slate-200 mt-0.5">
            {formatCurrency(summary.totalExpenses, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Stocks + Achats PO + Paie
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Marge Réelle Consolidée
          </div>
          <div
            className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
              summary.totalMargin >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatCurrency(summary.totalMargin, currency)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            Rentabilité moyenne : {summary.globalMarginPct.toFixed(1).replace('.', ',')}%
          </div>
        </div>
      </div>

      {sectorRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Créez au moins un projet pour analyser la rentabilité par secteur d&apos;activité.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Graphique Recharts */}
          <div className="xl:col-span-5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {chartView === 'revenue_vs_cost'
                  ? 'CA Facturé vs Dépenses Réelles par secteur'
                  : 'Classement des taux de rentabilité (%)'}
              </span>
            </div>

            <div className="h-[270px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartView === 'revenue_vs_cost' ? (
                  <BarChart
                    data={filteredSortedRows.slice(0, 8)}
                    margin={{ top: 10, right: 12, left: 0, bottom: 20 }}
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
                      tick={{ fontSize: 10, fill: '#94A3B8' }}
                      interval={0}
                      angle={-18}
                      textAnchor="end"
                      height={46}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#94A3B8' }}
                      tickFormatter={formatCompactMoney}
                      width={54}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as SectorProfitabilityRow;
                        return (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-3 text-xs space-y-1 min-w-[230px]">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {row.sectorName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {row.projectCount} projet(s) · {row.performanceLabel}
                            </div>
                            <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1 font-mono tabular-nums">
                              <div className="flex justify-between gap-3">
                                <span className="font-sans text-slate-500">CA Facturé :</span>
                                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                                  {formatCurrency(row.invoicedRevenue, currency)}
                                </span>
                              </div>
                              <div className="flex justify-between gap-3">
                                <span className="font-sans text-slate-500">Dépenses Réelles :</span>
                                <span className="text-amber-600 dark:text-amber-400">
                                  {formatCurrency(row.actualExpenses, currency)}
                                </span>
                              </div>
                              <div className="flex justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
                                <span className="font-sans text-slate-500">Marge Réelle :</span>
                                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                  {formatCurrency(row.netMargin, currency)} ({row.profitabilityPct.toFixed(1)}%)
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      dataKey="invoicedRevenue"
                      name="CA Facturé"
                      fill="#4F46E5"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={26}
                    />
                    <Bar
                      dataKey="actualExpenses"
                      name="Dépenses Réelles"
                      fill="#F59E0B"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={26}
                    />
                  </BarChart>
                ) : (
                  <BarChart
                    data={filteredSortedRows.slice(0, 8)}
                    layout="vertical"
                    margin={{ top: 8, right: 24, left: 6, bottom: 8 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      stroke="#94A3B8"
                      strokeOpacity={0.22}
                    />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#94A3B8' }}
                      tickFormatter={(v) => `${v}%`}
                    />
                    <YAxis
                      type="category"
                      dataKey="shortName"
                      width={126}
                      tick={{ fontSize: 11, fill: '#94A3B8' }}
                    />
                    <ReferenceLine
                      x={20}
                      stroke="#10B981"
                      strokeDasharray="4 4"
                      label={{ value: 'Cible 20%', position: 'top', fill: '#10B981', fontSize: 10 }}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                      formatter={(val) => [`${Number(val ?? 0).toFixed(1)}%`, 'Rentabilité']}
                    />
                    <Bar dataKey="profitabilityPct" radius={[0, 4, 4, 0]} maxBarSize={18}>
                      {filteredSortedRows.slice(0, 8).map((entry) => (
                        <Cell key={entry.sectorName} fill={entry.barColor} />
                      ))}
                    </Bar>
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* Tableau comparatif des secteurs */}
          <div className="xl:col-span-7 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrer un secteur..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center gap-2 text-xs">
                <ArrowDownUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  aria-label="Trier les secteurs par performance"
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value as SectorSortKey)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <option value="margin_pct_desc">Rentabilité (%) décroissante</option>
                  <option value="margin_desc">Marge réelle décroissante</option>
                  <option value="revenue_desc">CA facturé décroissant</option>
                  <option value="expenses_desc">Dépenses réelles décroissantes</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl max-h-[295px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">Secteur d&apos;Activité</th>
                    <th className="py-2.5 px-3 text-right">CA Facturé</th>
                    <th className="py-2.5 px-3 text-right">Dépenses Réelles</th>
                    <th className="py-2.5 px-3 text-right">Marge Réelle</th>
                    <th className="py-2.5 px-3 text-right">Rentabilité</th>
                    <th className="py-2.5 px-3 text-right">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredSortedRows.map((row) => (
                    <tr
                      key={row.sectorName}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {row.sectorName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {row.projectCount} projet(s) · Budget {formatCurrency(row.budgetAllocated, currency)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {formatCurrency(row.invoicedRevenue, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatCurrency(row.actualExpenses, currency)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                          row.netMargin >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatCurrency(row.netMargin, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                        <span
                          className={
                            row.performanceBand === 'high'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : row.performanceBand === 'balanced'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }
                        >
                          {row.profitabilityPct.toFixed(1).replace('.', ',')}%
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            row.performanceBand === 'high'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : row.performanceBand === 'balanced'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {row.performanceLabel}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
