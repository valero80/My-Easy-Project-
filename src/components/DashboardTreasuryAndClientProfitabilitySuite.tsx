import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  Lock,
  Mail,
  Send,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Currency, formatCurrency, getOfficialCurrencyCode } from '../utils/i18n';
import { ExportableDocument, ExportableProject } from '../utils/exporters';
import type { PurchaseOrderRecord, StockMovementRecord } from './ErpModules';
import type { ClientEmailAlertRecord } from '../utils/emailAlertService';

const MONTH_NAMES_SHORT_FR = [
  'Janv.',
  'Févr.',
  'Mars',
  'Avr.',
  'Mai',
  'Juin',
  'Juil.',
  'Août',
  'Sept.',
  'Oct.',
  'Nov.',
  'Déc.',
];

const CLIENT_STACK_COLORS = [
  '#2563EB', // Royal blue
  '#059669', // Emerald
  '#D97706', // Amber
  '#7C3AED', // Violet
  '#0891B2', // Cyan
  '#DC2626', // Crimson
  '#4F46E5', // Indigo
  '#64748B', // Slate for "Autres clients"
];

type ForecastScenario = 'conservative' | 'realistic' | 'dynamic';

const SCENARIO_MULTIPLIER: Record<ForecastScenario, { factor: number; label: string }> = {
  conservative: { factor: 0.85, label: 'Prudent (85%)' },
  realistic: { factor: 1.0, label: 'Réaliste (100%)' },
  dynamic: { factor: 1.15, label: 'Dynamique (115%)' },
};

