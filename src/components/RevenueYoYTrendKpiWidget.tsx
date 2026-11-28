import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Download,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import type { ExportableDocument } from '../utils/exporters';

export interface RevenueYoYTrendKpiWidgetProps {
  documents: ExportableDocument[];
  currency: Currency;
  onNavigateDocuments?: () => void;
  onTriggerToast?: (msg: string) => void;
}

type YoYPeriodMode = 'month' | 'quarter' | 'ytd' | 'rolling_12m';

interface YoYMonthlyPoint {
  monthKey: string;
  label: string;
  currentYearRevenue: number;
  previousYearRevenue: number;
  currentYearCount: number;
  previousYearCount: number;
  deltaAmount: number;
  deltaPct: number | null;
}

const SHORT_MONTHS_FR = [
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

function parseDocumentDateSafe(raw?: string | null): Date | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const iso = trimmed.slice(0, 10);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

function formatCompactAxisValue(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}Md`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(Math.round(value));
}

function buildPeriodRanges(mode: YoYPeriodMode, now: Date) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const curYear = today.getFullYear();
  const curMonth = today.getMonth();
  const curDay = today.getDate();

  let currentStart: Date;
  let currentEnd: Date = today;
  let periodCaption: string;

  if (mode === 'month') {
    currentStart = new Date(curYear, curMonth, 1);
    periodCaption = `${SHORT_MONTHS_FR[curMonth]} ${curYear} vs ${SHORT_MONTHS_FR[curMonth]} ${curYear - 1}`;
  } else if (mode === 'quarter') {
    const qStartMonth = Math.floor(curMonth / 3) * 3;
    const qNumber = Math.floor(curMonth / 3) + 1;
    currentStart = new Date(curYear, qStartMonth, 1);
    periodCaption = `T${qNumber} ${curYear} vs T${qNumber} ${curYear - 1}`;
  } else if (mode === 'ytd') {
    currentStart = new Date(curYear, 0, 1);
    periodCaption = `Cumul Jan–${SHORT_MONTHS_FR[curMonth]} ${curYear} vs ${curYear - 1}`;
  } else {
    currentStart = new Date(curYear, curMonth - 11, 1);
    periodCaption = `12 derniers mois vs 12 mois N-1`;
  }

  const prevStart = new Date(
    currentStart.getFullYear() - 1,
    currentStart.getMonth(),
    currentStart.getDate()
  );
  const prevEnd = new Date(curYear - 1, curMonth, curDay, 23, 59, 59, 999);

  // Build ordered month buckets for chart comparison
  const monthBuckets: Array<{ year: number; month: number; label: string }> = [];
  if (mode === 'month') {
    // Show last 6 months ending at current month for meaningful trend context
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(curYear, curMonth - offset, 1);
      monthBuckets.push({
        year: d.getFullYear(),
        month: d.getMonth(),
        label: SHORT_MONTHS_FR[d.getMonth()],
      });
    }
  } else if (mode === 'quarter') {
    const qStartMonth = Math.floor(curMonth / 3) * 3;
    for (let m = qStartMonth; m < qStartMonth + 3; m++) {
      monthBuckets.push({
        year: curYear,
        month: m,
        label: SHORT_MONTHS_FR[m],
      });
    }
  } else if (mode === 'ytd') {
    for (let m = 0; m <= curMonth; m++) {
      monthBuckets.push({
        year: curYear,
        month: m,
        label: SHORT_MONTHS_FR[m],
      });
    }
  } else {
    for (let offset = 11; offset >= 0; offset--) {
      const d = new Date(curYear, curMonth - offset, 1);
      monthBuckets.push({
        year: d.getFullYear(),
        month: d.getMonth(),
        label: `${SHORT_MONTHS_FR[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`,
      });
    }
  }

  return {
    currentStart,
    currentEnd,
    prevStart,
    prevEnd,
    periodCaption,
    monthBuckets,
    currentYearLabel: `Période N (${curYear})`,
    previousYearLabel: `Période N-1 (${curYear - 1})`,
  };
}

export const RevenueYoYTrendKpiWidget: React.FC<RevenueYoYTrendKpiWidgetProps> = ({
  documents,
  currency,
  onNavigateDocuments,
  onTriggerToast,
}) => {
  const [periodMode, setPeriodMode] = useState<YoYPeriodMode>('ytd');

  const analytics = useMemo(() => {
    const now = new Date();
    const {
      currentStart,
      currentEnd,
      prevStart,
      prevEnd,
      periodCaption,
      monthBuckets,
      currentYearLabel,
      previousYearLabel,
    } = buildPeriodRanges(periodMode, now);

    const eligibleDocs = documents.filter(
      (d) =>
        d &&
        (d.docType === 'invoice' || d.docType === 'proforma') &&
        d.status !== 'draft' &&
        d.status !== 'cancelled'
    );

    let currentRevenue = 0;
    let previousRevenue = 0;
    let currentCount = 0;
    let previousCount = 0;

    const curStartMs = currentStart.getTime();
    const curEndMs = currentEnd.getTime();
    const prevStartMs = prevStart.getTime();
    const prevEndMs = prevEnd.getTime();

    const bucketMap = new Map<string, YoYMonthlyPoint>();
    for (const b of monthBuckets) {
      const key = `${b.year}-${String(b.month + 1).padStart(2, '0')}`;
      bucketMap.set(key, {
        monthKey: key,
        label: b.label,
        currentYearRevenue: 0,
        previousYearRevenue: 0,
        currentYearCount: 0,
        previousYearCount: 0,
        deltaAmount: 0,
        deltaPct: null,
      });
    }

    for (const doc of eligibleDocs) {
      const docDate = parseDocumentDateSafe(doc.issueDate) || parseDocumentDateSafe(doc.dueDate);
      if (!docDate) continue;
      const amount = Math.max(0, Number(doc.totalAmount) || 0);
      if (amount <= 0) continue;

      const ms = docDate.getTime();
      if (ms >= curStartMs && ms <= curEndMs) {
        currentRevenue += amount;
        currentCount += 1;
      } else if (ms >= prevStartMs && ms <= prevEndMs) {
        previousRevenue += amount;
        previousCount += 1;
      }

      // Bucket attribution for monthly chart (matching N and N-1 by same month)
      const y = docDate.getFullYear();
      const m = docDate.getMonth();
      const keyCur = `${y}-${String(m + 1).padStart(2, '0')}`;
      const curBucket = bucketMap.get(keyCur);
      if (curBucket) {
        curBucket.currentYearRevenue += amount;
        curBucket.currentYearCount += 1;
      }
      const keyPrevAsCur = `${y + 1}-${String(m + 1).padStart(2, '0')}`;
      const prevBucket = bucketMap.get(keyPrevAsCur);
      if (prevBucket) {
        prevBucket.previousYearRevenue += amount;
        prevBucket.previousYearCount += 1;
      }
    }

    const chartSeries: YoYMonthlyPoint[] = Array.from(bucketMap.values()).map((pt) => {
      const deltaAmount = Math.round(pt.currentYearRevenue - pt.previousYearRevenue);
      const deltaPct =
        pt.previousYearRevenue > 0
          ? Math.round(((pt.currentYearRevenue - pt.previousYearRevenue) / pt.previousYearRevenue) * 1000) / 10
          : pt.currentYearRevenue > 0
          ? 100
          : 0;
      return {
        ...pt,
        currentYearRevenue: Math.round(pt.currentYearRevenue),
        previousYearRevenue: Math.round(pt.previousYearRevenue),
        deltaAmount,
        deltaPct,
      };
    });

    const deltaAmount = Math.round(currentRevenue - previousRevenue);
    let deltaPct: number | null = null;
    if (previousRevenue > 0) {
      deltaPct = Math.round(((currentRevenue - previousRevenue) / previousRevenue) * 1000) / 10;
    } else if (currentRevenue > 0) {
      deltaPct = 100;
    } else {
      deltaPct = 0;
    }

    const trendDirection: 'up' | 'down' | 'flat' =
      deltaAmount > 0 ? 'up' : deltaAmount < 0 ? 'down' : 'flat';
    const trendStatusLabel =
      trendDirection === 'up'
        ? 'En hausse vs N-1'
        : trendDirection === 'down'
        ? 'En baisse vs N-1'
        : 'Stable vs N-1';

    const avgTicketCurrent = currentCount > 0 ? Math.round(currentRevenue / currentCount) : 0;
    const avgTicketPrevious = previousCount > 0 ? Math.round(previousRevenue / previousCount) : 0;

    return {
      currentRevenue: Math.round(currentRevenue),
      previousRevenue: Math.round(previousRevenue),
      currentCount,
      previousCount,
      avgTicketCurrent,
      avgTicketPrevious,
      deltaAmount,
      deltaPct,
      hasPreviousBaseline: previousRevenue > 0,
      trendDirection,
      trendStatusLabel,
      periodCaption,
      currentYearLabel,
      previousYearLabel,
      chartSeries,
    };
  }, [documents, periodMode]);

  const handleExportYoYCsv = () => {
    const headers = [
      'Période',
      'CA Période N',
      'CA Période N-1',
      'Écart Montant',
      'Variation YoY (%)',
      'Factures N',
      'Factures N-1',
    ];
    const rows = analytics.chartSeries.map((pt) =>
      [
        `"${pt.label}"`,
        pt.currentYearRevenue,
        pt.previousYearRevenue,
        pt.deltaAmount,
        pt.deltaPct !== null ? `${pt.deltaPct.toFixed(1)}%` : 'N/A',
        pt.currentYearCount,
        pt.previousYearCount,
      ].join(';')
    );
    const blob = new Blob([`\uFEFF${[headers.join(';'), ...rows].join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Tendance_CA_YoY_${periodMode}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onTriggerToast?.('Comparatif de variation du CA (N vs N-1) exporté au format CSV.');
  };

  return (
    <section
      data-testid="yoy-revenue-trend-kpi-widget"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 transition-all duration-200 hover:shadow-md"
    >
      {/* En-tête & Sélecteur de période */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            {analytics.trendDirection === 'down' ? (
              <TrendingDown className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : (
              <TrendingUp className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Tendance Financière — Variation du Chiffre d&apos;Affaires (N vs N-1)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {analytics.periodCaption} · Comparaison directe du CA facturé par rapport à la même période l&apos;année dernière.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs"
            role="group"
            aria-label="Période de comparaison YoY"
          >
            {(
              [
                { id: 'month', label: 'Mois' },
                { id: 'quarter', label: 'Trimestre' },
                { id: 'ytd', label: 'Cumul Année' },
                { id: 'rolling_12m', label: '12 Mois' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriodMode(opt.id)}
                className={`px-2.5 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  periodMode === opt.id
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportYoYCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>CSV YoY</span>
          </button>

          {onNavigateDocuments && (
            <button
              type="button"
              onClick={onNavigateDocuments}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Factures</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 KPI unboxed séparés par filets fins */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3.5 border-y border-slate-200 dark:border-slate-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="pt-1 lg:pt-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            CA Période Actuelle (N)
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatCurrency(analytics.currentRevenue, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {analytics.currentCount} facture(s) émise(s)
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            CA Même Période (N-1)
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-700 dark:text-slate-300 mt-0.5">
            {formatCurrency(analytics.previousRevenue, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {analytics.previousCount} facture(s) sur N-1
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Variation YoY (N vs N-1)
          </div>
          <div
            className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-0.5 flex items-center gap-1.5 ${
              analytics.trendDirection === 'up'
                ? 'text-emerald-600 dark:text-emerald-400'
                : analytics.trendDirection === 'down'
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {analytics.trendDirection === 'up' ? (
              <TrendingUp className="w-5 h-5 shrink-0" />
            ) : analytics.trendDirection === 'down' ? (
              <TrendingDown className="w-5 h-5 shrink-0" />
            ) : (
              <Minus className="w-5 h-5 shrink-0" />
            )}
            <span>
              {analytics.deltaAmount > 0 ? '+' : ''}
              {(analytics.deltaPct ?? 0).toFixed(1).replace('.', ',')}%
            </span>
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 mt-0.5">
            {analytics.deltaAmount >= 0 ? '+' : ''}
            {formatCurrency(analytics.deltaAmount, currency)} · {analytics.trendStatusLabel}
            {!analytics.hasPreviousBaseline && analytics.currentRevenue > 0
              ? ' (base N-1 nulle)'
              : ''}
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Panier Moyen Facture (N vs N-1)
          </div>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {formatCurrency(analytics.avgTicketCurrent, currency)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            vs {formatCurrency(analytics.avgTicketPrevious, currency)} en N-1
          </div>
        </div>
      </div>

      {/* Graphique comparatif mensuel N vs N-1 */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            Évolution mensuelle comparée — {analytics.currentYearLabel} vs {analytics.previousYearLabel}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Hors brouillons et factures annulées
          </span>
        </div>

        <div className="h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={analytics.chartSeries}
              margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
              barGap={4}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#94A3B8"
                strokeOpacity={0.22}
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#94A3B8' }}
                axisLine={{ stroke: '#475569', strokeOpacity: 0.3 }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#94A3B8' }}
                tickFormatter={formatCompactAxisValue}
                axisLine={false}
                tickLine={false}
                width={58}
              />
              <Tooltip
                cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0].payload as YoYMonthlyPoint;
                  return (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-3 text-xs space-y-1.5 min-w-[230px]">
                      <div className="font-bold text-slate-900 dark:text-white">
                        Mois : {pt.label}
                      </div>
                      <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1 font-mono tabular-nums">
                        <div className="flex justify-between gap-4">
                          <span className="font-sans text-slate-500 dark:text-slate-400">
                            CA Année N :
                          </span>
                          <span className="font-bold text-indigo-600 dark:text-indigo-400">
                            {formatCurrency(pt.currentYearRevenue, currency)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="font-sans text-slate-500 dark:text-slate-400">
                            CA Année N-1 :
                          </span>
                          <span className="text-slate-700 dark:text-slate-300">
                            {formatCurrency(pt.previousYearRevenue, currency)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
                          <span className="font-sans text-slate-500 dark:text-slate-400">
                            Variation YoY :
                          </span>
                          <span
                            className={`font-bold ${
                              pt.deltaAmount > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : pt.deltaAmount < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {pt.deltaAmount >= 0 ? '+' : ''}
                            {formatCurrency(pt.deltaAmount, currency)} (
                            {pt.deltaAmount > 0 ? '+' : ''}
                            {(pt.deltaPct ?? 0).toFixed(1).replace('.', ',')}%)
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
              />
              <Bar
                dataKey="previousYearRevenue"
                name={analytics.previousYearLabel}
                fill="#94A3B8"
                radius={[4, 4, 0, 0]}
                maxBarSize={26}
              />
              <Bar
                dataKey="currentYearRevenue"
                name={analytics.currentYearLabel}
                fill="#4F46E5"
                radius={[4, 4, 0, 0]}
                maxBarSize={26}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
};
