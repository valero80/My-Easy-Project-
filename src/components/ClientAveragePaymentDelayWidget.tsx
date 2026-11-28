import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownUp,
  Clock,
  Download,
  Filter,
  Search,
  Timer,
  Users,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import type { ExportableDocument } from '../utils/exporters';

export interface PaymentHistoryLike {
  id?: string;
  date?: string;
  paidAt?: string;
  recordedAt?: string;
  amount?: number;
}

export type PaymentDelayDocumentInput = ExportableDocument & {
  paymentHistory?: PaymentHistoryLike[];
  paidAt?: string;
  updatedAt?: string;
};

export interface ClientPaymentDelayRow {
  clientName: string;
  shortName: string;
  invoiceCount12m: number;
  settledCount12m: number;
  openCount12m: number;
  avgPaymentDays: number;
  avgSettledDays: number | null;
  minDays: number;
  maxDays: number;
  onTimeRatePct: number;
  totalBilled12m: number;
  totalCollected12m: number;
  totalOutstanding12m: number;
  delayBand: 'fast' | 'moderate' | 'slow';
  delayBandLabel: string;
  barColor: string;
}

export interface ClientAveragePaymentDelayWidgetProps {
  documents: PaymentDelayDocumentInput[];
  currency: Currency;
  selectedClientFilter?: string;
  onSelectClientFilter?: (clientName: string) => void;
  onNavigateDocuments?: () => void;
  onTriggerToast?: (msg: string) => void;
}

type DelayCalculationScope = 'all_12m' | 'settled_only';
type DelaySortKey = 'avg_desc' | 'avg_asc' | 'billed_desc' | 'name_asc';

function parseIsoDateSafe(raw?: string | null): Date | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const isoPart = trimmed.slice(0, 10);
  const m = isoPart.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

function diffDaysNonNegative(fromDate: Date, toDate: Date): number {
  const diff = Math.round((toDate.getTime() - fromDate.getTime()) / 86400000);
  return Math.max(0, diff);
}

