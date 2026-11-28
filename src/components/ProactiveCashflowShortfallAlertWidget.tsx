import React, { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ShieldAlert,
  TrendingDown,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import type { ExportableDocument, ExportableProject } from '../utils/exporters';
import type { PayslipRecord, PurchaseOrderRecord } from './ErpModules';

export interface ProactiveCashflowShortfallAlertWidgetProps {
  documents: ExportableDocument[];
  projects: ExportableProject[];
  purchaseOrders: PurchaseOrderRecord[];
  payslips: PayslipRecord[];
  currency: Currency;
  onNavigateDocuments?: () => void;
  onTriggerToast?: (msg: string) => void;
}

interface ProjectedCashPoint {
  monthKey: string;
  label: string;
  plannedInflows: number;
  stressedInflows: number;
  scheduledOutflows: number;
  plannedCumulativeBalance: number;
  stressedCumulativeBalance: number;
  cumulativeShortfallGap: number;
  isBelowThreshold: boolean;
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

function parseDateSafe(raw?: string | null): Date | null {
  if (!raw) return null;
  const iso = raw.slice(0, 10);
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatAxisCompact(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}Md`;
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${Math.round(v / 1_000)}k`;
  return String(Math.round(v));
}

export const ProactiveCashflowShortfallAlertWidget: React.FC<
  ProactiveCashflowShortfallAlertWidgetProps
> = ({
  documents,
  projects,
  purchaseOrders,
  payslips,
  currency,
  onNavigateDocuments,
  onTriggerToast,
}) => {
  const [collectionRealizationPct, setCollectionRealizationPct] = useState<number>(70);
  const [paymentDelayDays, setPaymentDelayDays] = useState<0 | 30 | 60>(30);
  const [horizonMonths, setHorizonMonths] = useState<6 | 12>(6);
  const [alertThreshold, setAlertThreshold] = useState<number>(0);

  const projection = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();

    // 1. Trésorerie initiale estimée (encaissements réalisés - sorties PO payées / coûts)
    const collectedTotal = documents
      .filter((d) => d && d.status !== 'draft' && d.status !== 'cancelled' && d.docType !== 'quote')
      .reduce(
        (s, d) =>
          s +
          (d.status === 'paid'
            ? Number(d.totalAmount) || 0
            : Math.min(Number(d.totalAmount) || 0, Number(d.paidAmount) || 0)),
        0
      );

    const paidPoTotal = purchaseOrders
      .filter((po) => po && (po.status === 'delivered' || po.status === 'ordered'))
      .reduce((s, po) => s + (Number(po.totalTTC) || Number(po.totalHT) || 0) * 0.5, 0);

    const monthlyPayrollBaseline = (() => {
      if (payslips.length === 0) return 0;
      const byPeriod = new Map<string, number>();
      for (const ps of payslips) {
        const key = (ps.period || 'cur').slice(0, 7);
        const cost =
          Number((ps as unknown as { grossSalary?: number }).grossSalary) ||
          Number(ps.netSalary) ||
          0;
        byPeriod.set(key, (byPeriod.get(key) || 0) + cost);
      }
      const vals = Array.from(byPeriod.values());
      return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    })();

    const projectMonthlyBurn =
      projects
        .filter((p) => p && p.progress < 100 && p.status !== 'completed')
        .reduce((s, p) => {
          const remainingBudget = Math.max(0, (Number(p.budget) || 0) - (Number(p.spent) || 0));
          return s + remainingBudget / 12;
        }, 0) * 0.45;

    const startingBalance = Math.round(Math.max(0, collectedTotal - paidPoTotal));

    // 2. Construire les buckets mensuels futurs
    const buckets: Array<{
      monthKey: string;
      label: string;
      plannedInflows: number;
      stressedInflows: number;
      scheduledOutflows: number;
    }> = [];

    for (let i = 0; i < horizonMonths; i++) {
      const dt = new Date(curYear, curMonth + i, 1);
      buckets.push({
        monthKey: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`,
        label: `${MONTHS_SHORT_FR[dt.getMonth()]} ${String(dt.getFullYear()).slice(-2)}`,
        plannedInflows: 0,
        stressedInflows: 0,
        scheduledOutflows: Math.round(monthlyPayrollBaseline + projectMonthlyBurn),
      });
    }

    const bucketIndexMap = new Map<string, number>();
    buckets.forEach((b, idx) => bucketIndexMap.set(b.monthKey, idx));

    // 3. Répartir les créances clients futures (et échues non payées) par date d'échéance planifiée
    const openReceivables = documents.filter((d) => {
      if (!d || d.docType === 'quote') return false;
      if (d.status === 'draft' || d.status === 'cancelled' || d.status === 'paid') return false;
      const rem = (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0);
      return rem > 0.01;
    });

    const delayMonths = Math.round(paymentDelayDays / 30);
    const realizationFactor = Math.max(0, Math.min(1, collectionRealizationPct / 100));

    let totalPlannedReceivables = 0;
    for (const doc of openReceivables) {
      const rem = Math.max(0, (Number(doc.totalAmount) || 0) - (Number(doc.paidAmount) || 0));
      const due = parseDateSafe(doc.dueDate) || parseDateSafe(doc.issueDate) || now;
      const dueKey = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}`;
      let targetIdx = bucketIndexMap.get(dueKey);
      if (targetIdx === undefined) {
        if (due.getTime() < new Date(curYear, curMonth, 1).getTime()) {
          targetIdx = 0; // Créances échues attendues sur le mois en cours
        } else {
          continue;
        }
      }
      totalPlannedReceivables += rem;
      buckets[targetIdx].plannedInflows += rem;

      const delayedIdx = targetIdx + delayMonths;
      if (delayedIdx < buckets.length) {
        buckets[delayedIdx].stressedInflows += rem * realizationFactor;
      }
    }

    // 4. Ajouter les PO fournisseurs en attente comme décaissements planifiés
    for (const po of purchaseOrders) {
      if (!po || po.status === 'cancelled' || po.status === 'delivered') continue;
      const poAmount = Math.max(0, Number(po.totalTTC) || Number(po.totalHT) || 0);
      if (poAmount <= 0) continue;
      const poDate = parseDateSafe(po.expectedDeliveryDate || po.date) || now;
      const poKey = `${poDate.getFullYear()}-${String(poDate.getMonth() + 1).padStart(2, '0')}`;
      const idx = bucketIndexMap.get(poKey) ?? 0;
      buckets[idx].scheduledOutflows += poAmount;
    }

    // 5. Cumul mensuel planifié vs scénario dégradé
    let plannedCum = startingBalance;
    let stressedCum = startingBalance;

    const series: ProjectedCashPoint[] = buckets.map((b) => {
      plannedCum += b.plannedInflows - b.scheduledOutflows;
      stressedCum += b.stressedInflows - b.scheduledOutflows;
      const plannedRounded = Math.round(plannedCum);
      const stressedRounded = Math.round(stressedCum);
      return {
        monthKey: b.monthKey,
        label: b.label,
        plannedInflows: Math.round(b.plannedInflows),
        stressedInflows: Math.round(b.stressedInflows),
        scheduledOutflows: Math.round(b.scheduledOutflows),
        plannedCumulativeBalance: plannedRounded,
        stressedCumulativeBalance: stressedRounded,
        cumulativeShortfallGap: Math.max(0, plannedRounded - stressedRounded),
        isBelowThreshold: stressedRounded < alertThreshold,
      };
    });

    const firstAlertPoint = series.find((p) => p.isBelowThreshold) || null;
    const lowestStressedPoint = series.reduce<ProjectedCashPoint | null>(
      (min, p) => (!min || p.stressedCumulativeBalance < min.stressedCumulativeBalance ? p : min),
      null
    );
    const endPoint = series[series.length - 1] || null;
    const monthsBelowThreshold = series.filter((p) => p.isBelowThreshold).length;

    return {
      startingBalance,
      totalPlannedReceivables: Math.round(totalPlannedReceivables),
      series,
      firstAlertPoint,
      lowestStressedPoint,
      endPlannedBalance: endPoint?.plannedCumulativeBalance ?? startingBalance,
      endStressedBalance: endPoint?.stressedCumulativeBalance ?? startingBalance,
      endShortfallGap: endPoint?.cumulativeShortfallGap ?? 0,
      monthsBelowThreshold,
    };
  }, [
    documents,
    projects,
    purchaseOrders,
    payslips,
    collectionRealizationPct,
    paymentDelayDays,
    horizonMonths,
    alertThreshold,
  ]);

  const isCriticalAlert = projection.firstAlertPoint !== null;

  const handleExportCsv = () => {
    const headers = [
      'Mois',
      'Encaissements Planifiés (100%)',
      `Encaissements Projetés (${collectionRealizationPct}% / +${paymentDelayDays}j)`,
      'Décaissements Planifiés',
      'Solde Cumulé Planifié',
      'Solde Cumulé Projeté Dégradé',
      'Manque à Encaisser Cumulé',
      'Statut Alerte',
    ];
    const rows = projection.series.map((pt) =>
      [
        `"${pt.label}"`,
        pt.plannedInflows,
        pt.stressedInflows,
        pt.scheduledOutflows,
        pt.plannedCumulativeBalance,
        pt.stressedCumulativeBalance,
        pt.cumulativeShortfallGap,
        pt.isBelowThreshold ? '"SOUS SEUIL CRITIQUE"' : '"COUVERT"',
      ].join(';')
    );
    const blob = new Blob([`\uFEFF${[headers.join(';'), ...rows].join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Alerte_Tresorerie_Previsionnelle_${collectionRealizationPct}pct_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onTriggerToast?.('Scénario d’alerte trésorerie prévisionnelle exporté en CSV.');
  };

  return (
    <section
      data-testid="proactive-cashflow-shortfall-alert-widget"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 transition-all duration-200 hover:shadow-md"
    >
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert
              className={`w-5 h-5 shrink-0 ${
                isCriticalAlert
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            />
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Alerte Proactive Trésorerie — Simulation de Sous-Encaissement
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Projection du solde cumulé si les encaissements futurs n&apos;atteignent pas les échéances planifiées ({collectionRealizationPct}% encaissés · décalage +{paymentDelayDays} j).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs">
            {([6, 12] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHorizonMonths(h)}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  horizonMonths === h
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {h} mois
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>CSV Scénario</span>
          </button>

          {onNavigateDocuments && (
            <button
              type="button"
              onClick={onNavigateDocuments}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <TrendingDown className="w-3.5 h-3.5 shrink-0" />
              <span>Relancer Échéances</span>
            </button>
          )}
        </div>
      </div>

      {/* Bandeau d'alerte proactive */}
      <div
        data-testid="cashflow-shortfall-alert-banner"
        className={`rounded-xl border px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs ${
          isCriticalAlert
            ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/75 dark:bg-rose-950/35'
            : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/25'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {isCriticalAlert ? (
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div>
            <div className="font-bold text-slate-900 dark:text-white">
              {isCriticalAlert
                ? `Alerte Tension de Trésorerie dès ${projection.firstAlertPoint?.label} (${projection.monthsBelowThreshold} mois sous le seuil)`
                : `Trésorerie résiliente au-dessus du seuil de ${formatCurrency(alertThreshold, currency)} sur ${horizonMonths} mois`}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
              {isCriticalAlert && projection.lowestStressedPoint
                ? `Point bas projeté en ${projection.lowestStressedPoint.label} : ${formatCurrency(
                    projection.lowestStressedPoint.stressedCumulativeBalance,
                    currency
                  )} (écart cumulé de ${formatCurrency(
                    projection.endShortfallGap,
                    currency
                  )} par rapport aux encaissements planifiés).`
                : `Même avec ${collectionRealizationPct}% d'encaissement et +${paymentDelayDays} j de décalage, le solde cumulé reste positif (point bas : ${formatCurrency(
                    projection.lowestStressedPoint?.stressedCumulativeBalance ?? projection.startingBalance,
                    currency
                  )}).`}
            </p>
          </div>
        </div>
      </div>

      {/* Contrôles du scénario dégradé */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs">
        <div className="md:col-span-5 flex flex-col justify-center gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="cashflow-collection-rate-range"
              className="font-semibold text-slate-700 dark:text-slate-300"
            >
              Réalisation des encaissements futurs
            </label>
            <span className="font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
              {collectionRealizationPct}%
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="cashflow-collection-rate-range"
              type="range"
              min={30}
              max={100}
              step={5}
              value={collectionRealizationPct}
              onChange={(e) => setCollectionRealizationPct(Number(e.target.value))}
              className="flex-1 accent-indigo-600 cursor-pointer"
            />
            <div className="flex items-center gap-1">
              {[50, 70, 85, 100].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setCollectionRealizationPct(v)}
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold cursor-pointer ${
                    collectionRealizationPct === v
                      ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {v}%
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="md:col-span-4 flex items-center justify-between gap-2">
          <span className="font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
            Décalage échéances
          </span>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            {([0, 30, 60] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setPaymentDelayDays(d)}
                className={`px-2 py-1 rounded-md font-mono font-semibold cursor-pointer whitespace-nowrap ${
                  paymentDelayDays === d
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {d === 0 ? '0 j' : `+${d} j`}
              </button>
            ))}
          </div>
        </div>

        <div className="md:col-span-3 flex items-center justify-between gap-2">
          <label
            htmlFor="cashflow-alert-threshold-input"
            className="font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap"
          >
            Seuil alerte
          </label>
          <input
            id="cashflow-alert-threshold-input"
            type="number"
            step={100000}
            value={alertThreshold}
            onChange={(e) => setAlertThreshold(Number(e.target.value) || 0)}
            className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-right font-mono tabular-nums text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* 4 KPI unboxed */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3.5 border-y border-slate-200 dark:border-slate-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="pt-1 lg:pt-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Trésorerie Initiale Estimée
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatCurrency(projection.startingBalance, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Créances ouvertes : {formatCurrency(projection.totalPlannedReceivables, currency)}
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Solde Cumulé Planifié (100%)
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400 mt-0.5">
            {formatCurrency(projection.endPlannedBalance, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            À horizon {horizonMonths} mois
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Solde Cumulé Projeté ({collectionRealizationPct}%)
          </div>
          <div
            className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
              projection.endStressedBalance < alertThreshold
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {formatCurrency(projection.endStressedBalance, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Avec décalage +{paymentDelayDays} j
          </div>
        </div>

        <div className="pt-2 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Manque à Encaisser Cumulé
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
            -{formatCurrency(projection.endShortfallGap, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Écart vs trajectoire planifiée
          </div>
        </div>
      </div>

      {/* Graphique Solde Cumulé Planifié vs Projeté Dégradé */}
      <div className="h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={projection.series}
            margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
          >
            <defs>
              <linearGradient id="stressedCashGradient" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor={isCriticalAlert ? '#E11D48' : '#F59E0B'}
                  stopOpacity={0.32}
                />
                <stop
                  offset="95%"
                  stopColor={isCriticalAlert ? '#E11D48' : '#F59E0B'}
                  stopOpacity={0.04}
                />
              </linearGradient>
            </defs>
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="#94A3B8"
              strokeOpacity={0.22}
            />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#94A3B8' }}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: '#94A3B8' }}
              tickFormatter={formatAxisCompact}
              width={58}
              axisLine={false}
              tickLine={false}
            />
            <ReferenceLine
              y={alertThreshold}
              stroke="#DC2626"
              strokeDasharray="4 4"
              label={{
                value: `Seuil ${formatAxisCompact(alertThreshold)}`,
                position: 'insideTopRight',
                fill: '#DC2626',
                fontSize: 10,
              }}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const pt = payload[0].payload as ProjectedCashPoint;
                return (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-3 text-xs space-y-1.5 min-w-[245px]">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                      <span>{pt.label}</span>
                      <span
                        className={`text-[10px] font-semibold ${
                          pt.isBelowThreshold
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {pt.isBelowThreshold ? 'Sous seuil' : 'Couvert'}
                      </span>
                    </div>
                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1 font-mono tabular-nums">
                      <div className="flex justify-between gap-3">
                        <span className="font-sans text-slate-500">Solde cumulé planifié :</span>
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                          {formatCurrency(pt.plannedCumulativeBalance, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="font-sans text-slate-500">
                          Solde cumulé projeté ({collectionRealizationPct}%) :
                        </span>
                        <span
                          className={`font-bold ${
                            pt.isBelowThreshold
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {formatCurrency(pt.stressedCumulativeBalance, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="font-sans text-slate-500">Manque cumulé :</span>
                        <span className="text-rose-600 dark:text-rose-400">
                          -{formatCurrency(pt.cumulativeShortfallGap, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                        <span className="font-sans text-slate-500">Sorties du mois :</span>
                        <span>{formatCurrency(pt.scheduledOutflows, currency)}</span>
                      </div>
                    </div>
                  </div>
                );
              }}
            />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            <Area
              type="monotone"
              dataKey="stressedCumulativeBalance"
              name={`Solde Cumulé Projeté (${collectionRealizationPct}% · +${paymentDelayDays}j)`}
              stroke={isCriticalAlert ? '#E11D48' : '#F59E0B'}
              strokeWidth={2.2}
              fill="url(#stressedCashGradient)"
            />
            <Line
              type="monotone"
              dataKey="plannedCumulativeBalance"
              name="Solde Cumulé Planifié (100%)"
              stroke="#4F46E5"
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={{ r: 3 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
};
