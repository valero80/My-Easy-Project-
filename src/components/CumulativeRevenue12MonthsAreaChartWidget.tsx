import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Download, TrendingUp } from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import type { ExportableDocument, ExportableProject } from '../utils/exporters';

export interface CumulativeRevenue12MonthsAreaChartWidgetProps {
  documents: ExportableDocument[];
  projects?: ExportableProject[];
  currency: Currency;
  onNavigateDocuments?: () => void;
  onTriggerToast?: (msg: string) => void;
}

interface MonthlyCumulativePoint {
  monthKey: string;
  label: string;
  fullLabel: string;
  monthlyBilled: number;
  monthlyCollected: number;
  cumulativeBilled: number;
  cumulativeCollected: number;
  invoiceCount: number;
}

const MONTHS_SHORT_FR = [
  'Jan',
  'Fév',
  'Mar',
  'Avr',
  'Mai',
  'Juin',
  'Juil',
  'Août',
  'Sep',
  'Oct',
  'Nov',
  'Déc',
];

const MONTHS_FULL_FR = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

function parseDateSafe(raw?: string | null): Date | null {
  if (!raw) return null;
  const iso = raw.slice(0, 10);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const dt = new Date(raw);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatCompactMoney(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}Md`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${Math.round(val / 1_000)}k`;
  return String(Math.round(val));
}

export const CumulativeRevenue12MonthsAreaChartWidget: React.FC<
  CumulativeRevenue12MonthsAreaChartWidgetProps
