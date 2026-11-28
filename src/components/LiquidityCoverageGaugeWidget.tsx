import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import { ExportableDocument, ExportableProject } from '../utils/exporters';
import type { PayslipRecord, PurchaseOrderRecord, StockMovementRecord } from './ErpModules';

export function getLiquidityGaugeThresholdStorageKey(tenantId?: string): string {
  const safeTenant = (tenantId || 'default_tenant').trim() || 'default_tenant';
  return `mep_${safeTenant}_liquidity_ratio_alert_threshold_v1`;
}

export interface LiquidityCoverageGaugeWidgetProps {
  documents: ExportableDocument[];
  projects: ExportableProject[];
  purchaseOrders: PurchaseOrderRecord[];
  payslips: PayslipRecord[];
  stockMovements: StockMovementRecord[];
  currency: Currency;
  tenantId?: string;
  onUpdateAlertThreshold?: (nextThreshold: number) => void;
  onNavigateDocuments?: () => void;
  onNavigatePurchases?: () => void;
}

const MAX_GAUGE_RATIO = 2.5;

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const angleRad = ((angleDeg - 180) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(angleRad),
    y: cy + radius * Math.sin(angleRad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number
): string {
  const clampedStart = Math.max(0, Math.min(180, startDeg));
  const clampedEnd = Math.max(clampedStart, Math.min(180, endDeg));
  const start = polarToCartesian(cx, cy, radius, clampedStart);
  const end = polarToCartesian(cx, cy, radius, clampedEnd);
  const largeArcFlag = clampedEnd - clampedStart > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const LiquidityCoverageGaugeWidget: React.FC<LiquidityCoverageGaugeWidgetProps> = ({
  documents,
  projects,
  purchaseOrders,
  payslips,
  stockMovements,
  currency,
  tenantId,
  onUpdateAlertThreshold,
  onNavigateDocuments,
  onNavigatePurchases,
}) => {
  const storageKey = useMemo(() => getLiquidityGaugeThresholdStorageKey(tenantId), [tenantId]);

  const [alertThreshold, setAlertThreshold] = useState<number>(() => {
    if (typeof window === 'undefined') return 1.2;
    try {
      const saved = window.localStorage.getItem(storageKey);
      const parsed = saved ? Number(saved) : NaN;
      if (!Number.isNaN(parsed) && parsed >= 0.5 && parsed <= 2.2) {
        return Number(parsed.toFixed(2));
      }
    } catch {
      // ignore storage failure
    }
    return 1.2;
  });

  const [showThresholdControls, setShowThresholdControls] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem(storageKey);
      const parsed = saved ? Number(saved) : NaN;
      if (!Number.isNaN(parsed) && parsed >= 0.5 && parsed <= 2.2) {
        setAlertThreshold(Number(parsed.toFixed(2)));
      }
    } catch {
      // ignore
    }
  }, [storageKey]);

  const commitThreshold = (nextVal: number) => {
    const clamped = Math.max(0.5, Math.min(2.2, Math.round(nextVal * 20) / 20));
    setAlertThreshold(clamped);
    try {
      window.localStorage.setItem(storageKey, String(clamped));
    } catch {
      // ignore
    }
    onUpdateAlertThreshold?.(clamped);
  };

  const metrics = useMemo(() => {
    // 1. Trésorerie encaissée (factures et proformas réglées ou partiellement encaissées)
    let totalCollectedInflows = 0;
    let shortTermReceivables = 0;

    for (const doc of documents || []) {
      if (!doc || doc.status === 'cancelled' || doc.status === 'draft') continue;
      const isBillingDoc =
        doc.docType === 'invoice' || doc.docType === 'proforma';
      if (!isBillingDoc) continue;

      const totalAmt = Math.max(0, Number(doc.totalAmount) || 0);
      const paidAmt =
        doc.status === 'paid'
          ? totalAmt
          : Math.max(0, Math.min(totalAmt, Number(doc.paidAmount) || 0));

      totalCollectedInflows += paidAmt;
      if (totalAmt > paidAmt) {
        shortTermReceivables += totalAmt - paidAmt;
      }
    }

    // 2. Décaissements déjà réalisés vs Engagements fournisseurs court terme (PO)
    let paidPurchaseOrders = 0;
    let pendingPurchaseOrders = 0;
    let pendingPoCount = 0;

    for (const po of purchaseOrders || []) {
      if (!po || po.status === 'cancelled') continue;
      const poAmount = Math.max(0, Number(po.totalTTC ?? po.totalHT) || 0);
      const statusLower = String(po.status || '').toLowerCase();
      if (statusLower === 'received' || statusLower === 'paid' || statusLower === 'completed') {
        paidPurchaseOrders += poAmount;
      } else {
        pendingPurchaseOrders += poAmount;
        pendingPoCount += 1;
      }
    }

    // 3. Paie & charges sociales (payées vs engagements mensuels court terme)
    let paidPayrollOutflows = 0;
    let pendingPayrollCommitments = 0;
    let latestPeriodPayrollRunRate = 0;

    const payrollByPeriod = new Map<string, number>();
    for (const slip of payslips || []) {
      if (!slip) continue;
      const employerTotalCost =
        Math.max(0, Number(slip.grossSalary) || 0) +
        Math.max(0, Number(slip.employerCharges) || 0);
      const periodKey = slip.period || 'current';
      payrollByPeriod.set(periodKey, (payrollByPeriod.get(periodKey) || 0) + employerTotalCost);

      const st = String(slip.status || '').toLowerCase();
      if (st === 'paid') {
        paidPayrollOutflows += employerTotalCost;
      } else {
        pendingPayrollCommitments += employerTotalCost;
      }
    }

    if (payrollByPeriod.size > 0) {
      const sortedPeriods = Array.from(payrollByPeriod.keys()).sort();
      latestPeriodPayrollRunRate = payrollByPeriod.get(sortedPeriods[sortedPeriods.length - 1]) || 0;
    }

    // Engagements paie court terme : bulletins non payés, ou à défaut charge mensuelle récurrente
    const shortTermPayrollLiabilities =
      pendingPayrollCommitments > 0 ? pendingPayrollCommitments : latestPeriodPayrollRunRate;

    // 4. Sorties de stock & dépenses projets engagées à court terme
    let outboundStockDisbursed = 0;
    for (const mv of stockMovements || []) {
      if (!mv) continue;
      if (String(mv.movementType || '').toUpperCase() === 'OUT') {
        outboundStockDisbursed +=
          Math.max(0, Number(mv.totalValue) || 0) ||
          Math.max(0, Number(mv.quantity) || 0) * Math.max(0, Number(mv.unitCost) || 0);
      }
    }

    const totalProjectSpent = (projects || []).reduce(
      (sum, p) => sum + Math.max(0, Number(p.spent) || 0),
      0
    );
    const totalActiveRemainingBudget = (projects || [])
      .filter((p) => p.status !== 'completed' && !p.isLocked)
      .reduce((sum, p) => {
        const remaining = Math.max(0, (Number(p.budget) || 0) - (Number(p.spent) || 0));
        return sum + remaining;
      }, 0);

    // Engagements opérationnels 30 jours sur chantiers actifs (15% du reste à exécuter si aucun PO en attente)
    const shortTermProjectCommitments = Math.round(totalActiveRemainingBudget * 0.12);

    const documentedOutflows = paidPurchaseOrders + paidPayrollOutflows + outboundStockDisbursed;
    const totalActualOutflows = Math.max(documentedOutflows, totalProjectSpent);

    // Trésorerie disponible (solde net encaissé, avec plancher à 0 pour le ratio)
    const netCashPosition = Math.round(totalCollectedInflows - totalActualOutflows);
    const availableCash = Math.max(0, netCashPosition);

    const shortTermCommitments = Math.round(
      pendingPurchaseOrders + shortTermPayrollLiabilities + shortTermProjectCommitments
    );

    const hasCommitments = shortTermCommitments > 0;
    const rawRatio = hasCommitments
      ? availableCash / shortTermCommitments
      : availableCash > 0
        ? MAX_GAUGE_RATIO
        : 0;
    const ratio = Number(rawRatio.toFixed(2));
    const ratioPct = Math.round(rawRatio * 100);
    const coverageGap = availableCash - shortTermCommitments;
    const requiredCashForThreshold = Math.round(shortTermCommitments * alertThreshold);
    const shortfallToThreshold = Math.max(0, requiredCashForThreshold - availableCash);

    const warningBandUpper = Number((alertThreshold + 0.3).toFixed(2));
    let severity: 'critical' | 'warning' | 'healthy';
    let statusLabel: string;

    if (!hasCommitments && availableCash === 0) {
      severity = 'warning';
      statusLabel = 'Données insuffisantes';
    } else if (ratio < alertThreshold) {
      severity = 'critical';
      statusLabel = 'Tension de liquidité';
    } else if (ratio < warningBandUpper) {
      severity = 'warning';
      statusLabel = 'Vigilance trésorerie';
    } else {
      severity = 'healthy';
      statusLabel = 'Couverture saine';
    }

    return {
      availableCash,
      netCashPosition,
      totalCollectedInflows: Math.round(totalCollectedInflows),
      totalActualOutflows: Math.round(totalActualOutflows),
      shortTermReceivables: Math.round(shortTermReceivables),
      shortTermCommitments,
      pendingPurchaseOrders: Math.round(pendingPurchaseOrders),
      pendingPoCount,
      shortTermPayrollLiabilities: Math.round(shortTermPayrollLiabilities),
      shortTermProjectCommitments,
      ratio,
      ratioPct,
      coverageGap,
      requiredCashForThreshold,
      shortfallToThreshold,
      warningBandUpper,
      severity,
      statusLabel,
      hasData: totalCollectedInflows > 0 || shortTermCommitments > 0,
    };
  }, [documents, projects, purchaseOrders, payslips, stockMovements, alertThreshold]);

  // Géométrie de l'arc de jauge (demi-cercle 0° -> 180°)
  const cx = 160;
  const cy = 148;
  const radius = 114;

  const ratioToAngle = (r: number) =>
    Math.max(0, Math.min(180, (Math.max(0, Math.min(MAX_GAUGE_RATIO, r)) / MAX_GAUGE_RATIO) * 180));

  const thresholdAngle = ratioToAngle(alertThreshold);
  const warningUpperAngle = ratioToAngle(Math.min(MAX_GAUGE_RATIO, alertThreshold + 0.3));
  const needleAngle = ratioToAngle(metrics.ratio);
  const needleTip = polarToCartesian(cx, cy, radius - 14, needleAngle);
  const thresholdOuter = polarToCartesian(cx, cy, radius + 12, thresholdAngle);
  const thresholdInner = polarToCartesian(cx, cy, radius - 12, thresholdAngle);

  const ratioColorClass =
    metrics.severity === 'critical'
      ? 'text-rose-600 dark:text-rose-400'
      : metrics.severity === 'warning'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-emerald-600 dark:text-emerald-400';

  const needleStrokeColor =
    metrics.severity === 'critical'
      ? '#DC2626'
      : metrics.severity === 'warning'
        ? '#D97706'
        : '#16A34A';

  return (
    <section
      data-testid="liquidity-coverage-gauge-widget"
      aria-label="Jauge Trésorerie disponible versus Engagements court terme"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 transition-shadow duration-200 hover:shadow-lg"
    >
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div className="min-w-0">
          <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Trésorerie disponible vs Engagements court terme
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-1.5">
            <span>Ratio de liquidité immédiate</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Seuil d&apos;alerte : {alertThreshold.toFixed(2).replace('.', ',')}× ({Math.round(alertThreshold * 100)}%)
            </span>
            <span aria-hidden="true">·</span>
            <span className={`font-semibold ${ratioColorClass}`}>{metrics.statusLabel}</span>
          </p>
        </div>

        <button
          type="button"
          data-testid="liquidity-gauge-threshold-toggle-btn"
          onClick={() => setShowThresholdControls((prev) => !prev)}
          aria-expanded={showThresholdControls}
          className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
            showThresholdControls
              ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
              : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-950 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Personnaliser le seuil</span>
        </button>
      </div>

      {/* Panneau pliable de personnalisation du seuil d'alerte */}
      {showThresholdControls && (
        <div
          data-testid="liquidity-gauge-threshold-panel"
          className="mt-4 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="space-y-1 flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="liquidity-threshold-range"
                className="font-semibold text-slate-800 dark:text-slate-200"
              >
                Seuil critique de liquidité (alerte déclenchée en dessous)
              </label>
              <span className="font-mono font-bold tabular-nums text-blue-600 dark:text-sky-400">
                {alertThreshold.toFixed(2).replace('.', ',')}× ({Math.round(alertThreshold * 100)}%)
              </span>
            </div>
            <input
              id="liquidity-threshold-range"
              type="range"
              min={0.5}
              max={2.2}
              step={0.05}
              value={alertThreshold}
              onChange={(e) => commitThreshold(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
              <span>0,50×</span>
              <span>1,00× (Équilibre)</span>
              <span>1,50×</span>
              <span>2,20×</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="number"
              min={0.5}
              max={2.2}
              step={0.05}
              value={alertThreshold}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) commitThreshold(v);
              }}
              aria-label="Valeur numérique du seuil d'alerte de liquidité"
              className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-white"
            />
            {[
              { label: '1,00× Strict', val: 1.0 },
              { label: '1,25× Prudent', val: 1.25 },
              { label: '1,50× Confort', val: 1.5 },
            ].map((preset) => (
              <button
                key={preset.val}
                type="button"
                onClick={() => commitThreshold(preset.val)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                  Math.abs(alertThreshold - preset.val) < 0.01
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Corps principal : Jauge SVG à gauche + Décomposition chiffrée à droite */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5 items-center">
        {/* Zone Jauge */}
        <div className="lg:col-span-5 flex flex-col items-center justify-center">
          <div className="relative w-full max-w-[320px]">
            <svg
              viewBox="0 0 320 185"
              className="w-full h-auto overflow-visible"
              role="img"
              aria-label={`Jauge de couverture de liquidité à ${metrics.ratio.toFixed(2)} fois les engagements court terme, seuil d'alerte à ${alertThreshold.toFixed(2)} fois`}
            >
              {/* Piste neutre de fond */}
              <path
                d={describeArc(cx, cy, radius, 0, 180)}
                fill="none"
                stroke="currentColor"
                className="text-slate-100 dark:text-slate-800"
                strokeWidth="22"
                strokeLinecap="round"
              />

              {/* Bande Critique (0 -> seuil d'alerte) */}
              <path
                d={describeArc(cx, cy, radius, 0, thresholdAngle)}
                fill="none"
                stroke="#DC2626"
                strokeOpacity="0.82"
                strokeWidth="18"
                strokeLinecap="butt"
              />

              {/* Bande Vigilance (seuil -> seuil + 0.30) */}
              {warningUpperAngle > thresholdAngle && (
                <path
                  d={describeArc(cx, cy, radius, thresholdAngle, warningUpperAngle)}
                  fill="none"
                  stroke="#D97706"
                  strokeOpacity="0.85"
                  strokeWidth="18"
                  strokeLinecap="butt"
                />
              )}

              {/* Bande Saine (seuil + 0.30 -> MAX) */}
              {warningUpperAngle < 180 && (
                <path
                  d={describeArc(cx, cy, radius, warningUpperAngle, 180)}
                  fill="none"
                  stroke="#16A34A"
                  strokeOpacity="0.85"
                  strokeWidth="18"
                  strokeLinecap="butt"
                />
              )}

              {/* Repère du seuil d'alerte personnalisable */}
              <line
                x1={thresholdInner.x}
                y1={thresholdInner.y}
                x2={thresholdOuter.x}
                y2={thresholdOuter.y}
                stroke="currentColor"
                className="text-slate-900 dark:text-white"
                strokeWidth="2.5"
                strokeLinecap="round"
              />

              {/* Aiguille de la jauge */}
              <line
                x1={cx}
                y1={cy}
                x2={needleTip.x}
                y2={needleTip.y}
                stroke={needleStrokeColor}
                strokeWidth="3.5"
                strokeLinecap="round"
                className="transition-all duration-500 ease-out"
              />
              <circle
                cx={cx}
                cy={cy}
                r="7"
                fill={needleStrokeColor}
              />
              <circle
                cx={cx}
                cy={cy}
                r="3"
                className="fill-white dark:fill-slate-900"
              />

              {/* Graduations d'extrémité */}
              <text
                x="32"
                y="170"
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                textAnchor="middle"
              >
                0,0×
              </text>
              <text
                x="160"
                y="18"
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                textAnchor="middle"
              >
                {(MAX_GAUGE_RATIO / 2).toFixed(2).replace('.', ',')}×
              </text>
              <text
                x="288"
                y="170"
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                textAnchor="middle"
              >
                {MAX_GAUGE_RATIO.toFixed(1).replace('.', ',')}×+
              </text>
            </svg>

            {/* Lecture numérique centrale */}
            <div className="text-center -mt-3 space-y-1">
              <div
                data-testid="liquidity-gauge-ratio-value"
                className={`text-3xl sm:text-4xl font-extrabold font-mono tabular-nums tracking-tight ${ratioColorClass}`}
              >
                {metrics.ratio.toFixed(2).replace('.', ',')}×
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 font-medium flex items-center justify-center gap-1.5">
                {metrics.severity === 'critical' ? (
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                ) : metrics.severity === 'warning' ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                <span>{metrics.statusLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{metrics.ratioPct}% couvert</span>
              </div>
            </div>
          </div>
        </div>

        {/* Zone Détails Financiers & Engagements */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Trésorerie disponible nette
              </div>
              <div className="mt-1 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                {formatCurrency(metrics.availableCash, currency)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Encaissé : {formatCurrency(metrics.totalCollectedInflows, currency)}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Engagements court terme
              </div>
              <div className="mt-1 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                {formatCurrency(metrics.shortTermCommitments, currency)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {metrics.coverageGap >= 0 ? 'Excédent' : 'Déficit'} :{' '}
                <span
                  className={
                    metrics.coverageGap >= 0
                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      : 'text-rose-600 dark:text-rose-400 font-semibold'
                  }
                >
                  {metrics.coverageGap >= 0 ? '+' : ''}
                  {formatCurrency(metrics.coverageGap, currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Ventilation tabulaire des engagements court terme */}
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-3 py-1">
              <span className="text-slate-600 dark:text-slate-300">
                Commandes fournisseurs en cours ({metrics.pendingPoCount})
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatCurrency(metrics.pendingPurchaseOrders, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 py-1 border-t border-slate-100 dark:border-slate-800/70">
              <span className="text-slate-600 dark:text-slate-300">
                Masse salariale &amp; charges sociales à honorer
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatCurrency(metrics.shortTermPayrollLiabilities, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 py-1 border-t border-slate-100 dark:border-slate-800/70">
              <span className="text-slate-600 dark:text-slate-300">
                Engagements opérationnels chantiers (30 j)
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {formatCurrency(metrics.shortTermProjectCommitments, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 py-1 border-t border-slate-200/80 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400">
                Créances clients mobilisables (factures en attente)
              </span>
              <span className="font-mono font-semibold tabular-nums text-blue-600 dark:text-sky-400">
                {formatCurrency(metrics.shortTermReceivables, currency)}
              </span>
            </div>
          </div>

          {/* Alerte proactive si ratio sous le seuil personnalisé */}
          {metrics.severity === 'critical' && (
            <div
              role="alert"
              data-testid="liquidity-tension-alert-banner"
              className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="font-semibold text-rose-800 dark:text-rose-200">
                    Tension de liquidité : ratio ({metrics.ratio.toFixed(2).replace('.', ',')}×) inférieur au seuil configuré ({alertThreshold.toFixed(2).replace('.', ',')}×)
                  </p>
                  <p className="text-rose-700/90 dark:text-rose-300/90 font-mono tabular-nums">
                    Trésorerie additionnelle requise pour atteindre le seuil :{' '}
                    <strong>{formatCurrency(metrics.shortfallToThreshold, currency)}</strong>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onNavigateDocuments && (
                  <button
                    type="button"
                    onClick={onNavigateDocuments}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>Accélérer encaissements</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
                {onNavigatePurchases && (
                  <button
                    type="button"
                    onClick={onNavigatePurchases}
                    className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Revoir achats
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