function truncateClientLabel(name: string, maxLen = 22): string {
  const clean = (name || 'Client').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function resolveSettlementDate(
  doc: PaymentDelayDocumentInput,
  issueDate: Date,
  dueDate: Date | null,
  todayStart: Date
): Date {
  // 1. Dernier règlement enregistré dans paymentHistory
  if (Array.isArray(doc.paymentHistory) && doc.paymentHistory.length > 0) {
    let latestMs: number | null = null;
    for (const entry of doc.paymentHistory) {
      const candidate = parseIsoDateSafe(entry?.date || entry?.paidAt || entry?.recordedAt);
      if (candidate && (latestMs === null || candidate.getTime() > latestMs)) {
        latestMs = candidate.getTime();
      }
    }
    if (latestMs !== null) {
      const resolved = new Date(latestMs);
      return resolved.getTime() >= issueDate.getTime() ? resolved : issueDate;
    }
  }

  // 2. Date explicite paidAt ou updatedAt
  const explicitPaid = parseIsoDateSafe(doc.paidAt || doc.updatedAt);
  if (explicitPaid && explicitPaid.getTime() >= issueDate.getTime()) {
    return explicitPaid;
  }

  // 3. Date d'échéance (si antérieure ou égale à aujourd'hui), sinon aujourd'hui
  if (dueDate && dueDate.getTime() >= issueDate.getTime()) {
    return dueDate.getTime() <= todayStart.getTime() ? dueDate : todayStart;
  }

  return todayStart.getTime() >= issueDate.getTime() ? todayStart : issueDate;
}

export const ClientAveragePaymentDelayWidget: React.FC<
  ClientAveragePaymentDelayWidgetProps
> = ({
  documents,
  currency,
  selectedClientFilter = 'all',
  onSelectClientFilter,
  onNavigateDocuments,
  onTriggerToast,
}) => {
  const [scope, setScope] = useState<DelayCalculationScope>('all_12m');
  const [sortBy, setSortBy] = useState<DelaySortKey>('avg_desc');
  const [searchQuery, setSearchQuery] = useState('');

  const { clientRows, globalSummary, rollingWindowLabel } = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const start12m = new Date(todayStart.getTime());
    start12m.setFullYear(start12m.getFullYear() - 1);

    const windowLabel = `${start12m.toLocaleDateString('fr-FR', {
      month: 'short',
      year: 'numeric',
    })} – ${todayStart.toLocaleDateString('fr-FR', {
      month: 'short',
      year: 'numeric',
    })}`;

    interface ClientAccumulator {
      displayName: string;
      allDelays: number[];
      settledDelays: number[];
      openCount: number;
      onTimeCount: number;
      totalBilled12m: number;
      totalCollected12m: number;
    }

    const clientMap = new Map<string, ClientAccumulator>();

    for (const doc of documents) {
      if (!doc) continue;
      if (doc.docType === 'quote') continue;
      if (doc.status === 'draft' || doc.status === 'cancelled') continue;

      const issueDate = parseIsoDateSafe(doc.issueDate) || parseIsoDateSafe(doc.dueDate);
      if (!issueDate) continue;
      if (issueDate.getTime() < start12m.getTime()) continue;

      const totalAmount = Math.max(0, Number(doc.totalAmount) || 0);
      const paidAmount = Math.max(0, Number(doc.paidAmount) || 0);
      if (totalAmount <= 0) continue;

      const isSettled = doc.status === 'paid' || paidAmount >= totalAmount - 0.01;
      const dueDate = parseIsoDateSafe(doc.dueDate);

      let delayDays = 0;
      let isOnTime = false;

      if (isSettled) {
        const settledDate = resolveSettlementDate(doc, issueDate, dueDate, todayStart);
        delayDays = diffDaysNonNegative(issueDate, settledDate);
        const contractualTermDays = dueDate
          ? Math.max(0, diffDaysNonNegative(issueDate, dueDate))
          : 30;
        isOnTime = delayDays <= contractualTermDays;
      } else {
        if (scope === 'settled_only') continue;
        delayDays = diffDaysNonNegative(issueDate, todayStart);
        isOnTime = dueDate ? todayStart.getTime() <= dueDate.getTime() : delayDays <= 30;
      }

      const rawName = (doc.clientName || 'Client non renseigné').trim();
      const normalizedKey = rawName.toLowerCase();
      let acc = clientMap.get(normalizedKey);
      if (!acc) {
        acc = {
          displayName: rawName,
          allDelays: [],
          settledDelays: [],
          openCount: 0,
          onTimeCount: 0,
          totalBilled12m: 0,
          totalCollected12m: 0,
        };
        clientMap.set(normalizedKey, acc);
      }

      acc.allDelays.push(delayDays);
      if (isSettled) {
        acc.settledDelays.push(delayDays);
      } else {
        acc.openCount += 1;
      }
      if (isOnTime) {
        acc.onTimeCount += 1;
      }
      acc.totalBilled12m += totalAmount;
      acc.totalCollected12m += Math.min(totalAmount, isSettled ? totalAmount : paidAmount);
    }

    const rows: ClientPaymentDelayRow[] = Array.from(clientMap.values()).map((acc) => {
      const count = acc.allDelays.length;
      const avgDaysRaw = count > 0 ? acc.allDelays.reduce((s, d) => s + d, 0) / count : 0;
      const avgPaymentDays = Math.round(avgDaysRaw * 10) / 10;
      const avgSettledDays =
        acc.settledDelays.length > 0
          ? Math.round(
              (acc.settledDelays.reduce((s, d) => s + d, 0) / acc.settledDelays.length) * 10
            ) / 10
          : null;
      const minDays = count > 0 ? Math.min(...acc.allDelays) : 0;
      const maxDays = count > 0 ? Math.max(...acc.allDelays) : 0;
      const onTimeRatePct = count > 0 ? Math.round((acc.onTimeCount / count) * 100) : 0;
      const totalOutstanding12m = Math.max(0, acc.totalBilled12m - acc.totalCollected12m);

      let delayBand: ClientPaymentDelayRow['delayBand'] = 'fast';
      let delayBandLabel = 'Rapide (≤ 30 j)';
      let barColor = '#10B981';

      if (avgPaymentDays > 45) {
        delayBand = 'slow';
        delayBandLabel = 'Lent (> 45 j)';
        barColor = '#E11D48';
      } else if (avgPaymentDays > 30) {
        delayBand = 'moderate';
        delayBandLabel = 'Modéré (31–45 j)';
        barColor = '#F59E0B';
      }

      return {
        clientName: acc.displayName,
        shortName: truncateClientLabel(acc.displayName, 22),
        invoiceCount12m: count,
        settledCount12m: acc.settledDelays.length,
        openCount12m: acc.openCount,
        avgPaymentDays,
        avgSettledDays,
        minDays,
        maxDays,
        onTimeRatePct,
        totalBilled12m: Math.round(acc.totalBilled12m),
        totalCollected12m: Math.round(acc.totalCollected12m),
        totalOutstanding12m: Math.round(totalOutstanding12m),
        delayBand,
        delayBandLabel,
        barColor,
      };
    });

    const totalInvoices = rows.reduce((s, r) => s + r.invoiceCount12m, 0);
    const weightedAvgDays =
      totalInvoices > 0
        ? Math.round(
            (rows.reduce((s, r) => s + r.avgPaymentDays * r.invoiceCount12m, 0) / totalInvoices) *
              10
          ) / 10
        : 0;

    const sortedBySpeed = [...rows].sort((a, b) => a.avgPaymentDays - b.avgPaymentDays);
    const fastestClient = sortedBySpeed[0] || null;
    const slowestClient = sortedBySpeed.length > 0 ? sortedBySpeed[sortedBySpeed.length - 1] : null;
    const slowClientsCount = rows.filter((r) => r.avgPaymentDays > 30).length;

    return {
      clientRows: rows,
      globalSummary: {
        weightedAvgDays,
        clientCount: rows.length,
        totalInvoices,
        slowClientsCount,
        fastestClient,
        slowestClient,
      },
      rollingWindowLabel: windowLabel,
    };
  }, [documents, scope]);

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? clientRows.filter((r) => r.clientName.toLowerCase().includes(q))
      : [...clientRows];

    list.sort((a, b) => {
      if (sortBy === 'avg_desc') return b.avgPaymentDays - a.avgPaymentDays;
      if (sortBy === 'avg_asc') return a.avgPaymentDays - b.avgPaymentDays;
      if (sortBy === 'billed_desc') return b.totalBilled12m - a.totalBilled12m;
      return a.clientName.localeCompare(b.clientName, 'fr');
    });

    return list;
  }, [clientRows, searchQuery, sortBy]);

  const chartData = useMemo(() => {
    return [...filteredAndSortedRows]
      .sort((a, b) => b.avgPaymentDays - a.avgPaymentDays)
      .slice(0, 10);
  }, [filteredAndSortedRows]);

  const handleExportCsv = () => {
    if (filteredAndSortedRows.length === 0) {
      onTriggerToast?.('Aucune donnée client à exporter sur les 12 derniers mois.');
      return;
    }
    const headers = [
      'Client',
      'Factures (12m)',
      'Soldées',
      'En cours',
      'Délai Moyen (j)',
      'Min (j)',
      'Max (j)',
      'Respect Échéance (%)',
      'Facturé 12m',
      'Encaissé 12m',
      'Reste Dû 12m',
      'Profil Règlement',
    ];
    const lines = filteredAndSortedRows.map((r) =>
      [
        `"${r.clientName.replace(/"/g, '""')}"`,
        r.invoiceCount12m,
        r.settledCount12m,
        r.openCount12m,
        r.avgPaymentDays.toFixed(1),
        r.minDays,
        r.maxDays,
        `${r.onTimeRatePct}%`,
        r.totalBilled12m,
        r.totalCollected12m,
        r.totalOutstanding12m,
        `"${r.delayBandLabel}"`,
      ].join(';')
    );
    const blob = new Blob([`\uFEFF${[headers.join(';'), ...lines].join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Delai_Moyen_Paiement_Clients_12M_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onTriggerToast?.(
      `Rapport DSO / délai moyen de paiement exporté (${filteredAndSortedRows.length} client(s)).`
    );
  };

  return (
    <section
      data-testid="client-avg-payment-delay-widget"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 transition-all duration-200 hover:shadow-md"
    >
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Timer className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Délai Moyen de Paiement par Client — 12 Derniers Mois
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Fenêtre glissante {rollingWindowLabel} · Mesure du temps moyen d&apos;encaissement (DSO client en jours) entre la date d&apos;émission et le règlement effectif.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setScope('all_12m')}
              className={`px-2.5 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                scope === 'all_12m'
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Soldées + En cours
            </button>
            <button
              type="button"
              onClick={() => setScope('settled_only')}
              className={`px-2.5 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                scope === 'settled_only'
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Soldées uniquement
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Exporter CSV</span>
          </button>

          {onNavigateDocuments && (
            <button
              type="button"
              onClick={onNavigateDocuments}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Suivi Factures</span>
            </button>
          )}
        </div>
      </div>

      {/* Bandeau KPI unboxed (4 colonnes avec séparateurs fins) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3.5 border-y border-slate-200 dark:border-slate-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="pt-1 lg:pt-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Délai moyen global (12m)
          </div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-0.5 ${
              globalSummary.weightedAvgDays > 45
                ? 'text-rose-600 dark:text-rose-400'
                : globalSummary.weightedAvgDays > 30
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {globalSummary.weightedAvgDays.toFixed(1).replace('.', ',')}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1">
              jours
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {globalSummary.totalInvoices} facture(s) · {globalSummary.clientCount} client(s)
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Client le plus rapide
          </div>
          <div className="text-base font-bold text-slate-900 dark:text-white mt-1 truncate">
            {globalSummary.fastestClient ? globalSummary.fastestClient.clientName : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
            {globalSummary.fastestClient
              ? `${globalSummary.fastestClient.avgPaymentDays.toFixed(1).replace('.', ',')} j en moyenne`
              : 'Aucune facture sur 12m'}
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Délai le plus long
          </div>
          <div className="text-base font-bold text-slate-900 dark:text-white mt-1 truncate">
            {globalSummary.slowestClient ? globalSummary.slowestClient.clientName : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-rose-600 dark:text-rose-400 font-semibold">
            {globalSummary.slowestClient
              ? `${globalSummary.slowestClient.avgPaymentDays.toFixed(1).replace('.', ',')} j en moyenne`
              : 'Aucune facture sur 12m'}
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Clients au-delà de 30 jours
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {globalSummary.slowClientsCount}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1">
              / {globalSummary.clientCount}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Seuil cible contractuel : 30 jours
          </div>
        </div>
      </div>

      {clientRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          <Users className="w-6 h-6 mx-auto mb-2 text-slate-400" />
          Aucune facture émise ou soldée sur les 12 derniers mois pour calculer les délais moyens clients.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Graphique barres horizontales (Top 10 clients) */}
          <div className="xl:col-span-5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Comparatif délai moyen (jours)
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Repère 30 j · Top {chartData.length}
              </span>
            </div>

            <div className="h-[270px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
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
                    tickFormatter={(v) => `${v} j`}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortName"
                    width={132}
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                  />
                  <ReferenceLine
                    x={30}
                    stroke="#F59E0B"
                    strokeDasharray="4 4"
                    label={{
                      value: '30 j',
                      position: 'top',
                      fill: '#F59E0B',
                      fontSize: 10,
                    }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0].payload as ClientPaymentDelayRow;
                      return (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-3 text-xs space-y-1.5 min-w-[235px]">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {row.clientName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.delayBandLabel} · {row.invoiceCount12m} facture(s) sur 12m
                          </div>
                          <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1 font-mono tabular-nums">
                            <div className="flex justify-between gap-3">
                              <span className="font-sans text-slate-500 dark:text-slate-400">
                                Délai moyen :
                              </span>
                              <span className="font-bold text-slate-900 dark:text-white">
                                {row.avgPaymentDays.toFixed(1).replace('.', ',')} j
                              </span>
                            </div>
                            <div className="flex justify-between gap-3">
                              <span className="font-sans text-slate-500 dark:text-slate-400">
                                Fourchette min / max :
                              </span>
                              <span className="text-slate-700 dark:text-slate-200">
                                {row.minDays} j – {row.maxDays} j
                              </span>
                            </div>
                            <div className="flex justify-between gap-3">
                              <span className="font-sans text-slate-500 dark:text-slate-400">
                                Respect échéance :
                              </span>
                              <span className="text-slate-700 dark:text-slate-200">
                                {row.onTimeRatePct}%
                              </span>
                            </div>
                            <div className="flex justify-between gap-3">
                              <span className="font-sans text-slate-500 dark:text-slate-400">
                                Encaissé / Facturé :
                              </span>
                              <span className="text-slate-700 dark:text-slate-200">
                                {formatCurrency(row.totalCollected12m, currency)} /{' '}
                                {formatCurrency(row.totalBilled12m, currency)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="avgPaymentDays"
                    radius={[0, 4, 4, 0]}
                    maxBarSize={18}
                    onClick={(barData) => {
                      const clickedName = (barData as { clientName?: string })?.clientName;
                      if (clickedName && onSelectClientFilter) {
                        onSelectClientFilter(
                          selectedClientFilter === clickedName ? 'all' : clickedName
                        );
                      }
                    }}
                    className="cursor-pointer"
                  >
                    {chartData.map((entry) => (
                      <Cell key={entry.clientName} fill={entry.barColor} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                Rapide ≤ 30 j
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                Modéré 31–45 j
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-600" />
                Lent &gt; 45 j
              </span>
            </div>
          </div>

          {/* Tableau détaillé par client */}
          <div className="xl:col-span-7 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="relative w-full sm:w-60">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrer un client..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 text-xs">
                <ArrowDownUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  aria-label="Trier les délais moyens par client"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as DelaySortKey)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <option value="avg_desc">Délai décroissant (plus lents)</option>
                  <option value="avg_asc">Délai croissant (plus rapides)</option>
                  <option value="billed_desc">Volume facturé 12m</option>
                  <option value="name_asc">Ordre alphabétique (A–Z)</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl max-h-[295px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">Client</th>
                    <th className="py-2.5 px-3 text-right">Factures 12m</th>
                    <th className="py-2.5 px-3 text-right">Délai Moyen</th>
                    <th className="py-2.5 px-3 text-right">Min / Max</th>
                    <th className="py-2.5 px-3 text-right">À l&apos;heure</th>
                    <th className="py-2.5 px-3 text-right">Facturé 12m</th>
                    <th className="py-2.5 px-3 text-right">Profil</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredAndSortedRows.map((row) => {
                    const isSelected =
                      selectedClientFilter !== 'all' &&
                      selectedClientFilter.trim().toLowerCase() ===
                        row.clientName.trim().toLowerCase();
                    return (
                      <tr
                        key={row.clientName}
                        onClick={() =>
                          onSelectClientFilter?.(isSelected ? 'all' : row.clientName)
                        }
                        className={`transition-colors ${
                          onSelectClientFilter ? 'cursor-pointer' : ''
                        } ${
                          isSelected
                            ? 'bg-indigo-50/70 dark:bg-indigo-950/35'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span className="truncate max-w-[175px]">{row.clientName}</span>
                            {isSelected && (
                              <Filter className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {row.settledCount12m} soldée(s) · {row.openCount12m} en cours
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {row.invoiceCount12m}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">
                          <span
                            className={
                              row.delayBand === 'slow'
                                ? 'text-rose-600 dark:text-rose-400'
                                : row.delayBand === 'moderate'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }
                          >
                            {row.avgPaymentDays.toFixed(1).replace('.', ',')} j
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {row.minDays} – {row.maxDays} j
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {row.onTimeRatePct}%
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                          {formatCurrency(row.totalBilled12m, currency)}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              row.delayBand === 'slow'
                                ? 'text-rose-600 dark:text-rose-400'
                                : row.delayBand === 'moderate'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {row.delayBandLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