> = ({ documents, projects = [], currency, onNavigateDocuments, onTriggerToast }) => {
  const [viewMode, setViewMode] = useState<'cumulative' | 'monthly_and_cumulative'>('cumulative');

  const analytics = useMemo(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    // Rolling 12-month buckets ending on current month
    const buckets: Array<{
      monthKey: string;
      label: string;
      fullLabel: string;
      monthlyBilled: number;
      monthlyCollected: number;
      invoiceCount: number;
    }> = [];

    for (let i = 11; i >= 0; i--) {
      const dt = new Date(currentYear, currentMonth - i, 1);
      const y = dt.getFullYear();
      const m = dt.getMonth();
      buckets.push({
        monthKey: `${y}-${String(m + 1).padStart(2, '0')}`,
        label: `${MONTHS_SHORT_FR[m]} ${String(y).slice(-2)}`,
        fullLabel: `${MONTHS_FULL_FR[m]} ${y}`,
        monthlyBilled: 0,
        monthlyCollected: 0,
        invoiceCount: 0,
      });
    }

    const bucketMap = new Map<string, (typeof buckets)[number]>();
    buckets.forEach((b) => bucketMap.set(b.monthKey, b));

    const validDocs = documents.filter(
      (d) =>
        d &&
        d.docType !== 'quote' &&
        d.status !== 'draft' &&
        d.status !== 'cancelled'
    );

    let matchedDocsCount = 0;
    for (const doc of validDocs) {
      const dt = parseDateSafe(doc.issueDate) || parseDateSafe(doc.dueDate);
      if (!dt) continue;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const bucket = bucketMap.get(key);
      if (!bucket) continue;

      const billed = Math.max(0, Number(doc.totalAmount) || 0);
      const collected =
        doc.status === 'paid'
          ? billed
          : Math.min(billed, Math.max(0, Number(doc.paidAmount) || 0));

      bucket.monthlyBilled += billed;
      bucket.monthlyCollected += collected;
      bucket.invoiceCount += 1;
      matchedDocsCount += 1;
    }

    // If no documents fall inside the last 12 months, fallback cleanly to project billed/paid totals on the latest active months
    if (matchedDocsCount === 0 && projects.length > 0) {
      const totalProjBilled = projects.reduce(
        (s, p) => s + Math.max(0, Number(p.billedAmount) || Number(p.invoicedAmount) || 0),
        0
      );
      const totalProjPaid = projects.reduce(
        (s, p) => s + Math.max(0, Number(p.paidAmount) || 0),
        0
      );
      if (totalProjBilled > 0) {
        const lastBucket = buckets[buckets.length - 1];
        lastBucket.monthlyBilled = totalProjBilled;
        lastBucket.monthlyCollected = totalProjPaid;
      }
    }

    let runningBilled = 0;
    let runningCollected = 0;

    const series: MonthlyCumulativePoint[] = buckets.map((b) => {
      runningBilled += b.monthlyBilled;
      runningCollected += b.monthlyCollected;
      return {
        monthKey: b.monthKey,
        label: b.label,
        fullLabel: b.fullLabel,
        monthlyBilled: Math.round(b.monthlyBilled),
        monthlyCollected: Math.round(b.monthlyCollected),
        cumulativeBilled: Math.round(runningBilled),
        cumulativeCollected: Math.round(runningCollected),
        invoiceCount: b.invoiceCount,
      };
    });

    const totalCumulativeBilled = series[series.length - 1]?.cumulativeBilled || 0;
    const totalCumulativeCollected = series[series.length - 1]?.cumulativeCollected || 0;
    const avgMonthlyRevenue = Math.round(totalCumulativeBilled / 12);
    const collectionRatePct =
      totalCumulativeBilled > 0
        ? Math.round((totalCumulativeCollected / totalCumulativeBilled) * 1000) / 10
        : 0;

    const prevCumulative = series[series.length - 2]?.cumulativeBilled || 0;
    const lastMonthAdded = series[series.length - 1]?.monthlyBilled || 0;
    const cumulativeGrowthLastMonthPct =
      prevCumulative > 0
        ? Math.round(((totalCumulativeBilled - prevCumulative) / prevCumulative) * 1000) / 10
        : lastMonthAdded > 0
          ? 100
          : 0;

    const peakMonth = series.reduce<MonthlyCumulativePoint | null>(
      (best, pt) => (!best || pt.monthlyBilled > best.monthlyBilled ? pt : best),
      null
    );

    return {
      series,
      totalCumulativeBilled,
      totalCumulativeCollected,
      avgMonthlyRevenue,
      collectionRatePct,
      cumulativeGrowthLastMonthPct,
      peakMonth,
      matchedDocsCount,
    };
  }, [documents, projects]);

  const handleExportCsv = () => {
    const headers = [
      'Période',
      'Mois',
      'Factures Émises (Nb)',
      'Revenus Mensuels Facturés',
      'Revenus Mensuels Encaissés',
      'Revenus Cumulés Facturés (12M)',
      'Revenus Cumulés Encaissés (12M)',
    ];
    const rows = [
      headers.join(';'),
      ...analytics.series.map((pt) =>
        [
          pt.monthKey,
          `"${pt.fullLabel}"`,
          pt.invoiceCount,
          pt.monthlyBilled,
          pt.monthlyCollected,
          pt.cumulativeBilled,
          pt.cumulativeCollected,
        ].join(';')
      ),
    ];
    const blob = new Blob(['\uFEFF' + rows.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `revenus_cumules_12_mois_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onTriggerToast?.('Export CSV de l’évolution mensuelle des revenus cumulés (12 mois) téléchargé.');
  };

  return (
    <section
      aria-label="Évolution mensuelle des revenus cumulés sur les 12 derniers mois"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
    >
      {/* En-tête & contrôles */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              Trajectoire Revenus 12 Mois Glissants · {analytics.series[0]?.label} →{' '}
              {analytics.series[analytics.series.length - 1]?.label} ·{' '}
              {analytics.matchedDocsCount} facture(s)
            </span>
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Évolution Mensuelle des Revenus Cumulés (12 Derniers Mois)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Mode d'affichage du graphique des revenus cumulés"
            className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          >
            <button
              type="button"
              onClick={() => setViewMode('cumulative')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                viewMode === 'cumulative'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Courbes Cumulées
            </button>
            <button
              type="button"
              onClick={() => setViewMode('monthly_and_cumulative')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                viewMode === 'monthly_and_cumulative'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Cumulé + Mensuel
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exporter CSV</span>
          </button>

          {onNavigateDocuments && (
            <button
              type="button"
              onClick={onNavigateDocuments}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <span>Factures</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Bandeau KPI 4 colonnes unboxed */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="py-2 sm:py-0 sm:pr-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Revenus facturés cumulés (12M)
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {formatCurrency(analytics.totalCumulativeBilled, currency)}
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            +{analytics.cumulativeGrowthLastMonthPct.toFixed(1)}% sur le dernier mois
          </div>
        </div>

        <div className="py-2 sm:py-0 sm:px-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Revenus encaissés cumulés (12M)
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCurrency(analytics.totalCumulativeCollected, currency)}
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Taux de recouvrement : {analytics.collectionRatePct.toFixed(1)}%
          </div>
        </div>

        <div className="py-2 sm:py-0 sm:px-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Moyenne mensuelle (12M)
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatCurrency(analytics.avgMonthlyRevenue, currency)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Rythme de facturation mensuel
          </div>
        </div>

        <div className="py-2 sm:py-0 sm:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Pic mensuel de revenus
          </div>
          <div className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
            {analytics.peakMonth && analytics.peakMonth.monthlyBilled > 0
              ? analytics.peakMonth.fullLabel
              : 'Aucune facture sur 12M'}
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {analytics.peakMonth && analytics.peakMonth.monthlyBilled > 0
              ? formatCurrency(analytics.peakMonth.monthlyBilled, currency)
              : 'Émettez une facture pour alimenter la courbe'}
          </div>
        </div>
      </div>

      {/* Graphique Recharts AreaChart */}
      <div className="h-[310px] w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/60 p-3">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={analytics.series}
            margin={{ top: 14, right: 18, left: 6, bottom: 4 }}
          >
            <defs>
              <linearGradient id="cumulBilledGrad12m" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.36} />
                <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="cumulCollectedGrad12m" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10B981" stopOpacity={0.34} />
                <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="monthlyBilledGrad12m" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="rgba(148, 163, 184, 0.22)"
            />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#94A3B8' }}
              tickLine={false}
              axisLine={{ stroke: 'rgba(148, 163, 184, 0.3)' }}
            />
            <YAxis
              tick={{ fontSize: 11, fill: '#94A3B8' }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => formatCompactMoney(Number(v) || 0)}
              width={64}
            />
            {analytics.avgMonthlyRevenue > 0 && viewMode === 'monthly_and_cumulative' && (
              <ReferenceLine
                y={analytics.avgMonthlyRevenue}
                stroke="#94A3B8"
                strokeDasharray="4 4"
              />
            )}
            <Tooltip
              contentStyle={{
                backgroundColor: '#0F172A',
                borderColor: '#334155',
                borderRadius: '8px',
                color: '#F8FAFC',
                fontSize: '12px',
              }}
              labelStyle={{ color: '#E2E8F0', fontWeight: 700, marginBottom: '4px' }}
              formatter={(value, name) => [
                formatCurrency(Number(value ?? 0), currency),
                String(name),
              ]}
            />
            <Legend
              wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
              iconType="circle"
            />
            <Area
              type="monotone"
              dataKey="cumulativeBilled"
              name="Revenus Facturés Cumulés"
              stroke="#3B82F6"
              strokeWidth={2.5}
              fill="url(#cumulBilledGrad12m)"
              activeDot={{ r: 5, strokeWidth: 2, stroke: '#EFF6FF' }}
            />
            <Area
              type="monotone"
              dataKey="cumulativeCollected"
              name="Revenus Encaissés Cumulés"
              stroke="#10B981"
              strokeWidth={2.2}
              fill="url(#cumulCollectedGrad12m)"
              activeDot={{ r: 5, strokeWidth: 2, stroke: '#ECFDF5' }}
            />
            {viewMode === 'monthly_and_cumulative' && (
              <Area
                type="monotone"
                dataKey="monthlyBilled"
                name="Revenus du Mois (Facturés)"
                stroke="#F59E0B"
                strokeWidth={1.8}
                strokeDasharray="4 3"
                fill="url(#monthlyBilledGrad12m)"
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
};