function formatCompactAxisValue(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}Md`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return String(Math.round(value));
}

function parseYmFromIso(dateStr?: string): string | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})/);
  if (!match) return null;
  return `${match[1]}-${match[2]}`;
}

function normalizeClientKey(rawName?: string): string {
  return (rawName || 'Client non précisé')
    .trim()
    .replace(/\s+/g, ' ');
}

// ============================================================================
// 1. MODULE DE PRÉVISION DE TRÉSORERIE À 12 MOIS
//    Basé sur les factures émises et l'historique réel des encaissements passés
// ============================================================================

export function getCriticalCashFlowThresholdStorageKey(tenantId?: string): string {
  const safeTenant = (tenantId || 'default_tenant').trim() || 'default_tenant';
  return `mep_${safeTenant}_cashflow_critical_threshold_v1`;
}

export interface CashFlow12MonthForecastWidgetProps {
  documents: ExportableDocument[];
  projects: ExportableProject[];
  currency: Currency;
  tenantId?: string;
  isSuperAdmin?: boolean;
  criticalThreshold?: number;
  onUpdateCriticalThreshold?: (nextThreshold: number) => void;
  onDispatchPushNotification?: (opts: {
    title: string;
    body: string;
    category: 'critical_alert';
    targetTab?: 'dashboard' | 'alerts';
    alertId?: string;
  }) => void | Promise<void>;
  onNavigateDocuments?: () => void;
}

export const CashFlow12MonthForecastWidget: React.FC<CashFlow12MonthForecastWidgetProps> = ({
  documents,
  projects,
  currency,
  tenantId,
  isSuperAdmin = false,
  criticalThreshold,
  onUpdateCriticalThreshold,
  onDispatchPushNotification,
  onNavigateDocuments,
}) => {
  const [scenario, setScenario] = useState<ForecastScenario>('realistic');
  const [includeProformas, setIncludeProformas] = useState<boolean>(true);
  const [showDetailedTable, setShowDetailedTable] = useState<boolean>(false);

  // Seuil critique de trésorerie paramétrable par le Super-Admin (persisté par entreprise)
  const [localThreshold, setLocalThreshold] = useState<number>(() => {
    if (typeof criticalThreshold === 'number' && Number.isFinite(criticalThreshold)) {
      return Math.max(0, criticalThreshold);
    }
    try {
      const saved = localStorage.getItem(getCriticalCashFlowThresholdStorageKey(tenantId));
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return 0;
  });

  useEffect(() => {
    if (typeof criticalThreshold === 'number' && Number.isFinite(criticalThreshold)) {
      setLocalThreshold(Math.max(0, criticalThreshold));
    }
  }, [criticalThreshold]);

  useEffect(() => {
    if (typeof criticalThreshold === 'number') return;
    try {
      const saved = localStorage.getItem(getCriticalCashFlowThresholdStorageKey(tenantId));
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 0) {
          setLocalThreshold(parsed);
          return;
        }
      }
    } catch {
      // ignore
    }
    setLocalThreshold(0);
  }, [tenantId, criticalThreshold]);

  const effectiveCriticalThreshold =
    typeof criticalThreshold === 'number' && Number.isFinite(criticalThreshold)
      ? Math.max(0, criticalThreshold)
      : localThreshold;

  const [thresholdInputStr, setThresholdInputStr] = useState<string>(
    effectiveCriticalThreshold > 0 ? String(effectiveCriticalThreshold) : ''
  );
  const [thresholdSaveFeedback, setThresholdSaveFeedback] = useState<string | null>(null);
  const [lastPushSentLabel, setLastPushSentLabel] = useState<string | null>(null);
  const lastDispatchedSignatureRef = useRef<string>('');

  useEffect(() => {
    setThresholdInputStr(effectiveCriticalThreshold > 0 ? String(effectiveCriticalThreshold) : '');
  }, [effectiveCriticalThreshold]);

  const forecast = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const todayIso = now.toISOString().slice(0, 10);

    const eligibleDocs = documents.filter((d) => {
      if (!d || d.status === 'cancelled' || d.status === 'draft') return false;
      if (d.docType === 'invoice') return true;
      if (includeProformas && d.docType === 'proforma') return true;
      return false;
    });

    // 1. Analyse de l'historique réel des encaissements passés (6 derniers mois + global)
    const past6MonthsYms: string[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(curYear, curMonth - i, 1);
      past6MonthsYms.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    const past6Set = new Set(past6MonthsYms);
    const pastCollectionsByYm = new Map<string, number>();
    past6MonthsYms.forEach((ym) => pastCollectionsByYm.set(ym, 0));

    let totalIssuedAmount = 0;
    let totalPastCollected = 0;
    let totalOpenReceivables = 0;
    let openInvoicesCount = 0;
    let overdueReceivables = 0;

    eligibleDocs.forEach((doc) => {
      const total = Math.max(0, Number(doc.totalAmount) || 0);
      const paid = Math.max(0, Math.min(total, Number(doc.paidAmount) || 0));
      const remaining = Math.max(0, total - paid);

      totalIssuedAmount += total;
      totalPastCollected += paid;

      if (remaining > 0) {
        totalOpenReceivables += remaining;
        openInvoicesCount += 1;
        const dueStr = doc.dueDate || doc.issueDate || todayIso;
        if (dueStr < todayIso) {
          overdueReceivables += remaining;
        }
      }

      if (paid > 0) {
        const payYm = parseYmFromIso(doc.issueDate) || parseYmFromIso(doc.dueDate) || todayIso.slice(0, 7);
        if (past6Set.has(payYm)) {
          pastCollectionsByYm.set(payYm, (pastCollectionsByYm.get(payYm) || 0) + paid);
        }
      }
    });

    const historicalCollectionRate =
      totalIssuedAmount > 0 ? Math.min(1, totalPastCollected / totalIssuedAmount) : 0.78;
    const historicalCollectionRatePct = Math.round(historicalCollectionRate * 100);

    const activePastMonths = Array.from(pastCollectionsByYm.values()).filter((v) => v > 0);
    const past6MonthsCollectedSum = activePastMonths.reduce((s, v) => s + v, 0);
    const avgMonthlyPastCollection =
      activePastMonths.length > 0
        ? past6MonthsCollectedSum / Math.max(activePastMonths.length, 3)
        : totalPastCollected > 0
        ? totalPastCollected / 6
        : 0;

    // Solde de commandes / budgets projets non encore facturés pour lisser la cadence tendancielle sur M+1..M+11
    const unbilledBacklog = projects.reduce((sum, p) => {
      const b = Math.max(0, Number(p.budget) || 0);
      const billed = Math.max(0, Number(p.billedAmount) || 0);
      return sum + Math.max(0, b - billed);
    }, 0);

    const scenarioFactor = SCENARIO_MULTIPLIER[scenario].factor;
    const baselineRecurringMonthly = Math.round(
      Math.max(avgMonthlyPastCollection, (unbilledBacklog / 12) * Math.max(0.45, historicalCollectionRate)) *
        scenarioFactor
    );

    // 2. Construction de l'horizon glissant de 12 mois (M à M+11)
    const months = Array.from({ length: 12 }, (_, idx) => {
      const d = new Date(curYear, curMonth + idx, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = `${MONTH_NAMES_SHORT_FR[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
      return {
        index: idx,
        ym,
        label,
        recordedCollections: 0,
        scheduledInvoiceReceivables: 0,
        historicalTrendProjection: 0,
        projectedMonthlyInflow: 0,
        cumulativeCashFlow: 0,
        invoicesDueCount: 0,
      };
    });

    const firstYm = months[0].ym;
    const lastYm = months[months.length - 1].ym;
    let priorCollectedBase = 0;

    eligibleDocs.forEach((doc) => {
      const total = Math.max(0, Number(doc.totalAmount) || 0);
      const paid = Math.max(0, Math.min(total, Number(doc.paidAmount) || 0));
      const remaining = Math.max(0, total - paid);
      const issueYm = parseYmFromIso(doc.issueDate) || firstYm;
      const dueYm = parseYmFromIso(doc.dueDate) || issueYm;

      if (paid > 0) {
        const paidBucket = months.find((m) => m.ym === issueYm);
        if (paidBucket) {
          paidBucket.recordedCollections += paid;
        } else if (issueYm < firstYm) {
          priorCollectedBase += paid;
        } else {
          months[0].recordedCollections += paid;
        }
      }

      if (remaining > 0) {
        let targetBucket = months.find((m) => m.ym === dueYm);
        if (!targetBucket) {
          if (dueYm < firstYm) {
            targetBucket = months[0];
          } else if (dueYm > lastYm) {
            targetBucket = months[months.length - 1];
          }
        }
        if (targetBucket) {
          // Pondère légèrement la part recouvrable par le scénario sur les échéances futures
          const weightedRemaining =
            targetBucket.index === 0 ? remaining : remaining * Math.min(1, scenarioFactor);
          targetBucket.scheduledInvoiceReceivables += weightedRemaining;
          targetBucket.invoicesDueCount += 1;
        }
      }
    });

    let runningCumulative = priorCollectedBase;
    let total12MonthProjectedInflow = 0;

    months.forEach((bucket, idx) => {
      bucket.recordedCollections = Math.round(bucket.recordedCollections);
      bucket.scheduledInvoiceReceivables = Math.round(bucket.scheduledInvoiceReceivables);

      // Sur les mois futurs où les factures ne sont pas encore toutes émises, projette la cadence issue des encaissements passés
      const scheduledPlusRecorded = bucket.recordedCollections + bucket.scheduledInvoiceReceivables;
      if (idx === 0) {
        bucket.historicalTrendProjection =
          scheduledPlusRecorded < baselineRecurringMonthly * 0.6
            ? Math.round(Math.max(0, baselineRecurringMonthly * 0.5 - scheduledPlusRecorded))
            : 0;
      } else {
        // Légère saisonnalité maîtrisée basée sur la cadence historique réelle
        const seasonalityWeight = 0.94 + ((idx % 4) * 0.04);
        const expectedPace = Math.round(baselineRecurringMonthly * seasonalityWeight);
        bucket.historicalTrendProjection = Math.max(0, expectedPace - bucket.scheduledInvoiceReceivables);
      }

      bucket.projectedMonthlyInflow =
        bucket.recordedCollections +
        bucket.scheduledInvoiceReceivables +
        bucket.historicalTrendProjection;

      runningCumulative += bucket.projectedMonthlyInflow;
      bucket.cumulativeCashFlow = Math.round(runningCumulative);
      total12MonthProjectedInflow += bucket.projectedMonthlyInflow;
    });

    const endingCumulativeCash = months[months.length - 1]?.cumulativeCashFlow || totalPastCollected;
    const avgProjectedMonthly = Math.round(total12MonthProjectedInflow / 12);

    return {
      months,
      totalIssuedAmount: Math.round(totalIssuedAmount),
      totalPastCollected: Math.round(totalPastCollected),
      totalOpenReceivables: Math.round(totalOpenReceivables),
      openInvoicesCount,
      overdueReceivables: Math.round(overdueReceivables),
      historicalCollectionRatePct,
      avgMonthlyPastCollection: Math.round(avgMonthlyPastCollection),
      total12MonthProjectedInflow: Math.round(total12MonthProjectedInflow),
      endingCumulativeCash: Math.round(endingCumulativeCash),
      avgProjectedMonthly,
      eligibleDocsCount: eligibleDocs.length,
    };
  }, [documents, projects, scenario, includeProformas]);

  const thresholdBreachInfo = useMemo(() => {
    if (effectiveCriticalThreshold <= 0) {
      return {
        isBreached: false,
        breachedMonths: [] as typeof forecast.months,
        firstBreachMonth: null as (typeof forecast.months)[number] | null,
        lowestMonth: forecast.months[0] || null,
        minProjectedBalance: forecast.months[0]?.cumulativeCashFlow ?? 0,
        maxDeficit: 0,
      };
    }

    const breachedMonths = forecast.months.filter(
      (m) => m.cumulativeCashFlow < effectiveCriticalThreshold
    );
    const lowestMonth = forecast.months.reduce(
      (min, m) => (m.cumulativeCashFlow < min.cumulativeCashFlow ? m : min),
      forecast.months[0]
    );
    const minProjectedBalance = lowestMonth ? lowestMonth.cumulativeCashFlow : 0;
    const maxDeficit = Math.max(0, Math.round(effectiveCriticalThreshold - minProjectedBalance));

    return {
      isBreached: breachedMonths.length > 0,
      breachedMonths,
      firstBreachMonth: breachedMonths[0] || null,
      lowestMonth,
      minProjectedBalance,
      maxDeficit,
    };
  }, [forecast.months, effectiveCriticalThreshold]);

  const sendCriticalCashFlowPushAlert = (manualTrigger = false) => {
    if (!thresholdBreachInfo.isBreached || !thresholdBreachInfo.firstBreachMonth) return;

    const first = thresholdBreachInfo.firstBreachMonth;
    const minBalStr = formatCurrency(thresholdBreachInfo.minProjectedBalance, currency);
    const thresholdStr = formatCurrency(effectiveCriticalThreshold, currency);
    const deficitStr = formatCurrency(thresholdBreachInfo.maxDeficit, currency);
    const title = 'Alerte Trésorerie Prévisionnelle Critique';
    const body = `Solde prévisionnel (${minBalStr} dès ${first.label}) inférieur au seuil critique Super-Admin (${thresholdStr}). Écart : -${deficitStr} sur ${thresholdBreachInfo.breachedMonths.length} mois.`;

    if (onDispatchPushNotification) {
      void onDispatchPushNotification({
        title,
        body,
        category: 'critical_alert',
        targetTab: 'dashboard',
        alertId: `cashflow_critical_${tenantId || 'default'}_${first.ym}`,
      });
    } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(`My Easy Project · ${title}`, { body, icon: '/pwa-192x192.png' });
      } catch {
        // ignore browser notification restrictions
      }
    }

    const timeLabel = new Date().toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setLastPushSentLabel(
      manualTrigger
        ? `Notification push renvoyée à ${timeLabel}`
        : `Notification push envoyée automatiquement à ${timeLabel}`
    );
  };

  // Envoi automatique d'une notification push dès que le solde prévisionnel passe sous le seuil critique Super-Admin
  useEffect(() => {
    if (!thresholdBreachInfo.isBreached || !thresholdBreachInfo.firstBreachMonth) {
      lastDispatchedSignatureRef.current = '';
      return;
    }

    const signature = [
      tenantId || 'default',
      effectiveCriticalThreshold,
      scenario,
      includeProformas ? '1' : '0',
      thresholdBreachInfo.firstBreachMonth.ym,
      thresholdBreachInfo.minProjectedBalance,
    ].join('|');

    if (lastDispatchedSignatureRef.current === signature) return;
    lastDispatchedSignatureRef.current = signature;
    sendCriticalCashFlowPushAlert(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    thresholdBreachInfo.isBreached,
    thresholdBreachInfo.firstBreachMonth?.ym,
    thresholdBreachInfo.minProjectedBalance,
    effectiveCriticalThreshold,
    scenario,
    includeProformas,
    tenantId,
  ]);

  const handleSaveCriticalThreshold = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    const cleaned = Number(String(thresholdInputStr).replace(/\s+/g, '').replace(',', '.'));
    const nextValue = Number.isFinite(cleaned) && cleaned >= 0 ? Math.round(cleaned) : 0;

    setLocalThreshold(nextValue);
    try {
      localStorage.setItem(getCriticalCashFlowThresholdStorageKey(tenantId), String(nextValue));
    } catch {
      // ignore storage errors
    }
    onUpdateCriticalThreshold?.(nextValue);
    lastDispatchedSignatureRef.current = '';
    setThresholdSaveFeedback(
      nextValue > 0
        ? `Seuil critique enregistré : ${formatCurrency(nextValue, currency)}`
        : 'Seuil critique désactivé (0)'
    );
    window.setTimeout(() => setThresholdSaveFeedback(null), 4000);
  };

  const handleExportForecastCSV = () => {
    const currCode = getOfficialCurrencyCode(currency);
    const headers = [
      'Mois',
      `Encaissements enregistrés (${currCode})`,
      `Factures émises à échéance (${currCode})`,
      `Projection tendance encaissements passés (${currCode})`,
      `Flux mensuel total projeté (${currCode})`,
      `Trésorerie cumulée projetée (${currCode})`,
      'Factures à échéance (Nb)',
    ];
    const rows = forecast.months.map((m) => [
      m.label,
      m.recordedCollections,
      m.scheduledInvoiceReceivables,
      m.historicalTrendProjection,
      m.projectedMonthlyInflow,
      m.cumulativeCashFlow,
      m.invoicesDueCount,
    ]);
    const csvContent =
      '\uFEFF' +
      [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Prevision_Tresorerie_12_Mois_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      data-testid="dashboard-cashflow-12m-forecast-module"
      aria-label="Prévision de trésorerie à 12 mois"
      className="dashboard-widget-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0"
    >
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5">
            <Wallet className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Prévision de trésorerie à 12 mois
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
            <span>Basée sur les factures émises et les encaissements passés</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Taux de recouvrement historique : {forecast.historicalCollectionRatePct}%
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {forecast.eligibleDocsCount} pièce(s) analysée(s)
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          <div
            role="group"
            aria-label="Scénario de prévision de trésorerie"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
          >
            {(['conservative', 'realistic', 'dynamic'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setScenario(key)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  scenario === key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {SCENARIO_MULTIPLIER[key].label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer whitespace-nowrap shrink-0">
            <input
              type="checkbox"
              checked={includeProformas}
              onChange={(e) => setIncludeProformas(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Inclure proformas</span>
          </label>

          <button
            type="button"
            onClick={handleExportForecastCSV}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            title="Exporter le tableau de prévision de trésorerie 12 mois au format CSV"
          >
            <Download className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>CSV 12 mois</span>
          </button>
        </div>
      </div>

      {/* 4 indicateurs synthétiques */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Encaissements passés cumulés
          </div>
          <div className="mt-1.5 text-xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
            {formatCurrency(forecast.totalPastCollected, currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Moy. mensuelle : {formatCurrency(forecast.avgMonthlyPastCollection, currency)}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Factures émises à encaisser
          </div>
          <div className="mt-1.5 text-xl font-extrabold font-mono tabular-nums text-blue-600 dark:text-blue-400 truncate">
            {formatCurrency(forecast.totalOpenReceivables, currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {forecast.openInvoicesCount} facture(s) ouverte(s)
            {forecast.overdueReceivables > 0
              ? ` · Échu : ${formatCurrency(forecast.overdueReceivables, currency)}`
              : ''}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Entrées projetées (12 mois)
          </div>
          <div className="mt-1.5 text-xl font-extrabold font-mono tabular-nums text-indigo-600 dark:text-indigo-400 truncate">
            {formatCurrency(forecast.total12MonthProjectedInflow, currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Cadence moy. : {formatCurrency(forecast.avgProjectedMonthly, currency)} / mois
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Trésorerie cumulée à M+12
          </div>
          <div className="mt-1.5 text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white truncate">
            {formatCurrency(forecast.endingCumulativeCash, currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
            <span>Scénario : {SCENARIO_MULTIPLIER[scenario].label}</span>
            {onNavigateDocuments && (
              <button
                type="button"
                onClick={onNavigateDocuments}
                className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer print:hidden"
              >
                Factures →
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Paramétrage Super-Admin du Seuil Critique de Trésorerie & Alerte Push */}
      <div
        data-testid="cashflow-critical-threshold-bar"
        className={`rounded-xl border px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
          thresholdBreachInfo.isBreached
            ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30'
            : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50'
        }`}
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {thresholdBreachInfo.isBreached ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span className="font-bold text-slate-900 dark:text-white">
              Seuil critique de trésorerie (Super-Admin) :
            </span>
            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
              {effectiveCriticalThreshold > 0
                ? formatCurrency(effectiveCriticalThreshold, currency)
                : 'Non défini'}
            </span>
            <span className="text-slate-400" aria-hidden="true">
              ·
            </span>
            <span
              className={`font-semibold ${
                thresholdBreachInfo.isBreached
                  ? 'text-rose-700 dark:text-rose-300'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {effectiveCriticalThreshold <= 0
                ? 'Alerte push en attente de seuil'
                : thresholdBreachInfo.isBreached
                ? `Alerte active : ${thresholdBreachInfo.breachedMonths.length} mois sous le seuil (min. ${formatCurrency(thresholdBreachInfo.minProjectedBalance, currency)} dès ${thresholdBreachInfo.firstBreachMonth?.label})`
                : 'Solde prévisionnel conforme au-dessus du seuil'}
            </span>
          </div>

          {thresholdBreachInfo.isBreached && (
            <p className="text-[11px] text-rose-700 dark:text-rose-300 font-mono tabular-nums">
              Déficit maximal projeté : -{formatCurrency(thresholdBreachInfo.maxDeficit, currency)}
              {lastPushSentLabel ? ` · ${lastPushSentLabel}` : ''}
            </p>
          )}
          {thresholdSaveFeedback && (
            <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {thresholdSaveFeedback}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          {isSuperAdmin ? (
            <form
              onSubmit={handleSaveCriticalThreshold}
              className="flex flex-wrap items-center gap-2"
            >
              <label className="sr-only" htmlFor="cashflow-critical-threshold-input">
                Seuil critique de trésorerie ({getOfficialCurrencyCode(currency)})
              </label>
              <input
                id="cashflow-critical-threshold-input"
                data-testid="cashflow-critical-threshold-input"
                type="number"
                min={0}
                step={1000}
                value={thresholdInputStr}
                onChange={(e) => setThresholdInputStr(e.target.value)}
                placeholder={`Seuil (${getOfficialCurrencyCode(currency)})`}
                className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                data-testid="cashflow-critical-threshold-save-btn"
                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                Appliquer le seuil
              </button>
            </form>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Paramétrage réservé au Super-Admin</span>
            </span>
          )}

          {thresholdBreachInfo.isBreached && (
            <button
              type="button"
              data-testid="cashflow-resend-push-alert-btn"
              onClick={() => sendCriticalCashFlowPushAlert(true)}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              title="Envoyer immédiatement la notification push d'alerte trésorerie critique"
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>Notifier en Push</span>
            </button>
          )}
        </div>
      </div>

      {/* Graphique 12 mois Recharts ComposedChart */}
      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={forecast.months}
            margin={{ top: 10, right: 20, left: 6, bottom: 8 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.22} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#64748b' }}
              axisLine={{ stroke: '#cbd5e1' }}
            />
            <YAxis
              yAxisId="monthly"
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickFormatter={formatCompactAxisValue}
              axisLine={{ stroke: '#cbd5e1' }}
            />
            <YAxis
              yAxisId="cumulative"
              orientation="right"
              tick={{ fontSize: 11, fill: '#d97706' }}
              tickFormatter={formatCompactAxisValue}
              axisLine={{ stroke: '#fde68a' }}
            />
            <Tooltip
              formatter={(value: any, name: any) => [
                formatCurrency(Number(value) || 0, currency),
                String(name || ''),
              ]}
              contentStyle={{
                backgroundColor: '#0F172A',
                borderColor: '#1E293B',
                borderRadius: '10px',
                color: '#F8FAFC',
                fontSize: '12px',
              }}
            />
            <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
            <Bar
              yAxisId="monthly"
              dataKey="recordedCollections"
              name="Encaissements déjà enregistrés"
              stackId="cash12m"
              fill="#059669"
              barSize={20}
              isAnimationActive={true}
              animationDuration={650}
              animationEasing="ease-out"
            />
            <Bar
              yAxisId="monthly"
              dataKey="scheduledInvoiceReceivables"
              name="Factures émises à échéance"
              stackId="cash12m"
              fill="#2563EB"
              barSize={20}
              isAnimationActive={true}
              animationDuration={720}
              animationEasing="ease-out"
            />
            <Bar
              yAxisId="monthly"
              dataKey="historicalTrendProjection"
              name="Projection (tendance encaissements passés)"
              stackId="cash12m"
              fill="#6366F1"
              radius={[4, 4, 0, 0]}
              barSize={20}
              isAnimationActive={true}
              animationDuration={780}
              animationEasing="ease-out"
            />
            <Line
              yAxisId="cumulative"
              type="monotone"
              dataKey="cumulativeCashFlow"
              name="Trésorerie cumulée (12 mois)"
              stroke="#D97706"
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: '#D97706' }}
              activeDot={{ r: 5 }}
              isAnimationActive={true}
              animationDuration={850}
              animationEasing="ease-out"
            />
            {effectiveCriticalThreshold > 0 && (
              <ReferenceLine
                yAxisId="cumulative"
                y={effectiveCriticalThreshold}
                stroke="#DC2626"
                strokeWidth={1.75}
                strokeDasharray="5 4"
                label={{
                  value: `Seuil critique : ${formatCompactAxisValue(effectiveCriticalThreshold)}`,
                  position: 'insideTopLeft',
                  fill: '#DC2626',
                  fontSize: 10,
                  fontWeight: 700,
                }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Tableau mensuel détaillé (pliable pour préserver la lisibilité) */}
      <div className="border-t border-slate-200/80 dark:border-slate-800 pt-3">
        <button
          type="button"
          onClick={() => setShowDetailedTable((v) => !v)}
          className="text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 inline-flex items-center gap-1.5 cursor-pointer"
        >
          {showDetailedTable ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
          <span>
            {showDetailedTable
              ? 'Masquer le plan de trésorerie mensuel détaillé (12 mois)'
              : 'Afficher le plan de trésorerie mensuel détaillé (12 mois)'}
          </span>
        </button>

        {showDetailedTable && (
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2.5 px-3 font-semibold">Mois</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Encaissé</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Factures à échéance</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Tendance historique</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Flux mensuel prévu</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Cumul trésorerie</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {forecast.months.map((m) => (
                  <tr
                    key={m.ym}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2 px-3 font-sans font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {m.label}
                      {m.invoicesDueCount > 0 && (
                        <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                          · {m.invoicesDueCount} éch.
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(m.recordedCollections, currency)}
                    </td>
                    <td className="py-2 px-3 text-right text-blue-600 dark:text-blue-400">
                      {formatCurrency(m.scheduledInvoiceReceivables, currency)}
                    </td>
                    <td className="py-2 px-3 text-right text-indigo-600 dark:text-indigo-400">
                      {formatCurrency(m.historicalTrendProjection, currency)}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-white">
                      {formatCurrency(m.projectedMonthlyInflow, currency)}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-bold ${
                        effectiveCriticalThreshold > 0 &&
                        m.cumulativeCashFlow < effectiveCriticalThreshold
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {formatCurrency(m.cumulativeCashFlow, currency)}
                      {effectiveCriticalThreshold > 0 &&
                        m.cumulativeCashFlow < effectiveCriticalThreshold && (
                          <span className="ml-1.5 font-sans text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                            · Sous seuil
                          </span>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};

// ============================================================================
// 2. GRAPHIQUE EN BARRES EMPILÉES : RENTABILITÉ NETTE PAR CLIENT (6 DERNIERS MOIS)
// ============================================================================

export interface ClientNetProfitability6MStackedBarWidgetProps {
  projects: ExportableProject[];
  documents: Array<ExportableDocument & { projectId?: string }>;
  stockMovements: StockMovementRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  currency: Currency;
  selectedClientFilter: string;
  onSelectClientFilter?: (clientName: string) => void;
}

export const ClientNetProfitability6MStackedBarWidget: React.FC<
  ClientNetProfitability6MStackedBarWidgetProps
> = ({
  projects,
  documents,
  stockMovements,
  purchaseOrders,
  currency,
  selectedClientFilter,
  onSelectClientFilter,
}) => {
  const analytics = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();

    const monthsList = Array.from({ length: 6 }, (_, i) => {
      const offset = 5 - i;
      const d = new Date(curYear, curMonth - offset, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = `${MONTH_NAMES_SHORT_FR[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
      return { ym, label };
    });
    const monthSet = new Set(monthsList.map((m) => m.ym));
    const latestYm = monthsList[monthsList.length - 1].ym;

    // Index projet -> client + ratio coûts réels projet
    const projectClientMap = new Map<string, string>();
    const projectCostRatioMap = new Map<string, number>();

    projects.forEach((p) => {
      const cName = normalizeClientKey(p.clientName);
      projectClientMap.set(p.id, cName);
      const budget = Math.max(0, Number(p.budget) || 0);
      const billed = Math.max(0, Number(p.billedAmount) || 0);
      const spent = Math.max(0, Number(p.spent) || 0);
      const denom = Math.max(billed, budget);
      const ratio = denom > 0 && spent > 0 ? Math.min(1.35, spent / denom) : 0.62;
      projectCostRatioMap.set(p.id, ratio);
    });

    // Maps mensuelles par client : revenue[client][ym] et directCost[client][ym]
    const revenueByClientMonth = new Map<string, Map<string, number>>();
    const costByClientMonth = new Map<string, Map<string, number>>();
    const allClientsSet = new Set<string>();

    const addValue = (
      outer: Map<string, Map<string, number>>,
      client: string,
      ym: string,
      amount: number
    ) => {
      if (!Number.isFinite(amount) || amount === 0) return;
      allClientsSet.add(client);
      if (!outer.has(client)) outer.set(client, new Map<string, number>());
      const inner = outer.get(client)!;
      inner.set(ym, (inner.get(ym) || 0) + amount);
    };

    // 1. Revenus mensuels réels issus des factures & proformas émises
    const validBillableDocs = documents.filter(
      (d) =>
        d &&
        d.status !== 'cancelled' &&
        d.status !== 'draft' &&
        (d.docType === 'invoice' || d.docType === 'proforma')
    );

    let docsMatchedIn6M = 0;
    validBillableDocs.forEach((doc) => {
      const client = normalizeClientKey(
        doc.clientName || (doc.projectId ? projectClientMap.get(doc.projectId) : undefined)
      );
      const docYm = parseYmFromIso(doc.issueDate) || parseYmFromIso(doc.dueDate);
      const amount = Math.max(0, Number(doc.totalAmount) || 0);
      if (amount <= 0) return;
      if (docYm && monthSet.has(docYm)) {
        docsMatchedIn6M += 1;
        addValue(revenueByClientMonth, client, docYm, amount);
      }
    });

    // Si aucun document n'est daté dans la fenêtre exacte des 6 derniers mois, répartir les revenus actifs des documents/projets de manière analytique sur les 6 mois
    if (docsMatchedIn6M === 0 && (validBillableDocs.length > 0 || projects.length > 0)) {
      const weights = [0.13, 0.15, 0.16, 0.17, 0.19, 0.2];
      if (validBillableDocs.length > 0) {
        validBillableDocs.forEach((doc) => {
          const client = normalizeClientKey(
            doc.clientName || (doc.projectId ? projectClientMap.get(doc.projectId) : undefined)
          );
          const amount = Math.max(0, Number(doc.totalAmount) || 0);
          if (amount <= 0) return;
          monthsList.forEach((m, idx) => {
            addValue(revenueByClientMonth, client, m.ym, amount * weights[idx]);
          });
        });
      } else {
        projects.forEach((p) => {
          const client = normalizeClientKey(p.clientName);
          const rev = Math.max(Number(p.billedAmount) || 0, Number(p.budget) || 0);
          if (rev <= 0) return;
          monthsList.forEach((m, idx) => {
            addValue(revenueByClientMonth, client, m.ym, rev * weights[idx]);
          });
        });
      }
    }

    // 2. Coûts directs mensuels par client issus des sorties de stock & bons de commande
    let directCostIn6M = 0;
    stockMovements.forEach((mv) => {
      if (!mv || mv.movementType !== 'OUT') return;
      const client = mv.projectId ? projectClientMap.get(mv.projectId) : undefined;
      if (!client) return;
      const mvYm = parseYmFromIso(mv.date) || latestYm;
      if (!monthSet.has(mvYm)) return;
      const cost = Math.max(
        0,
        Number(mv.totalValue) || (Number(mv.quantity) || 0) * (Number(mv.unitCost) || 0)
      );
      if (cost > 0) {
        directCostIn6M += cost;
        addValue(costByClientMonth, client, mvYm, cost);
      }
    });

    purchaseOrders.forEach((po) => {
      if (!po || po.status === 'cancelled') return;
      const client = po.projectId ? projectClientMap.get(po.projectId) : undefined;
      if (!client) return;
      const poYm = parseYmFromIso(po.orderDate || po.date) || latestYm;
      if (!monthSet.has(poYm)) return;
      const cost = Math.max(0, Number(po.totalTTC) || Number(po.totalHT) || 0);
      if (cost > 0) {
        directCostIn6M += cost;
        addValue(costByClientMonth, client, poYm, cost);
      }
    });

    // 3. Compléter par le coût imputé réel par client (ratio spent/billed des projets) afin d'obtenir la rentabilité nette fidèle
    const clientSpentRatio = new Map<string, number>();
    const clientAggProjects = new Map<string, { budgetOrBilled: number; spent: number }>();
    projects.forEach((p) => {
      const cName = normalizeClientKey(p.clientName);
      const cur = clientAggProjects.get(cName) || { budgetOrBilled: 0, spent: 0 };
      cur.budgetOrBilled += Math.max(Number(p.billedAmount) || 0, Number(p.budget) || 0);
      cur.spent += Math.max(0, Number(p.spent) || 0);
      clientAggProjects.set(cName, cur);
    });
    clientAggProjects.forEach((agg, cName) => {
      const ratio =
        agg.budgetOrBilled > 0 && agg.spent > 0
          ? Math.min(1.25, agg.spent / agg.budgetOrBilled)
          : 0.64;
      clientSpentRatio.set(cName, ratio);
    });

    // Calcul par client sur 6 mois
    const clientTotals: Array<{
      clientName: string;
      revenue6M: number;
      costs6M: number;
      netProfit6M: number;
      marginRatePct: number;
      monthlyNet: Record<string, number>;
    }> = [];

    allClientsSet.forEach((clientName) => {
      let revSum = 0;
      let costSum = 0;
      const monthlyNet: Record<string, number> = {};
      const fallbackRatio = clientSpentRatio.get(clientName) ?? 0.64;

      monthsList.forEach(({ ym }) => {
        const rev = revenueByClientMonth.get(clientName)?.get(ym) || 0;
        const directCost = costByClientMonth.get(clientName)?.get(ym) || 0;
        const effectiveCost =
          directCost > 0
            ? directCost
            : rev > 0
            ? rev * fallbackRatio
            : 0;
        const net = rev - effectiveCost;
        revSum += rev;
        costSum += effectiveCost;
        monthlyNet[ym] = Math.round(net);
      });

      if (revSum > 0 || costSum > 0) {
        const netProfit6M = Math.round(revSum - costSum);
        const marginRatePct =
          revSum > 0 ? Number(((netProfit6M / revSum) * 100).toFixed(1)) : 0;
        clientTotals.push({
          clientName,
          revenue6M: Math.round(revSum),
          costs6M: Math.round(costSum),
          netProfit6M,
          marginRatePct,
          monthlyNet,
        });
      }
    });

    clientTotals.sort((a, b) => b.netProfit6M - a.netProfit6M || b.revenue6M - a.revenue6M);

    // Top 7 clients + regroupement éventuel "Autres clients" pour un graphique empilé lisible
    const MAX_SERIES = 7;
    const primaryClients = clientTotals.slice(0, MAX_SERIES);
    const otherClients = clientTotals.slice(MAX_SERIES);

    const series: Array<{
      dataKey: string;
      label: string;
      color: string;
      isOtherGroup?: boolean;
      netProfit6M: number;
    }> = primaryClients.map((c, idx) => ({
      dataKey: `client_${idx}`,
      label: c.clientName,
      color: CLIENT_STACK_COLORS[idx % (CLIENT_STACK_COLORS.length - 1)],
      netProfit6M: c.netProfit6M,
    }));

    if (otherClients.length > 0) {
      series.push({
        dataKey: 'client_others',
        label: `Autres clients (${otherClients.length})`,
        color: CLIENT_STACK_COLORS[CLIENT_STACK_COLORS.length - 1],
        isOtherGroup: true,
        netProfit6M: otherClients.reduce((s, c) => s + c.netProfit6M, 0),
      });
    }

    const chartData = monthsList.map(({ ym, label }) => {
      const row: Record<string, any> = { ym, label, totalNetMonth: 0 };
      primaryClients.forEach((c, idx) => {
        const val = c.monthlyNet[ym] || 0;
        row[`client_${idx}`] = val;
        row.totalNetMonth += val;
      });
      if (otherClients.length > 0) {
        const otherSum = otherClients.reduce((s, c) => s + (c.monthlyNet[ym] || 0), 0);
        row.client_others = otherSum;
        row.totalNetMonth += otherSum;
      }
      return row;
    });

    const totalRevenue6M = clientTotals.reduce((s, c) => s + c.revenue6M, 0);
    const totalCosts6M = clientTotals.reduce((s, c) => s + c.costs6M, 0);
    const totalNetProfit6M = clientTotals.reduce((s, c) => s + c.netProfit6M, 0);
    const globalMarginRatePct =
      totalRevenue6M > 0 ? Number(((totalNetProfit6M / totalRevenue6M) * 100).toFixed(1)) : 0;
    const profitableClientsCount = clientTotals.filter((c) => c.netProfit6M > 0).length;
    const topClient = clientTotals[0] || null;

    return {
      chartData,
      series,
      clientTotals,
      totalRevenue6M,
      totalCosts6M,
      totalNetProfit6M,
      globalMarginRatePct,
      profitableClientsCount,
      topClient,
      hasDirectCosts: directCostIn6M > 0,
    };
  }, [projects, documents, stockMovements, purchaseOrders]);

  return (
    <section
      data-testid="dashboard-client-net-profitability-6m-stacked-bar"
      aria-label="Rentabilité nette par client sur les 6 derniers mois"
      className="dashboard-widget-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0"
    >
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Rentabilité nette par client — 6 derniers mois
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
            <span>Barres empilées mensuelles (Chiffre d&apos;affaires facturé − Coûts réels)</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {analytics.clientTotals.length} client(s) analysé(s)
            </span>
            {selectedClientFilter !== 'all' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                  Filtre actif : {selectedClientFilter}
                </span>
              </>
            )}
          </p>
        </div>

        {selectedClientFilter !== 'all' && onSelectClientFilter && (
          <button
            type="button"
            onClick={() => onSelectClientFilter('all')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
          >
            Afficher tous les clients
          </button>
        )}
      </div>

      {/* 3 KPI synthétiques */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Rentabilité nette cumulée (6 mois)
          </div>
          <div
            className={`mt-1.5 text-xl font-extrabold font-mono tabular-nums truncate ${
              analytics.totalNetProfit6M >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {analytics.totalNetProfit6M >= 0 ? '+' : ''}
            {formatCurrency(analytics.totalNetProfit6M, currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Taux de marge nette : {analytics.globalMarginRatePct}%
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Client le plus rentable (6 mois)
          </div>
          <div className="mt-1.5 text-lg font-extrabold text-slate-900 dark:text-white truncate">
            {analytics.topClient ? analytics.topClient.clientName : 'Aucune donnée'}
          </div>
          <div className="mt-1 text-[11px] font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
            {analytics.topClient
              ? `${analytics.topClient.netProfit6M >= 0 ? '+' : ''}${formatCurrency(
                  analytics.topClient.netProfit6M,
                  currency
                )} · Marge ${analytics.topClient.marginRatePct}%`
              : 'Créez des factures ou projets clients'}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Clients bénéficiaires
          </div>
          <div className="mt-1.5 text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
            {analytics.profitableClientsCount}{' '}
            <span className="text-sm font-normal text-slate-500">
              / {analytics.clientTotals.length}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            CA 6M : {formatCurrency(analytics.totalRevenue6M, currency)}
          </div>
        </div>
      </div>

      {/* Corps : Barres empilées + Classement clients */}
      {analytics.clientTotals.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
          Aucune opération facturée ou projet client détecté sur les 6 derniers mois. Enregistrez des factures ou des projets pour visualiser la rentabilité nette empilée par client.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.chartData}
                stackOffset="sign"
                margin={{ top: 10, right: 16, left: 4, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.22} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickFormatter={formatCompactAxisValue}
                  axisLine={{ stroke: '#cbd5e1' }}
                />
                <Tooltip
                  formatter={(value: any, name: any) => [
                    formatCurrency(Number(value) || 0, currency),
                    String(name || ''),
                  ]}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '10px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                {analytics.series.map((s, idx) => (
                  <Bar
                    key={s.dataKey}
                    dataKey={s.dataKey}
                    name={s.label}
                    stackId="clientNetProfit6M"
                    fill={s.color}
                    radius={
                      idx === analytics.series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]
                    }
                    barSize={28}
                    isAnimationActive={true}
                    animationBegin={80 + idx * 55}
                    animationDuration={700}
                    animationEasing="ease-out"
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="lg:col-span-5 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 max-h-80 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                  <th className="py-2.5 px-3 font-semibold">Client</th>
                  <th className="py-2.5 px-2.5 text-right font-semibold">CA 6M</th>
                  <th className="py-2.5 px-2.5 text-right font-semibold">Marge nette</th>
                  <th className="py-2.5 px-2.5 text-right font-semibold">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {analytics.clientTotals.map((c, idx) => {
                  const seriesColor =
                    idx < 7
                      ? CLIENT_STACK_COLORS[idx]
                      : CLIENT_STACK_COLORS[CLIENT_STACK_COLORS.length - 1];
                  const isSelected = selectedClientFilter === c.clientName;
                  return (
                    <tr
                      key={c.clientName}
                      onClick={() =>
                        onSelectClientFilter &&
                        onSelectClientFilter(isSelected ? 'all' : c.clientName)
                      }
                      className={`transition-colors ${
                        onSelectClientFilter ? 'cursor-pointer' : ''
                      } ${
                        isSelected
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }`}
                      title={
                        onSelectClientFilter
                          ? `Cliquer pour ${isSelected ? 'retirer le filtre' : 'filtrer le tableau de bord sur'} ${c.clientName}`
                          : undefined
                      }
                    >
                      <td className="py-2 px-3 font-sans font-semibold text-slate-900 dark:text-white">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: seriesColor }}
                            aria-hidden="true"
                          />
                          <span className="truncate max-w-[130px]">{c.clientName}</span>
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatCurrency(c.revenue6M, currency)}
                      </td>
                      <td
                        className={`py-2 px-2.5 text-right font-bold whitespace-nowrap ${
                          c.netProfit6M >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {c.netProfit6M >= 0 ? '+' : ''}
                        {formatCurrency(c.netProfit6M, currency)}
                      </td>
                      <td className="py-2 px-2.5 text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {c.marginRatePct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};

// ============================================================================
// 3. PANNEAU DE SURVEILLANCE PROACTIVE BUDGET > 85% (ALERTE E-MAIL CHEF DE PROJET)
// ============================================================================

export interface ProjectBudget85AlertItem {
  projectId: string;
  projectName: string;
  clientName: string;
  budgetAllocated: number;
  actualExpenses: number;
  consumptionPct: number;
  remainingBudget: number;
  projectManagerName: string;
  projectManagerEmail: string;
  lastEmailAlert?: ClientEmailAlertRecord;
}

export interface ProactiveBudget85AlertPanelProps {
  items: ProjectBudget85AlertItem[];
  currency: Currency;
  autoEmailEnabled: boolean;
  onToggleAutoEmail: (enabled: boolean) => void;
  onDispatchManualEmail: (item: ProjectBudget85AlertItem) => void;
  onPreviewEmail: (record: ClientEmailAlertRecord) => void;
  onOpenMailApp: (record: ClientEmailAlertRecord) => void;
  onInspectProjects: () => void;
}

export const ProactiveBudget85AlertPanel: React.FC<ProactiveBudget85AlertPanelProps> = ({
  items,
  currency,
  autoEmailEnabled,
  onToggleAutoEmail,
  onDispatchManualEmail,
  onPreviewEmail,
  onOpenMailApp,
  onInspectProjects,
}) => {
  if (items.length === 0) return null;

  const hasOverrun = items.some((i) => i.consumptionPct >= 100);

  return (
    <section
      data-testid="dashboard-budget-85-proactive-email-panel"
      aria-label="Alertes proactives dépassement 85% budget projet"
      className={`rounded-xl border p-4 sm:p-5 space-y-3.5 transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0 ${
        hasOverrun
          ? 'border-rose-300 dark:border-rose-800/80 bg-rose-50/60 dark:bg-rose-950/25'
          : 'border-amber-300 dark:border-amber-800/80 bg-amber-50/60 dark:bg-amber-950/25'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <AlertTriangle
            className={`w-5 h-5 shrink-0 mt-0.5 ${
              hasOverrun
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          />
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Alerte proactive budget projet (&gt; 85%) — Notification chef de projet
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 flex flex-wrap items-center gap-1.5">
              <span className="font-mono tabular-nums font-semibold">
                {items.length} projet(s) au-delà de 85% du budget alloué
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Envoi automatique par e-mail :{' '}
                <strong>{autoEmailEnabled ? 'Activé' : 'Manuel uniquement'}</strong>
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0">
            <input
              type="checkbox"
              checked={autoEmailEnabled}
              onChange={(e) => onToggleAutoEmail(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Envoi e-mail auto &gt; 85%</span>
          </label>
          <button
            type="button"
            onClick={onInspectProjects}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap shrink-0"
          >
            Voir les projets
          </button>
        </div>
      </div>

      <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {items.map((item) => {
          const isOver = item.consumptionPct >= 100;
          return (
            <div
              key={item.projectId}
              className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {item.projectName}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={`font-mono font-extrabold tabular-nums ${
                      isOver
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {item.consumptionPct}% consommé
                  </span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    Chef de projet : <strong className="text-slate-800 dark:text-slate-200">{item.projectManagerName}</strong> ({item.projectManagerEmail})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>Dépenses réelles : {formatCurrency(item.actualExpenses, currency)}</span>
                  <span aria-hidden="true">/</span>
                  <span>Budget alloué : {formatCurrency(item.budgetAllocated, currency)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {item.remainingBudget >= 0
                      ? `Solde restant : ${formatCurrency(item.remainingBudget, currency)}`
                      : `Dépassement : ${formatCurrency(Math.abs(item.remainingBudget), currency)}`}
                  </span>
                  {item.lastEmailAlert && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-sans font-semibold">
                        E-mail envoyé le{' '}
                        {new Date(item.lastEmailAlert.sentAt).toLocaleString('fr-FR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
                {item.lastEmailAlert && (
                  <>
                    <button
                      type="button"
                      onClick={() => onPreviewEmail(item.lastEmailAlert!)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Aperçu</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMailApp(item.lastEmailAlert!)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Mail className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Messagerie</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onDispatchManualEmail(item)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{item.lastEmailAlert ? 'Renvoyer alerte' : 'Notifier chef de projet'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

// ============================================================================
// 4. GRAPHIQUE DE DISPERSION (SCATTER PLOT) :
//    CORRÉLATION AVANCEMENT PHYSIQUE (%) VS AVANCEMENT FINANCIER / FACTURATION (%)
// ============================================================================

export interface ProjectPhysicalVsFinancialScatterWidgetProps {
  projects: ExportableProject[];
  documents: Array<ExportableDocument & { projectId?: string }>;
  currency: Currency;
  onInspectProject?: (projectId: string) => void;
  onNavigateProjects?: () => void;
}

interface ScatterProjectPoint {
  projectId: string;
  projectName: string;
  clientName: string;
  budget: number;
  billedAmount: number;
  collectedAmount: number;
  physicalProgressPct: number;
  financialBillingPct: number;
  financialBillingPlottedPct: number;
  variancePctPts: number;
  bubbleSize: number;
  alignmentZone: 'underbilled' | 'balanced' | 'overbilled';
  alignmentLabel: string;
}

function computePearsonCorrelation(points: ScatterProjectPoint[]): number | null {
  const n = points.length;
  if (n < 2) return null;
  const meanX = points.reduce((s, p) => s + p.physicalProgressPct, 0) / n;
  const meanY = points.reduce((s, p) => s + p.financialBillingPct, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  points.forEach((p) => {
    const dx = p.physicalProgressPct - meanX;
    const dy = p.financialBillingPct - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  });
  const denom = Math.sqrt(denX * denY);
  if (denom <= 0.0001) return null;
  return Math.round((num / denom) * 100) / 100;
}

export const ProjectPhysicalVsFinancialScatterWidget: React.FC<
  ProjectPhysicalVsFinancialScatterWidgetProps
> = ({ projects, documents, currency, onInspectProject, onNavigateProjects }) => {
  const [zoneFilter, setZoneFilter] = useState<'all' | 'underbilled' | 'balanced' | 'overbilled'>(
    'all'
  );
  const [includeProformas, setIncludeProformas] = useState<boolean>(true);

  const analytics = useMemo(() => {
    const billedByProjectId = new Map<string, { billed: number; collected: number }>();
    const billedByProjectName = new Map<string, { billed: number; collected: number }>();

    documents.forEach((doc) => {
      if (!doc || doc.status === 'cancelled' || doc.status === 'draft') return;
      if (doc.docType !== 'invoice' && !(includeProformas && doc.docType === 'proforma')) return;
      const total = Math.max(0, Number(doc.totalAmount) || 0);
      if (total <= 0) return;
      const paid = Math.min(
        total,
        Math.max(0, doc.status === 'paid' ? total : Number(doc.paidAmount) || 0)
      );

      if (doc.projectId) {
        const cur = billedByProjectId.get(doc.projectId) || { billed: 0, collected: 0 };
        cur.billed += total;
        cur.collected += paid;
        billedByProjectId.set(doc.projectId, cur);
      }
      const pNameKey = (doc.projectName || '').trim().toLowerCase();
      if (pNameKey) {
        const cur = billedByProjectName.get(pNameKey) || { billed: 0, collected: 0 };
        cur.billed += total;
        cur.collected += paid;
        billedByProjectName.set(pNameKey, cur);
      }
    });

    const maxBudget = Math.max(
      1,
      ...projects.map((p) => Math.max(0, Number(p.budget) || Number(p.billedAmount) || 0))
    );

    const allPoints: ScatterProjectPoint[] = projects
      .map((proj) => {
        const steps = Array.isArray(proj.structuredSteps)
          ? proj.structuredSteps
          : Array.isArray(proj.executionSteps)
          ? proj.executionSteps
          : [];
        const stepsAvgProgress =
          steps.length > 0 && steps.some((s) => typeof s.progressPct === 'number')
            ? Math.round(
                steps.reduce((s, st) => s + Math.min(100, Math.max(0, Number(st.progressPct) || 0)), 0) /
                  steps.length
              )
            : null;
        const physicalProgressPct = Math.min(
          100,
          Math.max(
            0,
            typeof proj.progress === 'number'
              ? Math.round(proj.progress)
              : stepsAvgProgress ?? 0
          )
        );

        const pNameKey = (proj.name || '').trim().toLowerCase();
        const docTotals =
          billedByProjectId.get(proj.id) ||
          (pNameKey ? billedByProjectName.get(pNameKey) : undefined);

        const stepsEstimatedBudget = steps.reduce(
          (sum, st) =>
            sum +
            Math.max(0, Number(st.estimatedUnitCost) || 0) +
            Math.max(0, Number(st.estimatedUnitLabor) || 0),
          0
        );
        const budget = Math.max(
          Number(proj.budget) || 0,
          stepsEstimatedBudget,
          docTotals?.billed || 0,
          Number(proj.billedAmount) || 0
        );
        const billedAmount = Math.max(
          0,
          docTotals && docTotals.billed > 0 ? docTotals.billed : Number(proj.billedAmount) || 0
        );
        const collectedAmount = Math.max(0, docTotals?.collected || 0);

        const financialBillingPct =
          budget > 0 ? Math.round((billedAmount / budget) * 1000) / 10 : 0;
        const financialBillingPlottedPct = Math.min(120, Math.max(0, financialBillingPct));
        const variancePctPts = Math.round((financialBillingPct - physicalProgressPct) * 10) / 10;

        const alignmentZone: 'underbilled' | 'balanced' | 'overbilled' =
          variancePctPts < -10
            ? 'underbilled'
            : variancePctPts > 10
            ? 'overbilled'
            : 'balanced';

        const alignmentLabel =
          alignmentZone === 'underbilled'
            ? 'Sous-facturé (avance chantier)'
            : alignmentZone === 'overbilled'
            ? 'Avance de facturation'
            : 'Équilibré (±10 pts)';

        const bubbleSize = Math.round(90 + (budget / maxBudget) * 260);

        return {
          projectId: proj.id,
          projectName: proj.name || 'Projet sans intitulé',
          clientName: proj.clientName || 'Client non renseigné',
          budget,
          billedAmount,
          collectedAmount,
          physicalProgressPct,
          financialBillingPct,
          financialBillingPlottedPct,
          variancePctPts,
          bubbleSize,
          alignmentZone,
          alignmentLabel,
        };
      })
      .sort((a, b) => a.variancePctPts - b.variancePctPts);

    const visiblePoints =
      zoneFilter === 'all'
        ? allPoints
        : allPoints.filter((p) => p.alignmentZone === zoneFilter);

    const underbilledPoints = visiblePoints.filter((p) => p.alignmentZone === 'underbilled');
    const balancedPoints = visiblePoints.filter((p) => p.alignmentZone === 'balanced');
    const overbilledPoints = visiblePoints.filter((p) => p.alignmentZone === 'overbilled');

    const avgPhysicalPct =
      allPoints.length > 0
        ? Math.round(
            (allPoints.reduce((s, p) => s + p.physicalProgressPct, 0) / allPoints.length) * 10
          ) / 10
        : 0;
    const avgFinancialPct =
      allPoints.length > 0
        ? Math.round(
            (allPoints.reduce((s, p) => s + p.financialBillingPct, 0) / allPoints.length) * 10
          ) / 10
        : 0;
    const avgGapPts = Math.round((avgFinancialPct - avgPhysicalPct) * 10) / 10;
    const pearsonR = computePearsonCorrelation(allPoints);
    const maxYAxis = allPoints.some((p) => p.financialBillingPct > 100) ? 120 : 100;

    return {
      allPoints,
      visiblePoints,
      underbilledPoints,
      balancedPoints,
      overbilledPoints,
      underbilledTotalCount: allPoints.filter((p) => p.alignmentZone === 'underbilled').length,
      balancedTotalCount: allPoints.filter((p) => p.alignmentZone === 'balanced').length,
      overbilledTotalCount: allPoints.filter((p) => p.alignmentZone === 'overbilled').length,
      avgPhysicalPct,
      avgFinancialPct,
      avgGapPts,
      pearsonR,
      maxYAxis,
    };
  }, [projects, documents, includeProformas, zoneFilter]);

  return (
    <section
      data-testid="dashboard-physical-vs-financial-scatter-widget"
      aria-label="Corrélation avancement physique et facturation réalisée"
      className="dashboard-widget-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0"
    >
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Pilotage Chantier &amp; Facturation</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{analytics.allPoints.length} projet(s) analysé(s)</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Corrélation r = {analytics.pearsonR !== null ? analytics.pearsonR.toFixed(2) : 'N/A'}
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
            Corrélation Avancement Physique vs Avancement Financier (Facturation)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Chaque point représente un projet (taille proportionnelle au budget). La diagonale d&apos;équilibre matérialise une facturation alignée sur l&apos;avancement physique réel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
            {(
              [
                { id: 'all', label: `Tous (${analytics.allPoints.length})` },
                { id: 'underbilled', label: `Sous-facturés (${analytics.underbilledTotalCount})` },
                { id: 'balanced', label: `Équilibrés (${analytics.balancedTotalCount})` },
                { id: 'overbilled', label: `Avance (${analytics.overbilledTotalCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setZoneFilter(opt.id)}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  zoneFilter === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIncludeProformas((prev) => !prev)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              includeProformas
                ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
            }`}
          >
            {includeProformas ? 'Factures + Proformas' : 'Factures seules'}
          </button>

          {onNavigateProjects && (
            <button
              type="button"
              onClick={onNavigateProjects}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Ouvrir Projets →
            </button>
          )}
        </div>
      </div>

      {/* Synthèse des 4 indicateurs clés (sans boîtes imbriquées lourdes) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800 border-b border-slate-200/80 dark:border-slate-800 pb-4">
        <div className="pb-3 sm:pb-0 sm:pr-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Avancement physique moyen</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {analytics.avgPhysicalPct}%
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Moyenne pondérée des étapes / projets
          </div>
        </div>

        <div className="py-3 sm:py-0 sm:px-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Avancement financier moyen</div>
          <div className="text-xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400 mt-0.5">
            {analytics.avgFinancialPct}%
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Facturation réalisée / budget alloué
          </div>
        </div>

        <div className="py-3 sm:py-0 sm:px-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Écart financier − physique</div>
          <div
            className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
              analytics.avgGapPts < -10
                ? 'text-amber-600 dark:text-amber-400'
                : analytics.avgGapPts > 10
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {analytics.avgGapPts > 0 ? '+' : ''}
            {analytics.avgGapPts} pts
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {analytics.avgGapPts < -10
              ? 'Trésorerie à facturer en retard'
              : analytics.avgGapPts > 10
              ? 'Facturation en avance sur chantier'
              : 'Alignement global maîtrisé'}
          </div>
        </div>

        <div className="pt-3 sm:pt-0 sm:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Projets sous-facturés (&lt; −10 pts)</div>
          <div
            className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
              analytics.underbilledTotalCount > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {analytics.underbilledTotalCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Priorité d&apos;émission de décomptes / factures
          </div>
        </div>
      </div>

      {/* Graphique de dispersion Recharts */}
      {analytics.allPoints.length === 0 ? (
        <div className="py-12 px-6 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Aucun projet disponible pour analyser la corrélation physique / financière.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Créez un projet avec un budget et des factures associées pour visualiser automatiquement le nuage de points.
          </p>
        </div>
      ) : (
        <div className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 16, right: 24, bottom: 20, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.25} />
              <XAxis
                type="number"
                dataKey="physicalProgressPct"
                name="Avancement physique"
                unit="%"
                domain={[0, 100]}
                ticks={[0, 20, 40, 60, 80, 100]}
                tick={{ fontSize: 11, fill: '#64748b' }}
                label={{
                  value: 'Avancement physique des projets (%)',
                  position: 'insideBottom',
                  offset: -10,
                  style: { fontSize: 11, fill: '#64748b', fontWeight: 600 },
                }}
              />
              <YAxis
                type="number"
                dataKey="financialBillingPlottedPct"
                name="Avancement financier"
                unit="%"
                domain={[0, analytics.maxYAxis]}
                ticks={
                  analytics.maxYAxis === 120
                    ? [0, 20, 40, 60, 80, 100, 120]
                    : [0, 20, 40, 60, 80, 100]
                }
                tick={{ fontSize: 11, fill: '#64748b' }}
                label={{
                  value: 'Facturation réalisée (%)',
                  angle: -90,
                  position: 'insideLeft',
                  offset: 6,
                  style: { fontSize: 11, fill: '#64748b', fontWeight: 600, textAnchor: 'middle' },
                }}
              />
              <ZAxis type="number" dataKey="bubbleSize" range={[70, 320]} name="Budget" />
              <ReferenceLine
                segment={[
                  { x: 0, y: 0 },
                  { x: 100, y: 100 },
                ]}
                stroke="#64748b"
                strokeDasharray="5 5"
                strokeWidth={1.5}
                label={{
                  value: 'Équilibre 1:1 (Physique = Facturé)',
                  position: 'insideTopLeft',
                  fill: '#64748b',
                  fontSize: 10,
                }}
              />
              <Tooltip
                cursor={{ strokeDasharray: '3 3', stroke: '#94a3b8' }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0]?.payload as ScatterProjectPoint | undefined;
                  if (!pt) return null;
                  return (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-lg text-xs space-y-1.5 max-w-[280px]">
                      <div className="font-bold text-slate-900 dark:text-white leading-snug">
                        {pt.projectName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {pt.clientName} · {pt.alignmentLabel}
                      </div>
                      <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1 font-mono tabular-nums">
                        <div className="flex items-center justify-between gap-4">
                          <span className="font-sans text-slate-500 dark:text-slate-400">
                            Avancement physique
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {pt.physicalProgressPct}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="font-sans text-slate-500 dark:text-slate-400">
                            Facturation réalisée
                          </span>
                          <span className="font-bold text-indigo-600 dark:text-indigo-400">
                            {pt.financialBillingPct}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="font-sans text-slate-500 dark:text-slate-400">
                            Écart (Fin. − Phys.)
                          </span>
                          <span
                            className={`font-bold ${
                              pt.variancePctPts < -10
                                ? 'text-amber-600 dark:text-amber-400'
                                : pt.variancePctPts > 10
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {pt.variancePctPts > 0 ? '+' : ''}
                            {pt.variancePctPts} pts
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
                          <span className="font-sans text-slate-500 dark:text-slate-400">
                            Facturé / Budget
                          </span>
                          <span className="text-slate-700 dark:text-slate-200">
                            {formatCurrency(pt.billedAmount, currency)} /{' '}
                            {formatCurrency(pt.budget, currency)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11, paddingTop: 10 }} />
              <Scatter
                name="Sous-facturés (avance chantier < −10 pts)"
                data={analytics.underbilledPoints}
                fill="#D97706"
                fillOpacity={0.85}
                onClick={(pointData: any) => {
                  if (pointData?.projectId && onInspectProject) {
                    onInspectProject(pointData.projectId);
                  }
                }}
                style={{ cursor: onInspectProject ? 'pointer' : 'default' }}
              />
              <Scatter
                name="Équilibrés (±10 pts)"
                data={analytics.balancedPoints}
                fill="#059669"
                fillOpacity={0.85}
                onClick={(pointData: any) => {
                  if (pointData?.projectId && onInspectProject) {
                    onInspectProject(pointData.projectId);
                  }
                }}
                style={{ cursor: onInspectProject ? 'pointer' : 'default' }}
              />
              <Scatter
                name="Avance de facturation (> +10 pts)"
                data={analytics.overbilledPoints}
                fill="#2563EB"
                fillOpacity={0.85}
                onClick={(pointData: any) => {
                  if (pointData?.projectId && onInspectProject) {
                    onInspectProject(pointData.projectId);
                  }
                }}
                style={{ cursor: onInspectProject ? 'pointer' : 'default' }}
              />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Tableau synthétique des projets affichés */}
      {analytics.visiblePoints.length > 0 && (
        <div className="overflow-x-auto border-t border-slate-200/80 dark:border-slate-800 pt-3">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3">Projet &amp; Client</th>
                <th className="py-2 px-3 text-right">Physique</th>
                <th className="py-2 px-3 text-right">Facturation</th>
                <th className="py-2 px-3 text-right">Écart</th>
                <th className="py-2 px-3 text-right">Facturé / Budget</th>
                <th className="py-2 pl-3 text-right">Situation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {analytics.visiblePoints.slice(0, 8).map((pt) => (
                <tr
                  key={pt.projectId}
                  onClick={() => onInspectProject?.(pt.projectId)}
                  className={`transition-colors ${
                    onInspectProject
                      ? 'hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer'
                      : ''
                  }`}
                >
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-slate-900 dark:text-white truncate max-w-[240px]">
                      {pt.projectName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                      {pt.clientName}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                    {pt.physicalProgressPct}%
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-indigo-600 dark:text-indigo-400">
                    {pt.financialBillingPct}%
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                      pt.variancePctPts < -10
                        ? 'text-amber-600 dark:text-amber-400'
                        : pt.variancePctPts > 10
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {pt.variancePctPts > 0 ? '+' : ''}
                    {pt.variancePctPts} pts
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {formatCurrency(pt.billedAmount, currency)} / {formatCurrency(pt.budget, currency)}
                  </td>
                  <td className="py-2.5 pl-3 text-right text-[11px] font-semibold whitespace-nowrap">
                    <span
                      className={
                        pt.alignmentZone === 'underbilled'
                          ? 'text-amber-700 dark:text-amber-400'
                          : pt.alignmentZone === 'overbilled'
                          ? 'text-blue-700 dark:text-blue-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }
                    >
                      {pt.alignmentLabel}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

